import { describe, expect, it, vi } from 'vitest'
import { onRequest } from './_middleware'

const HML = 'postgresql://u:s@h:5432/radar_hml'
const PROD = 'postgresql://u:s@h:5432/radar'
const chamar = (env: Record<string, unknown>) => {
  const next = vi.fn(async () => new Response('ok', { status: 200 }))
  return { next, promessa: onRequest({ request: new Request('https://x.test/api/rows'), next, env }) }
}

describe('middleware das rotas /api: trava da homologação', () => {
  it('produção segue para a rota normalmente', async () => {
    const { next, promessa } = chamar({ DATABASE_URL: PROD })
    const res = await promessa
    expect(res.status).toBe(200)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('homologação configurada certo (radar_hml) segue para a rota', async () => {
    const { next, promessa } = chamar({ AMBIENTE: 'homologacao', DATABASE_URL: HML, DATABASE_URL_APP: HML })
    expect((await promessa).status).toBe(200)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('homologação apontando para o banco de produção: 503, a rota NÃO é chamada e a resposta continua marcada como do Radar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { next, promessa } = chamar({ AMBIENTE: 'homologacao', DATABASE_URL: PROD })
    const res = await promessa
    expect(res.status).toBe(503)
    expect(next).not.toHaveBeenCalled()
    expect(res.headers.get('x-radar-origem')).toBe('funcao')
    expect(res.headers.get('cache-control')).toContain('no-store')
    const corpo = await res.text()
    expect(corpo).toContain('radar_hml')
    expect(corpo).not.toMatch(/postgres|senha/i)
  })

  it('homologação com o Hyperdrive de produção no binding: 503', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { next, promessa } = chamar({ AMBIENTE: 'homologacao', DATABASE_URL: HML, HYPERDRIVE: { connectionString: 'postgres://x@abc.hyperdrive.local/radar' } })
    expect((await promessa).status).toBe(503)
    expect(next).not.toHaveBeenCalled()
  })
})
