/**
 * Copia texto para a área de transferência. `navigator.clipboard` só existe em contexto seguro (https ou localhost); o Radar no
 * servidor da empresa responde em http, então ali ele não está disponível. Nesse caso usa o caminho clássico (campo de texto
 * temporário + `execCommand('copy')`), que o navegador aceita quando vem de um clique do usuário.
 * Devolve `true` se copiou; `false` se nenhum caminho funcionou (quem chama deve pedir para copiar à mão).
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto)
      return true
    }
  } catch {
    // segue para o caminho alternativo
  }
  try {
    const campo = document.createElement('textarea')
    campo.value = texto
    campo.setAttribute('readonly', '')
    campo.setAttribute('aria-hidden', 'true')
    campo.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    // Dentro de um diálogo modal o foco fica preso: o campo precisa estar dentro do elemento focado para ser selecionável.
    const raiz = (document.activeElement as HTMLElement | null)?.closest('[role="dialog"]') ?? document.body
    raiz.appendChild(campo)
    campo.focus()
    campo.select()
    campo.setSelectionRange(0, texto.length)
    const ok = document.execCommand('copy')
    campo.remove()
    return ok
  } catch {
    return false
  }
}
