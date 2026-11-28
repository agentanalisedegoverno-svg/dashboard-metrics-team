/** Esqueleto comum das rotas de cadastro: identidade, CSRF nas escritas e conexão com o papel `radar_app`. */
import { bancoApp, csrfOk, identificar, lerJson, send, type Env } from './http.ts'
import type { Sql } from './cadastro.ts'
import { dispararEnvioEmails } from './dispararEmails.ts'
import { dispararPlanner } from './dispararPlanner.ts'
import { segundoPlano } from './segundoPlano.ts'

type Ctx = { request: Request; env: Env; params: Record<string, string | string[] | undefined>; waitUntil?: (p: Promise<unknown>) => void }
type Args = { sql: Sql; email: string; request: Request; env: Env; params: Ctx['params']; corpo: () => Promise<unknown> }
type Handler = (a: Args) => Promise<Response>

export const rota =
  (metodos: Record<string, Handler>, opcoes: { semBanco?: boolean; aoCriar?: 'enviarEmails'; aoSalvar?: 'integracoes' } = {}) =>
  async (ctx: Ctx): Promise<Response> => {
    const { request, env, params } = ctx
    const waitUntil = segundoPlano(ctx) // não extrair `waitUntil` do ctx: perde o `this`
    const handler = metodos[request.method]
    if (!handler) return send(405, { error: 'Método não permitido.' })
    const id = await identificar(request, env)
    if (id instanceof Response) return id
    if (request.method !== 'GET' && !csrfOk(request)) return send(403, { error: 'Requisição rejeitada (origem não confiável).' })
    const sql = (opcoes.semBanco ? ((() => Promise.reject(new Error('rota sem banco'))) as unknown as Sql) : (bancoApp(env) as Sql | null))
    if (!sql) return send(503, { error: 'Banco de dados do cadastro não configurado.' })
    try {
      const resposta = await handler({ sql, email: id.email, request, env, params, corpo: () => lerJson(request) })
      // Cadastro feito (201) ou salvamento (200): acorda o envio de e-mails e o ciclo do Planner na hora, em segundo plano
      // (não atrasa nem derruba a resposta).
      const criou = opcoes.aoCriar === 'enviarEmails' && request.method === 'POST' && resposta.status === 201
      const salvou = opcoes.aoSalvar === 'integracoes' && request.method === 'PUT' && resposta.status === 200
      if (criou || salvou) {
        const disparo = Promise.all([dispararEnvioEmails(env), dispararPlanner(env)])
        if (waitUntil) waitUntil(disparo)
        else void disparo
      }
      return resposta
    } catch (e) {
      console.error('Erro na rota:', e instanceof Error ? e.message : e)
      return send(502, { error: 'Não foi possível concluir a operação.' })
    }
  }

/** Se o corpo não for JSON, `lerJson` devolve uma Response: repassa-a em vez de validar. */
export const comCorpo = async (corpo: () => Promise<unknown>, usar: (j: unknown) => Promise<Response>) => {
  const j = await corpo()
  return j instanceof Response ? j : usar(j)
}
