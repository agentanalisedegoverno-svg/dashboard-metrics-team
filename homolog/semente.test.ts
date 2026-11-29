import { describe, expect, it } from 'vitest'
import { criarBancoHomolog } from './banco'
import { ARQUIVADAS_SEMENTE, ATIVAS_SEMENTE, EMAIL_HOMOLOG, emDiasCorridos, emDiasUteis, montarSemente } from './semente'

describe('datas da carga', () => {
  const quarta = new Date(2026, 10, 25) // 25/11/2026
  it('dias corridos e úteis a partir de "hoje"', () => {
    expect(emDiasCorridos(0, quarta)).toBe('2026-11-25')
    expect(emDiasCorridos(1, quarta)).toBe('2026-11-26')
    expect(emDiasCorridos(-3, quarta)).toBe('2026-11-22')
    expect(emDiasUteis(0, quarta)).toBe('2026-11-25')
    expect(emDiasUteis(3, quarta)).toBe('2026-11-30') // qui, sex e seg: o fim de semana não conta
  })
  it('monta 10 ativas e 1 arquivada, todas marcadas como fictícias', () => {
    const itens = montarSemente(quarta)
    expect(itens.filter((i) => i.arquivadaHaDias === undefined)).toHaveLength(ATIVAS_SEMENTE)
    expect(itens.filter((i) => i.arquivadaHaDias !== undefined)).toHaveLength(ARQUIVADAS_SEMENTE)
    for (const i of itens) expect(String(i.payload.orgao)).toContain('(HOMOLOG)')
  })
})

describe('carga no Postgres em memória (mesmo schema e migrações da produção)', () => {
  it('cria o usuário de teste (administrador) e as oportunidades pelas funções do cadastro', async () => {
    const { db, resumo } = await criarBancoHomolog(new Date())
    expect(resumo).toEqual({ criadas: ATIVAS_SEMENTE + ARQUIVADAS_SEMENTE, arquivadas: ARQUIVADAS_SEMENTE })

    const usuario = (await db.query<{ admin: boolean; pre_vendas: boolean }>('select admin, pre_vendas from usuarios where email = $1', [EMAIL_HOMOLOG])).rows[0]
    expect(usuario).toEqual({ admin: true, pre_vendas: true })

    const ativas = (await db.query<{ n: number }>('select count(*)::int as n from oportunidades where arquivado_em is null')).rows[0].n
    const arquivadas = (await db.query<{ n: number }>('select count(*)::int as n from oportunidades where arquivado_em is not null')).rows[0].n
    expect(ativas).toBe(ATIVAS_SEMENTE)
    expect(arquivadas).toBe(ARQUIVADAS_SEMENTE)

    const status = (await db.query<{ status: string }>('select distinct status from oportunidades')).rows.map((r) => r.status)
    expect(status).toEqual(expect.arrayContaining(['Go', 'Prospect', 'On going', 'Win', 'Lost', 'Radar-TIC']))
  }, 90_000) // criar o banco aplica todas as migrações; com a suíte inteira em paralelo isso demora
})
