/**
 * Roteador no estilo do Cloudflare Pages Functions (a produção usa a pasta functions/api): arquivo = rota, `index` = a própria pasta,
 * `[x]` = um segmento, `[[x]]` = o resto do caminho (zero ou mais segmentos), `_middleware` envolve todas. Existe só para a homolog
 * rodar o MESMO código das rotas fora do Cloudflare.
 */
export type Modulo = Record<string, unknown>
export type ArquivoDeRota = { arquivo: string; modulo: Modulo }
export type Params = Record<string, string | string[]>
export type Contexto = {
  request: Request
  env: Record<string, unknown>
  params: Params
  data: Record<string, unknown>
  waitUntil: (p: Promise<unknown>) => void
  next: () => Promise<Response>
}
type Manipulador = (ctx: Contexto) => Response | Promise<Response>

type Segmento = { tipo: 'literal' | 'param' | 'resto'; nome: string }
type Compilada = { segmentos: Segmento[]; modulo: Modulo }

const PESO = { literal: 0, param: 1, resto: 2 } as const

/** `oportunidades/[id]/arquivar.ts` -> [literal oportunidades, param id, literal arquivar]. */
export function segmentosDe(arquivo: string): Segmento[] {
  const partes = arquivo.replace(/\.(ts|js|mjs)$/, '').split('/')
  if (partes.at(-1) === 'index') partes.pop()
  return partes.map((p): Segmento => {
    if (p.startsWith('[[') && p.endsWith(']]')) return { tipo: 'resto', nome: p.slice(2, -2) }
    if (p.startsWith('[') && p.endsWith(']')) return { tipo: 'param', nome: p.slice(1, -1) }
    return { tipo: 'literal', nome: p }
  })
}

/** Mais específica primeiro: literal antes de parâmetro, parâmetro antes de "resto"; em empate, a mais longa. */
function comparar(a: Segmento[], b: Segmento[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!a[i]) return 1
    if (!b[i]) return -1
    const d = PESO[a[i].tipo] - PESO[b[i].tipo]
    if (d !== 0) return d
  }
  return 0
}

function casar(segmentos: Segmento[], partes: string[]): Params | null {
  const params: Params = {}
  for (let i = 0; i < segmentos.length; i++) {
    const s = segmentos[i]
    if (s.tipo === 'resto') {
      params[s.nome] = partes.slice(i)
      return params
    }
    if (i >= partes.length) return null
    if (s.tipo === 'literal' && s.nome !== partes[i]) return null
    if (s.tipo === 'param') params[s.nome] = partes[i]
  }
  return segmentos.length === partes.length ? params : null
}

export function metodoDe(modulo: Modulo, metodo: string): Manipulador | null {
  const nome = `onRequest${metodo.charAt(0)}${metodo.slice(1).toLowerCase()}`
  const f = modulo[nome] ?? modulo.onRequest
  return typeof f === 'function' ? (f as Manipulador) : null
}

const naoEncontrado = () => new Response(JSON.stringify({ error: 'Rota não encontrada.' }), { status: 404, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' } })

export function criarRoteador(arquivos: ArquivoDeRota[], middleware: Modulo | null) {
  const rotas: Compilada[] = arquivos
    .filter((a) => !a.arquivo.split('/').some((p) => p.startsWith('_')))
    .map((a) => ({ segmentos: segmentosDe(a.arquivo), modulo: a.modulo }))
    .sort((a, b) => comparar(a.segmentos, b.segmentos))

  /** `caminho` é o que vem depois de /api (ex.: "oportunidades/12/arquivar"). */
  return async (caminho: string, request: Request, env: Record<string, unknown>, waitUntil: (p: Promise<unknown>) => void): Promise<Response> => {
    const partes = caminho.split('/').filter(Boolean).map((p) => decodeURIComponent(p))
    for (const r of rotas) {
      const params = casar(r.segmentos, partes)
      if (!params) continue
      const manipulador = metodoDe(r.modulo, request.method)
      if (!manipulador) return new Response(JSON.stringify({ error: 'Método não permitido.' }), { status: 405, headers: { 'content-type': 'application/json; charset=utf-8' } })
      const ctx: Contexto = { request, env, params, data: {}, waitUntil, next: () => Promise.resolve(naoEncontrado()) }
      ctx.next = () => Promise.resolve(manipulador(ctx))
      const mw = middleware ? metodoDe(middleware, request.method) : null
      return mw ? mw({ ...ctx, next: ctx.next }) : manipulador(ctx)
    }
    return naoEncontrado()
  }
}
