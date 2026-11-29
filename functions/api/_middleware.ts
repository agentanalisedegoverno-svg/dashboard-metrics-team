import { problemaDeAmbiente, type EnvAmbiente } from '../_lib/ambiente.ts'
import { comDiagnostico } from '../_lib/diagnostico.ts'

/**
 * Middleware de TODAS as rotas /api/*: marca a origem da resposta (x-radar-origem), o código da requisição (x-radar-req) e o tempo
 * (server-timing), e registra 5xx/429/lentidão no log. Fica em functions/api/ (e não na raiz) para não acionar funções nos arquivos
 * estáticos do site. Detalhes e como ler: docs/DIAGNOSTICO.md.
 *
 * Na HOMOLOGAÇÃO (AMBIENTE = "homologacao") recusa tudo com 503 se a configuração apontar para outro banco que não o radar_hml
 * (ver functions/_lib/ambiente.ts): a homologação nunca pode ler nem gravar dados de produção.
 */
export const onRequest = ({ request, next, env }: { request: Request; next: () => Promise<Response>; env?: EnvAmbiente }): Promise<Response> => {
  const problema = problemaDeAmbiente(env ?? {})
  if (problema) {
    return comDiagnostico(request, async () => new Response(JSON.stringify({ error: problema }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } }))
  }
  return comDiagnostico(request, next)
}
