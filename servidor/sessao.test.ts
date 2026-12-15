import { describe, expect, it } from 'vitest'
import { assinar, lerCookie, montarCookie, verificar, type Sessao } from './sessao.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres!!'
const agora = Date.UTC(2026, 11, 15, 12, 0, 0)
const em = (segundos: number) => Math.floor(agora / 1000) + segundos

describe('sessão assinada', () => {
  it('assina e confere', async () => {
    const t = await assinar<Sessao>({ email: 'ana@ctctech.com.br', exp: em(3600) }, SEGREDO)
    expect(await verificar<Sessao>(t, SEGREDO, agora)).toEqual({ email: 'ana@ctctech.com.br', exp: em(3600) })
  })

  it('recusa token expirado', async () => {
    const t = await assinar<Sessao>({ email: 'ana@ctctech.com.br', exp: em(-1) }, SEGREDO)
    expect(await verificar(t, SEGREDO, agora)).toBeNull()
  })

  it('recusa outro segredo e conteúdo adulterado', async () => {
    const t = await assinar<Sessao>({ email: 'ana@ctctech.com.br', exp: em(3600) }, SEGREDO)
    expect(await verificar(t, 'outro-segredo-tambem-com-mais-de-32-caracteres', agora)).toBeNull()
    const [corpo, assinatura] = t.split('.')
    const falso = btoa(JSON.stringify({ email: 'chefe@ctctech.com.br', exp: em(3600) })).replace(/=+$/, '')
    expect(await verificar(`${falso}.${assinatura}`, SEGREDO, agora)).toBeNull()
    expect(await verificar(`${corpo}.${assinatura}x`, SEGREDO, agora)).toBeNull()
  })

  it('recusa lixo, vazio e segredo curto', async () => {
    for (const t of [null, undefined, '', 'abc', 'a.b.c', '.']) expect(await verificar(t, SEGREDO, agora)).toBeNull()
    expect(await verificar('x.y', 'curto', agora)).toBeNull()
    await expect(assinar({ exp: em(10) }, 'curto')).rejects.toThrow(/32 caracteres/)
  })
})

describe('cookies', () => {
  it('lê o cookie certo no cabeçalho', () => {
    expect(lerCookie('a=1; radar_sessao=abc.def; b=2', 'radar_sessao')).toBe('abc.def')
    expect(lerCookie('xradar_sessao=1', 'radar_sessao')).toBeNull()
    expect(lerCookie(null, 'radar_sessao')).toBeNull()
  })

  it('monta cookie seguro e permite apagar', () => {
    expect(montarCookie('radar_sessao', 'v', { maxAge: 60 })).toBe('radar_sessao=v; Path=/; Max-Age=60; HttpOnly; Secure; SameSite=Lax')
    expect(montarCookie('radar_login', '', { maxAge: 0, caminho: '/auth' })).toContain('Max-Age=0')
  })
})
