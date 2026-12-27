import { afterEach, describe, expect, it, vi } from 'vitest'
import { copiarTexto } from './copiar'

/** DOM mínimo simulado (o projeto não usa jsdom): só o que `copiarTexto` toca. */
function montarDom(opts: { seguro: boolean; clipboard?: { writeText: (t: string) => Promise<void> }; copiou?: boolean; emDialogo?: boolean }) {
  const filhos: unknown[] = []
  const campo = {
    value: '',
    style: { cssText: '' },
    setAttribute: vi.fn(),
    focus: vi.fn(),
    select: vi.fn(),
    setSelectionRange: vi.fn(),
    remove: vi.fn(() => {
      const i = filhos.indexOf(campo)
      if (i >= 0) filhos.splice(i, 1)
    }),
  }
  const raiz = { appendChild: vi.fn((el: unknown) => filhos.push(el)) }
  const dialogo = { appendChild: vi.fn((el: unknown) => filhos.push(el)) }
  const execCommand = vi.fn().mockReturnValue(opts.copiou ?? true)
  vi.stubGlobal('window', { isSecureContext: opts.seguro })
  vi.stubGlobal('navigator', { clipboard: opts.clipboard })
  vi.stubGlobal('document', {
    createElement: vi.fn(() => campo),
    body: raiz,
    activeElement: { closest: vi.fn(() => (opts.emDialogo ? dialogo : null)) },
    execCommand,
  })
  return { campo, raiz, dialogo, execCommand, filhos }
}

afterEach(() => vi.unstubAllGlobals())

describe('copiarTexto', () => {
  it('usa a área de transferência moderna em contexto seguro', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const dom = montarDom({ seguro: true, clipboard: { writeText } })
    expect(await copiarTexto('rdr_abc')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('rdr_abc')
    expect(dom.execCommand).not.toHaveBeenCalled()
  })

  it('em http (sem contexto seguro) copia pelo campo temporário e não deixa lixo na página', async () => {
    const dom = montarDom({ seguro: false })
    expect(await copiarTexto('rdr_abc')).toBe(true)
    expect(dom.campo.value).toBe('rdr_abc')
    expect(dom.execCommand).toHaveBeenCalledWith('copy')
    expect(dom.campo.remove).toHaveBeenCalled()
    expect(dom.filhos).toHaveLength(0)
  })

  it('dentro de um diálogo modal, o campo vai para dentro do diálogo (foco preso)', async () => {
    const dom = montarDom({ seguro: false, emDialogo: true })
    expect(await copiarTexto('x')).toBe(true)
    expect(dom.dialogo.appendChild).toHaveBeenCalledWith(dom.campo)
    expect(dom.raiz.appendChild).not.toHaveBeenCalled()
  })

  it('se a moderna falhar, tenta a alternativa; se nada funcionar, devolve false', async () => {
    montarDom({ seguro: true, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('negado')) }, copiou: false })
    expect(await copiarTexto('x')).toBe(false)
  })
})
