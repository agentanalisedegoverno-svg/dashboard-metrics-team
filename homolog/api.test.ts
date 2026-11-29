/**
 * A API REAL (functions/api) rodando sobre o banco em memória da homolog e sem login: o mesmo caminho do servidor do Render, sem a
 * camada HTTP. `vi.mock` faz aqui o que o plugin de homolog/construir.mjs faz no pacote (troca banco.ts e access.ts).
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('../functions/_lib/banco', () => import('./banco'))
vi.mock('../functions/_lib/access', () => import('./acesso'))

import * as arquivar from '../functions/api/oportunidades/[id]/arquivar'
import * as porId from '../functions/api/oportunidades/[id]'
import * as lista from '../functions/api/oportunidades/index'
import * as painel from '../functions/api/[[path]]'
import * as middleware from '../functions/api/_middleware'
import * as me from '../functions/api/me'
import { iniciarBanco } from './banco'
import { criarRoteador } from './roteador'
import { ENV_HOMOLOG } from './servidor'
import { ATIVAS_SEMENTE } from './semente'

const rotear = criarRoteador(
  [
    { arquivo: 'me.ts', modulo: me },
    { arquivo: 'oportunidades/index.ts', modulo: lista },
    { arquivo: 'oportunidades/[id].ts', modulo: porId },
    { arquivo: 'oportunidades/[id]/arquivar.ts', modulo: arquivar },
    { arquivo: '[[path]].ts', modulo: painel },
  ],
  middleware,
)

const chamar = (caminho: string, metodo = 'GET', corpo?: unknown, csrf = true) =>
  rotear(
    caminho,
    new Request(`http://homolog.test/api/${caminho}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(csrf ? { 'x-radar-csrf': '1' } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
    ENV_HOMOLOG,
    () => {},
  )

const total = async () => ((await (await chamar('oportunidades')).json()) as { rows: unknown[] }).rows.length
const nova = { status: 'Go', orgao: 'Teste simulado', descritivo: 'Cenário simulado', torre: 'ITS', data_pregao_dt: '2026-12-20', site: 'PNCP', uf: 'DF', processo: 'SIM 1/2026' }

describe('API real na homolog (banco em memória, sem login)', () => {
  it('todo mundo entra como o usuário de teste, administrador', async () => {
    await iniciarBanco()
    const res = await chamar('me')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ email: 'homolog@exemplo.com.br', admin: true, preVendas: true })
  }, 90_000) // a 1ª chamada cria o banco em memória (todas as migrações); com a suíte inteira em paralelo isso demora

  it('lista as 10 oportunidades de exemplo e o painel lê os mesmos dados', async () => {
    expect(await total()).toBe(ATIVAS_SEMENTE)
    const res = await chamar('rows')
    expect(res.status).toBe(200)
    expect(((await res.json()) as { rows: unknown[] }).rows.length).toBeGreaterThan(0)
  })

  it('simula cenários: cadastra, arquiva e depois restaura os exemplos', async () => {
    const criada = await chamar('oportunidades', 'POST', nova)
    expect(criada.status).toBe(201)
    const { id } = (await criada.json()) as { id: number }
    expect(await total()).toBe(ATIVAS_SEMENTE + 1)

    expect((await chamar(`oportunidades/${id}/arquivar`, 'POST')).status).toBe(200)
    expect(await total()).toBe(ATIVAS_SEMENTE)

    await iniciarBanco() // o que o botão "Restaurar os 10 exemplos" faz
    expect(await total()).toBe(ATIVAS_SEMENTE)
  }, 90_000)

  it('a validação da produção vale aqui (campo obrigatório) e a proteção de origem também', async () => {
    const invalida = await chamar('oportunidades', 'POST', { status: 'Go' })
    expect(invalida.status).toBe(422)
    expect((await chamar('oportunidades', 'POST', nova, false)).status).toBe(403)
  })
})
