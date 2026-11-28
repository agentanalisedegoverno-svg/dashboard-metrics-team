export type SegundoPlano = (p: Promise<unknown>) => void

/**
 * Trabalho depois da resposta (guardar no cache, acionar e-mail e Planner): devolve uma função que chama `ctx.waitUntil(...)` COMO
 * MÉTODO, preservando o `this`. Extrair `waitUntil` do contexto (`const { waitUntil } = ctx`) perde o receptor e pode lançar
 * "Illegal invocation" no runtime. `undefined` quando o ambiente não oferece `waitUntil` (testes): quem chama espera a promessa.
 */
export const segundoPlano = (ctx: { waitUntil?: (p: Promise<unknown>) => void }): SegundoPlano | undefined =>
  typeof ctx.waitUntil === 'function' ? (p) => ctx.waitUntil?.(p) : undefined
