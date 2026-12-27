/**
 * Resumo executivo para o MCP: os mesmos agregados da aba Executiva (barreiras por motivo e por certificação, concorrentes, lacunas
 * de dados), calculados com o MESMO código (`src/domain/executivo.ts`) sobre as linhas do painel. Só leitura, pela conexão `radar_leitor`;
 * os filtros viram parâmetros vinculados (nada é concatenado em SQL). Devolve números agregados, nunca as oportunidades linha a linha.
 */
import { barreirasPorCertificacao, barreirasPorMotivo, concorrentes, qualidadeDados, totalCertificacao } from '../../src/domain/executivo.ts'
import type { Row } from '../../src/domain/types.ts'
import type { Sql } from './cadastro.ts'

export type FiltroResumo = { ano?: number; torre?: string }

export async function resumoExecutivo(leitor: Sql, filtro: FiltroResumo) {
  const ano = filtro.ano === undefined ? null : String(filtro.ano)
  const torre = filtro.torre?.trim() ? filtro.torre.trim() : null
  const linhas = (await leitor`
    select status, uf, torre, motivo_no_go as "motivoNoGo", motivo_lost as "motivoLost", orgao,
           orcamento::float8 as orcamento, valor_vencedor::float8 as "valorVencedor",
           empresa_vencedora_razao as vencedora, to_jsonb(certificacoes_exigidas) as certificacoes
    from oportunidades
    where arquivado_em is null and not ausente_na_planilha and status is distinct from 'Radar-TIC'
      and (${ano}::text is null or ano = ${ano}::text)
      and (${torre}::text is null or lower(torre) = lower(${torre}::text))`) as unknown as Row[]

  const porStatus: Record<string, number> = {}
  for (const r of linhas) porStatus[r.status || 'Sem status'] = (porStatus[r.status || 'Sem status'] ?? 0) + 1
  const win = porStatus['Win'] ?? 0
  const lost = porStatus['Lost'] ?? 0

  return {
    recorte: { ano: filtro.ano ?? 'todos', torre: torre ?? 'todas', oportunidades: linhas.length },
    por_status: porStatus,
    win_rate_sobre_disputas_encerradas: win + lost ? Math.round((win / (win + lost)) * 1000) / 10 : null,
    no_go_por_motivo: barreirasPorMotivo(linhas),
    no_go_por_certificacao: { total_unico: totalCertificacao(linhas), por_tipo: barreirasPorCertificacao(linhas) },
    concorrentes_que_venceram: concorrentes(linhas).slice(0, 10),
    lacunas_de_dados: qualidadeDados(linhas),
    observacoes: [
      'valor = soma do orçamento estimado do edital (R$) das oportunidades No Go; semOrcamento conta as que não têm valor e, portanto, não somam.',
      'Certificações são lidas do motivo/descrição do No Go: confirme no edital antes de decidir investimento.',
      'descontoMedio é fração (0,35 = 35% abaixo do orçamento) e só considera disputas com orçamento e valor vencedor.',
    ],
  }
}
