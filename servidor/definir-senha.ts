/**
 * Define a senha de uma pessoa no login local (AUTENTICACAO=local), pelo servidor: `sudo radar-senha pessoa@ctctech.com.br`.
 * Serve para a PRIMEIRA senha (de um administrador) e para recuperar acesso; depois cada pessoa troca a própria e os administradores
 * redefinem as demais em /auth/admin. A senha é pedida no terminal (não aparece na tela nem vai para a linha de comando ou o histórico)
 * e só o hash chega ao banco. Empacotado em servidor/dist/tarefas/definir-senha.mjs.
 */
import { conectar, encerrarConexoes } from './banco.ts'
import { gerarHash, validarNovaSenha } from './senha.ts'

function lerOculto(pergunta: string): Promise<string> {
  return new Promise((ok, erro) => {
    const { stdin, stderr } = process
    if (!stdin.isTTY) {
      let dados = ''
      stdin.setEncoding('utf8')
      stdin.on('data', (d) => { dados += d })
      stdin.on('end', () => ok(dados.split(/\r?\n/)[0] ?? ''))
      stdin.on('error', erro)
      return
    }
    stderr.write(pergunta)
    let senha = ''
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    const fim = () => { stdin.setRawMode(false); stdin.pause(); stdin.off('data', aoReceber); stderr.write('\n') }
    const aoReceber = (tecla: string) => {
      for (const ch of tecla) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') { fim(); return ok(senha) }
        if (ch === '\u0003') { fim(); return erro(new Error('Cancelado.')) }
        if (ch === '\u007f' || ch === '\b') senha = senha.slice(0, -1)
        else senha += ch
      }
    }
    stdin.on('data', aoReceber)
  })
}

async function principal() {
  const email = (process.argv[2] ?? '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('Uso: radar-senha pessoa@ctctech.com.br')
  const url = process.env.DATABASE_URL_APP
  if (!url) throw new Error('DATABASE_URL_APP não definido (/etc/radar/radar.env).')
  const nova = await lerOculto(`Nova senha de ${email} (mínimo 10 caracteres): `)
  if (process.stdin.isTTY) {
    const de_novo = await lerOculto('Repita a senha: ')
    if (de_novo !== nova) throw new Error('As senhas são diferentes. Nada foi alterado.')
  }
  const motivo = validarNovaSenha(nova, email)
  if (motivo) throw new Error(motivo)
  const sql = conectar(url)
  await sql`select trocar_credencial_local(${email}, ${await gerarHash(nova)})`
  console.log(`Senha de ${email} definida.`)
}

principal()
  .catch((e) => {
    console.error(`Erro: ${e instanceof Error ? e.message : 'desconhecido'}`)
    process.exitCode = 1
  })
  .finally(() => encerrarConexoes())
