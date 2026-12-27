import { describe, expect, it } from 'vitest'
import { barreirasPorCertificacao, barreirasPorMotivo, concorrentes, qualidadeDados, totalCertificacao } from './executivo'
import type { Row } from './types'

const r = (x: Partial<Row>): Row => x as Row
const base: Row[] = [
  r({ status: 'No Go', motivoNoGo: 'Habilitação técnica - Certificação', orcamento: 1000, certificacoes: ['CMMI/MPS.BR'] }),
  r({ status: 'No Go', motivoNoGo: 'Habilitação técnica - Certificação', orcamento: 500, certificacoes: ['ISO 27001', 'ISO 9001'] }),
  r({ status: 'No Go', motivoNoGo: 'Margem baixa', orcamento: null }),
  r({ status: 'No Go', orcamento: 0 }),
  r({ status: 'Lost', vencedora: '3AM IT Services', orcamento: 1000, valorVencedor: 800, orgao: 'TRF2' }),
  r({ status: 'Lost', vencedora: '3AM IT Services', orcamento: 2000, valorVencedor: 1000, orgao: 'TRF2' }),
  r({ status: 'Lost', vencedora: 'CTC Tech', orcamento: 10, valorVencedor: 9 }),
  r({ status: 'Win', vencedora: 'Outra', orcamento: 10, valorVencedor: 9 }),
  r({ status: 'Lost' }),
]

describe('executivo', () => {
  it('ordena as barreiras por valor e sinaliza o que está sem orçamento', () => {
    const b = barreirasPorMotivo(base)
    expect(b[0]).toMatchObject({ label: 'Habilitação técnica - Certificação', count: 2, valor: 1500, semOrcamento: 0 })
    expect(b.find((x) => x.label === 'Margem baixa')).toMatchObject({ valor: 0, semOrcamento: 1 })
    expect(b.find((x) => x.label === 'Sem motivo informado')?.count).toBe(1)
  })
  it('conta certificações por tipo e o total sem duplicar quem exige duas', () => {
    const c = barreirasPorCertificacao(base)
    expect(c.map((x) => x.label)).toEqual(['CMMI/MPS.BR', 'ISO 27001', 'ISO 9001'])
    expect(totalCertificacao(base)).toMatchObject({ count: 2, valor: 1500 })
  })
  it('concorrentes: ignora a CTC e Win, calcula desconto médio e órgãos', () => {
    const c = concorrentes(base)
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ nome: '3AM IT Services', vitorias: 2, valor: 1800, orgaos: ['TRF2'] })
    expect(c[0].descontoMedio).toBeCloseTo(0.35, 5)
  })
  it('qualidade dos dados mostra as lacunas e esconde o que não tem base', () => {
    const q = qualidadeDados(base)
    expect(q.find((x) => x.chave === 'nogo-motivo')).toMatchObject({ faltam: 1, de: 4 })
    expect(q.find((x) => x.chave === 'lost-vencedor')).toMatchObject({ faltam: 1, de: 4 })
    expect(qualidadeDados([])).toEqual([])
  })
})
