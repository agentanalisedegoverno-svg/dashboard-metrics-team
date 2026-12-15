/**
 * Identidade do servidor próprio. Substitui `functions/_lib/access.ts` SÓ no pacote on-prem (plugin de servidor/construir.mjs); a produção
 * no Cloudflare continua validando o JWT do Cloudflare Access.
 *
 * O servidor (servidor/servidor.ts) lê o cookie de sessão, descarta qualquer `cf-access-jwt-assertion` enviado pelo cliente e coloca
 * ali o valor assinado da sessão. As rotas, que já chamam `verifyAccessIdentity(cabecalho, ...)`, passam a conferir a nossa assinatura.
 * O e-mail vem da conta Microsoft já validada no login (servidor/entra.ts).
 */
import { verificar, type Sessao } from './sessao.ts'

export type AccessIdentity = { email: string | null }

export async function verifyAccessIdentity(token: string | null): Promise<AccessIdentity | null> {
  const sessao = await verificar<Sessao>(token, process.env.SESSAO_SEGREDO ?? '')
  if (!sessao?.email) return null
  return { email: sessao.email.toLowerCase() }
}

export async function verifyAccessJwt(token: string | null): Promise<boolean> {
  return (await verifyAccessIdentity(token)) !== null
}
