import { ChevronLeft, ChevronRight, Pencil, Plus, Target } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { acompanhar, itensDoTrimestre, lerReal, limitesDoTrimestre, trimestreDe, type MetaQuarter, type Trimestre } from '@/domain/metaQuarter'
import type { Oportunidade } from '@/domain/oportunidade'
import { fmtBRL } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ApiError, useExcluirMetaQuarter, useMetasQuarter, useSalvarMetaQuarter } from '../oportunidades/api'

const campo = 'w-full rounded-lg border border-line bg-surface px-2.5 py-[7px] text-[13px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-gold/40 disabled:opacity-60'
const rotulo = (t: Trimestre) => `${t.trimestre}º trimestre de ${t.ano}`

const fmtDia = (s: string | null | undefined) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—')

function DetalheRealizado({ trimestre, itens }: { trimestre: Trimestre; itens: readonly Oportunidade[] }) {
  const total = itens.reduce((s, o) => s + (Number.isFinite(Number(o.valor_ctc)) ? Number(o.valor_ctc ?? 0) : 0), 0)
  const { de, ate } = limitesDoTrimestre(trimestre)
  return (
    <div className="mt-3">
      <p className="text-xs text-muted">Entram na conta as oportunidades com status <b>Win</b> e <b>Data Pregão</b> entre {fmtDia(de)} e {fmtDia(ate)}. Valor somado: <b>Valor CTC</b>.</p>
      {itens.length === 0 ? <p className="mt-4 text-sm text-ink-soft">Nenhuma oportunidade Win neste trimestre até agora.</p> : (
        <div className="mt-3 max-h-[55vh] overflow-auto rounded-lg border border-line">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Oportunidades que compõem o realizado do trimestre</caption>
            <thead className="sticky top-0 bg-surface-2 text-xs text-ink-soft">
              <tr><th scope="col" className="px-3 py-2">Data Pregão</th><th scope="col" className="px-3 py-2">Órgão / processo</th><th scope="col" className="px-3 py-2">Torre</th><th scope="col" className="px-3 py-2">Analista</th><th scope="col" className="px-3 py-2 text-right">Valor CTC</th></tr>
            </thead>
            <tbody>
              {itens.map((o) => (
                <tr key={o.id} className="border-t border-line align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-mono tabular-nums">{fmtDia(o.data_pregao_dt)}</td>
                  <td className="px-3 py-2"><span className="font-medium text-ink">{o.orgao ?? '—'}</span>{o.processo && <span className="block text-xs text-muted">{o.processo}</span>}</td>
                  <td className="px-3 py-2">{o.torre ?? '—'}</td>
                  <td className="px-3 py-2">{o.analista ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums">{o.valor_ctc != null ? fmtBRL(Number(o.valor_ctc)) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line bg-surface-2 font-semibold"><td className="px-3 py-2" colSpan={4}>Total · {itens.length} {itens.length === 1 ? 'oportunidade' : 'oportunidades'}</td><td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums">{fmtBRL(total)}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}

function Barra({ titulo, atual, meta, pct, esperado, formato, onDetalhe }: { titulo: string; atual: number; meta: number; pct: number; esperado: number; formato: (n: number) => string; onDetalhe: () => void }) {
  const largura = Math.min(100, pct)
  const batida = pct >= 100
  const atrasada = !batida && pct < esperado - 10
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
        <button type="button" onClick={onDetalhe} title="Ver o que está sendo computado" className="cursor-pointer rounded text-left font-semibold text-ink underline decoration-dotted underline-offset-4 hover:text-brand focus-visible:ring-2 focus-visible:ring-gold/40 focus-visible:outline-none">{titulo}</button>
        <span className="text-ink-soft"><b className="font-mono tabular-nums text-ink">{formato(atual)}</b> de <span className="font-mono tabular-nums">{formato(meta)}</span> · <b className="font-mono tabular-nums">{pct.toFixed(0)}%</b></span>
      </div>
      <div className="relative mt-1.5 h-2.5 rounded-full bg-surface-2" role="progressbar" aria-label={titulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, pct))}>
        <div className={cn('h-full rounded-full', batida ? 'bg-st-good' : atrasada ? 'bg-st-warn' : 'bg-series-blue')} style={{ width: `${largura}%` }} />
        {esperado > 0 && esperado < 100 && <div className="absolute -top-0.5 h-3.5 w-0.5 bg-ink/60" style={{ left: `${esperado}%` }} title={`Ritmo esperado hoje: ${esperado.toFixed(0)}%`} />}
      </div>
      <p className="mt-1 text-xs text-muted">{batida ? 'Meta atingida.' : atrasada ? 'Abaixo do ritmo esperado para a data.' : 'Dentro do ritmo esperado.'} A marca vertical mostra onde deveria estar hoje ({esperado.toFixed(0)}%).</p>
    </div>
  )
}

function FormMeta({ alvo, existente, onFechar }: { alvo: Trimestre; existente: MetaQuarter | undefined; onFechar: () => void }) {
  const id = useId()
  const salvar = useSalvarMetaQuarter()
  const excluir = useExcluirMetaQuarter()
  const [ano, setAno] = useState(String(alvo.ano))
  const [tri, setTri] = useState(String(alvo.trimestre))
  const [titulo, setTitulo] = useState(existente?.titulo ?? '')
  const [valor, setValor] = useState(existente ? String(existente.valor_meta).replace('.', ',') : '')
  const [qtd, setQtd] = useState(existente?.qtd_meta != null ? String(existente.qtd_meta) : '')
  const [obs, setObs] = useState(existente?.observacao ?? '')
  const [erro, setErro] = useState<string | null>(null)

  const enviar = (e: React.FormEvent) => {
    e.preventDefault()
    const v = lerReal(valor)
    const q = qtd.trim() === '' ? null : Number(qtd)
    if (v === null) return setErro('Informe o valor da meta em reais, por exemplo 2.500.000,00.')
    if (q !== null && (!Number.isInteger(q) || q < 0)) return setErro('A quantidade deve ser um número inteiro, ou fique em branco.')
    setErro(null)
    salvar.mutate(
      { ano: Number(ano), trimestre: Number(tri), titulo, valor_meta: v, qtd_meta: q, observacao: obs },
      {
        onSuccess: () => { toast.success('Meta do quarter salva.'); onFechar() },
        onError: (er) => setErro(er instanceof ApiError && er.erros.length ? er.erros.map((x) => x.mensagem).join(' ') : er instanceof Error ? er.message : 'Não foi possível salvar.'),
      },
    )
  }
  const apagar = () => {
    if (!window.confirm(`Excluir a meta do ${tri}º trimestre de ${ano}?`)) return
    excluir.mutate({ ano: Number(ano), trimestre: Number(tri) }, { onSuccess: () => { toast.success('Meta excluída.'); onFechar() }, onError: (er) => setErro(er instanceof Error ? er.message : 'Não foi possível excluir.') })
  }
  return (
    <form onSubmit={enviar} className="mt-4 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-semibold text-ink-soft" htmlFor={`${id}-ano`}>Ano
          <input id={`${id}-ano`} className={cn(campo, 'mt-1')} type="number" min={2020} max={2100} value={ano} onChange={(e) => setAno(e.target.value)} required />
        </label>
        <label className="block text-xs font-semibold text-ink-soft" htmlFor={`${id}-tri`}>Trimestre
          <select id={`${id}-tri`} className={cn(campo, 'mt-1')} value={tri} onChange={(e) => setTri(e.target.value)}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}º trimestre</option>)}
          </select>
        </label>
      </div>
      <label className="block text-xs font-semibold text-ink-soft" htmlFor={`${id}-tit`}>Título (opcional)
        <input id={`${id}-tit`} className={cn(campo, 'mt-1')} maxLength={120} placeholder="Ex.: Meta comercial 4T" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-semibold text-ink-soft" htmlFor={`${id}-val`}>Meta em valor (R$)
          <input id={`${id}-val`} className={cn(campo, 'mt-1 font-mono')} inputMode="decimal" placeholder="2.500.000,00" value={valor} onChange={(e) => setValor(e.target.value)} required />
        </label>
        <label className="block text-xs font-semibold text-ink-soft" htmlFor={`${id}-qtd`}>Meta em quantidade (opcional)
          <input id={`${id}-qtd`} className={cn(campo, 'mt-1 font-mono')} inputMode="numeric" placeholder="Ex.: 12" value={qtd} onChange={(e) => setQtd(e.target.value)} />
        </label>
      </div>
      <label className="block text-xs font-semibold text-ink-soft" htmlFor={`${id}-obs`}>Observação (opcional)
        <textarea id={`${id}-obs`} className={cn(campo, 'mt-1 min-h-16')} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      <p className="text-xs text-muted">O realizado é calculado sozinho: soma do <b>Valor CTC</b> e quantidade das oportunidades com status <b>Win</b> cuja <b>Data Pregão</b> cai no trimestre.</p>
      {erro && <p role="alert" className="text-[12.5px] text-st-critical">{erro}</p>}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>{existente && <Button type="button" variant="danger" loading={excluir.isPending} onClick={apagar}>Excluir meta</Button>}</div>
        <div className="flex gap-2">
          <Button type="button" onClick={onFechar}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={salvar.isPending}>Salvar meta</Button>
        </div>
      </div>
    </form>
  )
}

/** Faixa estrategica no topo do Monitoramento: meta do quarter x realizado. So administradores cadastram. */
export function MetaQuarterCard({ oportunidades, admin }: { oportunidades: readonly Oportunidade[]; admin: boolean }) {
  const metas = useMetasQuarter()
  const hoje = useMemo(() => new Date(), [])
  const atual = useMemo(() => trimestreDe(hoje), [hoje])
  const [sel, setSel] = useState<Trimestre>(atual)
  const [editando, setEditando] = useState(false)
  const [detalhe, setDetalhe] = useState(false)
  const itens = useMemo(() => itensDoTrimestre(sel, oportunidades), [sel, oportunidades])
  const meta = metas.data?.find((m) => m.ano === sel.ano && m.trimestre === sel.trimestre)
  const acomp = useMemo(() => (meta ? acompanhar(meta, oportunidades, hoje) : null), [meta, oportunidades, hoje])
  const andar = (d: number) => setSel((s) => { const i = s.ano * 4 + (s.trimestre - 1) + d; return { ano: Math.floor(i / 4), trimestre: ((i % 4) + 1) as Trimestre['trimestre'] } })
  // Para trimestres passados/futuros o ritmo esperado e 100% (passado) ou 0% (futuro).
  const esperado = sel.ano * 4 + sel.trimestre < atual.ano * 4 + atual.trimestre ? 100 : sel.ano * 4 + sel.trimestre > atual.ano * 4 + atual.trimestre ? 0 : (acomp?.decorrido ?? 0) * 100

  return (
    <section aria-label="Meta do quarter" className="rounded-xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-gold-soft text-gold"><Target className="size-4.5" aria-hidden="true" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.12em] text-gold">Meta do quarter</p>
            <p className="text-base font-semibold text-ink">{meta?.titulo ? `${meta.titulo} · ` : ''}{rotulo(sel)}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" aria-label="Trimestre anterior" onClick={() => andar(-1)}><ChevronLeft className="size-4" /></Button>
          <Button variant="ghost" aria-label="Próximo trimestre" onClick={() => andar(1)}><ChevronRight className="size-4" /></Button>
          {(sel.ano !== atual.ano || sel.trimestre !== atual.trimestre) && <Button size="sm" onClick={() => setSel(atual)}>Trimestre atual</Button>}
          {admin && <Button size="sm" variant={meta ? 'filter' : 'primary'} onClick={() => setEditando(true)}>{meta ? <><Pencil className="size-3.5" /> Editar meta</> : <><Plus className="size-3.5" /> Cadastrar meta</>}</Button>}
        </div>
      </div>

      {metas.isPending ? <p className="mt-3 text-sm text-muted">Carregando meta…</p>
        : metas.isError ? <p role="alert" className="mt-3 text-sm text-ink-soft">Não foi possível ler a meta do quarter: {(metas.error as Error).message}</p>
        : !meta || !acomp ? <p className="mt-3 text-sm text-muted">{admin ? 'Nenhuma meta cadastrada para este trimestre. Use “Cadastrar meta”.' : 'A meta deste trimestre ainda não foi cadastrada pela administração.'}</p>
        : <div className="mt-4 grid gap-5 md:grid-cols-2">
          <Barra titulo="Valor (Valor CTC das oportunidades Win)" atual={acomp.realizadoValor} meta={meta.valor_meta} pct={acomp.pctValor ?? 0} esperado={esperado} formato={fmtBRL} onDetalhe={() => setDetalhe(true)} />
          {meta.qtd_meta ? <Barra titulo="Quantidade de oportunidades Win" atual={acomp.realizadoQtd} meta={meta.qtd_meta} pct={acomp.pctQtd ?? 0} esperado={esperado} formato={(n) => String(Math.round(n))} onDetalhe={() => setDetalhe(true)} /> : <p className="self-center text-xs text-muted">Sem meta de quantidade neste trimestre. Realizado: {acomp.realizadoQtd} Win.</p>}
          {meta.observacao && <p className="text-xs text-ink-soft md:col-span-2">{meta.observacao}</p>}
          <p className="text-xs text-muted md:col-span-2">Definida por {meta.atualizado_por}. Realizado = Win com Data Pregão dentro do trimestre. <button type="button" onClick={() => setDetalhe(true)} className="cursor-pointer font-semibold text-brand underline underline-offset-2">Ver o que está sendo computado ({acomp.realizadoQtd})</button></p>
        </div>}

      <Dialog open={detalhe} onOpenChange={setDetalhe}>
        <DialogContent className="max-w-3xl p-6">
          <DialogTitle className="font-serif text-lg font-semibold text-ink">O que compõe o realizado · {rotulo(sel)}</DialogTitle>
          <DialogDescription className="mt-1 text-[13px] text-ink-soft">Lista das oportunidades que estão somando na meta do quarter.</DialogDescription>
          {detalhe && <DetalheRealizado trimestre={sel} itens={itens} />}
        </DialogContent>
      </Dialog>

      {admin && (
        <Dialog open={editando} onOpenChange={setEditando}>
          <DialogContent className="max-w-lg p-6">
            <DialogTitle className="font-serif text-lg font-semibold text-ink">{meta ? 'Editar meta do quarter' : 'Cadastrar meta do quarter'}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] text-ink-soft">Visível para todos na aba Monitoramento. Só administradores alteram.</DialogDescription>
            {editando && <FormMeta key={`${sel.ano}-${sel.trimestre}-${meta?.atualizado_em ?? 'novo'}`} alvo={sel} existente={meta} onFechar={() => setEditando(false)} />}
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
