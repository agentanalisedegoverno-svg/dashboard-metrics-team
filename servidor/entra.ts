/**
 * Login Microsoft (Entra ID) feito no SERVIDOR: fluxo de código de autorização com PKCE, `state` e `nonce`, cliente confidencial.
 * O navegador nunca recebe token da Microsoft: o servidor troca o código, confere o `id_token` (assinatura RS256 pelas chaves públicas
 * do tenant, emissor, público, validade e nonce) e só então grava a sessão (servidor/sessao.ts).
 *
 * Quem pode entrar: (1) o que o Entra ID permitir no aplicativo corporativo ("Atribuição obrigatória" + usuários/grupos) e
 * (2) o domínio do e-mail precisa estar em ENTRA_DOMINIOS (falha fechada: lista vazia não deixa ninguém entrar). Convidados externos
 * (e-mail com #EXT#) caem na regra do domínio e são recusados.
 */
import { assinar, deBase64Url, paraBase64Url, verificar } from './sessao.ts'

export type ConfigEntra = { tenantId: string; clientId: string; clientSecret: string; redirectUri: string; dominios: string[] }

/** Erro com mensagem segura para mostrar à pessoa (nunca traz token, código ou detalhe da Microsoft). */
export class ErroLogin extends Error {}

type DadosLogin = { s: string; n: string; v: string; d: string; exp: number }
type Buscar = typeof fetch

const enc = new TextEncoder()
const base = (c: Pick<ConfigEntra, 'tenantId'>) => `https://login.microsoftonline.com/${c.tenantId}`
const aleatorio = (bytes: number) => paraBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))

/** Só caminhos do próprio site ("/x"): nunca "//outro.site" nem "/\\outro.site". */
export const destinoSeguro = (d: string | null | undefined): string => (typeof d === 'string' && /^\/(?![/\\])[^\r\n]*$/.test(d) ? d : '/')

export async function iniciarLogin(cfg: ConfigEntra, destino: string | null | undefined, segredo: string, agora = Date.now()): Promise<{ url: string; cookie: string }> {
  const state = aleatorio(24)
  const nonce = aleatorio(24)
  const verificador = aleatorio(48)
  const desafio = paraBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verificador))))
  const url = new URL(`${base(cfg)}/oauth2/v2.0/authorize`)
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', cfg.redirectUri)
  url.searchParams.set('response_mode', 'query')
  url.searchParams.set('scope', 'openid profile email')
  url.searchParams.set('state', state)
  url.searchParams.set('nonce', nonce)
  url.searchParams.set('code_challenge', desafio)
  url.searchParams.set('code_challenge_method', 'S256')
  const cookie = await assinar<DadosLogin>({ s: state, n: nonce, v: verificador, d: destinoSeguro(destino), exp: Math.floor(agora / 1000) + 600 }, segredo)
  return { url: url.toString(), cookie }
}

type Jwk = JsonWebKey & { kid: string }
const cacheChaves = new Map<string, { em: number; chaves: Jwk[] }>()

async function chavesDoTenant(tenantId: string, buscar: Buscar, agora: number, forcar = false): Promise<Jwk[]> {
  const guardado = cacheChaves.get(tenantId)
  if (!forcar && guardado && agora - guardado.em < 3_600_000) return guardado.chaves
  const r = await buscar(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`, { signal: AbortSignal.timeout(10_000) })
  if (!r.ok) throw new ErroLogin('Não foi possível validar o login agora. Tente de novo em instantes.')
  const { keys } = (await r.json()) as { keys: Jwk[] }
  cacheChaves.set(tenantId, { em: agora, chaves: keys })
  return keys
}

export type Claims = { iss?: string; aud?: string; tid?: string; exp?: number; nbf?: number; nonce?: string; email?: string; preferred_username?: string; upn?: string }

/** Confere o id_token por inteiro. Lança ErroLogin se qualquer verificação falhar. */
export async function validarIdToken(token: string, cfg: ConfigEntra, nonceEsperado: string, buscar: Buscar = fetch, agora = Date.now()): Promise<Claims> {
  const invalido = new ErroLogin('Não foi possível confirmar a sua identidade.')
  const partes = token.split('.')
  if (partes.length !== 3) throw invalido
  let cab: { alg?: string; kid?: string }
  let claims: Claims
  try {
    cab = JSON.parse(new TextDecoder().decode(deBase64Url(partes[0])))
    claims = JSON.parse(new TextDecoder().decode(deBase64Url(partes[1])))
  } catch {
    throw invalido
  }
  if (cab.alg !== 'RS256' || !cab.kid) throw invalido
  let jwk = (await chavesDoTenant(cfg.tenantId, buscar, agora)).find((k) => k.kid === cab.kid)
  if (!jwk) jwk = (await chavesDoTenant(cfg.tenantId, buscar, agora, true)).find((k) => k.kid === cab.kid) // a Microsoft troca as chaves de tempos em tempos
  if (!jwk) throw invalido
  const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, deBase64Url(partes[2]), enc.encode(`${partes[0]}.${partes[1]}`))
  if (!ok) throw invalido
  const seg = Math.floor(agora / 1000)
  if (claims.iss !== `${base(cfg)}/v2.0`) throw invalido
  if (claims.aud !== cfg.clientId) throw invalido
  if (claims.tid !== cfg.tenantId) throw invalido
  if (typeof claims.exp !== 'number' || claims.exp <= seg) throw invalido
  if (typeof claims.nbf === 'number' && claims.nbf > seg + 300) throw invalido
  if (!claims.nonce || claims.nonce !== nonceEsperado) throw invalido
  return claims
}

/** E-mail da conta, em minúsculas, se o domínio for permitido; senão lança ErroLogin. */
export function emailPermitido(claims: Claims, dominios: string[]): string {
  const bruto = claims.email ?? claims.preferred_username ?? claims.upn ?? ''
  const email = bruto.trim().toLowerCase()
  if (!/^[^@\s#]+@[^@\s#]+\.[^@\s#]+$/.test(email)) throw new ErroLogin('A conta não traz um e-mail corporativo válido.')
  const dominio = email.slice(email.lastIndexOf('@') + 1)
  if (!dominios.map((d) => d.trim().toLowerCase()).filter(Boolean).includes(dominio)) throw new ErroLogin('Esta conta não pertence a um domínio autorizado a usar o Radar.')
  return email
}

/** Trata a volta da Microsoft (`/auth/callback`). Devolve o e-mail e o destino pedido no início do login. */
export async function concluirLogin(
  cfg: ConfigEntra,
  params: URLSearchParams,
  cookieLogin: string | null,
  segredo: string,
  buscar: Buscar = fetch,
  agora = Date.now(),
): Promise<{ email: string; destino: string }> {
  const login = await verificar<DadosLogin>(cookieLogin, segredo, agora)
  if (!login) throw new ErroLogin('O login expirou. Volte ao Radar e entre de novo.')
  if (params.get('error')) throw new ErroLogin('A Microsoft não concluiu o login.')
  const state = params.get('state')
  const code = params.get('code')
  if (!state || state !== login.s || !code) throw new ErroLogin('Resposta de login inválida. Volte ao Radar e entre de novo.')

  const corpo = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg.redirectUri,
    code_verifier: login.v,
    scope: 'openid profile email',
  })
  const r = await buscar(`${base(cfg)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: corpo,
    signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new ErroLogin('Não foi possível concluir o login com a Microsoft.')
  const { id_token: idToken } = (await r.json()) as { id_token?: string }
  if (!idToken) throw new ErroLogin('Não foi possível concluir o login com a Microsoft.')
  const claims = await validarIdToken(idToken, cfg, login.n, buscar, agora)
  return { email: emailPermitido(claims, cfg.dominios), destino: destinoSeguro(login.d) }
}
