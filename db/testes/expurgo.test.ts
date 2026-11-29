/**
 * Expurgo das oportunidades arquivadas (migração 030). Postgres de verdade (PGlite), privilégios reais.
 * O que se garante: só some o que está arquivado há N dias ou mais; restaurada e ativa nunca; o rastro (histórico, fila de e-mail,
 * Planner, idempotência) vai junto; a simulação não apaga; o intervalo e a retenção mínima valem; e o papel radar_expurgo só executa a função.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { ADMIN, como, criar, criarBanco, falha, opp, type Db } from './banco.ts'

let db: Db
beforeEach(async () => {
  db = await criarBanco()
}, 120_000)

type Resumo = { pulado: boolean; simulacao?: boolean; dias?: number; oportunidades?: number; historico?: number; fila_email?: number; planner?: number; idempotencia?: number }

const expurgar = async (dias = 10, simular = true, intervalo = 0): Promise<Resumo> =>
  (await db.query<{ r: Resumo }>('select expurgar_arquivadas($1, $2, $3) as r', [dias, simular, intervalo])).rows[0].r

/** Cria uma oportunidade e a deixa arquivada há `dias` dias (null = ativa). Põe rastros em todas as tabelas ligadas. */
async function semear(orgao: string, dias: number | null) {
  const o = await criar(db, opp({ orgao }))
  await db.query(`insert into email_fila (tipo, oportunidade_id, situacao) values ('nova', $1, 'enviado') on conflict do nothing`, [o.id])
  await db.query(`insert into planner_exportacao (oportunidade_id, versao_exportada, chave) values ($1, 1, $2)`, [o.id, `k-${o.id}`])
  await db.query(`insert into api_idempotencia (cliente, chave, oportunidade_id) values ('cliente', $1, $2)`, [`i-${o.id}`, o.id])
  if (dias !== null) await db.query(`update oportunidades set arquivado_em = now() - make_interval(days => $2), arquivado_por = $3 where id = $1`, [o.id, dias, ADMIN])
  return o.id as number
}

const existe = async (id: number, tabela: 'oportunidades' | 'oportunidades_historico' | 'email_fila' | 'planner_exportacao' | 'api_idempotencia') => {
  const col = tabela === 'oportunidades' ? 'id' : 'oportunidade_id'
  return Number((await db.query<{ n: number }>(`select count(*)::int as n from ${tabela} where ${col} = $1`, [id])).rows[0].n) > 0
}

describe('expurgo das oportunidades arquivadas', () => {
  it('simulação conta o que apagaria (com os rastros) e não apaga nada', async () => {
    const velha = await semear('velha', 11)
    await semear('recente', 3)
    await semear('ativa', null)
    const r = await expurgar(10, true)
    expect(r).toMatchObject({ pulado: false, simulacao: true, dias: 10, oportunidades: 1, fila_email: 1, planner: 1, idempotencia: 1 })
    expect(r.historico).toBeGreaterThan(0)
    expect(await existe(velha, 'oportunidades')).toBe(true)
    expect(await existe(velha, 'oportunidades_historico')).toBe(true)
    expect(await existe(velha, 'planner_exportacao')).toBe(true)
    const log = await db.query<{ simulacao: boolean; oportunidades: number }>('select simulacao, oportunidades from expurgo_arquivadas_log')
    expect(log.rows).toEqual([{ simulacao: true, oportunidades: 1 }])
  })

  it('apagamento real: some só quem está arquivado há 10 dias ou mais, com histórico, fila de e-mail, Planner e idempotência', async () => {
    const velha = await semear('velha', 11)
    const exata = await semear('no limite', 10)
    const recente = await semear('recente', 3)
    const ativa = await semear('ativa', null)
    const r = await expurgar(10, false)
    expect(r).toMatchObject({ pulado: false, simulacao: false, oportunidades: 2, fila_email: 2, planner: 2, idempotencia: 2 })
    for (const id of [velha, exata]) {
      for (const t of ['oportunidades', 'oportunidades_historico', 'email_fila', 'planner_exportacao', 'api_idempotencia'] as const) {
        expect(await existe(id, t), `${t} #${id}`).toBe(false)
      }
    }
    for (const id of [recente, ativa]) {
      for (const t of ['oportunidades', 'oportunidades_historico', 'email_fila', 'planner_exportacao', 'api_idempotencia'] as const) {
        expect(await existe(id, t), `${t} #${id}`).toBe(true)
      }
    }
  })

  it('uma oportunidade restaurada (sai de arquivada) nunca é apagada, mesmo que tenha ficado arquivada por muito tempo', async () => {
    const id = await semear('restaurada', 40)
    await db.query('select arquivar_oportunidade($1::bigint, $2, true)', [id, ADMIN])
    const r = await expurgar(10, false)
    expect(r.oportunidades).toBe(0)
    expect(await existe(id, 'oportunidades')).toBe(true)
  })

  it('só roda de novo depois do intervalo (10 dias); simulação e apagamento real têm intervalos independentes', async () => {
    await semear('a', 30)
    expect((await expurgar(10, false, 10)).pulado).toBe(false)
    await semear('b', 30)
    const de_novo = await expurgar(10, false, 10)
    expect(de_novo.pulado).toBe(true)
    expect((await db.query<{ n: number }>('select count(*)::int as n from oportunidades')).rows[0].n).toBe(1) // 'b' continua lá
    expect((await expurgar(10, true, 10)).pulado).toBe(false) // a simulação não herda o intervalo do apagamento real
    expect((await expurgar(10, false, 0)).oportunidades).toBe(1) // intervalo 0 = executar agora
  })

  it('o intervalo também libera quando o último registro passou dos 10 dias (com folga de 6 horas para a agenda)', async () => {
    await semear('a', 30)
    await expurgar(10, false, 10)
    await db.query(`update expurgo_arquivadas_log set executado_em = now() - interval '9 days 19 hours'`)
    await semear('b', 30)
    expect((await expurgar(10, false, 10)).pulado).toBe(false)
  })

  it('retenção mínima de 7 dias: um valor menor é recusado e nada é apagado', async () => {
    const id = await semear('recente', 3)
    const f = await falha(db.query('select expurgar_arquivadas(3, false, 0)'))
    expect(f?.code).toBe('P0422')
    expect(f?.message).toMatch(/Retenção mínima/)
    expect(await existe(id, 'oportunidades')).toBe(true)
  })

  it('o log guarda só contagens (nenhum dado das oportunidades)', async () => {
    await semear('Órgão Sigiloso', 20)
    await expurgar(10, false)
    const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'expurgo_arquivadas_log' order by ordinal_position`)).rows.map((c) => c.column_name)
    expect(cols).toEqual(['id', 'executado_em', 'simulacao', 'dias', 'oportunidades', 'historico', 'fila_email', 'planner', 'idempotencia'])
  })
})

describe('papel radar_expurgo (privilégio mínimo)', () => {
  it('executa a função, mas não lê nem apaga nenhuma tabela diretamente', async () => {
    const id = await semear('velha', 30)
    const r = await como(db, 'radar_expurgo', () => db.query<{ r: Resumo }>('select expurgar_arquivadas(10, true, 0) as r'))
    expect(r.rows[0].r.oportunidades).toBe(1)
    for (const sql of ['select * from oportunidades', 'select * from expurgo_arquivadas_log', `delete from oportunidades where id = ${id}`, 'truncate oportunidades_historico']) {
      const f = await como(db, 'radar_expurgo', () => falha(db.query(sql)))
      expect(f?.code, sql).toBe('42501')
    }
    expect(await existe(id, 'oportunidades')).toBe(true)
  })

  it('os demais papéis não executam a função (nem o PUBLIC)', async () => {
    for (const papel of ['radar_leitor', 'radar_app', 'radar_planner', 'radar_email', 'radar_monitor', 'radar_escritor']) {
      const f = await como(db, papel, () => falha(db.query('select expurgar_arquivadas(10, true, 0)')))
      expect(f?.code, papel).toBe('42501')
    }
  })
})
