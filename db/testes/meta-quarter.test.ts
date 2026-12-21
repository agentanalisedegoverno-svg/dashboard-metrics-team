/**
 * Meta do quarter (migracao 032), contra o banco real: so administrador grava ou exclui; qualquer pessoa le; validacoes; upsert por (ano, trimestre).
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, EDITOR, camposComErro, criarBanco, falha, type Db } from './banco.ts'

let db: Db
beforeAll(async () => {
  db = await criarBanco()
}, 120_000)

type Meta = { ano: number; trimestre: number; titulo: string; valor_meta: number; qtd_meta: number | null; observacao: string; atualizado_por: string }
const listar = async () => (await db.query<{ j: Meta[] }>('select listar_metas_quarter() as j')).rows[0].j
const salvar = (email: string, ano: number, tri: number, valor: number | null, qtd: number | null = null, titulo = '', obs = '') =>
  db.query('select salvar_meta_quarter($1, $2, $3, $4, $5, $6, $7)', [ano, tri, titulo, valor, qtd, obs, email])

describe('meta do quarter', () => {
  it('comeca vazia e o administrador cadastra', async () => {
    expect(await listar()).toEqual([])
    await salvar(ADMIN, 2026, 4, 2_500_000, 12, 'Meta comercial 4T', 'Foco em Corporate')
    const [m] = await listar()
    expect(m).toMatchObject({ ano: 2026, trimestre: 4, titulo: 'Meta comercial 4T', valor_meta: 2500000, qtd_meta: 12, observacao: 'Foco em Corporate', atualizado_por: ADMIN.toLowerCase() })
  })

  it('gravar de novo o mesmo trimestre atualiza (nao duplica); ordem: mais recente primeiro', async () => {
    await salvar(ADMIN, 2026, 4, 3_000_000, null)
    await salvar(ADMIN, 2026, 3, 1_000_000)
    const l = await listar()
    expect(l.map((x) => `${x.ano}T${x.trimestre}`)).toEqual(['2026T4', '2026T3'])
    expect(l[0]).toMatchObject({ valor_meta: 3000000, qtd_meta: null })
  })

  it('quem nao e administrador nao grava nem exclui (P0403), mas le', async () => {
    for (const sql of ['select salvar_meta_quarter(2026, 1, \'\', 1, null, \'\', $1)', 'select excluir_meta_quarter(2026, 4, $1)']) {
      expect((await falha(db.query(sql, [EDITOR])))?.code, sql).toBe('P0403')
    }
    expect((await listar()).length).toBe(2)
  })

  it('valida ano, trimestre, valor e quantidade (P0422 com o campo)', async () => {
    expect(camposComErro(await falha(salvar(ADMIN, 2026, 5, 1)))).toContain('trimestre')
    expect(camposComErro(await falha(salvar(ADMIN, 1999, 1, 1)))).toContain('ano')
    expect(camposComErro(await falha(salvar(ADMIN, 2026, 1, -1)))).toContain('valor_meta')
    expect(camposComErro(await falha(salvar(ADMIN, 2026, 1, null)))).toContain('valor_meta')
    expect(camposComErro(await falha(salvar(ADMIN, 2026, 1, 1, -3)))).toContain('qtd_meta')
  })

  it('administrador exclui', async () => {
    await db.query('select excluir_meta_quarter(2026, 3, $1)', [ADMIN])
    expect((await listar()).map((x) => x.trimestre)).toEqual([4])
  })
})
