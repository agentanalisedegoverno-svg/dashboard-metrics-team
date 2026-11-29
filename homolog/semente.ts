/**
 * Dados FICTÍCIOS do ambiente de homolog (docs/HOMOLOG.md): 10 oportunidades ativas (mais 1 arquivada) montadas a partir de "hoje", para que em qualquer dia a
 * tela de Monitoramento mostre pregão hoje, amanhã, no vermelho (até 3 dias úteis), no amarelo (até 5), no prazo e atrasado, além de
 * contrato, encerrada, Radar-TIC (arquivar em lote) e arquivada.
 *
 * Tudo entra pelas MESMAS funções do cadastro (`criar_oportunidade`, `arquivar_oportunidade`), com a mesma validação da produção.
 * O banco da homolog é um Postgres em memória (PGlite) que nasce de novo a cada início: aqui não há o que apagar antes.
 */
import { ehDiaUtil } from '../src/features/licitacoes/prazo.ts'

/** Quem aparece como autor e como usuário logado na homolog (o link é aberto, sem login). Administrador e pré-vendas. */
export const EMAIL_HOMOLOG = 'homolog@exemplo.com.br'
export const NOME_HOMOLOG = 'Usuário Homolog'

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

/** Quantas oportunidades a carga cria: 10 ativas + 1 arquivada (a documentação e o teste dependem destes números). */
export const ATIVAS_SEMENTE = 10
export const ARQUIVADAS_SEMENTE = 1

export function montarSemente(hoje: Date): Semente[] {
  let n = 0
  const base = (extra: Record<string, unknown>): Record<string, unknown> => {
    n++
    const k = String(n).padStart(2, '0')
    return {
      status: 'Go',
      orgao: `Órgão Fictício ${k} (HOMOLOG)`,
      sigla: `HML${k}`,
      descritivo: 'Dado fictício de homolog. Não é uma licitação real.',
      torre: TORRES[n % TORRES.length],
      segmento: n % 2 === 0 ? 'Público' : 'Corporate',
      uf: ['DF', 'SP', 'RJ', 'MG'][n % 4],
      uasg: String(900000 + n),
      processo: `HOMOLOG ${n}/2026`,
      site: PORTAIS[n % PORTAIS.length],
      hora_pregao: '09:00',
      analista: 'Marcia',
      ...extra,
    }
  }
  const com = (status: string, quando: string, extra: Record<string, unknown> = {}): Semente => ({ payload: base({ status, data_pregao_dt: quando, ...extra }) })

  return [
    // Certames com pregão a vencer: cobrem as faixas do Monitoramento e o checklist do pregão.
    com('Go', emDiasCorridos(0, hoje), { hora_pregao: '09:30' }), // hoje
    com('Prospect', emDiasCorridos(1, hoje)), // amanhã
    com('Go', emDiasUteis(3, hoje)), // vermelho (até 3 dias úteis)
    com('Go', emDiasUteis(5, hoje)), // amarelo (até 5 dias úteis)
    com('Prospect', emDiasCorridos(15, hoje)), // no prazo
    com('Go', emDiasCorridos(-3, hoje)), // pregão passado com status desatualizado (atrasado)
    // Contrato em andamento.
    com('On going', emDiasCorridos(-200, hoje), { duracao_contrato_meses: 24 }),
    // Encerrada (fora do Monitoramento).
    com('Win', emDiasCorridos(-30, hoje), { orcamento: 250000, valor_ctc: 240000 }),
    com('Lost', emDiasCorridos(-25, hoje), { motivo_lost: MOTIVO_LOST }),
    // Radar-TIC: a tela "arquivar em lote" só enxerga este status.
    com('Radar-TIC', emDiasCorridos(10, hoje)),
    // Arquivada há poucos dias (ainda na janela de restauração).
    { payload: base({ status: 'Go', data_pregao_dt: emDiasCorridos(-20, hoje) }), arquivadaHaDias: 3 },
  ]
}

/** Executa um SQL com parâmetros e devolve as linhas (PGlite: `db.query(...).rows`). */
export type Consulta = (texto: string, parametros?: unknown[]) => Promise<Record<string, unknown>[]>

export type ResumoSemente = { criadas: number; arquivadas: number }

/** Cria o usuário da homolog, as listas de opções e as oportunidades de exemplo a partir de "hoje". Banco novo, vazio. */
export async function aplicarSemente(consulta: Consulta, hoje: Date): Promise<ResumoSemente> {
  await consulta(
    `insert into usuarios (email, nome, admin, pre_vendas, ativo) values ($1, $2, true, true, true) on conflict do nothing`,
    [EMAIL_HOMOLOG, NOME_HOMOLOG],
  )
  // Estas listas só se enchem com o uso; num banco novo estão vazias e a validação do cadastro recusaria os valores da carga.
  for (const [lista, valores] of Object.entries(OPCOES_SEMENTE)) {
    for (const [i, valor] of valores.entries()) {
      await consulta('insert into opcoes (lista, valor, ordem) values ($1, $2, $3) on conflict do nothing', [lista, valor, i + 1])
    }
  }
  let criadas = 0
  let arquivadas = 0
  for (const s of montarSemente(hoje)) {
    const [{ o }] = (await consulta('select criar_oportunidade($1::jsonb, $2) as o', [JSON.stringify(s.payload), EMAIL_HOMOLOG])) as { o: { id: number } }[]
    criadas++
    if (s.arquivadaHaDias !== undefined) {
      await consulta('select arquivar_oportunidade($1::bigint, $2)', [o.id, EMAIL_HOMOLOG])
      await consulta(`update oportunidades set arquivado_em = now() - make_interval(days => $2::int) where id = $1::bigint`, [o.id, s.arquivadaHaDias])
      arquivadas++
    }
  }
  return { criadas, arquivadas }
}
