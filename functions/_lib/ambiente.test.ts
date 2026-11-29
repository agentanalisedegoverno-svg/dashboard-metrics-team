import { describe, expect, it } from 'vitest'
import { BANCO_HOMOLOGACAO, ehHomologacao, nomeDoBanco, problemaDeAmbiente } from './ambiente'

const HML = 'postgresql://radar_app:senha@radar-prevendas-pg.postgres.database.azure.com:5432/radar_hml?sslmode=require'
const PROD = 'postgresql://radar_app:senha@radar-prevendas-pg.postgres.database.azure.com:5432/radar?sslmode=require'

describe('trava do ambiente de homologação', () => {
  it('produção (AMBIENTE ausente) nunca é bloqueada, qualquer que seja a configuração', () => {
    expect(problemaDeAmbiente({})).toBeNull()
    expect(problemaDeAmbiente({ DATABASE_URL: PROD, HYPERDRIVE: { connectionString: 'x' }, GITHUB_DISPATCH_TOKEN: 't' })).toBeNull()
    expect(ehHomologacao({})).toBe(false)
    expect(ehHomologacao({ AMBIENTE: 'producao' })).toBe(false)
    expect(ehHomologacao({ AMBIENTE: 'Homologacao' })).toBe(false) // valor exato
  })

  it('homologação com os dois bancos em radar_hml e sem Hyperdrive nem token do GitHub: liberada', () => {
    expect(problemaDeAmbiente({ AMBIENTE: 'homologacao', DATABASE_URL: HML, DATABASE_URL_APP: HML })).toBeNull()
    expect(problemaDeAmbiente({ AMBIENTE: 'homologacao' })).toBeNull() // sem bancos: o painel responde 503 por conta própria
  })

  it('homologação apontando para o banco de produção (qualquer das três URLs) é recusada', () => {
    for (const v of ['DATABASE_URL', 'DATABASE_URL_APP', 'DATABASE_URL_WRITER'] as const) {
      const p = problemaDeAmbiente({ AMBIENTE: 'homologacao', DATABASE_URL: HML, DATABASE_URL_APP: HML, [v]: PROD })
      expect(p, v).toContain(v)
      expect(p, v).toContain(BANCO_HOMOLOGACAO)
    }
  })

  it('banco com nome parecido, URL ilegível ou sem banco também é recusado', () => {
    for (const url of [HML.replace('radar_hml', 'radar_hml2'), HML.replace('radar_hml', 'RADAR_HML'), HML.replace('/radar_hml', '/'), 'isto não é uma url']) {
      expect(problemaDeAmbiente({ AMBIENTE: 'homologacao', DATABASE_URL: url }), url).not.toBeNull()
    }
  })

  it('o Hyperdrive de produção no preview e o token que aciona os workflows de produção são recusados', () => {
    expect(problemaDeAmbiente({ AMBIENTE: 'homologacao', HYPERDRIVE: { connectionString: 'postgres://x@abc.hyperdrive.local/radar' } })).toMatch(/HYPERDRIVE/)
    expect(problemaDeAmbiente({ AMBIENTE: 'homologacao', GITHUB_DISPATCH_TOKEN: 'ghp_x' })).toMatch(/GITHUB_DISPATCH_TOKEN/)
  })

  it('a mensagem de erro nunca traz URL, usuário, senha nem host', () => {
    const msgs = [
      problemaDeAmbiente({ AMBIENTE: 'homologacao', DATABASE_URL: PROD }),
      problemaDeAmbiente({ AMBIENTE: 'homologacao', HYPERDRIVE: { connectionString: PROD } }),
      problemaDeAmbiente({ AMBIENTE: 'homologacao', GITHUB_DISPATCH_TOKEN: 'ghp_segredo' }),
    ].join('\n')
    expect(msgs).not.toMatch(/senha|radar_app|azure|ghp_segredo|postgres(ql)?:\/\//i)
  })

  it('nomeDoBanco lê o nome decodificado e ignora a query string', () => {
    expect(nomeDoBanco(HML)).toBe('radar_hml')
    expect(nomeDoBanco('postgres://u:p@h/a%20b?sslmode=require')).toBe('a b')
    expect(nomeDoBanco('postgres://u:p@h')).toBeNull()
  })
})
