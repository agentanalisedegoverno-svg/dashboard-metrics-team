import { beforeAll, describe, expect, it } from 'vitest'
import { concluirLogin, destinoSeguro, emailPermitido, ErroLogin, iniciarLogin, type ConfigEntra } from './entra.ts'
import { assinar, deBase64Url, paraBase64Url } from './sessao.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres!!'
const TENANT = '11111111-2222-3333-4444-555555555555'
const CLIENTE = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const cfg: ConfigEntra = { tenantId: TENANT, clientId: CLIENTE, clientSecret: 'segredo-de-teste-nao-aparece-na-url', redirectUri: 'https://radar.exemplo.com.br/auth/callback', dominios: ['ctctech.com.br'] }
const agora = Date.UTC(2026, 11, 15, 12, 0, 0)
const seg = Math.floor(agora / 1000)
const enc = new TextEncoder()
const b64 = (o: unknown) => paraBase64Url(enc.encode(JSON.stringify(o)))

let par: CryptoKeyPair
let jwk: JsonWebKey & { kid: string }

beforeAll(async () => {
  par = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1' }
})

async function idToken(claims: Record<string, unknown>, kid = 'k1') {
  const cab = b64({ alg: 'RS256', kid, typ: 'JWT' })
  const corpo = b64(claims)
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, enc.encode(`${cab}.${corpo}`)))
  return `${cab}.${corpo}.${paraBase64Url(sig)}`
}

const claimsBoas = (extra: Record<string, unknown> = {}) => ({
  iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: CLIENTE, tid: TENANT, exp: seg + 3600, nbf: seg - 10, nonce: 'N', preferred_username: 'Ana@CTCtech.com.br', ...extra,
})

/** Microsoft de mentira: chaves públicas e troca de código. */
function microsoft(idTokenDevolvido: () => Promise<string>, vistos: { corpoToken?: URLSearchParams } = {}) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/discovery/v2.0/keys')) return Response.json({ keys: [jwk] })
    if (u.endsWith('/oauth2/v2.0/token')) {
      vistos.corpoToken = init?.body as URLSearchParams
      return Response.json({ id_token: await idTokenDevolvido() })
    }
    return new Response('?', { status: 404 })
  }) as typeof fetch
}

async function comecar() {
  const { url, cookie } = await iniciarLogin(cfg, '/oportunidades?x=1', SEGREDO, agora)
  const u = new URL(url)
  return { u, cookie, state: u.searchParams.get('state') as string, nonce: u.searchParams.get('nonce') as string }
}

describe('iniciarLogin', () => {
  it('monta o pedido com PKCE, state e nonce, sem segredo na URL', async () => {
    const { u } = await comecar()
    expect(u.origin + u.pathname).toBe(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/authorize`)
    expect(u.searchParams.get('client_id')).toBe(CLIENTE)
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('code_challenge')).toBeTruthy()
    expect(u.searchParams.get('redirect_uri')).toBe(cfg.redirectUri)
    expect(u.toString()).not.toContain(cfg.clientSecret + '&')
  })
})

describe('concluirLogin', () => {
  it('aceita um login válido, normaliza o e-mail e devolve o destino', async () => {
    const { cookie, state, nonce } = await comecar()
    const vistos: { corpoToken?: URLSearchParams } = {}
    const r = await concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), cookie, SEGREDO, microsoft(() => idToken(claimsBoas({ nonce })), vistos), agora)
    expect(r).toEqual({ email: 'ana@ctctech.com.br', destino: '/oportunidades?x=1' })
    expect(vistos.corpoToken?.get('code_verifier')).toBeTruthy()
    expect(vistos.corpoToken?.get('grant_type')).toBe('authorization_code')
  })

  it('recusa state diferente, cookie ausente ou expirado e erro da Microsoft', async () => {
    const { cookie, state, nonce } = await comecar()
    const ms = microsoft(() => idToken(claimsBoas({ nonce })))
    await expect(concluirLogin(cfg, new URLSearchParams({ state: 'outro', code: 'C' }), cookie, SEGREDO, ms, agora)).rejects.toBeInstanceOf(ErroLogin)
    await expect(concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), null, SEGREDO, ms, agora)).rejects.toBeInstanceOf(ErroLogin)
    await expect(concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), cookie, SEGREDO, ms, agora + 11 * 60_000)).rejects.toBeInstanceOf(ErroLogin)
    await expect(concluirLogin(cfg, new URLSearchParams({ state, error: 'access_denied' }), cookie, SEGREDO, ms, agora)).rejects.toBeInstanceOf(ErroLogin)
    await expect(concluirLogin(cfg, new URLSearchParams({ state }), cookie, SEGREDO, ms, agora)).rejects.toBeInstanceOf(ErroLogin)
  })

  it.each([
    ['nonce errado', { nonce: 'X' }],
    ['público errado', { aud: 'outro-app' }],
    ['emissor errado', { iss: 'https://login.microsoftonline.com/outro/v2.0' }],
    ['tenant errado', { tid: 'outro' }],
    ['token expirado', { exp: seg - 1 }],
    ['domínio não autorizado', { preferred_username: 'x@gmail.com' }],
    ['convidado externo', { preferred_username: 'ana_ctctech.com.br#EXT#@outro.onmicrosoft.com' }],
    ['sem e-mail', { preferred_username: undefined }],
  ])('recusa %s', async (_nome, extra) => {
    const { cookie, state, nonce } = await comecar()
    await expect(concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), cookie, SEGREDO, microsoft(() => idToken(claimsBoas({ nonce, ...extra }))), agora)).rejects.toBeInstanceOf(ErroLogin)
  })

  it('recusa assinatura de outra chave e algoritmo diferente de RS256', async () => {
    const { cookie, state, nonce } = await comecar()
    const outro = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const cab = b64({ alg: 'RS256', kid: 'k1' })
    const corpo = b64(claimsBoas({ nonce }))
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', outro.privateKey, enc.encode(`${cab}.${corpo}`)))
    await expect(concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), cookie, SEGREDO, microsoft(async () => `${cab}.${corpo}.${paraBase64Url(sig)}`), agora)).rejects.toBeInstanceOf(ErroLogin)
    const none = `${b64({ alg: 'none', kid: 'k1' })}.${corpo}.`
    await expect(concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), cookie, SEGREDO, microsoft(async () => none), agora)).rejects.toBeInstanceOf(ErroLogin)
  })

  it('recusa cookie de login assinado com outro segredo', async () => {
    const { state, nonce } = await comecar()
    const falso = await assinar({ s: state, n: nonce, v: 'v', d: '/', exp: seg + 600 }, 'um-outro-segredo-qualquer-com-mais-de-32-chars')
    await expect(concluirLogin(cfg, new URLSearchParams({ state, code: 'C' }), falso, SEGREDO, microsoft(() => idToken(claimsBoas({ nonce }))), agora)).rejects.toBeInstanceOf(ErroLogin)
  })
})

describe('destinoSeguro e emailPermitido', () => {
  it('só aceita caminhos do próprio site', () => {
    expect(destinoSeguro('/a/b?c=1')).toBe('/a/b?c=1')
    for (const ruim of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '', null, undefined, '/a\r\nSet-Cookie: x=1']) expect(destinoSeguro(ruim)).toBe('/')
  })

  it('usa e-mail, depois preferred_username, depois upn', () => {
    expect(emailPermitido({ email: 'A@ctctech.com.br' }, ['ctctech.com.br'])).toBe('a@ctctech.com.br')
    expect(emailPermitido({ upn: 'b@ctctech.com.br' }, ['ctctech.com.br'])).toBe('b@ctctech.com.br')
    expect(() => emailPermitido({ email: 'a@ctctech.com.br' }, [])).toThrow(ErroLogin) // lista vazia: ninguém entra
  })

  it('base64url faz ida e volta', () => {
    const bytes = new Uint8Array([0, 250, 251, 252, 253, 254, 255])
    expect([...deBase64Url(paraBase64Url(bytes))]).toEqual([...bytes])
  })
})
