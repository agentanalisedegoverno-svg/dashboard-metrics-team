import { beforeAll, describe, expect, it } from 'vitest'
import { aplicarMigracao, criar, criarBanco, opp, type Db } from './banco'

const MIGRACAO = '034_certificacoes_exigidas.sql'
let db: Db

const cert = async (id: unknown) => (await db.query<{ c: string[] }>('select certificacoes_exigidas as c from oportunidades where id = $1', [id])).rows[0].c
const nogo = (processo: string, detalhe: string, extra: Record<string, unknown> = {}) =>
  criar(db, opp({ processo, status: 'No Go', motivo_no_go: 'Risco', detalhe_no_go: detalhe, ...extra }))

beforeAll(async () => {
  db = await criarBanco()
  await db.query(`insert into opcoes (lista, valor) values ('motivo_no_go','Risco') on conflict do nothing`)
})

describe('classificar_certificacoes', () => {
  const cls = async (t: string) => (await db.query<{ c: string[] }>('select classificar_certificacoes($1) as c', [t])).rows[0].c
  it('reconhece CMMI/MPS.BR e as ISO citadas', async () => {
    expect(await cls('Não temos CMMI-3 / MPS.BR-C')).toEqual(['CMMI/MPS.BR'])
    expect(await cls('Certificação ISO/IEC 27001:2022 e ISO 27701')).toEqual(['ISO 27001'])
    expect(await cls('ISO 20000-1 e NBR ISO 9001:2015')).toEqual(['ISO 20000', 'ISO 9001'])
    expect(await cls('certificação ISO 270001')).toEqual(['ISO 27001'])
  })
  it('não confunde volumes numéricos com certificação', async () => {
    expect(await cls('mínimo de 20.000 chamados e 9001 horas')).toEqual([])
    expect(await cls('Valor baixo')).toEqual([])
  })
})

describe('migração 034: certificações exigidas', () => {
  it('preenche sozinho em No Go novo e ignora outros status', async () => {
    const a = await nogo('A1', 'Exige CMMI nível 3 ou MPS.BR C')
    expect(await cert(a.id)).toEqual(['CMMI/MPS.BR'])
    const b = await criar(db, opp({ processo: 'B1', status: 'Go', detalhe_no_go: 'ISO 27001' }))
    expect(await cert(b.id)).toEqual([])
  })
  it('aplica ao legado, é idempotente e não sobrescreve valor já preenchido', async () => {
    const legado = await nogo('L1', 'sem texto de certificação')
    await db.query(`alter table oportunidades disable trigger oportunidades_certificacoes`)
    await db.query(`update oportunidades set detalhe_no_go = 'Exige ISO 27001', certificacoes_exigidas = '{}' where id = $1`, [legado.id])
    const manual = await nogo('M1', 'ISO 9001')
    await db.query(`update oportunidades set certificacoes_exigidas = '{"ISO 20000"}', detalhe_no_go = 'ISO 9001' where id = $1`, [manual.id])
    await db.query(`alter table oportunidades enable trigger oportunidades_certificacoes`)
    await aplicarMigracao(db, MIGRACAO)
    expect(await cert(legado.id)).toEqual(['ISO 27001'])
    expect(await cert(manual.id)).toEqual(['ISO 20000'])
    const antes = (await db.query('select count(*)::int as n from oportunidades_historico')).rows[0] as { n: number }
    await aplicarMigracao(db, MIGRACAO)
    const depois = (await db.query('select count(*)::int as n from oportunidades_historico')).rows[0] as { n: number }
    expect(depois.n).toBe(antes.n)
  })
})