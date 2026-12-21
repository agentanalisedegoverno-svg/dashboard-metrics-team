import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Botao do Radar. Variantes:
 *  - primary: a acao principal da tela (salvar, gerar, enviar). Uma por area.
 *  - filter (padrao): acao secundaria / filtro. Neutra.
 *  - danger: acao destrutiva ou irreversivel (revogar, excluir).
 *  - dashed: "adicionar" discreto. ghost: icone ou acao terciaria.
 * Tamanhos: md (padrao) e sm. `loading` mostra o indicador, desabilita e marca aria-busy.
 * Cores vem so dos tokens (--brand, --page, --st-critical, ...), entao funcionam nos temas claro e escuro.
 */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        primary: 'border border-brand bg-brand text-page hover:bg-brand-ink hover:border-brand-ink',
        filter: 'border border-line bg-surface-2 text-ink hover:bg-line-soft',
        danger:
          'border border-[color-mix(in_srgb,var(--st-critical)_45%,transparent)] bg-[color-mix(in_srgb,var(--st-critical)_10%,transparent)] text-[color-mix(in_srgb,var(--st-critical)_70%,var(--ink))] hover:bg-[color-mix(in_srgb,var(--st-critical)_20%,transparent)]',
        dashed: 'border border-dashed border-line text-muted hover:text-ink hover:border-muted',
        ghost: 'text-muted hover:text-ink',
      },
      size: { md: '', sm: '' },
    },
    compoundVariants: [
      { variant: ['primary', 'filter', 'danger', 'dashed'], size: 'md', class: 'px-3 py-[7px]' },
      { variant: ['primary', 'filter', 'danger', 'dashed'], size: 'sm', class: 'px-2.5 py-1 text-xs' },
      { variant: 'ghost', size: 'md', class: 'p-1' },
      { variant: 'ghost', size: 'sm', class: 'p-0.5' },
    ],
    defaultVariants: { variant: 'filter', size: 'md' },
  },
)

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Operacao em andamento: desabilita o botao, mostra o indicador e avisa leitores de tela. */
  loading?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading = false, disabled, children, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
    {loading && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
    {children}
  </button>
))
Button.displayName = 'Button'
