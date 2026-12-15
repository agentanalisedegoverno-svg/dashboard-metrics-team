// Monta o pacote de deploy do servidor próprio: servidor/pacote/radar-onprem-<versao>.tar.gz (+ .sha256).
//
// Pré-requisitos (o workflow "Pacote on-prem" faz nesta ordem): `npm run build` (front em dist/) e `npm run build:onprem` (servidor/dist).
// Uso: node servidor/empacotar.mjs <versao>        ex.: node servidor/empacotar.mjs onprem-12-a1b2c3d
//
// Conteúdo do pacote (o servidor não precisa de npm nem de node_modules):
//   VERSAO            nome da versão (igual à tag da release)
//   dist/             o front
//   app/servidor.mjs  o servidor
//   app/tarefas/      expurgo, e-mails e monitor (um arquivo cada)
//   db/               schema.sql e migrations/
//   deploy/onprem/    scripts e unidades do systemd (instalar.sh copia para o lugar certo)
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'

const raiz = resolve(import.meta.dirname, '..')
const versao = process.argv[2]
if (!versao || !/^onprem-[A-Za-z0-9._-]+$/.test(versao)) {
  console.error('Informe a versão no formato onprem-<algo> (ex.: onprem-12-a1b2c3d).')
  process.exit(2)
}
for (const exigido of ['dist/index.html', 'servidor/dist/servidor.mjs', 'servidor/dist/tarefas/enviar-emails.mjs']) {
  if (!existsSync(join(raiz, exigido))) {
    console.error(`Falta ${exigido}. Rode "npm run build" e "npm run build:onprem" antes.`)
    process.exit(2)
  }
}

const pasta = join(raiz, 'servidor', 'pacote')
const montagem = join(pasta, 'montagem', 'radar-onprem')
rmSync(pasta, { recursive: true, force: true })
mkdirSync(join(montagem, 'app'), { recursive: true })

writeFileSync(join(montagem, 'VERSAO'), versao + '\n')
cpSync(join(raiz, 'dist'), join(montagem, 'dist'), { recursive: true })
cpSync(join(raiz, 'servidor', 'dist', 'servidor.mjs'), join(montagem, 'app', 'servidor.mjs'))
cpSync(join(raiz, 'servidor', 'dist', 'tarefas'), join(montagem, 'app', 'tarefas'), { recursive: true })
cpSync(join(raiz, 'db', 'schema.sql'), join(montagem, 'db', 'schema.sql'))
cpSync(join(raiz, 'db', 'migrations'), join(montagem, 'db', 'migrations'), { recursive: true })
cpSync(join(raiz, 'deploy', 'onprem'), join(montagem, 'deploy', 'onprem'), { recursive: true })

const arquivo = `radar-${versao}.tar.gz`
// `tar` existe no Linux e no Windows 10+; --owner/--group evitam levar o dono da máquina de build.
const opcoesDono = process.platform === 'win32' ? [] : ['--owner=0', '--group=0']
execFileSync('tar', ['-czf', join(pasta, arquivo), ...opcoesDono, '-C', join(pasta, 'montagem'), 'radar-onprem'], { stdio: 'inherit' })
rmSync(join(pasta, 'montagem'), { recursive: true, force: true })

const soma = createHash('sha256').update(readFileSync(join(pasta, arquivo))).digest('hex')
writeFileSync(join(pasta, `${arquivo}.sha256`), `${soma}  ${arquivo}\n`)
console.log(`Pacote: servidor/pacote/${arquivo}\nSHA-256: ${soma}`)
