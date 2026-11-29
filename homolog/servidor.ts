/**
 * Servidor da HOMOLOG (Render): serve o front (dist/) e roda, no mesmo processo, o código REAL das rotas /api (functions/api), só que
 * sobre o banco em memória de homolog/banco.ts e sem login. Link aberto, dados fictícios, nada de produção.
 *
 * O pacote é montado por homolog/construir.mjs (ele troca functions/_lib/banco.ts e access.ts pelos de homolog/ e gera a lista de
 * rotas a partir da pasta functions/api). Ver docs/HOMOLOG.md.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { csrfOk } from '../functions/_lib/http.ts'
import { bancoPronto, iniciarBanco } from './banco.ts'
import { criarRoteador, type ArquivoDeRota, type Modulo } from './roteador.ts'
import { ATIVAS_SEMENTE } from './semente.ts'

export type Configuracao = { rotas: ArquivoDeRota[]; middleware: Modulo | null; porta?: number; raiz?: string }

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.map': 'application/json; charset=utf-8',
}

/** O que a API enxerga como "variáveis do Cloudflare": aponta para o banco da memória e liga o acesso aberto. */
export const ENV_HOMOLOG = {
  DATABASE_URL: 'homolog://leitura',
  DATABASE_URL_APP: 'homolog://cadastro',
  CF_ACCESS_TEAM_DOMAIN: 'homolog.local',
  CF_ACCESS_AUD: 'homolog',
  ACESSO_PUBLICO: 'true',
  AMBIENTE: 'homolog',
}

/** Cabeçalhos de segurança do site (bloco `/*` de public/_headers, que no Render ninguém aplica sozinho). */
function cabecalhosDoSite(raiz: string): Record<string, string> {
  const arquivo = join(raiz, '_headers')
  if (!existsSync(arquivo)) return { 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' }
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

async function enviar(res: ServerResponse, resposta: Response, extra: Record<string, string> = {}) {
  const cabecalhos: Record<string, string> = { ...extra }
  resposta.headers.forEach((v, k) => { cabecalhos[k] = v })
  res.writeHead(resposta.status, cabecalhos)
  res.end(Buffer.from(await resposta.arrayBuffer()))
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

export function iniciar(cfg: Configuracao) {
  const raiz = resolve(cfg.raiz ?? 'dist')
  const porta = cfg.porta ?? Number(process.env.PORT || 10000)
  const rotear = criarRoteador(cfg.rotas, cfg.middleware)
  const segurancaDoSite = cabecalhosDoSite(raiz)
  const commit = process.env.RENDER_GIT_COMMIT ?? null
  let pronto = false
  const subindo = iniciarBanco().then(() => { pronto = true })
  subindo.catch((e) => { console.error('Falha ao criar o banco da homolog:', e instanceof Error ? e.message : e); process.exit(1) })

  const arquivoEstatico = (caminho: string): string | null => {
    const alvo = normalize(join(raiz, decodeURIComponent(caminho)))
    if (alvo !== raiz && !alvo.startsWith(raiz + sep)) return null // sai da pasta: recusa
    if (existsSync(alvo) && statSync(alvo).isFile()) return alvo
    // Página do aplicativo (rota do front): devolve o index.html. Arquivo com extensão que não existe é 404 de verdade.
    return extname(alvo) === '' ? join(raiz, 'index.html') : null
  }

  const servidor = createServer(async (req, res) => {
    try {
      const host = req.headers.host ?? 'localhost'
      const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0]
      const url = new URL(req.url ?? '/', `${proto}://${host}`)

      // Saúde e versão: o Render usa para saber que subiu; o pipeline compara o commit com o que foi mandado publicar.
      if (url.pathname === '/healthz') {
        return enviar(res, json(pronto ? 200 : 503, { ok: pronto, ambiente: 'homolog', commit, oportunidades: pronto ? ATIVAS_SEMENTE : null }))
      }
      if (!pronto) return enviar(res, json(503, { error: 'Homolog iniciando (criando o banco em memória). Tente de novo em instantes.' }))

      // Devolve os 10 exemplos (apaga o que foi simulado). Mesma proteção de origem das escritas da API.
      if (url.pathname === '/homolog/reiniciar') {
        const pedido = new Request(url, { method: req.method, headers: cabecalhosDe(req) })
        if (req.method !== 'POST' || !csrfOk(pedido)) return enviar(res, json(403, { error: 'Requisição rejeitada.' }))
        await iniciarBanco()
        return enviar(res, json(200, { ok: true, oportunidades: ATIVAS_SEMENTE }))
      }

      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        const corpo = await lerCorpo(req)
        const pedido = new Request(url, { method: req.method, headers: cabecalhosDe(req), body: corpo ? new Uint8Array(corpo) : undefined })
        const pendentes: Promise<unknown>[] = []
        const resposta = await rotear(url.pathname.replace(/^\/api\/?/, ''), pedido, ENV_HOMOLOG, (p) => { pendentes.push(p.catch(() => undefined)) })
        await enviar(res, resposta)
        void Promise.allSettled(pendentes)
        return
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') return enviar(res, json(405, { error: 'Método não permitido.' }))
      const arquivo = arquivoEstatico(url.pathname)
      if (!arquivo) return enviar(res, new Response('Não encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } }), segurancaDoSite)
      const conteudo = readFileSync(arquivo)
      res.writeHead(200, {
        ...segurancaDoSite,
        'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream',
        // Arquivos de /assets têm hash no nome (imutáveis); o resto sempre revalida para a homolog nunca mostrar o front antigo.
        'cache-control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      })
      res.end(req.method === 'HEAD' ? undefined : conteudo)
    } catch (e) {
      console.error('Erro no servidor da homolog:', e instanceof Error ? e.message : e)
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: 'Erro interno da homolog.' }))
    }
  })
  servidor.listen(porta, '0.0.0.0', () => console.log(JSON.stringify({ evt: 'homolog-no-ar', porta, commit })))
  return { servidor, pronto: () => subindo, bancoPronto }
}
