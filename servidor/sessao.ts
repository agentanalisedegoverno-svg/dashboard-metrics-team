/**
 * Sessão e cookies assinados do servidor próprio (HMAC-SHA256, WebCrypto). Sem dependências.
 *
 * O navegador só guarda um cookie opaco e assinado; quem confere é o servidor. Nada de token da Microsoft chega ao JavaScript da página.
 * `exp` é sempre em segundos (época Unix), como no JWT.
 */
const enc = new TextEncoder()
const dec = new TextDecoder()

/** Segredo mais curto que isto é recusado: assinatura fraca vale tanto quanto nenhuma. */
export const SEGREDO_MINIMO = 32

export const paraBase64Url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const deBase64Url = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

const chave = (segredo: string) => crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

/** `trocar`: login local com senha temporária; só pode usar a tela de troca de senha até definir a própria. */
export type Sessao = { email: string; exp: number; trocar?: boolean }

/** Assina um objeto com `exp` (segundos). Formato: base64url(json).base64url(hmac). */
export async function assinar<T extends { exp: number }>(dados: T, segredo: string): Promise<string> {
  if (segredo.length < SEGREDO_MINIMO) throw new Error(`O segredo de sessão precisa ter pelo menos ${SEGREDO_MINIMO} caracteres.`)
  const corpo = paraBase64Url(enc.encode(JSON.stringify(dados)))
  const assinatura = new Uint8Array(await crypto.subtle.sign('HMAC', await chave(segredo), enc.encode(corpo)))
  return `${corpo}.${paraBase64Url(assinatura)}`
}

/** Devolve os dados se a assinatura bate e não expirou; senão `null` (nunca lança). A comparação é feita pelo WebCrypto, em tempo constante. */
export async function verificar<T extends { exp: number }>(token: string | null | undefined, segredo: string, agora = Date.now()): Promise<T | null> {
  if (!token || segredo.length < SEGREDO_MINIMO) return null
  const partes = token.split('.')
  if (partes.length !== 2) return null
  try {
    const ok = await crypto.subtle.verify('HMAC', await chave(segredo), deBase64Url(partes[1]), enc.encode(partes[0]))
    if (!ok) return null
    const dados = JSON.parse(dec.decode(deBase64Url(partes[0]))) as T
    if (typeof dados.exp !== 'number' || dados.exp * 1000 <= agora) return null
    return dados
  } catch {
    return null
  }
}

/** Valor de um cookie no cabeçalho `Cookie`, ou null. */
export function lerCookie(cabecalho: string | null | undefined, nome: string): string | null {
  if (!cabecalho) return null
  for (const par of cabecalho.split(';')) {
    const i = par.indexOf('=')
    if (i > 0 && par.slice(0, i).trim() === nome) return par.slice(i + 1).trim()
  }
  return null
}

/** `Set-Cookie` seguro: HttpOnly, Secure e SameSite=Lax. `maxAge` 0 apaga o cookie. `seguro: false` só no login local em HTTP puro (intranet). */
export function montarCookie(nome: string, valor: string, { maxAge, caminho = '/', seguro = true }: { maxAge: number; caminho?: string; seguro?: boolean }): string {
  return `${nome}=${valor}; Path=${caminho}; Max-Age=${maxAge}; HttpOnly;${seguro ? ' Secure;' : ''} SameSite=Lax`
}
