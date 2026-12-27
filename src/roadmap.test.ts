import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sem tipos (script do CI)
import { avaliar } from '../scripts/verificar-roadmap.mjs'

/** Estrutura do backlog em docs/ROADMAP.md: a ordem de criticidade e a regra de governança não podem se perder. */
const texto = readFileSync(new URL('../docs/ROADMAP.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const secao0 = texto.slice(texto.indexOf('## 0. Backlog vigente'), texto.indexOf('## 1. Onde estamos'))

const NIVEIS = ['🔴 Crítico', '🟠 Alto', '🟡 Médio', '🟢 Baixo e decisões'] as const

function itens() {
  const lista: { id: string; nivel: number; estado: string }[] = []
  let nivel = -1
  for (const linha of secao0.split('\n')) {
    const h = linha.match(/^### (.+)$/)
    if (h) nivel = NIVEIS.findIndex((n) => h[1].startsWith(n))
    const m = linha.match(/^\| (N\d+) \|(.*)\|\s*$/)
    if (m && nivel >= 0) {
      const colunas = linha.split('|').slice(1, -1).map((c) => c.trim())
      lista.push({ id: m[1], nivel, estado: colunas[colunas.length - 1] ?? '' })
    }
  }
  return lista
}

describe('docs/ROADMAP.md', () => {
  it('traz a regra de governança e a linha de atualização', () => {
    expect(texto).toContain('## Regra de governança: o roadmap acompanha a solução')
    expect(texto).toMatch(/\*\*Atualizado em \d{2}\/\d{2}\/\d{4}\.\*\*/)
  })

  it('tem as quatro faixas de criticidade, nesta ordem', () => {
    const faixas = [...secao0.matchAll(/^### (🔴|🟠|🟡|🟢) /gm)].map((m) => m[1])
    expect(faixas).toEqual(['🔴', '🟠', '🟡', '🟢'])
  })

  it('cada item N<n> aparece uma vez, dentro de uma faixa, com estado preenchido', () => {
    const lista = itens()
    expect(lista.length).toBeGreaterThan(30)
    const ids = lista.map((i) => i.id)
    expect(new Set(ids).size, 'número de item repetido').toBe(ids.length)
    for (const i of lista) expect(i.estado, `${i.id} sem estado`).not.toBe('')
  })

  it('os itens estão em ordem de criticidade (🔴 antes de 🟠 antes de 🟡 antes de 🟢)', () => {
    const niveis = itens().map((i) => i.nivel)
    expect(niveis).toEqual([...niveis].sort((a, b) => a - b))
  })

  it('o N9 (remover a chave SSH) continua por último entre os itens altos', () => {
    const altos = itens().filter((i) => i.nivel === 1).map((i) => i.id)
    expect(altos.at(-1)).toBe('N9')
  })
})

describe('scripts/verificar-roadmap.mjs (cobrança no CI)', () => {
  it('exige o roadmap quando a solução muda', () => {
    expect(avaliar(['src/features/x.tsx']).ok).toBe(false)
    expect(avaliar(['db/migrations/034_x.sql']).ok).toBe(false)
    expect(avaliar(['deploy/onprem/puxar.sh']).ok).toBe(false)
    expect(avaliar(['.github/workflows/ci.yml']).ok).toBe(false)
  })
  it('passa quando o roadmap vai junto', () => {
    expect(avaliar(['src/features/x.tsx', 'docs/ROADMAP.md']).ok).toBe(true)
  })
  it('não cobra para documentação, testes isolados e dependências', () => {
    expect(avaliar(['docs/OPERACAO.md', 'README.md']).exige).toBe(false)
    expect(avaliar(['src/domain/x.test.ts', 'db/testes/y.test.ts', 'e2e/z.spec.ts']).exige).toBe(false)
    expect(avaliar(['package.json', 'package-lock.json']).exige).toBe(false)
  })
  it('aceita a exceção [sem-roadmap] na mensagem do commit', () => {
    expect(avaliar(['src/a.ts'], 'corrige texto [sem-roadmap]').ok).toBe(true)
    expect(avaliar(['src/a.ts'], 'corrige texto').ok).toBe(false)
  })
})
