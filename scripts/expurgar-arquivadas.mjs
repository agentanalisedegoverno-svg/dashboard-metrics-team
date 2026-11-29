// Expurgo das oportunidades arquivadas. Roda no GitHub Actions (workflow "Expurgo de arquivadas"), todo dia; a função do banco
// (expurgar_arquivadas, migração 030) só age quando passaram 10 dias do último registro.
//
// Variáveis de ambiente:
//   DATABASE_URL_EXPURGO     string do papel radar_expurgo (só pode executar a função; não lê nem apaga tabela direto)
//   EXPURGO_REAL             "true" liga o APAGAMENTO REAL. Qualquer outro valor (ou ausente) = SIMULAÇÃO: só conta, não apaga.
//   EXPURGO_DIAS             retenção: apaga o que está arquivado há N dias ou mais (padrão 10; mínimo 7)
//   EXPURGO_INTERVALO_DIAS   intervalo entre execuções (padrão 10; 0 = executar agora)
//
// Uso: node scripts/expurgar-arquivadas.mjs [--forcar]
//   --forcar  ignora o intervalo (execução manual).
//
// O log do GitHub pode ser PÚBLICO: aqui só saem contagens, nunca dados das oportunidades.
import { appendFileSync } from 'node:fs'
import { conectar } from './banco.mjs'
import { lerConfigExpurgo, resumirExpurgo } from '../functions/_lib/expurgo.ts'

const url = process.env.DATABASE_URL_EXPURGO
if (!url) {
  console.error('Falta DATABASE_URL_EXPURGO.')
  process.exit(2)
}

let config
try {
  config = lerConfigExpurgo(process.env, process.argv.includes('--forcar'))
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exit(2)
}

const sql = conectar(url)
try {
  const [{ r }] = await sql`select expurgar_arquivadas(${config.dias}::int, ${!config.real}::boolean, ${config.intervaloDias}::int) as r`
  const linhas = resumirExpurgo(r)
  for (const l of linhas) console.log(l)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Expurgo de arquivadas\n\n${linhas.map((l) => `- ${l}`).join('\n')}\n`)
} catch (e) {
  // Só o tipo do erro: a mensagem do banco pode citar nomes de papel ou de tabela.
  console.error('Falha no expurgo:', e?.code ?? e?.name ?? 'erro desconhecido')
  process.exitCode = 1
} finally {
  await sql.end({ timeout: 5 })
}
