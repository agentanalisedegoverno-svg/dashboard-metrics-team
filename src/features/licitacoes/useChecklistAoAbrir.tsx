import { useCallback, useState, type ReactNode } from 'react'
import type { Oportunidade } from '@/domain/oportunidade'
import { ChecklistPregao } from './ChecklistPregao'
import { checklistParaAbrir, type Linha } from './noc'

/**
 * Passa a abertura de uma oportunidade pelo pop-up do checklist do pregão (ver `checklistParaAbrir`). Use em todo lugar que abre
 * o cadastro: `pedirAbertura(o)` abre direto quando não há checklist; `dialogo` é o pop-up e precisa estar na tela.
 * É um lembrete, não uma trava: "Abrir cadastro" sempre continua.
 */
export function useChecklistAoAbrir(abrir: (o: Oportunidade) => void): { pedirAbertura: (o: Oportunidade) => void; dialogo: ReactNode } {
  const [linha, setLinha] = useState<Linha | null>(null)
  const pedirAbertura = useCallback((o: Oportunidade) => {
    const l = checklistParaAbrir(o, new Date())
    if (l) setLinha(l)
    else abrir(o)
  }, [abrir])
  const dialogo = <ChecklistPregao linha={linha} onCancelar={() => setLinha(null)} onContinuar={(l) => { setLinha(null); abrir(l.o) }} />
  return { pedirAbertura, dialogo }
}
