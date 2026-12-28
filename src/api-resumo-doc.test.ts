/**
 * A Action do ChatGPT só com o resumo executivo (docs/api-resumo-executivo.openapi.json) é escrita à mão. Este teste impede
 * que ela passe a expor mais do que o resumo ou que se afaste da API real (docs/api-leitura.openapi.json, gerada).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type Spec = { servers: { url: string }[]; paths: Record<string, Record<string, { operationId: string; description: string; parameters?: { name: string; in: string; schema: unknown }[] }>> }
const lerSpec = (arq: string) => JSON.parse(readFileSync(arq, 'utf8')) as Spec
const resumo = lerSpec('docs/api-resumo-executivo.openapi.json')
const leitura = lerSpec('docs/api-leitura.openapi.json')

describe('Action do ChatGPT: só o resumo executivo', () => {
  it('expõe um único caminho, só GET', () => {
    expect(Object.keys(resumo.paths)).toEqual(['/resumo-executivo'])
    expect(Object.keys(resumo.paths['/resumo-executivo'])).toEqual(['get'])
  })

  it('usa o mesmo servidor, a mesma operação e os mesmos parâmetros da API de leitura', () => {
    const real = leitura.paths['/resumo-executivo'].get
    const esta = resumo.paths['/resumo-executivo'].get
    // A API de leitura lista a rede interna (relativo) e o Worker público; a Action só pode usar o público, em HTTPS.
    expect(leitura.servers.map((s) => s.url)).toContain(resumo.servers[0].url)
    expect(esta.operationId).toBe(real.operationId)
    const resumirParametros = (p?: { name: string; in: string; schema: unknown }[]) => (p ?? []).map(({ name, in: onde, schema }) => ({ name, onde, schema }))
    expect(resumirParametros(esta.parameters)).toEqual(resumirParametros(real.parameters))
  })

  it('usa HTTPS (a OpenAI só alcança endereço público) e respeita o limite de descrição do ChatGPT', () => {
    expect(resumo.servers[0].url.startsWith('https://')).toBe(true)
    expect(resumo.paths['/resumo-executivo'].get.description.length).toBeLessThanOrEqual(300)
  })
})