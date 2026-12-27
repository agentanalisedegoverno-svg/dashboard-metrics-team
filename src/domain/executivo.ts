import type { Row } from './types'

/** Barreiras de habilitação, concorrência e qualidade dos dados: tudo calculado sobre as linhas do painel (mesma base do restante). */

const positivo = (n: number | null | undefined) => (typeof n === 'number' && n > 0 ? n : 0)
const ehCtc = (nome: string) => /\bctc\b/i.test(nome)

export type Barreira = { label: string; count: number; valor: number; semOrcamento: number }

function agrupar(rows: readonly Row[], chaves: (r: Row) => string[]): Barreira[] {
  const m = new Map<string, Barreira>()
  for (const r of rows) {
    for (const k of chaves(r)) {
      const b = m.get(k) ?? { label: k, count: 0, valor: 0, semOrcamento: 0 }
      b.count++
      const v = positivo(r.orcamento)
      b.valor += v
      if (!v) b.semOrcamento++
      m.set(k, b)
    }
  }
  return [...m.values()].sort((a, b) => b.valor - a.valor || b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'))
}

/** No Go por motivo, ordenado pelo valor de orçamento que o motivo barrou. */
export const barreirasPorMotivo = (rows: readonly Row[]): Barreira[] =>
  agrupar(rows.filter((r) => r.status === 'No Go'), (r) => [r.motivoNoGo || 'Sem motivo informado'])

/** No Go por certificação exigida. Uma oportunidade que exige duas conta nas duas linhas; o total único vem de `totalCertificacao`. */
export const barreirasPorCertificacao = (rows: readonly Row[]): Barreira[] =>
  agrupar(rows.filter((r) => r.status === 'No Go' && r.certificacoes?.length), (r) => [...(r.certificacoes ?? [])])

export function totalCertificacao(rows: readonly Row[]): Barreira {
  const so = rows.filter((r) => r.status === 'No Go' && r.certificacoes?.length)
  const valor = so.reduce((s, r) => s + positivo(r.orcamento), 0)
  return { label: 'Qualquer certificação', count: so.length, valor, semOrcamento: so.filter((r) => !positivo(r.orcamento)).length }
}

export type Concorrente = { nome: string; vitorias: number; valor: number; descontoMedio: number | null; orgaos: string[] }

/** Quem vence as disputas em que a CTC não ganhou. Desconto = (orçamento − vencedor) ÷ orçamento, só onde os dois existem. */
export function concorrentes(rows: readonly Row[]): Concorrente[] {
  const m = new Map<string, { vitorias: number; valor: number; descontos: number[]; orgaos: Map<string, number> }>()
  for (const r of rows) {
    const nome = r.vencedora?.trim()
    if (!nome || ehCtc(nome) || r.status === 'Win') continue
    const c = m.get(nome) ?? { vitorias: 0, valor: 0, descontos: [] as number[], orgaos: new Map<string, number>() }
    c.vitorias++
    const o = positivo(r.orcamento)
    const v = positivo(r.valorVencedor)
    c.valor += v
    if (o && v && v <= o) c.descontos.push((o - v) / o)
    if (r.orgao) c.orgaos.set(r.orgao, (c.orgaos.get(r.orgao) ?? 0) + 1)
    m.set(nome, c)
  }
  return [...m.entries()]
    .map(([nome, c]) => ({
      nome,
      vitorias: c.vitorias,
      valor: c.valor,
      descontoMedio: c.descontos.length ? c.descontos.reduce((a, b) => a + b, 0) / c.descontos.length : null,
      orgaos: [...c.orgaos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([o]) => o),
    }))
    .sort((a, b) => b.vitorias - a.vitorias || b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export type Lacuna = { chave: string; label: string; faltam: number; de: number }

/** Quanto do recorte está incompleto, para ninguém decidir em cima de número furado. */
export function qualidadeDados(rows: readonly Row[]): Lacuna[] {
  const nogo = rows.filter((r) => r.status === 'No Go')
  const lost = rows.filter((r) => r.status === 'Lost')
  return [
    { chave: 'nogo-motivo', label: 'No Go sem motivo', faltam: nogo.filter((r) => !r.motivoNoGo).length, de: nogo.length },
    { chave: 'nogo-orcamento', label: 'No Go sem orçamento', faltam: nogo.filter((r) => !positivo(r.orcamento)).length, de: nogo.length },
    { chave: 'lost-motivo', label: 'Lost sem motivo', faltam: lost.filter((r) => !r.motivoLost).length, de: lost.length },
    { chave: 'lost-vencedor', label: 'Lost sem empresa vencedora', faltam: lost.filter((r) => !r.vencedora?.trim()).length, de: lost.length },
    { chave: 'uf', label: 'Sem UF', faltam: rows.filter((r) => !r.uf).length, de: rows.length },
  ].filter((l) => l.de > 0)
}
