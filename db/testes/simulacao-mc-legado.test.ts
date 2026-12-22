import { beforeAll, describe, expect, it } from 'vitest'
import { aplicarMigracao, criar, criarBanco, opp, type Db } from './banco'

const MIGRACAO = '033_simulacao_mc_legado.sql'
let db: Db
const ids: Record<string, number> = {}

const sim = async (id: number) => (await db.query<{ s: string | null }>('select simulacao_mc_arrematante as s from oportunidades where id = $1', [id])).rows[0].s

beforeAll(async () => {
  db = await criarBanco()
  const novo = async (chave: string, extra: Record<string, unknown>) => { ids[chave] = Number((await criar(db, opp({ processo: chave, ...extra }))).id) }
  await novo('completo', { valor_vencedor: 1000, impostos: 0.1, custo_total_ctc: 720 }) // líquido 900, margem 20%
  await novo('negativa', { valor_vencedor: 1000, impostos: 0.1, custo_total_ctc: 990 }) // -10%
  await novo('semImpostos', { valor_vencedor: 1000, custo_total_ctc: 720 })
  await novo('semCusto', { valor_vencedor: 1000, impostos: 0.1 })
  await novo('semVencedor', { impostos: 0.1, custo_total_ctc: 720 })
  await novo('foraDaFaixa', { valor_vencedor: 100, impostos: 0, custo_total_ctc: 500 }) // -400%
  await novo('imposto100', { valor_vencedor: 1000, impostos: 1, custo_total_ctc: 10 }) // líquido zero: não pode dividir
  await novo('jaPreenchido', { valor_vencedor: 1000, impostos: 0.1, custo_total_ctc: 720, simulacao_mc_arrematante: 0.5 })
  await aplicarMigracao(db, MIGRACAO)
})

describe('migração 033: simulação da MC × arrematante no legado', () => {
  it('calcula onde há valor vencedor, impostos e custo total', async () => {
    expect(Number(await sim(ids.completo))).toBeCloseTo(0.2, 4)
    expect(Number(await sim(ids.negativa))).toBeCloseTo(-0.1, 4)
  })
  it('não inventa: sem dado, líquido zero ou fora da faixa, o campo continua vazio', async () => {
    for (const k of ['semImpostos', 'semCusto', 'semVencedor', 'foraDaFaixa', 'imposto100']) expect(await sim(ids[k]), k).toBeNull()
  })
  it('nunca sobrescreve valor já preenchido', async () => {
    expect(Number(await sim(ids.jaPreenchido))).toBeCloseTo(0.5, 4)
  })
  it('é idempotente e registra o histórico como migracao-033', async () => {
    const antes = (await db.query('select count(*)::int as n from oportunidades_historico')).rows[0] as { n: number }
    await aplicarMigracao(db, MIGRACAO)
    const depois = (await db.query('select count(*)::int as n from oportunidades_historico')).rows[0] as { n: number }
    expect(depois.n).toBe(antes.n)
    const h = await db.query<{ por: string }>(`select por from oportunidades_historico where oportunidade_id = $1 and acao = 'editou' order by em desc limit 1`, [ids.completo])
    expect(h.rows[0]?.por).toBe('migracao-033')
  })
})
