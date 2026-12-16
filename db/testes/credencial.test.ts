/** Login local (migração 031): senhas por pessoa, só por funções, só para usuário ativo; administrador define temporária. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ADMIN, EDITOR, VISUALIZADOR, como, criarBanco, falha, type Db } from './banco.ts'

const H1 = 'scrypt$16384$8$1$c2FsdHNhbHRzYWx0c2E$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g'
const H2 = 'scrypt$16384$8$1$b3V0cm9zYWx0b3V0cm8$b3V0cm9oYXNob3V0cm9oYXNob3V0cm9oYXNob3V0cm8'
let db: Db
beforeAll(async () => { db = await criarBanco() }, 120_000)
afterAll(async () => { await db.close() })

const obter = (email: string) => como(db, 'radar_app', async () => (await db.query<{ r: { hash: string; trocar: boolean } | null }>('select obter_credencial_local($1) as r', [email])).rows[0].r)
const trocar = (email: string, hash: string) => como(db, 'radar_app', () => db.query('select trocar_credencial_local($1, $2)', [email, hash]))
const redefinir = (alvo: string, hash: string, por: string) => como(db, 'radar_app', () => db.query('select redefinir_credencial_local($1, $2, $3)', [alvo, hash, por]))

describe('credenciais locais', () => {
  it('sem credencial devolve null (igual a usuário inexistente)', async () => {
    expect(await obter(EDITOR)).toBeNull()
    expect(await obter('ninguem@ctctech.com.br')).toBeNull()
  })

  it('a pessoa define a própria senha; o e-mail não diferencia maiúsculas e a senha não precisa ser trocada', async () => {
    await trocar(EDITOR.toUpperCase(), H1)
    expect(await obter(EDITOR)).toEqual({ hash: H1, trocar: false })
  })

  it('administrador define temporária (obriga a troca); quem não é administrador não consegue', async () => {
    const proibido = await falha(redefinir(EDITOR, H2, VISUALIZADOR))
    expect(proibido?.code).toBe('P0403')
    expect(await obter(EDITOR)).toEqual({ hash: H1, trocar: false })
    await redefinir(EDITOR, H2, ADMIN)
    expect(await obter(EDITOR)).toEqual({ hash: H2, trocar: true })
    await trocar(EDITOR, H1)
    expect(await obter(EDITOR)).toEqual({ hash: H1, trocar: false })
  })

  it('usuário inativo ou inexistente não tem credencial nem a recebe', async () => {
    expect((await falha(trocar('ninguem@ctctech.com.br', H1)))?.code).toBe('P0404')
    expect((await falha(redefinir('ninguem@ctctech.com.br', H1, ADMIN)))?.code).toBe('P0404')
    await db.exec(`update usuarios set ativo = false where email = '${EDITOR}'`)
    expect(await obter(EDITOR)).toBeNull()
    await db.exec(`update usuarios set ativo = true where email = '${EDITOR}'`)
    expect(await obter(EDITOR)).toEqual({ hash: H1, trocar: false })
  })

  it('só aceita hash no formato esperado (nunca senha em texto puro)', async () => {
    expect((await falha(trocar(EDITOR, 'senha-em-texto-puro')))?.message).toMatch(/credenciais_locais_senha_hash_check|check/i)
  })

  it('nenhum papel lê ou escreve a tabela direto', async () => {
    for (const papel of ['radar_app', 'radar_leitor', 'radar_escritor']) {
      const f = await como(db, papel, () => falha(db.query('select * from credenciais_locais')))
      expect(f, papel).not.toBeNull()
    }
  })

  it('esvaziar `usuarios` (cópia do Azure) não apaga as senhas', async () => {
    const antes = await db.query<{ n: number }>('select count(*)::int as n from credenciais_locais')
    await db.exec('truncate usuarios cascade')
    const depois = await db.query<{ n: number }>('select count(*)::int as n from credenciais_locais')
    expect(depois.rows[0].n).toBe(antes.rows[0].n)
  })
})
