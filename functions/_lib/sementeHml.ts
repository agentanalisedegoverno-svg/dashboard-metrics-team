/**
 * Dados FICTÍCIOS da homologação (docs/HOMOLOGACAO.md). Montados a partir de "hoje" para que, em qualquer dia, a tela de
 * Monitoramento mostre pregões hoje, amanhã, no vermelho (até 3 dias úteis), no amarelo (até 5), no prazo e atrasados,
 * além de contratos, encerradas, Radar-TIC (arquivar em lote) e arquivadas (algumas já passadas de 10 dias, para testar o expurgo).
 *
 * Tudo entra pelas MESMAS funções do cadastro (`criar_oportunidade`, `arquivar_oportunidade`), com a mesma validação da produção.
 * Só roda em homologação (scripts/semear-homologacao.mjs confere o nome do banco antes de qualquer escrita).
 */
import { ehDiaUtil } from '../../src/features/licitacoes/prazo.ts'

export const EMAIL_SEMENTE = 'seed-homologacao@ctctech.com.br'
export const NOME_SEMENTE = 'Semente Homologação'

const DIA = 86_400_000
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const meiaNoite = (hoje: Date) => Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())

/** Data (ISO) do pregão daqui a `n` dias corridos (n pode ser negativo). */
export const emDiasCorridos = (n: number, hoje: Date) => iso(meiaNoite(hoje) + n * DIA)

/** Data (ISO) do pregão daqui a `n` dias ÚTEIS (mesma regra de feriados do painel). n = 0 é hoje. */
export function emDiasUteis(n: number, hoje: Date): string {
  let dia = meiaNoite(hoje)
  for (let falta = n; falta > 0; ) {
    dia += DIA
    if (ehDiaUtil(dia)) falta--
  }
  return iso(dia)
}

export type Semente = { payload: Record<string, unknown>; arquivadaHaDias?: number }

const PORTAIS = ['Comprasnet (Gov.br)', 'PNCP', 'BLL Compras', 'Licitanet']
const TORRES = ['ITS', 'DIGITAL', 'HEALTH']
const MOTIVO_LOST = 'Preço'
const MOTIVO_NO_GO = 'Sem aderência técnica'

/** Listas de opções que a carga usa e que um banco novo não traz (portais e motivos). */
const OPCOES_SEMENTE: Record<string, string[]> = { site: PORTAIS, motivo_lost: [MOTIVO_LOST], motivo_no_go: [MOTIVO_NO_GO] }

export function montarSemente(hoje: Date): Semente[] {
  let n = 0
  const base = (extra: Record<string, unknown>): Record<string, unknown> => {
    n++
    const k = String(n).padStart(2, '0')
    return {
      status: 'Go',
      orgao: `Órgão Fictício ${k} (HML)`,
      sigla: `HML${k}`,
      descritivo: 'Dado fictício de homologação. Não é uma licitação real.',
      torre: TORRES[n % TORRES.length],
      segmento: n % 2 === 0 ? 'Público' : 'Corporate',
      uf: ['DF', 'SP', 'RJ', 'MG'][n % 4],
      uasg: String(900000 + n),
      processo: `HML ${n}/2026`,
      site: PORTAIS[n % PORTAIS.length],
      hora_pregao: '09:00',
      analista: 'Marcia',
      ...extra,
    }
  }
  const futuro = (status: string, quando: string, extra: Record<string, unknown> = {}): Semente => ({ payload: base({ status, data_pregao_dt: quando, ...extra }) })

  return [
    // Certames com pregão a vencer: cobrem as faixas do Monitoramento e o checklist do pregão.
    futuro('Go', emDiasCorridos(0, hoje), { hora_pregao: '09:30' }),
    futuro('Prospect', emDiasCorridos(1, hoje)),
    futuro('Go', emDiasUteis(2, hoje)),
    futuro('Go', emDiasUteis(3, hoje)),
    futuro('Prospect', emDiasUteis(4, hoje)),
    futuro('Go', emDiasUteis(5, hoje)),
    futuro('Go', emDiasUteis(6, hoje)),
    futuro('Prospect', emDiasCorridos(15, hoje)),
    futuro('Go', emDiasCorridos(30, hoje)),
    futuro('Prospect', emDiasCorridos(60, hoje)),
    // Fora do prazo. (Sem data de pregão só existe em registro antigo: o cadastro novo exige a data, então não dá para semear.)
    futuro('Go', emDiasCorridos(-3, hoje)), // pregão passado e status desatualizado
    // Contratos.
    futuro('On going', emDiasCorridos(-200, hoje), { duracao_contrato_meses: 24 }),
    futuro('On going', emDiasCorridos(-90, hoje), { duracao_contrato_meses: 12 }),
    futuro('Suspended', emDiasCorridos(-120, hoje)),
    // Encerradas (fora do Monitoramento).
    futuro('Win', emDiasCorridos(-30, hoje), { orcamento: 250000, valor_ctc: 240000 }),
    futuro('Lost', emDiasCorridos(-25, hoje), { motivo_lost: MOTIVO_LOST }),
    futuro('No Go', emDiasCorridos(-20, hoje), { motivo_no_go: MOTIVO_NO_GO, detalhe_no_go: 'Dado fictício de homologação.' }),
    futuro('Canceled', emDiasCorridos(-15, hoje)),
    // Radar-TIC: a tela "arquivar em lote" só enxerga este status.
    futuro('Radar-TIC', emDiasCorridos(10, hoje)),
    futuro('Radar-TIC', emDiasCorridos(12, hoje)),
    futuro('Radar-TIC', emDiasCorridos(14, hoje)),
    // Arquivadas: duas já passam de 10 dias (o expurgo apagaria), uma ainda está na janela de restauração.
    { payload: base({ status: 'Go', data_pregao_dt: emDiasCorridos(-40, hoje) }), arquivadaHaDias: 40 },
    { payload: base({ status: 'Prospect', data_pregao_dt: emDiasCorridos(-30, hoje) }), arquivadaHaDias: 12 },
    { payload: base({ status: 'Radar-TIC', data_pregao_dt: emDiasCorridos(-2, hoje) }), arquivadaHaDias: 3 },
  ]
}

/** Executa um SQL com parâmetros e devolve as linhas (postgres.js: `sql.unsafe`; PGlite: `db.query(...).rows`). */
export type Consulta = (texto: string, parametros?: unknown[]) => Promise<Record<string, unknown>[]>

/** Tabelas que apontam para a oportunidade, na ordem segura de apagamento (o monitor de licitações sai em cascata). */
const RASTROS = [
  ['email_fila', 'oportunidade_id'],
  ['planner_exportacao', 'oportunidade_id'],
  ['api_idempotencia', 'oportunidade_id'],
  ['oportunidades_historico', 'oportunidade_id'],
] as const

export type ResumoSemente = { removidas: number; criadas: number; arquivadas: number }

/**
 * Renova a carga: apaga o que a carga anterior criou (só o que tem `criado_por` = o usuário da semente) e cria tudo de novo a
 * partir de "hoje". Não toca em nada que outra pessoa cadastrou na homologação. Chamar DENTRO de uma transação.
 */
export async function aplicarSemente(consulta: Consulta, hoje: Date): Promise<ResumoSemente> {
  await consulta(
    `insert into usuarios (email, nome, admin, pre_vendas, ativo) values ($1, $2, true, false, true) on conflict do nothing`,
    [EMAIL_SEMENTE, NOME_SEMENTE],
  )
  // Estas listas só se enchem com o uso; num banco novo estão vazias e a validação do cadastro recusaria os valores da carga.
  for (const [lista, valores] of Object.entries(OPCOES_SEMENTE)) {
    for (const [i, valor] of valores.entries()) {
      await consulta('insert into opcoes (lista, valor, ordem) values ($1, $2, $3) on conflict do nothing', [lista, valor, i + 1])
    }
  }
  const antigas = (await consulta('select id from oportunidades where criado_por = $1', [EMAIL_SEMENTE])).map((r) => Number(r.id))
  if (antigas.length > 0) {
    for (const [tabela, coluna] of RASTROS) await consulta(`delete from ${tabela} where ${coluna} = any($1::bigint[])`, [antigas])
    await consulta('delete from oportunidades where id = any($1::bigint[])', [antigas])
  }
  let criadas = 0
  let arquivadas = 0
  for (const s of montarSemente(hoje)) {
    const [{ o }] = (await consulta('select criar_oportunidade($1::jsonb, $2) as o', [JSON.stringify(s.payload), EMAIL_SEMENTE])) as { o: { id: number } }[]
    criadas++
    if (s.arquivadaHaDias !== undefined) {
      await consulta('select arquivar_oportunidade($1::bigint, $2)', [o.id, EMAIL_SEMENTE])
      await consulta(`update oportunidades set arquivado_em = now() - make_interval(days => $2::int) where id = $1::bigint`, [o.id, s.arquivadaHaDias])
      arquivadas++
    }
  }
  return { removidas: antigas.length, criadas, arquivadas }
}
