import { describe, expect, it, vi } from 'vitest'
import { criarRoteador, segmentosDe } from './roteador'

const resp = (corpo: string, status = 200) => new Response(corpo, { status })
const req = (metodo = 'GET') => new Request('http://x.test/api', { method: metodo })
const semEspera = () => {}

describe('segmentosDe (convenção de pastas do Cloudflare Pages)', () => {
  it('arquivo, index, parâmetro e resto', () => {
    expect(segmentosDe('me.ts')).toEqual([{ tipo: 'literal', nome: 'me' }])
    expect(segmentosDe('oportunidades/index.ts')).toEqual([{ tipo: 'literal', nome: 'oportunidades' }])
    expect(segmentosDe('oportunidades/[id]/arquivar.ts').map((s) => s.tipo)).toEqual(['literal', 'param', 'literal'])
    expect(segmentosDe('[[path]].ts')).toEqual([{ tipo: 'resto', nome: 'path' }])
  })
})

describe('roteador', () => {
  const rotas = [
    { arquivo: '[[path]].ts', modulo: { onRequest: ({ params }: { params: Record<string, unknown> }) => resp(`resto:${JSON.stringify(params.path)}`) } },
    { arquivo: 'me.ts', modulo: { onRequest: () => resp('me') } },
    { arquivo: 'oportunidades/index.ts', modulo: { onRequest: () => resp('lista') } },
    { arquivo: 'oportunidades/[id].ts', modulo: { onRequest: ({ params }: { params: Record<string, unknown> }) => resp(`uma:${params.id}`) } },
    { arquivo: 'oportunidades/[id]/arquivar.ts', modulo: { onRequestPost: ({ params }: { params: Record<string, unknown> }) => resp(`arquivar:${params.id}`) } },
    { arquivo: '_lib/oculto.ts', modulo: { onRequest: () => resp('nunca') } },
  ]
  const rotear = criarRoteador(rotas, null)
  const chamar = async (caminho: string, metodo = 'GET') => {
    const r = await rotear(caminho, req(metodo), {}, semEspera)
    return { status: r.status, corpo: await r.text() }
  }

  it('a rota específica ganha do "resto", e o "resto" pega o que sobra (inclusive vazio)', async () => {
    expect(await chamar('me')).toEqual({ status: 200, corpo: 'me' })
    expect(await chamar('oportunidades')).toEqual({ status: 200, corpo: 'lista' })
    expect(await chamar('oportunidades/12')).toEqual({ status: 200, corpo: 'uma:12' })
    expect(await chamar('rows')).toEqual({ status: 200, corpo: 'resto:["rows"]' })
    expect(await chamar('')).toEqual({ status: 200, corpo: 'resto:[]' })
  })

  it('método específico (onRequestPost) e 405 para os outros', async () => {
    expect(await chamar('oportunidades/7/arquivar', 'POST')).toEqual({ status: 200, corpo: 'arquivar:7' })
    expect((await chamar('oportunidades/7/arquivar', 'GET')).status).toBe(405)
  })

  it('arquivos que começam com _ não viram rota', async () => {
    expect((await chamar('_lib/oculto')).corpo).toBe('resto:["_lib","oculto"]')
  })

  it('sem rota e sem "resto" -> 404 em JSON', async () => {
    const so = criarRoteador([{ arquivo: 'me.ts', modulo: { onRequest: () => resp('me') } }], null)
    const r = await so('nada', req(), {}, semEspera)
    expect(r.status).toBe(404)
    expect(r.headers.get('content-type')).toContain('application/json')
  })

  it('o middleware envolve a rota: decide se chama o `next`', async () => {
    const mw = { onRequest: vi.fn(async ({ next }: { next: () => Promise<Response> }) => { const r = await next(); return resp(`mw(${await r.text()})`) }) }
    const com = criarRoteador(rotas, mw)
    const r = await com('me', req(), {}, semEspera)
    expect(await r.text()).toBe('mw(me)')
    expect(mw.onRequest).toHaveBeenCalledTimes(1)
  })
})
