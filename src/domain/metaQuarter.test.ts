import { describe, expect, it } from 'vitest'
import { acompanhar, itensDoTrimestre, lerReal, limitesDoTrimestre, metaQuarterInput, trimestreDe } from './metaQuarter'


describe('trimestre', () => {
  it('descobre o trimestre pela data', () => {
    expect(trimestreDe(new Date(2026, 0, 1))).toEqual({ ano: 2026, trimestre: 1 })
    expect(trimestreDe(new Date(2026, 5, 30))).toEqual({ ano: 2026, trimestre: 2 })
    expect(trimestreDe(new Date(2026, 9, 1))).toEqual({ ano: 2026, trimestre: 4 })
    expect(trimestreDe(new Date(2026, 11, 31))).toEqual({ ano: 2026, trimestre: 4 })
  })
  it('limites inclusivos (inclui ano bissexto e meses de 30 dias)', () => {
    expect(limitesDoTrimestre({ ano: 2026, trimestre: 1 })).toEqual({ de: '2026-01-01', ate: '2026-03-31' })
    expect(limitesDoTrimestre({ ano: 2026, trimestre: 2 })).toEqual({ de: '2026-04-01', ate: '2026-06-30' })
    expect(limitesDoTrimestre({ ano: 2026, trimestre: 4 })).toEqual({ de: '2026-10-01', ate: '2026-12-31' })
  })
})

describe('acompanhar', () => {
  const meta = { ano: 2026, trimestre: 4, valor_meta: 1000, qtd_meta: 4 }
  const linhas = [
    { status: 'Win', valor_ctc: 300, data_pregao_dt: '2026-10-01' },
    { status: 'Win', valor_ctc: 200, data_pregao_dt: '2026-12-31' },
    { status: 'Win', valor_ctc: 999, data_pregao_dt: '2026-09-30' }, // fora do trimestre
    { status: 'Win', valor_ctc: 999, data_pregao_dt: '2027-01-01' }, // fora
    { status: 'Lost', valor_ctc: 500, data_pregao_dt: '2026-11-10' }, // nao e Win
    { status: 'Win', valor_ctc: null, data_pregao_dt: '2026-11-15' }, // Win sem valor conta na quantidade
    { status: 'Win', valor_ctc: 50, data_pregao_dt: null }, // sem data
  ]
  it('soma so os Win do trimestre', () => {
    const a = acompanhar(meta, linhas, new Date(2026, 10, 16))
    expect(a.realizadoValor).toBe(500)
    expect(a.realizadoQtd).toBe(3)
    expect(a.pctValor).toBe(50)
    expect(a.pctQtd).toBe(75)
    expect(a.decorrido).toBeGreaterThan(0.5)
    expect(a.decorrido).toBeLessThan(0.7)
  })
  it('sem meta de quantidade ou de valor, o percentual e null; o ritmo fica entre 0 e 1', () => {
    expect(acompanhar({ ...meta, qtd_meta: null }, linhas, new Date(2026, 9, 1)).pctQtd).toBeNull()
    expect(acompanhar({ ...meta, valor_meta: 0 }, linhas, new Date(2026, 9, 1)).pctValor).toBeNull()
    expect(acompanhar(meta, [], new Date(2025, 0, 1)).decorrido).toBe(0)
    expect(acompanhar(meta, [], new Date(2027, 0, 1)).decorrido).toBe(1)
  })
})

describe('itensDoTrimestre', () => {
  it('lista so Win do trimestre, mais recentes primeiro, igual ao que acompanhar soma', () => {
    const linhas = [
      { id: 1, status: 'Win', valor_ctc: 100, data_pregao_dt: '2026-10-05' },
      { id: 2, status: 'Win', valor_ctc: 50, data_pregao_dt: '2026-12-20' },
      { id: 3, status: 'No Go', valor_ctc: 999, data_pregao_dt: '2026-11-01' },
      { id: 4, status: 'Win', valor_ctc: 7, data_pregao_dt: '2026-09-30' },
      { id: 5, status: 'Win', valor_ctc: 8, data_pregao_dt: null },
    ]
    const itens = itensDoTrimestre({ ano: 2026, trimestre: 4 }, linhas)
    expect(itens.map((o) => o.id)).toEqual([2, 1])
    const a = acompanhar({ ano: 2026, trimestre: 4, valor_meta: 1000, qtd_meta: null }, linhas, new Date('2026-12-21T12:00:00'))
    expect(a.realizadoQtd).toBe(itens.length)
    expect(a.realizadoValor).toBe(150)
  })
})

describe('metaQuarterInput', () => {
  it('aceita o minimo e aplica padroes', () => {
    expect(metaQuarterInput.parse({ ano: 2026, trimestre: 4, valor_meta: 10 })).toEqual({ ano: 2026, trimestre: 4, titulo: '', valor_meta: 10, qtd_meta: null, observacao: '' })
  })
  it('recusa trimestre, ano e valor invalidos', () => {
    for (const r of [{ ano: 2026, trimestre: 5, valor_meta: 1 }, { ano: 1999, trimestre: 1, valor_meta: 1 }, { ano: 2026, trimestre: 1, valor_meta: -1 }, { ano: 2026, trimestre: 1, valor_meta: 1, qtd_meta: 1.5 }]) {
      expect(metaQuarterInput.safeParse(r).success).toBe(false)
    }
  })
})

describe('lerReal', () => {
  it('entende o formato brasileiro e o simples', () => {
    expect(lerReal('2.500.000,00')).toBe(2500000)
    expect(lerReal('R$ 1.500,5')).toBe(1500.5)
    expect(lerReal('2500000')).toBe(2500000)
    expect(lerReal('1.500.000')).toBe(1500000)
    expect(lerReal('')).toBeNull()
    expect(lerReal('abc')).toBeNull()
    expect(lerReal('-5')).toBeNull()
  })
})
