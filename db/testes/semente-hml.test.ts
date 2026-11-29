/**
 * Dados fictícios da homologação (functions/_lib/sementeHml.ts), aplicados num Postgres de verdade (PGlite) pelas mesmas funções
 * do cadastro: se a validação da produção recusar algum registro, este teste quebra antes de a esteira tentar a carga.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { Oportunidade } from '../../src/domain/oportunidade.ts'
import { avaliar } from '../../src/features/licitacoes/noc.ts'
import { diasUteisAte } from '../../src/features/licitacoes/prazo.ts'
import { aplicarSemente, EMAIL_SEMENTE, emDiasUteis, montarSemente, type Consulta } from '../../functions/_lib/sementeHml.ts'
import { criarBanco, type Db } from './banco.ts'

let db: Db
beforeEach(async () => {
  db = await criarBanco()
}, 120_000)

const consulta = (d: Db): Consulta => async (texto, parametros) => (await d.query(texto, parametros as unknown[])).rows as Record<string, unknown>[]
const HOJE = new Date(2026, 10, 28, 10, 0) // sábado, 28/11/2026

describe('datas da semente', () => {
  it('emDiasUteis bate com a contagem de dias úteis do painel em qualquer dia da semana', () => {
    for (const dia of [new Date(2026, 10, 23), new Date(2026, 10, 25), new Date(2026, 10, 27), new Date(2026, 10, 28), new Date(2026, 10, 29), new Date(2026, 11, 18)]) {
      for (let n = 0; n <= 25; n++) expect(diasUteisAte(emDiasUteis(n, dia), dia), `${dia.toDateString()} +${n}`).toBe(n)
    }
  })
})

describe('semente de homologação', () => {
  it('cobre o que a homologação precisa mostrar: vermelho, amarelo, atrasado, contrato, encerradas, Radar-TIC e arquivadas', () => {
    const semente = montarSemente(HOJE)
    const linhas = semente.filter((s) => s.arquivadaHaDias === undefined).map((s, i) => avaliar({ id: i + 1, ...s.payload } as unknown as Oportunidade, HOJE))
    const niveis = linhas.filter(Boolean).map((a) => a!.nivel)
    expect(niveis.filter((n) => n === 'critico').length).toBeGreaterThanOrEqual(4) // hoje, amanhã, 2 e 3 dias úteis, atrasado
    expect(niveis.filter((n) => n === 'atencao').length).toBeGreaterThanOrEqual(3) // 4 e 5 dias úteis e o contrato suspenso
    const status = semente.map((s) => s.payload.status)
    for (const st of ['Go', 'Prospect', 'On going', 'Suspended', 'Win', 'Lost', 'No Go', 'Canceled', 'Radar-TIC']) expect(status, st).toContain(st)
    const arquivadas = semente.filter((s) => s.arquivadaHaDias !== undefined).map((s) => s.arquivadaHaDias as number)
    expect(arquivadas.filter((d) => d >= 10).length).toBeGreaterThanOrEqual(2) // o expurgo apagaria
    expect(arquivadas.filter((d) => d < 10).length).toBeGreaterThanOrEqual(1) // ainda dá para restaurar
  })

  it('todos os registros passam pela validação do cadastro (criar_oportunidade) e os arquivados ficam arquivados', async () => {
    const r = await aplicarSemente(consulta(db), HOJE)
    const total = montarSemente(HOJE).length
    expect(r).toEqual({ removidas: 0, criadas: total, arquivadas: 3 })
    const [{ n, arq }] = (await db.query<{ n: number; arq: number }>('select count(*)::int as n, count(arquivado_em)::int as arq from oportunidades where criado_por = $1', [EMAIL_SEMENTE])).rows
    expect(n).toBe(total)
    expect(arq).toBe(3)
    const velhas = (await db.query<{ n: number }>(`select count(*)::int as n from oportunidades where arquivado_em <= now() - interval '10 days'`)).rows[0].n
    expect(velhas).toBe(2)
  })

  it('renovar apaga só o que a semente criou (com os rastros) e recria; o que outra pessoa cadastrou fica', async () => {
    await aplicarSemente(consulta(db), HOJE)
    const [{ id: alheia }] = (await db.query<{ id: number }>(`select (criar_oportunidade($1::jsonb, 'admin@ctctech.com.br')->>'id')::int as id`, [JSON.stringify({ status: 'Go', orgao: 'Cadastro manual', descritivo: 'x', torre: 'ITS', data_pregao_dt: '2026-12-20' })])).rows
    const r = await aplicarSemente(consulta(db), new Date(2026, 11, 5))
    expect(r.removidas).toBe(montarSemente(HOJE).length)
    expect(r.criadas).toBe(montarSemente(HOJE).length)
    expect((await db.query<{ n: number }>('select count(*)::int as n from oportunidades where id = $1', [alheia])).rows[0].n).toBe(1)
    expect((await db.query<{ n: number }>('select count(*)::int as n from oportunidades where criado_por = $1', [EMAIL_SEMENTE])).rows[0].n).toBe(montarSemente(HOJE).length)
    const orfas = await db.query(`select 1 from oportunidades_historico h where not exists (select 1 from oportunidades o where o.id = h.oportunidade_id)`)
    expect(orfas.rows).toHaveLength(0) // nenhum histórico sobrou sem a oportunidade
  })

  it('a semente é só para homologação: nada nela parece dado real (órgãos e descrições fictícios, marcados HML)', () => {
    for (const s of montarSemente(HOJE)) {
      expect(String(s.payload.orgao)).toMatch(/\(HML\)$/)
      expect(String(s.payload.descritivo)).toMatch(/fictício/i)
    }
  })
})
