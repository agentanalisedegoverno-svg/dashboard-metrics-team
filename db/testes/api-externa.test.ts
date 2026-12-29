/**
 * API externa (migração 020): outra aplicação cria oportunidades como o cadastro manual.
 * Fixa, contra o banco real: autoria `api:<cliente>`, solicitante, idempotência, chaves só por administrador e o fluxo normal (e-mail).
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, EDITOR, camposComErro, criar, criarBanco, falha, opp, type Db } from './banco.ts'

let db: Db
const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)

beforeAll(async () => {
  db = await criarBanco()
}, 120_000)

const api = async (p: Record<string, unknown>, cliente = 'sistema-x', solicitante: string | null = null, idem: string | null = null) =>
  (await db.query<{ o: Record<string, unknown> }>('select criar_oportunidade_api($1::jsonb, $2, $3, $4) as o', [JSON.stringify(p), cliente, solicitante, idem])).rows[0].o

describe('chaves da API (só administrador)', () => {
  it('administrador cria, lista e revoga; o banco guarda só o hash', async () => {
    const c = (await db.query<{ r: { id: number; nome: string } }>('select criar_api_cliente($1, $2, $3) as r', ['sistema-x', HASH_A, ADMIN])).rows[0].r
    expect(c.nome).toBe('sistema-x')
    const lista = (await db.query<{ r: { nome: string; ativo: boolean; chave_hash?: string }[] }>('select listar_api_clientes($1) as r', [ADMIN])).rows[0].r
    expect(lista.map((x) => x.nome)).toEqual(['sistema-x'])
    expect(JSON.stringify(lista)).not.toContain(HASH_A) // a listagem nunca devolve o hash
    expect((await db.query<{ n: string }>('select autenticar_api_cliente($1) as n', [HASH_A])).rows[0].n).toBe('sistema-x')
    expect((await db.query<{ n: string | null }>('select autenticar_api_cliente($1) as n', [HASH_B])).rows[0].n).toBeNull()
    await db.query('select revogar_api_cliente($1::bigint, $2)', [c.id, ADMIN])
    expect((await db.query<{ n: string | null }>('select autenticar_api_cliente($1) as n', [HASH_A])).rows[0].n).toBeNull() // revogada
  })

  it('quem não é administrador não cria, lista nem revoga', async () => {
    for (const sql of [
      [`select criar_api_cliente('intruso', '${HASH_B}', $1)`, [EDITOR]],
      ['select listar_api_clientes($1)', [EDITOR]],
      ['select revogar_api_cliente(1::bigint, $1)', [EDITOR]],
    ] as const) {
      const f = await falha(db.query(sql[0], [...sql[1]]))
      expect(f?.code, sql[0]).toBe('P0403')
    }
  })

  it('nome inválido, repetido e hash inválido são recusados', async () => {
    expect(camposComErro(await falha(db.query('select criar_api_cliente($1, $2, $3)', ['AB', HASH_B, ADMIN])))).toContain('nome')
    expect(camposComErro(await falha(db.query('select criar_api_cliente($1, $2, $3)', ['sistema-x', HASH_B, ADMIN])))).toContain('nome') // já existe
    expect(camposComErro(await falha(db.query('select criar_api_cliente($1, $2, $3)', ['outro-sistema', 'curto', ADMIN])))).toContain('chave')
  })
})

describe('escopo da chave (migração 029): leitura x escrita', () => {
  const HASH_L = 'c'.repeat(64)
  const HASH_E = 'd'.repeat(64)
  const auth = async (h: string) => (await db.query<{ r: { nome: string; escopo: string } | null }>('select autenticar_api_chave($1) as r', [h])).rows[0].r

  it('chave nasce de escrita por padrão (compatível com quem chama com 3 argumentos) e de leitura quando pedido', async () => {
    const e = (await db.query<{ r: { escopo: string } }>('select criar_api_cliente($1, $2, $3) as r', ['app-escrita', HASH_E, ADMIN])).rows[0].r
    const l = (await db.query<{ r: { escopo: string } }>('select criar_api_cliente($1, $2, $3, $4) as r', ['agente-leitura', HASH_L, ADMIN, 'leitura'])).rows[0].r
    expect([e.escopo, l.escopo]).toEqual(['escrita', 'leitura'])
    expect(await auth(HASH_E)).toEqual({ nome: 'app-escrita', escopo: 'escrita' })
    expect(await auth(HASH_L)).toEqual({ nome: 'agente-leitura', escopo: 'leitura' })
    expect(await auth('f'.repeat(64))).toBeNull()
  })

  it('a listagem mostra o escopo e chave revogada deixa de autenticar', async () => {
    const lista = (await db.query<{ r: { id: number; nome: string; escopo: string }[] }>('select listar_api_clientes($1) as r', [ADMIN])).rows[0].r
    expect(lista.find((x) => x.nome === 'agente-leitura')?.escopo).toBe('leitura')
    const id = lista.find((x) => x.nome === 'agente-leitura')!.id
    await db.query('select revogar_api_cliente($1::bigint, $2)', [id, ADMIN])
    expect(await auth(HASH_L)).toBeNull()
  })

  it('escopo inválido é recusado e só administrador cria chave de leitura', async () => {
    expect(camposComErro(await falha(db.query('select criar_api_cliente($1, $2, $3, $4)', ['escopo-ruim', 'e'.repeat(64), ADMIN, 'admin'])))).toContain('escopo')
    expect((await falha(db.query('select criar_api_cliente($1, $2, $3, $4)', ['intruso-leitura', 'e'.repeat(64), EDITOR, 'leitura'])))?.code).toBe('P0403')
  })

  it('perfil diretoria (migração 035): chave executivo é criada só por administrador e autentica com o próprio escopo', async () => {
    const HASH_X = '7'.repeat(64)
    const x = (await db.query<{ r: { escopo: string } }>('select criar_api_cliente($1, $2, $3, $4) as r', ['diretoria-claude', HASH_X, ADMIN, 'executivo'])).rows[0].r
    expect(x.escopo).toBe('executivo')
    expect(await auth(HASH_X)).toEqual({ nome: 'diretoria-claude', escopo: 'executivo' })
    expect((await falha(db.query('select criar_api_cliente($1, $2, $3, $4)', ['intruso-diretoria', 'b'.repeat(64), EDITOR, 'executivo'])))?.code).toBe('P0403')
    const lista = (await db.query<{ r: { nome: string; escopo: string }[] }>('select listar_api_clientes($1) as r', [ADMIN])).rows[0].r
    expect(lista.find((y) => y.nome === 'diretoria-claude')?.escopo).toBe('executivo')
  })

  it('o banco recusa escopo fora da lista direto na tabela', async () => {
    expect(await falha(db.query("update api_clientes set escopo = 'dono' where nome = 'app-escrita'"))).toBeTruthy()
  })
})
describe('validade da chave (migração 036): chaves de IA expiram e o administrador renova', () => {
  const auth = async (h: string) => (await db.query<{ r: { nome: string } | null }>('select autenticar_api_chave($1) as r', [h])).rows[0].r
  const HASH_V = '1'.repeat(64)
  const HASH_S = '2'.repeat(64)
  const idDe = async (nome: string) => (await db.query<{ r: { id: number; nome: string; expira_em: string | null }[] }>('select listar_api_clientes($1) as r', [ADMIN])).rows[0].r.find((x) => x.nome === nome)!

  it('com validade de 48 horas a chave expira em ~48 h; sem validade nunca expira', async () => {
    const c = (await db.query<{ r: { expira_em: string } }>('select criar_api_cliente($1, $2, $3, $4, $5) as r', ['ia-validade', HASH_V, ADMIN, 'executivo', 48])).rows[0].r
    const horas = (new Date(c.expira_em).getTime() - Date.now()) / 3_600_000
    expect(horas).toBeGreaterThan(47.9)
    expect(horas).toBeLessThanOrEqual(48)
    expect(await auth(HASH_V)).toEqual({ nome: 'ia-validade', escopo: 'executivo' })
    const s = (await db.query<{ r: { expira_em: string | null } }>('select criar_api_cliente($1, $2, $3, $4) as r', ['sistema-sem-validade', HASH_S, ADMIN, 'leitura'])).rows[0].r
    expect(s.expira_em).toBeNull()
  })

  it('chave vencida deixa de autenticar e a renovação do administrador a reativa', async () => {
    const { id } = await idDe('ia-validade')
    await db.query("update api_clientes set expira_em = now() - interval '1 minute' where id = $1", [id])
    expect(await auth(HASH_V)).toBeNull() // vencida: mesmo 401 de chave revogada
    const r = (await db.query<{ r: { expira_em: string } }>('select renovar_api_chave($1::bigint, $2) as r', [id, ADMIN])).rows[0].r
    expect((new Date(r.expira_em).getTime() - Date.now()) / 3_600_000).toBeGreaterThan(47.9)
    expect(await auth(HASH_V)).toMatchObject({ nome: 'ia-validade' })
  })

  it('renovação: só administrador, só chave com validade, nunca passa de 90 dias nem reativa revogada', async () => {
    const { id } = await idDe('ia-validade')
    expect((await falha(db.query('select renovar_api_chave($1::bigint, $2)', [id, EDITOR])))?.code).toBe('P0403')
    expect(camposComErro(await falha(db.query('select renovar_api_chave($1::bigint, $2)', [(await idDe('sistema-sem-validade')).id, ADMIN])))).toContain('chave')
    await db.query("update api_clientes set criado_em = now() - interval '89 days 12 hours' where id = $1", [id])
    expect(camposComErro(await falha(db.query('select renovar_api_chave($1::bigint, $2)', [id, ADMIN])))).toContain('chave') // 89,5 dias + 48 h > 90
    expect(camposComErro(await falha(db.query('select criar_api_cliente($1, $2, $3, $4, $5)', ['ia-ruim', '3'.repeat(64), ADMIN, 'executivo', 0])))).toContain('validade_horas')
    await db.query('select revogar_api_cliente($1::bigint, $2)', [id, ADMIN])
    expect(camposComErro(await falha(db.query('select renovar_api_chave($1::bigint, $2)', [id, ADMIN])))).toContain('chave') // revogada
  })
})

describe('criar_oportunidade_api: mesmo fluxo do cadastro manual', () => {
  it('cria como web, com autoria api:<cliente> e o solicitante; o cadastro manual não tem solicitante', async () => {
    const o = await api(opp({ status: 'Prospect' }), 'sistema-x', 'Maria (Contratos)')
    expect(o).toMatchObject({ fonte: 'web', criado_por: 'api:sistema-x', solicitante: 'Maria (Contratos)', versao: 1 })
    expect(String(o.codigo)).toMatch(/^\d{4}-\d{4}$/)
    const manual = await criar(db, opp({ status: 'Prospect' }))
    expect(manual.solicitante).toBeNull()
    expect(manual.criado_por).toBe(ADMIN)
    const outraApi = await api(opp(), 'sistema-x') // sem solicitante informado
    expect(outraApi.solicitante).toBeNull()
    expect(outraApi.data_distribuicao).toBeNull() // a API não preenche sozinha (o formulário web é que sugere o dia)
  })

  it('aplica as mesmas validações do cadastro manual (campos obrigatórios, listas, regras por status)', async () => {
    expect(camposComErro(await falha(api({ status: 'Go' })))).toEqual(expect.arrayContaining(['orgao', 'descritivo', 'data_pregao_dt']))
    expect(camposComErro(await falha(api(opp({ status: 'Inventado' }))))).toContain('status')
    expect(camposComErro(await falha(api(opp({ status: 'No Go' }))))).toEqual(expect.arrayContaining(['motivo_no_go', 'detalhe_no_go']))
    expect(camposComErro(await falha(api(opp({ sigla: 'x'.repeat(21) }))))).toContain('sigla')
    expect(camposComErro(await falha(api(opp({ duracao_contrato_meses: 601 }))))).toContain('duracao_contrato_meses')
  })

  it('solicitante com mais de 120 caracteres e cliente inválido são recusados', async () => {
    expect(camposComErro(await falha(api(opp(), 'sistema-x', 'x'.repeat(121))))).toContain('solicitante')
    expect((await falha(api(opp(), 'Cliente Inválido')))?.code).toBe('P0403')
  })

  it('o aviso de nova oportunidade entra na fila, como no cadastro manual', async () => {
    await db.query(`select salvar_email_config(true, ARRAY['Prospect'], '[{"email":"a@x.com"}]'::jsonb, $1, false)`, [ADMIN])
    const o = await api(opp({ status: 'Prospect' }), 'sistema-x', 'João')
    const fila = await db.query<{ tipo: string; situacao: string }>('select tipo, situacao from email_fila where oportunidade_id = $1', [o.id])
    expect(fila.rows).toEqual([{ tipo: 'nova', situacao: 'pendente' }])
  })
})

describe('idempotência (Idempotency-Key)', () => {
  it('repetir a chamada com a mesma chave devolve a mesma oportunidade, sem duplicar', async () => {
    const antes = Number((await db.query<{ n: string }>('select count(*) as n from oportunidades')).rows[0].n)
    const a = await api(opp({ descritivo: 'Idempotente' }), 'sistema-x', 'Ana', 'pedido-123')
    const b = await api(opp({ descritivo: 'Idempotente' }), 'sistema-x', 'Ana', 'pedido-123')
    expect(b.id).toBe(a.id)
    expect(b.idempotente).toBe(true)
    expect(a.idempotente).toBeUndefined()
    const depois = Number((await db.query<{ n: string }>('select count(*) as n from oportunidades')).rows[0].n)
    expect(depois - antes).toBe(1)
    const filas = Number((await db.query<{ n: string }>('select count(*) as n from email_fila where oportunidade_id = $1', [a.id])).rows[0].n)
    expect(filas).toBeLessThanOrEqual(1) // um único aviso
  })

  it('chaves diferentes criam oportunidades diferentes; a mesma chave em outro cliente também', async () => {
    const a = await api(opp(), 'sistema-x', null, 'k-1')
    const b = await api(opp(), 'sistema-x', null, 'k-2')
    const c = await api(opp(), 'outro-sistema', null, 'k-1')
    expect(new Set([a.id, b.id, c.id]).size).toBe(3)
  })

  it('falha de validação não consome a chave: a aplicação corrige e repete com a mesma chave', async () => {
    expect(await falha(api({ status: 'Go' }, 'sistema-x', null, 'k-corrige'))).not.toBeNull()
    const ok = await api(opp(), 'sistema-x', null, 'k-corrige')
    expect(ok.fonte).toBe('web')
    expect(ok.idempotente).toBeUndefined()
  })

  it('Idempotency-Key fora do tamanho é recusada', async () => {
    expect(camposComErro(await falha(api(opp(), 'sistema-x', null, 'x'.repeat(101))))).toContain('Idempotency-Key')
  })
})

describe('simular_oportunidade_api: testa sem sujar a base', () => {
  const simular = async (p: Record<string, unknown>, cliente = 'sistema-x', solicitante: string | null = null) =>
    (await db.query<{ o: Record<string, unknown> }>('select simular_oportunidade_api($1::jsonb, $2, $3) as o', [JSON.stringify(p), cliente, solicitante])).rows[0].o
  const contagens = async () =>
    (
      await db.query<Record<string, string>>(`select
        (select count(*) from oportunidades) oportunidades,
        (select count(*) from oportunidades_historico) historico,
        (select count(*) from email_fila) fila,
        (select count(*) from api_idempotencia) idem,
        (select coalesce(sum(ultimo), 0) from codigo_sequencia) sequencia`)
    ).rows[0]

  it('devolve a oportunidade como ficaria, marcada como simulada, e não grava nada (nem histórico, e-mail, chave de idempotência ou número do código)', async () => {
    await db.query(`select salvar_email_config(true, ARRAY['Prospect'], '[{"email":"a@x.com"}]'::jsonb, $1, false)`, [ADMIN])
    const antes = await contagens()
    const o = await simular(opp({ status: 'Prospect', data_pregao_dt: '2098-05-05' }), 'sistema-x', 'Maria')
    expect(o).toMatchObject({ simulado: true, fonte: 'web', criado_por: 'api:sistema-x', solicitante: 'Maria', versao: 1 })
    expect(String(o.codigo)).toMatch(/^2098-\d{4}$/)
    expect(await contagens()).toEqual(antes)
  })

  it('o código mostrado na simulação é o mesmo que a criação de verdade recebe em seguida', async () => {
    const dados = opp({ data_pregao_dt: '2097-03-03' })
    const simulada = await simular(dados)
    const real = await api(dados)
    expect(real.codigo).toBe(simulada.codigo)
    expect(real.simulado).toBeUndefined()
  })

  it('erros de validação saem iguais aos da criação de verdade e também não deixam rastro', async () => {
    const antes = await contagens()
    expect(camposComErro(await falha(simular({ status: 'Go' })))).toEqual(expect.arrayContaining(['orgao', 'descritivo', 'data_pregao_dt']))
    expect(camposComErro(await falha(simular(opp({ status: 'No Go' }))))).toEqual(expect.arrayContaining(['motivo_no_go', 'detalhe_no_go']))
    expect(await contagens()).toEqual(antes)
  })
})
