#!/usr/bin/env node
/**
 * Cobra a atualização do roadmap (docs/ROADMAP.md): se um push ou PR altera arquivos da solução, o mesmo conjunto de
 * mudanças precisa tocar em docs/ROADMAP.md. Regra completa no topo do roadmap ("Regra de governança").
 *
 * Variáveis: BASE_SHA (commit anterior ao push, ou base do PR) e HEAD_SHA (padrão HEAD).
 * Sem BASE_SHA (execução manual, rollback, branch nova) não há o que comparar e o script passa.
 * Exceção rara: `[sem-roadmap]` na mensagem de qualquer commit do intervalo (fica visível no histórico).
 */
import { execFileSync } from 'node:child_process'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim()

/** Caminhos que contam como "alteração na solução". Documentação, testes isolados e dependências automáticas não contam. */
export const ALTERA_SOLUCAO = /^(src|functions|servidor|deploy|scripts|planner-auto|mcp\/src|db\/migrations|\.github\/workflows)\/|^db\/schema\.sql$|^(index\.html|vite\.config\.ts|wrangler\.toml)$/
export const SO_TESTE = /(\.test\.[cm]?[jt]sx?$|\.spec\.[cm]?[jt]sx?$|\/testes\/|\.snap$)/
export const ROADMAP = 'docs/ROADMAP.md'

/** Devolve { exige, motivo, arquivos } para a lista de arquivos alterados. */
export function avaliar(arquivos, mensagens = '') {
  const solucao = arquivos.filter((f) => ALTERA_SOLUCAO.test(f) && !SO_TESTE.test(f))
  if (solucao.length === 0) return { exige: false, ok: true, motivo: 'nenhum arquivo da solução alterado', arquivos: solucao }
  if (arquivos.includes(ROADMAP)) return { exige: true, ok: true, motivo: 'roadmap atualizado junto', arquivos: solucao }
  if (/\[sem-roadmap\]/i.test(mensagens)) return { exige: true, ok: true, motivo: 'dispensado com [sem-roadmap] na mensagem do commit', arquivos: solucao }
  return { exige: true, ok: false, motivo: 'a solução mudou e o roadmap não', arquivos: solucao }
}

function principal() {
  const base = process.env.BASE_SHA ?? ''
  const head = process.env.HEAD_SHA || 'HEAD'
  if (!base || /^0+$/.test(base)) {
    console.log('Roadmap: sem commit de base para comparar (execução manual ou branch nova); verificação ignorada.')
    return 0
  }
  let arquivos
  let mensagens
  try {
    arquivos = git('diff', '--name-only', `${base}..${head}`).split('\n').filter(Boolean)
    mensagens = git('log', '--format=%B', `${base}..${head}`)
  } catch (e) {
    console.log(`Roadmap: não consegui comparar ${base}..${head} (${e.message.split('\n')[0]}); verificação ignorada.`)
    return 0
  }
  const r = avaliar(arquivos, mensagens)
  if (r.ok) {
    console.log(`Roadmap: ok (${r.motivo}).`)
    return 0
  }
  console.error('::error title=Roadmap desatualizado::A solução foi alterada, mas docs/ROADMAP.md não.')
  console.error('Roadmap desatualizado: este conjunto de mudanças altera a solução e não atualiza docs/ROADMAP.md.')
  console.error('Arquivos que exigem a atualização:\n  ' + r.arquivos.slice(0, 20).join('\n  ') + (r.arquivos.length > 20 ? `\n  ... e mais ${r.arquivos.length - 20}` : ''))
  console.error('\nO que fazer: registre a entrega na tabela "Entregas", atualize o estado dos itens afetados (ou crie um novo) e a linha "Atualizado em".')
  console.error('Regra completa no topo de docs/ROADMAP.md. Exceção rara: [sem-roadmap] na mensagem do commit, com a justificativa.')
  return 1
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('verificar-roadmap.mjs')) process.exit(principal())
