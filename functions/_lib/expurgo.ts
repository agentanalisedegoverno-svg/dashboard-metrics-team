/** Expurgo das oportunidades arquivadas: configuração e resumo do script (scripts/expurgar-arquivadas.mjs). Lógica pura, sem rede. */

export type ResultadoExpurgo = {
  pulado: boolean
  simulacao?: boolean
  dias?: number
  oportunidades?: number
  historico?: number
  fila_email?: number
  planner?: number
  idempotencia?: number
  ultimo?: string
}

export type ConfigExpurgo = { real: boolean; dias: number; intervaloDias: number }

const inteiro = (valor: string | undefined, padrao: number, nome: string, minimo: number, maximo: number): number => {
  const bruto = (valor ?? '').trim() === '' ? String(padrao) : (valor as string).trim()
  if (!/^\d+$/.test(bruto)) throw new Error(`${nome} inválido: use um número inteiro entre ${minimo} e ${maximo}.`)
  const n = Number(bruto)
  if (n < minimo || n > maximo) throw new Error(`${nome} inválido: use um número inteiro entre ${minimo} e ${maximo}.`)
  return n
}

/**
 * `EXPURGO_REAL` só liga o apagamento com o valor exato "true"; qualquer outra coisa (vazio, "1", "True") fica em SIMULAÇÃO.
 * `EXPURGO_DIAS` (retenção, mínimo 7, padrão 10) e `EXPURGO_INTERVALO_DIAS` (padrão 10; 0 = rodar agora). `forcar` ignora o intervalo.
 */
export function lerConfigExpurgo(env: Record<string, string | undefined>, forcar = false): ConfigExpurgo {
  return {
    real: env.EXPURGO_REAL === 'true',
    dias: inteiro(env.EXPURGO_DIAS, 10, 'EXPURGO_DIAS', 7, 3650),
    intervaloDias: forcar ? 0 : inteiro(env.EXPURGO_INTERVALO_DIAS, 10, 'EXPURGO_INTERVALO_DIAS', 0, 365),
  }
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Linhas do resumo (log e GITHUB_STEP_SUMMARY). O log do GitHub pode ser público: só contagens, nunca dados das oportunidades. */
export function resumirExpurgo(r: ResultadoExpurgo): string[] {
  if (r.pulado) {
    return [`Expurgo pulado: o último ${r.simulacao ? 'registro de simulação' : 'apagamento'} foi em ${r.ultimo ?? 'data desconhecida'} e o intervalo ainda não passou.`]
  }
  const real = r.simulacao === false
  const verbo = real ? 'Apagadas' : 'Seriam apagadas'
  return [
    real ? `APAGAMENTO REAL: oportunidades arquivadas há ${r.dias} dias ou mais.` : `SIMULAÇÃO (nada foi apagado): oportunidades arquivadas há ${r.dias} dias ou mais.`,
    `${verbo}: ${plural(r.oportunidades ?? 0, 'oportunidade', 'oportunidades')}.`,
    `Rastros ${real ? 'removidos' : 'a remover'}: ${plural(r.historico ?? 0, 'linha de histórico', 'linhas de histórico')}, ${plural(r.fila_email ?? 0, 'item da fila de e-mail', 'itens da fila de e-mail')}, ${plural(r.planner ?? 0, 'vínculo do Planner', 'vínculos do Planner')} e ${plural(r.idempotencia ?? 0, 'chave de idempotência', 'chaves de idempotência')}.`,
  ]
}
