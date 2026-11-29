// Monta o pacote do servidor da HOMOLOG: homolog/dist/servidor.mjs (docs/HOMOLOG.md).
//
// 1) Lê a pasta functions/api e gera a lista de rotas (o mesmo código da produção, sem copiar nada).
// 2) Empacota com esbuild trocando, SÓ neste pacote, functions/_lib/banco.ts e access.ts pelos de homolog/ (banco em memória e acesso
//    aberto). A produção (Cloudflare) não passa por aqui e continua usando os originais.
// O PGlite fica de fora do pacote (carrega arquivos .wasm da própria pasta em node_modules), por isso o serviço roda no mesmo
// diretório onde o `npm ci` foi feito.
import { build } from 'esbuild'
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const raiz = resolve(import.meta.dirname, '..')
const pastaApi = join(raiz, 'functions', 'api')
const gerado = join(raiz, 'homolog', '.gerado')

export function listarRotas(pasta = pastaApi) {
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

const arquivos = listarRotas()
const rotas = arquivos.filter((a) => a !== '_middleware.ts')
const temMiddleware = arquivos.includes('_middleware.ts')

mkdirSync(gerado, { recursive: true })
const importar = (arq, i) => `import * as r${i} from ${JSON.stringify('../../functions/api/' + arq)}`
const entrada = [
  `import { iniciar } from '../servidor.ts'`,
  `import { gerarBase } from '../banco.ts'`,
  ...rotas.map(importar),
  temMiddleware ? `import * as mw from '../../functions/api/_middleware.ts'` : '',
  // Modo do build: só gera o instantâneo do banco (schema + migrações) e sai. Sem o argumento, sobe o servidor.
  `if (process.argv.includes('--gerar-base')) {`,
  `  await gerarBase()`,
  `} else {`,
  `  iniciar({`,
  `    rotas: [${rotas.map((a, i) => `{ arquivo: ${JSON.stringify(a)}, modulo: r${i} as never }`).join(', ')}],`,
  `    middleware: ${temMiddleware ? '(mw as never)' : 'null'},`,
  `  })`,
  `}`,
].join('\n')
writeFileSync(join(gerado, 'entrada.ts'), entrada)

const troca = {
  [join(raiz, 'functions', '_lib', 'banco.ts')]: join(raiz, 'homolog', 'banco.ts'),
  [join(raiz, 'functions', '_lib', 'access.ts')]: join(raiz, 'homolog', 'acesso.ts'),
}

/** Troca banco e access, mas só para quem vem de fora de homolog/ (homolog/banco.ts importa o banco original de propósito). */
const plugin = {
  name: 'troca-banco-e-acesso',
  setup(b) {
    b.onResolve({ filter: /(^|\/)(banco|access)(\.ts)?$/ }, (args) => {
      if (!args.path.startsWith('.') || !args.importer) return null
      if (args.importer.startsWith(join(raiz, 'homolog'))) return null
      const alvo = resolve(dirname(args.importer), args.path.endsWith('.ts') ? args.path : args.path + '.ts')
      return troca[alvo] ? { path: troca[alvo] } : null
    })
  },
}

await build({
  entryPoints: [join(gerado, 'entrada.ts')],
  outfile: join(raiz, 'homolog', 'dist', 'servidor.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['@electric-sql/pglite'],
  plugins: [plugin],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
})
console.log(`Homolog: ${rotas.length} rotas empacotadas em homolog/dist/servidor.mjs`)
