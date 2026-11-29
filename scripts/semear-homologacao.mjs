// Carga de dados FICTÍCIOS na HOMOLOGAÇÃO (workflow "Pipeline", job "Homologação"). Docs: docs/HOMOLOGACAO.md.
//
// Variáveis de ambiente:
//   DATABASE_URL_HML   string do dono do banco radar_hml (o mesmo login que aplica as migrações da homologação)
//
// TRAVA: antes de QUALQUER escrita confere `current_database()`; se não for radar_hml, recusa e não altera nada. Nunca roda na produção.
// Renova a carga a cada execução (apaga só o que a semente criou e recria a partir de hoje); o que outra pessoa cadastrou fica.
// O log do GitHub pode ser PÚBLICO: aqui só saem contagens.
import { conectar } from './banco.mjs'
import { BANCO_HOMOLOGACAO } from '../functions/_lib/ambiente.ts'
import { aplicarSemente } from '../functions/_lib/sementeHml.ts'

const url = process.env.DATABASE_URL_HML
if (!url) {
  console.error('Falta DATABASE_URL_HML.')
  process.exit(2)
}

const sql = conectar(url)
try {
  const [{ banco }] = await sql`select current_database() as banco`
  if (banco !== BANCO_HOMOLOGACAO) {
    console.error(`Recusado: a URL aponta para o banco "${banco}"; a carga só roda em ${BANCO_HOMOLOGACAO}. Nada foi alterado.`)
    process.exitCode = 3
  } else {
    const r = await sql.begin((tx) => aplicarSemente((texto, parametros) => tx.unsafe(texto, parametros ?? []), new Date()))
    const linhas = [`Carga de homologação: ${r.criadas} oportunidades fictícias criadas (${r.arquivadas} arquivadas), ${r.removidas} da carga anterior removidas.`]
    for (const l of linhas) console.log(l)
    if (process.env.GITHUB_STEP_SUMMARY) {
      const { appendFileSync } = await import('node:fs')
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Carga de homologação\n\n${linhas.map((l) => `- ${l}`).join('\n')}\n`)
    }
  }
} catch (e) {
  // Só o tipo do erro: a mensagem do banco pode citar nomes de papel ou de tabela.
  console.error('Falha na carga de homologação:', e?.code ?? e?.name ?? 'erro desconhecido')
  process.exitCode = 1
} finally {
  await sql.end({ timeout: 5 })
}
