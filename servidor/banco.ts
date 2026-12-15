/**
 * Conexão com o Postgres do servidor próprio. Substitui `functions/_lib/banco.ts` SÓ no pacote on-prem (plugin de construir.mjs).
 *
 * Diferenças para o original (feito para o Cloudflare Workers, um cliente por requisição):
 *  - um conjunto de conexões COMPARTILHADO por URL, reaproveitado entre requisições (o processo é de longa duração);
 *  - TLS configurável: `DATABASE_SSL` = disable (banco na mesma máquina) | require | verify (exige `DATABASE_SSL_CA`).
 * A forma `sql\`...\`` (parâmetros sempre vinculados) e os conversores de JSON e de array são os mesmos do original.
 */
import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { parseArrayTexto, serializarArrayTexto, serializarJson } from '../functions/_lib/banco.ts'

export { parseArrayTexto, serializarArrayTexto, serializarJson }

function ssl(): false | 'require' | { ca: string; rejectUnauthorized: true } {
  const modo = (process.env.DATABASE_SSL ?? 'require').toLowerCase()
  if (modo === 'disable') return false
  if (modo === 'verify') {
    const ca = process.env.DATABASE_SSL_CA
    if (!ca) throw new Error('DATABASE_SSL=verify exige DATABASE_SSL_CA (caminho do certificado da autoridade certificadora).')
    return { ca: readFileSync(ca, 'utf8'), rejectUnauthorized: true }
  }
  return 'require'
}

const conjuntos = new Map<string, ReturnType<typeof postgres>>()

/** O segundo argumento existe só por compatibilidade com o original (Hyperdrive não existe aqui). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function conectar(url: string, _opcoes: { hyperdrive?: boolean } = {}) {
  let sql = conjuntos.get(url)
  if (!sql) {
    sql = postgres(url, {
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      ssl: ssl(),
      prepare: false,
      fetch_types: false,
      idle_timeout: 30,
      connect_timeout: 10,
      max_lifetime: 1800,
      connection: { application_name: 'radar-prevendas' },
      types: {
        json: { to: 114, from: [114, 3802], serialize: serializarJson, parse: (x: string) => JSON.parse(x) },
        textArray: { to: 1009, from: [1009, 1015], serialize: serializarArrayTexto, parse: parseArrayTexto },
      },
    })
    conjuntos.set(url, sql)
  }
  return sql
}

/** Encerra todas as conexões (desligamento limpo do serviço). */
export async function encerrarConexoes(): Promise<void> {
  await Promise.allSettled([...conjuntos.values()].map((s) => s.end({ timeout: 5 })))
  conjuntos.clear()
}
