import { useState } from 'react'

/** Só existe no build da homolog (`.env.homolog` -> VITE_AMBIENTE=homolog; docs/HOMOLOG.md). Na produção não renderiza nada. */
const HOMOLOG = import.meta.env.VITE_AMBIENTE === 'homolog'

/** Faixa fixa no topo da homolog: deixa claro que é teste (dados fictícios) e devolve os exemplos com um clique. */
export function BannerHomolog() {
  const [reiniciando, setReiniciando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  if (!HOMOLOG) return null

  const restaurar = async () => {
    setReiniciando(true)
    setFalhou(false)
    try {
      const res = await fetch('/homolog/reiniciar', { method: 'POST', headers: { 'x-radar-csrf': '1' } })
      if (!res.ok) throw new Error(String(res.status))
      window.location.reload()
    } catch {
      setFalhou(true)
      setReiniciando(false)
    }
  }

  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-gold/50 bg-surface px-4 py-2.5 text-[13px] text-ink-soft">
      <span>
        <strong className="text-gold">HOMOLOG</strong> — ambiente de teste com dados fictícios. O que você alterar aqui não afeta a produção e some ao reiniciar.
        {falhou && <span className="ml-2 text-st-critical">Não foi possível restaurar. Tente de novo.</span>}
      </span>
      <button
        type="button"
        onClick={restaurar}
        disabled={reiniciando}
        className="rounded-md border border-line px-3 py-1 text-xs hover:border-gold disabled:opacity-60"
      >
        {reiniciando ? 'Restaurando…' : 'Restaurar os 10 exemplos'}
      </button>
    </div>
  )
}
