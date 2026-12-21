/**
 * Servidor do Radar no servidor da empresa (on-prem). Serve o front (dist/) e roda, no mesmo processo, o código REAL das rotas
 * (functions/api e os proxies /pncp, /comprasgov e /conlicitacao), sobre o Postgres local, com login Microsoft (Entra ID).
 *
 * Fica atrás do nginx (TLS) e só escuta em 127.0.0.1. O pacote é montado por servidor/construir.mjs (troca functions/_lib/banco.ts e
 * access.ts pelos de servidor/, só neste pacote). Operação: docs/ONPREM.md.
 *
 * Segurança em resumo: nenhuma rota responde sem sessão válida (cookie assinado); o cabeçalho `cf-access-jwt-assertion` enviado pelo
 * cliente é sempre descartado; o endereço público vem da configuração, não do cabeçalho Host; escritas seguem exigindo o cabeçalho
 * x-radar-csrf e a origem do próprio site (já feito nas rotas).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { criarRoteador, type ArquivoDeRota, type Modulo } from '../homolog/roteador.ts'
import { concluirLogin, ErroLogin, iniciarLogin, type ConfigEntra } from './entra.ts'
import { assinar, lerCookie, montarCookie, verificar, SEGREDO_MINIMO, type Sessao } from './sessao.ts'
import { conferirSenha, criarLimitador, gerarHash, gerarSenhaTemporaria, validarNovaSenha } from './senha.ts'
import { paginaLogin, paginaSenha } from './paginas.ts'
import { conectar, encerrarConexoes } from './banco.ts'

export type Configuracao = {
  rotasApi: ArquivoDeRota[]
  middlewareApi: Modulo | null
  rotasFontes: ArquivoDeRota[]
}

export type Ambiente = Record<string, string | undefined>

const COOKIE_SESSAO = 'radar_sessao'
const COOKIE_LOGIN = 'radar_login'

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.map': 'application/json; charset=utf-8',
}

export type ConfigServidor = {
  porta: number
  raiz: string
  urlPublica: URL
  sessaoHoras: number
  segredo: string
  /** Login Microsoft; `null` no modo de acesso aberto (AUTENTICACAO=aberta). */
  entra: ConfigEntra | null
  /** Modo intranet sem login: quem alcança o servidor (VPN + nginx) usa o Radar como esta identidade fixa. */
  acessoAberto: { email: string } | null
  /** Login local (AUTENTICACAO=local): e-mail e senha por pessoa, guardados no banco; o perfil vem da tabela `usuarios`. */
  local: boolean
  /** O que as rotas enxergam como "variáveis do Cloudflare". */
  envRotas: Record<string, unknown>
}

/** Lê e valida a configuração. Falha fechada: faltou algo, o serviço nem sobe (melhor do que subir aberto). */
export function lerConfiguracao(e: Ambiente): ConfigServidor {
  // Os modos sem login Microsoft só existem se pedidos por extenso; qualquer outro valor (ou ausência) mantém o login Microsoft obrigatório.
  //  - aberta: sem login, identidade única (ACESSO_ABERTO_EMAIL);  - local: login por e-mail e senha guardada no banco (credenciais_locais).
  const modoAut = e.AUTENTICACAO?.trim().toLowerCase()
  const aberto = modoAut === 'aberta'
  const local = modoAut === 'local'
  const semMicrosoft = aberto || local
  const obrigatorias = aberto
    ? ['URL_PUBLICA', 'SESSAO_SEGREDO', 'ACESSO_ABERTO_EMAIL', 'DATABASE_URL']
    : local
      ? ['URL_PUBLICA', 'SESSAO_SEGREDO', 'DATABASE_URL', 'DATABASE_URL_APP']
      : ['URL_PUBLICA', 'SESSAO_SEGREDO', 'ENTRA_TENANT_ID', 'ENTRA_CLIENT_ID', 'ENTRA_CLIENT_SECRET', 'ENTRA_DOMINIOS', 'DATABASE_URL']
  const faltam = obrigatorias.filter((k) => !e[k]?.trim())
  if (faltam.length) throw new Error(`Configuração incompleta. Faltam: ${faltam.join(', ')}.`)
  const urlPublica = new URL(e.URL_PUBLICA as string)
  if (!semMicrosoft && urlPublica.protocol !== 'https:') throw new Error('URL_PUBLICA precisa ser https (o login da Microsoft e o cookie seguro exigem).')
  if (semMicrosoft && urlPublica.protocol !== 'https:' && urlPublica.protocol !== 'http:') throw new Error('URL_PUBLICA precisa ser http ou https.')
  const segredo = e.SESSAO_SEGREDO as string
  if (segredo.length < SEGREDO_MINIMO) throw new Error(`SESSAO_SEGREDO precisa ter pelo menos ${SEGREDO_MINIMO} caracteres.`)
  const horas = Number(e.SESSAO_HORAS ?? 8)
  let entra: ConfigEntra | null = null
  let acessoAberto: { email: string } | null = null
  if (aberto) {
    const email = (e.ACESSO_ABERTO_EMAIL as string).trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('ACESSO_ABERTO_EMAIL precisa ser um e-mail válido (é o autor registrado nas alterações).')
    acessoAberto = { email }
  } else if (!local) {
    const dominios =(e.ENTRA_DOMINIOS as string).split(',').map((d) => d.trim().toLowerCase()).filter(Boolean)
    if (!dominios.length) throw new Error('ENTRA_DOMINIOS está vazio.')
    entra = {
      tenantId: e.ENTRA_TENANT_ID as string,
      clientId: e.ENTRA_CLIENT_ID as string,
      clientSecret: e.ENTRA_CLIENT_SECRET as string,
      redirectUri: `${urlPublica.origin}/auth/callback`,
      dominios,
    }
  }
  return {
    porta: Number(e.PORT ?? 3000),
    raiz: resolve(e.RADAR_RAIZ ?? process.cwd()),
    urlPublica,
    sessaoHoras: Number.isFinite(horas) && horas > 0 && horas <= 24 ? horas : 8,
    segredo,
    entra,
    acessoAberto,
    local,
    envRotas: {
      DATABASE_URL: e.DATABASE_URL,
      DATABASE_URL_APP: e.DATABASE_URL_APP,
      CONLICITACAO_TOKEN: e.CONLICITACAO_TOKEN,
      EXPURGO_DIAS: e.EXPURGO_DIAS,
      EXPURGO_INTERVALO_DIAS: e.EXPURGO_INTERVALO_DIAS,
      EXPURGO_REAL: e.EXPURGO_REAL,
      // As rotas exigem estes dois para considerar a autenticação "configurada". A verificação real é a de servidor/acesso-entra.ts.
      CF_ACCESS_TEAM_DOMAIN: 'entra-id',
      CF_ACCESS_AUD: 'radar-onprem',
      // Nunca vem da configuração: o acesso aberto não existe neste servidor.
      ACESSO_PUBLICO: undefined,
      // O e-mail e o Planner são enviados por tarefas agendadas locais, não por disparo do GitHub.
      GITHUB_DISPATCH_TOKEN: undefined,
    },
  }
}

/** Cabeçalhos de segurança do site (bloco `/*` do _headers do pacote). */
function cabecalhosDoSite(raiz: string): Record<string, string> {
  const arquivo = join(raiz, '_headers')
  if (!existsSync(arquivo)) return { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'strict-transport-security': 'max-age=31536000' }
  const out: Record<string, string> = {}
  let noBloco = false
  for (const linha of readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    if (/^\S/.test(linha)) noBloco = linha.trim() === '/*'
    else if (noBloco && linha.includes(':')) {
      const i = linha.indexOf(':')
      out[linha.slice(0, i).trim().toLowerCase()] = linha.slice(i + 1).trim()
    }
  }
  return out
}

async function lerCorpo(req: IncomingMessage, limite = 2_000_000): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  const partes: Buffer[] = []
  let total = 0
  for await (const p of req) {
    total += (p as Buffer).length
    if (total > limite) throw new Error('corpo grande demais')
    partes.push(p as Buffer)
  }
  return Buffer.concat(partes)
}

function cabecalhosDe(req: IncomingMessage): Headers {
  const h = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) h.set(k, Array.isArray(v) ? v.join(', ') : v)
  return h
}

async function enviar(res: ServerResponse, resposta: Response, extra: Record<string, string | string[]> = {}) {
  const cabecalhos: Record<string, string | string[]> = { ...extra }
  resposta.headers.forEach((v, k) => { cabecalhos[k] = v })
  res.writeHead(resposta.status, cabecalhos)
  res.end(Buffer.from(await resposta.arrayBuffer()))
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } })

const pagina = (status: number, titulo: string, texto: string) =>
  new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title>` +
    `<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:6rem auto;padding:0 1rem"><h1 style="font-size:1.3rem">${titulo}</h1><p>${texto}</p><p><a href="/">Voltar ao Radar</a></p></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  )

const redirecionar = (para: string, cookies: string[] = []) =>
  new Response(null, { status: 302, headers: [['location', para], ['cache-control', 'no-store'], ...cookies.map((c): [string, string] => ['set-cookie', c])] })

export function iniciar(cfg: Configuracao, c: ConfigServidor) {
  const raiz = join(c.raiz, 'dist')
  const rotearApi = criarRoteador(cfg.rotasApi, cfg.middlewareApi)
  const rotearFontes = criarRoteador(cfg.rotasFontes, null)
  const seguranca = cabecalhosDoSite(raiz)
  const versao = existsSync(join(c.raiz, 'VERSAO')) ? readFileSync(join(c.raiz, 'VERSAO'), 'utf8').trim() : 'desenvolvimento'
  const cookieSessaoSegundos = Math.round(c.sessaoHoras * 3600)

  const arquivoEstatico = (caminho: string): string | null => {
    const alvo = normalize(join(raiz, caminho))
    if (alvo !== raiz && !alvo.startsWith(raiz + sep)) return null
    if (existsSync(alvo) && statSync(alvo).isFile()) return alvo
    return extname(alvo) === '' ? join(raiz, 'index.html') : null
  }

  const bancoOk = async (): Promise<boolean> => {
    try {
      const sql = conectar(String(c.envRotas.DATABASE_URL))
      await Promise.race([sql`select 1`, new Promise((_, rej) => setTimeout(() => rej(new Error('tempo')), 3000))])
      return true
    } catch {
      return false
    }
  }

  // ---------------------------------------------------------------- login local (AUTENTICACAO=local)
  const cookieSeguro = c.urlPublica.protocol === 'https:'
  const falhasLogin = criarLimitador(5, 10 * 60_000) // por e-mail
  const falhasIp = criarLimitador(30, 10 * 60_000) // por endereço
  const html = (status: number, corpo: string) =>
    new Response(corpo, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } })
  const ipDe = (req: IncomingMessage) => String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? 'sem-ip')
  /** Só destinos internos do próprio site (nunca outro endereço, nunca as telas de login). */
  const destinoSeguro = (d: string | null | undefined) => (d && /^\/(?!\/|\\|auth\/)[^\s]*$/.test(d) ? d : '/')
  /** POST de formulário só vale se vier da própria página do Radar (Origin igual ao endereço configurado). */
  const mesmaOrigem = (req: IncomingMessage) => req.headers.origin === c.urlPublica.origin
  const lerForm = async (req: IncomingMessage) => new URLSearchParams((await lerCorpo(req, 10_000))?.toString('utf8') ?? '')
  const cookieDeSessao = async (email: string, trocar: boolean) =>
    montarCookie(COOKIE_SESSAO, await assinar<Sessao>({ email, exp: Math.floor(Date.now() / 1000) + cookieSessaoSegundos, ...(trocar ? { trocar: true } : {}) }, c.segredo), { maxAge: cookieSessaoSegundos, seguro: cookieSeguro })
  const credencial = async (email: string) => {
    const sql = conectar(String(c.envRotas.DATABASE_URL_APP))
    const [r] = await sql`select obter_credencial_local(${email}) as r`
    return (r?.r ?? null) as { hash: string; trocar: boolean } | null
  }
  const sessaoDe = (req: IncomingMessage) => verificar<Sessao>(lerCookie(req.headers.cookie, COOKIE_SESSAO), c.segredo)

  /** Trata todo pedido sob /auth/ no modo local. */
  const rotasLocais = async (req: IncomingMessage, res: ServerResponse, url: URL, caminho: string): Promise<void> => {
    const ehPost = req.method === 'POST'
    const ehGet = req.method === 'GET' || req.method === 'HEAD'
    const apagar = montarCookie(COOKIE_SESSAO, '', { maxAge: 0, seguro: cookieSeguro })

    if (caminho === '/auth/login' && ehGet) {
      const atual = await sessaoDe(req)
      if (atual && !atual.trocar) return await enviar(res, redirecionar(destinoSeguro(url.searchParams.get('destino'))))
      await enviar(res, html(200, paginaLogin({ destino: destinoSeguro(url.searchParams.get('destino')) })), seguranca)
      return
    }
    if (caminho === '/auth/login' && ehPost) {
      if (!mesmaOrigem(req)) return await enviar(res, json(403, { error: 'Origem não permitida.' }))
      const f = await lerForm(req)
      const email = (f.get('email') ?? '').trim().toLowerCase().slice(0, 200)
      const senha = (f.get('senha') ?? '').slice(0, 1000)
      const destino = destinoSeguro(f.get('destino'))
      const ip = ipDe(req)
      const espera = Math.max(falhasLogin.bloqueadoPor(`em:${email}`), falhasIp.bloqueadoPor(ip))
      if (espera) {
        console.log(JSON.stringify({ evt: 'login', ok: false, motivo: 'bloqueado' }))
        await enviar(res, html(429, paginaLogin({ erro: `Muitas tentativas. Aguarde ${Math.ceil(espera / 60)} minuto(s) e tente de novo.`, email, destino })), seguranca)
        return
      }
      const cred = email ? await credencial(email) : null
      const ok = await conferirSenha(senha, cred?.hash) // roda sempre: o tempo não revela se o e-mail existe
      if (!ok || !cred) {
        falhasLogin.registrarFalha(`em:${email}`)
        falhasIp.registrarFalha(ip)
        console.log(JSON.stringify({ evt: 'login', ok: false, motivo: 'credencial' }))
        await enviar(res, html(401, paginaLogin({ erro: 'E-mail ou senha incorretos.', email, destino })), seguranca)
        return
      }
      falhasLogin.limpar(`em:${email}`)
      console.log(JSON.stringify({ evt: 'login', ok: true }))
      await enviar(res, redirecionar(cred.trocar ? '/auth/senha' : destino, [await cookieDeSessao(email, cred.trocar)]))
      return
    }
    if (caminho === '/auth/logout') {
      await enviar(res, redirecionar('/auth/login', [apagar]))
      return
    }

    // As telas abaixo exigem sessão.
    const sessao = await sessaoDe(req)
    if (!sessao) {
      await enviar(res, redirecionar(`/auth/login?destino=${encodeURIComponent(caminho)}`))
      return
    }
    if (caminho === '/auth/senha' && ehGet) {
      await enviar(res, html(200, paginaSenha({ email: sessao.email, obrigatoria: Boolean(sessao.trocar) })), seguranca)
      return
    }
    if (caminho === '/auth/senha' && ehPost) {
      if (!mesmaOrigem(req)) return await enviar(res, json(403, { error: 'Origem não permitida.' }))
      const f = await lerForm(req)
      const atual = f.get('atual') ?? ''
      const nova = f.get('nova') ?? ''
      const volta = (erro: string) => enviar(res, html(400, paginaSenha({ email: sessao.email, obrigatoria: Boolean(sessao.trocar), erro })), seguranca)
      const espera = falhasLogin.bloqueadoPor(`em:${sessao.email}`)
      if (espera) return await enviar(res, html(429, paginaSenha({ email: sessao.email, obrigatoria: Boolean(sessao.trocar), erro: 'Muitas tentativas. Aguarde alguns minutos.' })), seguranca)
      const cred = await credencial(sessao.email)
      if (!cred) return await enviar(res, redirecionar('/auth/login', [apagar]))
      if (!(await conferirSenha(atual, cred.hash))) {
        falhasLogin.registrarFalha(`em:${sessao.email}`)
        return await volta('A senha atual não confere.')
      }
      if (nova !== (f.get('confirma') ?? '')) return await volta('A confirmação é diferente da nova senha.')
      if (nova === atual) return await volta('A nova senha precisa ser diferente da atual.')
      const motivo = validarNovaSenha(nova, sessao.email)
      if (motivo) return await volta(motivo)
      const sql = conectar(String(c.envRotas.DATABASE_URL_APP))
      await sql`select trocar_credencial_local(${sessao.email}, ${await gerarHash(nova)})`
      console.log(JSON.stringify({ evt: 'senha-trocada' }))
      await enviar(res, redirecionar('/', [await cookieDeSessao(sessao.email, false)]))
      return
    }
    // A redefinição de senha mudou para Administração → Usuários e perfis (botão por pessoa); o endereço antigo só leva ao Radar.
    if (caminho === '/auth/admin') return await enviar(res, redirecionar('/'))
    await enviar(res, json(404, { error: 'Não encontrado.' }))
    return
  }

  const servidor = createServer(async (req, res) => {
    const inicio = Date.now()
    let rotuloLog = ''
    try {
      // O nginx está na mesma máquina e é o único que chega aqui; o endereço público vem da configuração.
      const url = new URL(req.url ?? '/', c.urlPublica.origin)
      const caminho = url.pathname
      rotuloLog = `${req.method} ${caminho.split('/').slice(0, 3).join('/')}`

      // Saúde: sem login, sem dados. O deploy confere versão e banco por aqui.
      if (caminho === '/healthz') {
        const banco = await bancoOk()
        return await enviar(res, json(banco ? 200 : 503, { ok: banco, banco, ambiente: 'onprem', versao }))
      }

      // Modo aberto (intranet/VPN): sem login. Não existe tela de login; /auth/* volta para o início.
      if (c.acessoAberto && caminho.startsWith('/auth/')) return await enviar(res, redirecionar('/'))
      // Login local: telas de entrada, troca de senha e redefinição pelo administrador.
      if (c.local && caminho.startsWith('/auth/')) return await rotasLocais(req, res, url, caminho)

      // Login Microsoft
      if (c.entra && caminho === '/auth/login') {
        const { url: destino, cookie } = await iniciarLogin(c.entra, url.searchParams.get('destino'), c.segredo)
        return await enviar(res, redirecionar(destino, [montarCookie(COOKIE_LOGIN, cookie, { maxAge: 600, caminho: '/auth' })]))
      }
      if (c.entra && caminho === '/auth/callback') {
        const apagarLogin = montarCookie(COOKIE_LOGIN, '', { maxAge: 0, caminho: '/auth' })
        try {
          const { email, destino } = await concluirLogin(c.entra, url.searchParams, lerCookie(req.headers.cookie, COOKIE_LOGIN), c.segredo)
          const sessao = await assinar<Sessao>({ email, exp: Math.floor(Date.now() / 1000) + cookieSessaoSegundos }, c.segredo)
          console.log(JSON.stringify({ evt: 'login', ok: true }))
          return await enviar(res, redirecionar(destino, [montarCookie(COOKIE_SESSAO, sessao, { maxAge: cookieSessaoSegundos }), apagarLogin]))
        } catch (e) {
          const msg = e instanceof ErroLogin ? e.message : 'Não foi possível concluir o login.'
          console.log(JSON.stringify({ evt: 'login', ok: false, motivo: e instanceof ErroLogin ? 'recusado' : 'erro' }))
          const r = pagina(403, 'Acesso não concluído', msg)
          r.headers.append('set-cookie', apagarLogin)
          return await enviar(res, r, seguranca)
        }
      }
      if (c.entra && caminho === '/auth/logout') {
        const saida = `https://login.microsoftonline.com/${c.entra.tenantId}/oauth2/v2.0/logout?post_logout_redirect_uri=${encodeURIComponent(c.urlPublica.origin + '/')}`
        return await enviar(res, redirecionar(saida, [montarCookie(COOKIE_SESSAO, '', { maxAge: 0 })]))
      }

      // Daqui para a frente tudo exige sessão válida.
      // No modo aberto o próprio servidor assina, a cada pedido, uma sessão curta da identidade fixa (as rotas seguem conferindo assinatura).
      const tokenSessao = c.acessoAberto
        ? await assinar<Sessao>({ email: c.acessoAberto.email, exp: Math.floor(Date.now() / 1000) + 300 }, c.segredo)
        : lerCookie(req.headers.cookie, COOKIE_SESSAO)
      const sessao = await verificar<Sessao>(tokenSessao, c.segredo)
      const ehApi = caminho === '/api' || caminho.startsWith('/api/')
      const ehFonte = caminho === '/conlicitacao' || caminho.startsWith('/pncp/') || caminho.startsWith('/comprasgov/')
      // API externa (servidor a servidor): quem autentica é a chave de API da própria rota (rdr_...), não a sessão de navegador.
      const ehExterno = caminho.startsWith('/api/externo/')
      if (ehExterno) {
        const cabecalhos = cabecalhosDe(req)
        cabecalhos.delete('cookie')
        cabecalhos.delete('cf-access-jwt-assertion')
        // As rotas limitam por IP lendo cf-connecting-ip. Atrás do nginx (127.0.0.1) o IP real vem de X-Real-IP, que o nginx sempre sobrescreve.
        cabecalhos.set('cf-connecting-ip', String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? 'sem-ip'))
        const corpo = await lerCorpo(req)
        const pedido = new Request(url, { method: req.method, headers: cabecalhos, body: corpo ? new Uint8Array(corpo) : undefined })
        const pendentes: Promise<unknown>[] = []
        const resposta = await rotearApi(caminho.replace(/^\/api\/?/, ''), pedido, c.envRotas, (p) => { pendentes.push(p.catch(() => undefined)) })
        await enviar(res, resposta)
        void Promise.allSettled(pendentes)
        return
      }
      if (!sessao) {
        if (ehApi || ehFonte) return await enviar(res, json(401, { error: 'Não autorizado.' }))
        if (req.method !== 'GET' && req.method !== 'HEAD') return await enviar(res, json(401, { error: 'Não autorizado.' }))
        return await enviar(res, redirecionar(`/auth/login?destino=${encodeURIComponent(caminho + url.search)}`))
      }
      // Senha temporária (definida por um administrador): só a tela de troca de senha funciona até a pessoa definir a própria.
      if (sessao.trocar) {
        if (ehApi || ehFonte) return await enviar(res, json(403, { error: 'Troque a senha temporária em /auth/senha antes de continuar.', trocarSenha: true }))
        return await enviar(res, redirecionar('/auth/senha'))
      }

      if (ehApi || ehFonte) {
        // Redefinição de senha pelo administrador (Administração → Usuários e perfis). Só no login local; devolve a senha temporária UMA vez.
        if (c.local && caminho === '/api/auth/redefinir-senha') {
          const privado = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
          const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: privado })
          if (req.method !== 'POST') return await enviar(res, resp(405, { error: 'Método não permitido.' }))
          if (req.headers['x-radar-csrf'] !== '1' || !mesmaOrigem(req)) return await enviar(res, resp(403, { error: 'Origem não permitida.' }))
          const sql = conectar(String(c.envRotas.DATABASE_URL_APP))
          const [{ admin }] = await sql`select eh_admin(${sessao.email}) as admin`
          if (!admin) return await enviar(res, resp(403, { error: 'Somente administradores redefinem senhas.' }))
          let alvo = ''
          try { alvo = String((JSON.parse((await lerCorpo(req, 10_000))?.toString('utf8') ?? '{}') as { email?: unknown }).email ?? '').trim().toLowerCase() } catch { /* corpo inválido */ }
          if (alvo === sessao.email.toLowerCase()) return await enviar(res, resp(422, { error: 'Para a sua própria senha use "Trocar minha senha".' }))
          const [existe] = await sql`select 1 as ok from usuarios where ativo and lower(email) = ${alvo}`
          if (!alvo || !existe) return await enviar(res, resp(404, { error: 'Pessoa não encontrada ou inativa.' }))
          const temporaria = gerarSenhaTemporaria()
          await sql`select redefinir_credencial_local(${alvo}, ${await gerarHash(temporaria)}, ${sessao.email})`
          console.log(JSON.stringify({ evt: 'senha-redefinida' }))
          return await enviar(res, resp(200, { email: alvo, senha: temporaria }))
        }        const cabecalhos = cabecalhosDe(req)
        cabecalhos.delete('cookie')
        cabecalhos.delete('cf-access-jwt-assertion') // nunca confiar no que o cliente mandou
        cabecalhos.set('cf-access-jwt-assertion', tokenSessao as string)
        const corpo = await lerCorpo(req)
        const pedido = new Request(url, { method: req.method, headers: cabecalhos, body: corpo ? new Uint8Array(corpo) : undefined })
        const pendentes: Promise<unknown>[] = []
        const espera = (p: Promise<unknown>) => { pendentes.push(p.catch(() => undefined)) }
        const resposta = ehApi
          ? await rotearApi(caminho.replace(/^\/api\/?/, ''), pedido, c.envRotas, espera)
          : await rotearFontes(caminho.replace(/^\//, ''), pedido, c.envRotas, espera)
        await enviar(res, resposta)
        void Promise.allSettled(pendentes)
        return
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') return await enviar(res, json(405, { error: 'Método não permitido.' }))
      let relativo: string
      try { relativo = decodeURIComponent(caminho) } catch { return await enviar(res, json(400, { error: 'Endereço inválido.' })) }
      const arquivo = arquivoEstatico(relativo)
      if (!arquivo) return await enviar(res, new Response('Não encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } }), seguranca)
      res.writeHead(200, {
        ...seguranca,
        'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
        // /assets tem hash no nome (imutável); o resto revalida, para ninguém ficar preso numa versão antiga depois de um deploy.
        'cache-control': caminho.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
      res.end(req.method === 'HEAD' ? undefined : readFileSync(arquivo))
    } catch (e) {
      console.error(JSON.stringify({ evt: 'erro', rota: rotuloLog, erro: e instanceof Error ? e.message : 'desconhecido' }))
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Erro interno.' }))
    } finally {
      const ms = Date.now() - inicio
      if (ms > 2000) console.warn(JSON.stringify({ evt: 'lento', rota: rotuloLog, ms }))
    }
  })

  // Timeouts contra conexões penduradas (o nginx já limita, mas o processo também se protege).
  servidor.headersTimeout = 15_000
  servidor.requestTimeout = 60_000
  servidor.keepAliveTimeout = 65_000

  servidor.listen(c.porta, '127.0.0.1', () => console.log(JSON.stringify({ evt: 'radar-no-ar', porta: c.porta, versao })))

  const desligar = async (sinal: string) => {
    console.log(JSON.stringify({ evt: 'desligando', sinal }))
    servidor.close()
    await encerrarConexoes()
    process.exit(0)
  }
  process.once('SIGTERM', () => void desligar('SIGTERM'))
  process.once('SIGINT', () => void desligar('SIGINT'))
  return servidor
}
