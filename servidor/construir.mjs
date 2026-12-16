// Monta o pacote do servidor próprio (on-prem): servidor/dist/servidor.mjs e servidor/dist/tarefas/*.mjs (docs/ONPREM.md).
//
// 1) Lê functions/api e gera a lista de rotas (o mesmo código da produção, sem copiar nada), mais os proxies de fontes públicas
//    (/pncp, /comprasgov, /conlicitacao), que na Cloudflare ficam fora de functions/api.
// 2) Empacota com esbuild trocando, SÓ neste pacote, functions/_lib/banco.ts e access.ts pelos de servidor/ (conexões compartilhadas
//    e login Microsoft). A produção (Cloudflare) não passa por aqui e continua usando os originais.
// 3) Empacota as tarefas agendadas (expurgo, e-mails, monitor) em arquivos únicos: o servidor não precisa de npm nem de node_modules.
import { build } from 'esbuild'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const raiz = resolve(import.meta.dirname, '..')
const gerado = join(raiz, 'servidor', '.gerado')
const saida = join(raiz, 'servidor', 'dist')

export function listarRotas(pasta) {
  const out = []
  const andar = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const caminho = join(dir, e.name)
      if (e.isDirectory()) andar(caminho)
      else if (/\.ts$/.test(e.name) && !/\.(test|perf)\.ts$/.test(e.name)) out.push(relative(pasta, caminho).split('\\').join('/'))
    }
  }
  andar(pasta)
  return out.sort()
}

const pastaApi = join(raiz, 'functions', 'api')
const arquivosApi = listarRotas(pastaApi)
const rotasApi = arquivosApi.filter((a) => a !== '_middleware.ts')
const temMiddleware = arquivosApi.includes('_middleware.ts')
// Proxies fora de /api (na Cloudflare são functions/pncp, functions/comprasgov e functions/conlicitacao.ts).
const rotasFontes = ['pncp/[[path]].ts', 'comprasgov/[[path]].ts', 'conlicitacao.ts']

mkdirSync(gerado, { recursive: true })
const importar = (base, arq, i, prefixo) => `import * as ${prefixo}${i} from ${JSON.stringify(`../../functions/${base}${arq}`)}`
const entrada = [
  `import { iniciar, lerConfiguracao } from '../servidor.ts'`,
  ...rotasApi.map((a, i) => importar('api/', a, i, 'a')),
  ...rotasFontes.map((a, i) => importar('', a, i, 'f')),
  temMiddleware ? `import * as mw from '../../functions/api/_middleware.ts'` : '',
  `const config = lerConfiguracao(process.env)`,
  `iniciar({`,
  `  rotasApi: [${rotasApi.map((a, i) => `{ arquivo: ${JSON.stringify(a)}, modulo: a${i} as never }`).join(', ')}],`,
  `  middlewareApi: ${temMiddleware ? '(mw as never)' : 'null'},`,
  `  rotasFontes: [${rotasFontes.map((a, i) => `{ arquivo: ${JSON.stringify(a)}, modulo: f${i} as never }`).join(', ')}],`,
  `}, config)`,
].join('\n')
writeFileSync(join(gerado, 'entrada.ts'), entrada)

const troca = {
  [join(raiz, 'functions', '_lib', 'banco.ts')]: join(raiz, 'servidor', 'banco.ts'),
  [join(raiz, 'functions', '_lib', 'access.ts')]: join(raiz, 'servidor', 'acesso-entra.ts'),
}

/** Troca banco e access, mas só para quem vem de fora de servidor/ (servidor/banco.ts importa o banco original de propósito). */
const plugin = {
  name: 'troca-banco-e-acesso',
  setup(b) {
    b.onResolve({ filter: /(^|\/)(banco|access)(\.ts)?$/ }, (args) => {
      if (!args.path.startsWith('.') || !args.importer) return null
      if (args.importer.startsWith(join(raiz, 'servidor'))) return null
      const alvo = resolve(dirname(args.importer), args.path.endsWith('.ts') ? args.path : args.path + '.ts')
      return troca[alvo] ? { path: troca[alvo] } : null
    })
  },
}

const comum = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
}

await build({ ...comum, entryPoints: [join(gerado, 'entrada.ts')], outfile: join(saida, 'servidor.mjs'), plugins: [plugin] })

// Tarefas agendadas: usam scripts/banco.mjs (TLS configurável por DATABASE_SSL) e o código compartilhado de functions/_lib.
const tarefas = {
  'expurgar-arquivadas': 'scripts/expurgar-arquivadas.mjs',
  'enviar-emails': 'scripts/enviar-emails.mjs',
  'monitor-licitacoes': 'scripts/monitor-licitacoes.mjs',
}
for (const [nome, arquivo] of Object.entries(tarefas)) {
  await build({ ...comum, entryPoints: [join(raiz, arquivo)], outfile: join(saida, 'tarefas', `${nome}.mjs`) })
}
// Comando do operador: define a senha de uma pessoa no login local (instalado como /usr/local/sbin/radar-senha).
await build({ ...comum, entryPoints: [join(raiz, 'servidor', 'definir-senha.ts')], outfile: join(saida, 'tarefas', 'definir-senha.mjs') })
console.log(`Servidor próprio: ${rotasApi.length} rotas de API, ${rotasFontes.length} de fontes e ${Object.keys(tarefas).length} tarefas empacotadas em servidor/dist.`)
