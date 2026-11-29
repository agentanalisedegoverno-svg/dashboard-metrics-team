/**
 * Trava do ambiente de HOMOLOGAÇÃO (docs/HOMOLOGACAO.md). A homologação é o deploy de "preview" do Cloudflare Pages
 * (`AMBIENTE = "homologacao"` em `[env.preview.vars]` do wrangler.toml) e NUNCA pode tocar o banco nem os acionadores de produção.
 *
 * Camada extra de segurança, além do próprio `wrangler.toml` (que sobrescreve o Hyperdrive no preview): se alguém colar por engano a
 * URL do banco de produção nos segredos do ambiente Preview, ou se o binding do Hyperdrive de produção vazar para o preview, a API
 * responde 503 em vez de ler ou gravar dados reais. As mensagens nunca citam URL, usuário ou senha.
 */
export const BANCO_HOMOLOGACAO = 'radar_hml'

export type EnvAmbiente = {
  AMBIENTE?: string
  DATABASE_URL?: string
  DATABASE_URL_APP?: string
  DATABASE_URL_WRITER?: string
  HYPERDRIVE?: unknown
  GITHUB_DISPATCH_TOKEN?: string
}

export const ehHomologacao = (env: Pick<EnvAmbiente, 'AMBIENTE'>) => env.AMBIENTE === 'homologacao'

/** Nome do banco numa string de conexão (`postgres://u:s@host:5432/nome?x=y`), ou null se não der para ler. */
export function nomeDoBanco(url: string): string | null {
  try {
    const nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''))
    return nome === '' ? null : nome
  } catch {
    return null
  }
}

/** Texto do problema (sem dados sensíveis) quando a homologação está mal configurada; null se está tudo certo ou se não é homologação. */
export function problemaDeAmbiente(env: EnvAmbiente): string | null {
  if (!ehHomologacao(env)) return null
  if (env.HYPERDRIVE) return 'Homologação não pode ter o binding HYPERDRIVE (é o da produção). Remova-o do bloco [env.preview] do wrangler.toml.'
  if (env.GITHUB_DISPATCH_TOKEN) return 'Homologação não pode ter GITHUB_DISPATCH_TOKEN (acionaria os workflows de produção). Remova o segredo do ambiente Preview.'
  for (const variavel of ['DATABASE_URL', 'DATABASE_URL_APP', 'DATABASE_URL_WRITER'] as const) {
    const url = env[variavel]
    if (!url) continue
    if (nomeDoBanco(url) !== BANCO_HOMOLOGACAO) return `${variavel} da homologação precisa apontar para o banco ${BANCO_HOMOLOGACAO}. Corrija o segredo do ambiente Preview.`
  }
  return null
}
