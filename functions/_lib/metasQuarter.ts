/** Casos de uso da meta do quarter: qualquer pessoa autenticada le; so administrador grava ou exclui (a regra mora no banco). */
import { metaQuarterInput } from '../../src/domain/metaQuarter.ts'
import { errosZod } from '../../src/domain/oportunidade.ts'
import type { Sql } from './cadastro.ts'
import { erroBanco, send } from './http.ts'

export async function listarMetasQuarter(sql: Sql) {
  const [r] = (await sql`select listar_metas_quarter() as j`) as { j?: unknown }[]
  return send(200, { metas: Array.isArray(r?.j) ? r.j : [] })
}

export async function salvarMetaQuarter(sql: Sql, email: string, corpo: unknown) {
  const parsed = metaQuarterInput.safeParse(corpo)
  if (!parsed.success) return send(422, { error: 'Dados inválidos.', erros: errosZod(parsed.error) })
  const m = parsed.data
  try {
    await sql`select salvar_meta_quarter(${m.ano}, ${m.trimestre}, ${m.titulo}, ${m.valor_meta}, ${m.qtd_meta}, ${m.observacao}, ${email})`
    return send(200, { ok: true })
  } catch (e) {
    return erroBanco(e)
  }
}

export async function excluirMetaQuarter(sql: Sql, email: string, url: string) {
  const q = new URL(url).searchParams
  const ano = Number(q.get('ano'))
  const trimestre = Number(q.get('trimestre'))
  if (!Number.isInteger(ano) || !Number.isInteger(trimestre) || trimestre < 1 || trimestre > 4) {
    return send(422, { error: 'Dados inválidos.', erros: [{ campo: 'trimestre', mensagem: 'Informe ano e trimestre (1 a 4).' }] })
  }
  try {
    await sql`select excluir_meta_quarter(${ano}, ${trimestre}, ${email})`
    return send(200, { ok: true })
  } catch (e) {
    return erroBanco(e)
  }
}
