import { describe, expect, it } from 'vitest'
import { segundoPlano } from './segundoPlano'

/** Contexto como o do runtime: `waitUntil` só funciona quando chamado como método (`this` = o próprio contexto). */
function contextoComThis() {
  const guardadas: Promise<unknown>[] = []
  const ctx = {
    waitUntil(p: Promise<unknown>) {
      if (this !== ctx) throw new TypeError('Illegal invocation')
      guardadas.push(p)
    },
  }
  return { ctx, guardadas }
}

describe('trabalho em segundo plano (waitUntil)', () => {
  it('chama ctx.waitUntil como método: funciona mesmo quando o runtime exige o `this`', () => {
    const { ctx, guardadas } = contextoComThis()
    const p = Promise.resolve(1)
    segundoPlano(ctx)?.(p)
    expect(guardadas).toEqual([p])
  })

  it('o jeito antigo (extrair waitUntil do contexto) perde o `this` e falha: é o que o helper evita', () => {
    const { ctx } = contextoComThis()
    const { waitUntil } = ctx
    expect(() => waitUntil(Promise.resolve())).toThrow('Illegal invocation')
  })

  it('sem waitUntil no ambiente (testes) devolve undefined, e quem chama espera a promessa', () => {
    expect(segundoPlano({})).toBeUndefined()
  })
})
