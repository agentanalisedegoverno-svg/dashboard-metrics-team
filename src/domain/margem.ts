/**
 * Simulação da MC × arrematante: a margem que a CTC teria se praticasse o valor do vencedor.
 *
 *   líquido = valor vencedor × (1 − impostos)
 *   margem  = (líquido − custo total CTC) ÷ líquido
 *
 * `impostos` e o resultado são frações (0,0865 = 8,65%). Devolve null quando não dá para calcular
 * (falta dado, líquido zero ou negativo) ou quando a margem sai do intervalo aceito pelo cadastro (−100% a 100%).
 */
export function simularMcArrematante(valorVencedor: number | null, impostos: number | null, custoTotal: number | null): number | null {
  if (valorVencedor === null || impostos === null || custoTotal === null) return null
  if (![valorVencedor, impostos, custoTotal].every(Number.isFinite)) return null
  if (valorVencedor <= 0 || impostos < 0 || impostos > 1 || custoTotal < 0) return null
  const liquido = valorVencedor * (1 - impostos)
  if (liquido <= 0) return null
  const margem = (liquido - custoTotal) / liquido
  return margem >= -1 && margem <= 1 ? margem : null
}

/** "R$ 1.234,56" (ou "1.234,56") -> 1234.56; vazio ou inválido -> null. */
export function lerReaisDoForm(texto: string | null | undefined): number | null {
  const t = String(texto ?? '').replace(/R\$|\s/g, '').replace(/\./g, '').replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** "8,65" (percentual digitado) -> 0.0865; vazio ou inválido -> null. */
export function lerPercentualDoForm(texto: string | null | undefined): number | null {
  const t = String(texto ?? '').trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n / 100 : null
}
