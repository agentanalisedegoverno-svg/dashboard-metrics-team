/**
 * Identidade da HOMOLOG: o link é ABERTO (sem Cloudflare Access), então toda requisição vale como o mesmo usuário de teste
 * (administrador e pré-vendas, criado pela carga em semente.ts). Substitui `functions/_lib/access.ts` SÓ no pacote da homolog
 * (plugin de construir.mjs); a produção continua validando o JWT do Access.
 */
import { EMAIL_HOMOLOG } from './semente.ts'

export type AccessIdentity = { email: string | null }

export async function verifyAccessIdentity(): Promise<AccessIdentity | null> {
  return { email: EMAIL_HOMOLOG }
}

export async function verifyAccessJwt(): Promise<boolean> {
  return true
}
