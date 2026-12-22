import { describe, expect, it } from 'vitest'
import { lerPercentualDoForm, lerReaisDoForm, simularMcArrematante } from './margem'

describe('simularMcArrematante', () => {
  it('aplica ((A×(1−B))−D)÷(A×(1−B))', () => {
    // A=1000, B=10% -> líquido 900; D=720 -> margem 180/900 = 20%
    expect(simularMcArrematante(1000, 0.1, 720)).toBeCloseTo(0.2, 10)
  })
  it('sem impostos o líquido é o próprio valor', () => {
    expect(simularMcArrematante(500, 0, 400)).toBeCloseTo(0.2, 10)
  })
  it('margem negativa quando o custo passa do líquido', () => {
    expect(simularMcArrematante(1000, 0.1, 990)).toBeCloseTo(-0.1, 10)
  })
  it('não calcula sem dados, com líquido zero ou fora do intervalo', () => {
    expect(simularMcArrematante(null, 0.1, 10)).toBeNull()
    expect(simularMcArrematante(1000, null, 10)).toBeNull()
    expect(simularMcArrematante(1000, 0.1, null)).toBeNull()
    expect(simularMcArrematante(0, 0.1, 10)).toBeNull()
    expect(simularMcArrematante(1000, 1, 10)).toBeNull() // B = 100%: líquido zero
    expect(simularMcArrematante(100, 0, 500)).toBeNull() // margem de −400%
  })
})

describe('leitura do formulário', () => {
  it('reais', () => {
    expect(lerReaisDoForm('R$ 16.883.763,12')).toBe(16883763.12)
    expect(lerReaisDoForm('')).toBeNull()
  })
  it('percentual', () => {
    expect(lerPercentualDoForm('8,65')).toBeCloseTo(0.0865, 10)
    expect(lerPercentualDoForm(' ')).toBeNull()
    expect(lerPercentualDoForm('abc')).toBeNull()
  })
})
