import { describe, expect, it } from 'vitest'
import { lerConfigExpurgo, resumirExpurgo } from './expurgo'

describe('configuração do expurgo das arquivadas', () => {
  it('sem nenhuma variável: SIMULAÇÃO, retenção de 10 dias e intervalo de 10 dias', () => {
    expect(lerConfigExpurgo({})).toEqual({ real: false, dias: 10, intervaloDias: 10 })
  })

  it('o apagamento real só liga com EXPURGO_REAL exatamente "true"', () => {
    for (const v of [undefined, '', '1', 'True', 'TRUE', 'sim', 'false', ' true']) expect(lerConfigExpurgo({ EXPURGO_REAL: v }).real, String(v)).toBe(false)
    expect(lerConfigExpurgo({ EXPURGO_REAL: 'true' }).real).toBe(true)
  })

  it('aceita retenção e intervalo configurados; "forcar" zera o intervalo', () => {
    expect(lerConfigExpurgo({ EXPURGO_DIAS: '30', EXPURGO_INTERVALO_DIAS: '5' })).toMatchObject({ dias: 30, intervaloDias: 5 })
    expect(lerConfigExpurgo({ EXPURGO_DIAS: ' 15 ' }).dias).toBe(15)
    expect(lerConfigExpurgo({ EXPURGO_INTERVALO_DIAS: '5' }, true).intervaloDias).toBe(0)
  })

  it('recusa valores inválidos em vez de adivinhar (retenção menor que 7, texto, negativo, decimal)', () => {
    for (const dias of ['6', '0', '-1', 'dez', '10.5', '99999']) expect(() => lerConfigExpurgo({ EXPURGO_DIAS: dias }), dias).toThrow(/EXPURGO_DIAS inválido/)
    for (const i of ['-1', 'x', '1.5', '400']) expect(() => lerConfigExpurgo({ EXPURGO_INTERVALO_DIAS: i }), i).toThrow(/EXPURGO_INTERVALO_DIAS inválido/)
  })
})

describe('resumo do expurgo (só contagens)', () => {
  it('simulação deixa claro que nada foi apagado', () => {
    const t = resumirExpurgo({ pulado: false, simulacao: true, dias: 10, oportunidades: 3, historico: 12, fila_email: 1, planner: 2, idempotencia: 0 }).join('\n')
    expect(t).toMatch(/SIMULAÇÃO \(nada foi apagado\)/)
    expect(t).toMatch(/Seriam apagadas: 3 oportunidades\./)
    expect(t).toMatch(/12 linhas de histórico, 1 item da fila de e-mail, 2 vínculos do Planner e 0 chaves de idempotência/)
  })

  it('apagamento real diz "Apagadas" e usa o singular quando é 1', () => {
    const t = resumirExpurgo({ pulado: false, simulacao: false, dias: 10, oportunidades: 1, historico: 1, fila_email: 1, planner: 1, idempotencia: 1 }).join('\n')
    expect(t).toMatch(/APAGAMENTO REAL/)
    expect(t).toMatch(/Apagadas: 1 oportunidade\./)
    expect(t).toMatch(/1 linha de histórico, 1 item da fila de e-mail, 1 vínculo do Planner e 1 chave de idempotência/)
  })

  it('execução pulada pelo intervalo explica o motivo', () => {
    expect(resumirExpurgo({ pulado: true, simulacao: false, ultimo: '2026-11-20T06:17:00Z' })[0]).toMatch(/pulado.*apagamento.*2026-11-20.*intervalo ainda não passou/)
  })
})
