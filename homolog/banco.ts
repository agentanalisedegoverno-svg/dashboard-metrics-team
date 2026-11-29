/**
 * Banco da HOMOLOG: um Postgres de verdade em memória (PGlite), criado do zero com db/schema.sql + db/migrations/*.sql (as mesmas da
 * produção) e preenchido com as 10 oportunidades fictícias de homolog/semente.ts. Nada aqui encosta em banco real.
 *
 * Substitui `functions/_lib/banco.ts` SÓ no pacote da homolog (o plugin de construir.mjs troca o módulo); o código das rotas é o mesmo
 * da produção e continua usando a forma `sql\`...\`` (parâmetros sempre vinculados). O estado vive na memória: reiniciar o serviço
 * (ou POST /homolog/reiniciar) devolve os 10 exemplos.
 */
import { PGlite } from '@electric-sql/pglite'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aplicarSemente, type ResumoSemente } from './semente.ts'

/** Lista -> literal de array do Postgres (`{"Go","No Go"}`); o driver da produção faz o mesmo (functions/_lib/banco.ts). */
const serializarArrayTexto = (x: unknown[]) =>
  `{${x.map((v) => (v === null ? 'NULL' : `"${String(v).replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`)).join(',')}}`

const RAIZ_DB = join(process.cwd(), 'db')

/** Tira as linhas de comentário antes de separar (o cabeçalho da 001 cita ";;" num comentário). */
const instrucoes = (arquivo: string) =>
  readFileSync(arquivo, 'utf8')
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(';;')
    .map((s) => s.trim())
    .filter(Boolean)

/** Onde o build guarda o banco já com schema e migrações (ver `gerarBase`). */
const ARQUIVO_BASE = join(process.cwd(), 'homolog', 'dist', 'base.tgz')

/** Aplica schema + migrações (mesma ordem e separador `;;` da produção). É a parte PESADA: no plano grátis do Render (512 MB) fazer isto
 *  na subida estoura a memória, por isso o build faz uma vez e guarda o resultado (`gerarBase`); a subida só carrega. */
async function prepararBase(db: PGlite) {
  await db.exec('CREATE ROLE radar_leitor NOLOGIN; CREATE ROLE radar_escritor NOLOGIN; CREATE ROLE radar_backup NOLOGIN;')
  await db.exec(readFileSync(join(RAIZ_DB, 'schema.sql'), 'utf8'))
  const migracoes = readdirSync(join(RAIZ_DB, 'migrations')).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort()
  for (const f of migracoes) {
    for (const s of instrucoes(join(RAIZ_DB, 'migrations', f))) {
      try {
        await db.exec(s)
      } catch (e) {
        throw new Error(`Falha em ${f}: ${(e as Error).message}`, { cause: e })
      }
    }
  }
}

/** Roda no BUILD (`node homolog/dist/servidor.mjs --gerar-base`): cria o banco sem dados e guarda um instantâneo para a subida. */
export async function gerarBase() {
  const db = new PGlite()
  await prepararBase(db)
  const arquivo = await db.dumpDataDir('gzip')
  writeFileSync(ARQUIVO_BASE, Buffer.from(await arquivo.arrayBuffer()))
  await db.close()
  console.log(JSON.stringify({ evt: 'homolog-base-gerada', bytes: statSync(ARQUIVO_BASE).size }))
}

/** Abre o banco (do instantâneo do build, se existir; senão cria do zero, como nos testes) e semeia os dados fictícios. */
export async function criarBancoHomolog(hoje = new Date()): Promise<{ db: PGlite; resumo: ResumoSemente }> {
  let db: PGlite
  if (existsSync(ARQUIVO_BASE)) {
    db = new PGlite({ loadDataDir: new Blob([readFileSync(ARQUIVO_BASE)]) })
  } else {
    db = new PGlite()
    await prepararBase(db)
  }
  const resumo = await aplicarSemente(async (texto, parametros) => (await db.query<Record<string, unknown>>(texto, parametros)).rows, hoje)
  return { db, resumo }
}

let atual: Promise<PGlite> | null = null

/** (Re)cria o banco, fechando o antigo (cada PGlite ocupa ~300 MB: sem fechar, cada "Restaurar" somaria outro banco ao processo). */
export function iniciarBanco(hoje = new Date()): Promise<PGlite> {
  const anterior = atual
  const novo = (async () => {
    // O antigo fecha ANTES de o novo nascer: dois bancos juntos estouram os 512 MB do plano grátis. Quem chegar nesse intervalo
    // espera (`bancoPronto` devolve esta mesma promessa).
    const velho = await anterior?.catch(() => null)
    await velho?.close().catch(() => undefined)
    const r = await criarBancoHomolog(hoje)
    console.log(JSON.stringify({ evt: 'homolog-banco', criadas: r.resumo.criadas, arquivadas: r.resumo.arquivadas }))
    return r.db
  })()
  atual = novo
  return novo
}
export const bancoPronto = () => atual ?? iniciarBanco()

/** O que o driver `postgres` devolve e o código das rotas espera: bigint e numeric chegam como TEXTO; json/arrays já vêm convertidos. */
function normalizar(valor: unknown): unknown {
  return typeof valor === 'bigint' ? valor.toString() : valor
}

/** Parâmetro do driver `postgres` -> parâmetro do PGlite (objeto vira JSON, lista vira literal de array do Postgres). */
function parametro(v: unknown): unknown {
  if (v === undefined) return null
  if (v === null || v instanceof Date) return v
  if (Array.isArray(v)) return serializarArrayTexto(v)
  if (typeof v === 'object') return JSON.stringify(v)
  return v
}

export type SqlHomolog = (partes: TemplateStringsArray, ...valores: unknown[]) => Promise<Record<string, unknown>[]>

/** Mesma forma de `conectar` da produção (`sql\`select ${x}\``), mas sem URL nem opções: só há um banco, o da memória. */
export function conectar(): SqlHomolog {
  return async (partes, ...valores) => {
    const texto = partes.reduce((acc, parte, i) => acc + parte + (i < valores.length ? `$${i + 1}` : ''), '')
    const db = await bancoPronto()
    const { rows, affectedRows } = await db.query<Record<string, unknown>>(texto, valores.map(parametro))
    const linhas = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, normalizar(v)])))
    return Object.assign(linhas, { count: affectedRows ?? linhas.length })
  }
}
