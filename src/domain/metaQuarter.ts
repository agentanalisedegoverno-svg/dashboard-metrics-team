/**
 * Meta do quarter (trimestre): contrato compartilhado entre a API e a tela, e o calculo do acompanhamento.
 * Realizado = oportunidades com status Win cuja data do pregao cai no trimestre: soma do Valor CTC e contagem.
 */
import { z } from 'zod'

export const metaQuarterInput = z.object({
  ano: z.number().int().min(2020, 'Ano invalido').max(2100, 'Ano invalido'),
  trimestre: z.number().int().min(1, 'O trimestre vai de 1 a 4').max(4, 'O trimestre vai de 1 a 4'),
  titulo: z.string().trim().max(120, 'No maximo 120 caracteres').default(''),
  valor_meta: z.number().finite().min(0, 'Informe o valor da meta (zero ou mais)').max(1e13, 'Valor muito alto'),
  qtd_meta: z.number().int().min(0, 'A quantidade nao pode ser negativa').max(100000).nullable().default(null),
  observacao: z.string().trim().max(500, 'No maximo 500 caracteres').default(''),
})
export type MetaQuarterInput = z.infer<typeof metaQuarterInput>
export type MetaQuarter = MetaQuarterInput & { atualizado_por: string; atualizado_em: string }

export type Trimestre = { ano: number; trimestre: 1 | 2 | 3 | 4 }

/** Trimestre (calendario) de uma data local. */
export const trimestreDe = (d: Date): Trimestre => ({ ano: d.getFullYear(), trimestre: (Math.floor(d.getMonth() / 3) + 1) as Trimestre['trimestre'] })

/** Primeiro e ultimo dia (YYYY-MM-DD, inclusivos) do trimestre. */
export function limitesDoTrimestre({ ano, trimestre }: Trimestre): { de: string; ate: string } {
  const m0 = (trimestre - 1) * 3
  const p = (n: number) => String(n).padStart(2, '0')
  const ultimo = new Date(ano, m0 + 3, 0).getDate()
  return { de: `${ano}-${p(m0 + 1)}-01`, ate: `${ano}-${p(m0 + 3)}-${p(ultimo)}` }
}

type Linha = { status?: string | null; valor_ctc?: number | string | null; data_pregao_dt?: string | null }

/** As oportunidades que entram no realizado do trimestre: status Win com Data Pregao dentro dele (mais recentes primeiro). */
export function itensDoTrimestre<T extends Linha>(t: Trimestre, linhas: readonly T[]): T[] {
  const { de, ate } = limitesDoTrimestre(t)
  return linhas
    .filter((o) => {
      const dia = (o.data_pregao_dt ?? '').slice(0, 10)
      return o.status === 'Win' && Boolean(dia) && dia >= de && dia <= ate
    })
    .sort((a, b) => (b.data_pregao_dt ?? '').localeCompare(a.data_pregao_dt ?? ''))
}

export type Acompanhamento = {
  realizadoValor: number
  realizadoQtd: number
  pctValor: number | null
  pctQtd: number | null
  /** Fracao do trimestre ja decorrida em `hoje` (0 a 1), para comparar o ritmo com a meta. */
  decorrido: number
}

/** Realizado x meta de um trimestre. `pct*` e null quando nao ha meta (zero) naquela dimensao. */
export function acompanhar(meta: Pick<MetaQuarterInput, 'ano' | 'trimestre' | 'valor_meta' | 'qtd_meta'>, linhas: readonly Linha[], hoje: Date): Acompanhamento {
  const { de, ate } = limitesDoTrimestre({ ano: meta.ano, trimestre: meta.trimestre as Trimestre['trimestre'] })
  let realizadoValor = 0
  const computadas = itensDoTrimestre({ ano: meta.ano, trimestre: meta.trimestre as Trimestre['trimestre'] }, linhas)
  const realizadoQtd = computadas.length
  for (const o of computadas) {
    const v = Number(o.valor_ctc ?? 0)
    if (Number.isFinite(v)) realizadoValor += v
  }
  const ini = new Date(`${de}T00:00:00`).getTime()
  const fim = new Date(`${ate}T23:59:59`).getTime()
  const decorrido = Math.min(1, Math.max(0, (hoje.getTime() - ini) / (fim - ini)))
  return {
    realizadoValor,
    realizadoQtd,
    pctValor: meta.valor_meta > 0 ? (realizadoValor / meta.valor_meta) * 100 : null,
    pctQtd: meta.qtd_meta ? (realizadoQtd / meta.qtd_meta) * 100 : null,
    decorrido,
  }
}

/** Le um valor em reais: aceita "1.500.000,00", "1500000,5" ou "R$ 2500000". Qualquer outra coisa devolve null. */
export function lerReal(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '')
  if (!limpo) return null
  const n = Number(limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(/\.(?=\d{3}(\D|$))/g, ''))
  return Number.isFinite(n) && n >= 0 ? n : null
}
