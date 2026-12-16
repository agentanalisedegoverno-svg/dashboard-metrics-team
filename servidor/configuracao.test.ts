import { describe, expect, it } from 'vitest'
import { lerConfiguracao } from './servidor.ts'

const segredo = 'x'.repeat(40)
const base = { URL_PUBLICA: 'http://10.10.101.172', SESSAO_SEGREDO: segredo, DATABASE_URL: 'postgres://u:p@localhost/radar' }
const entra = { ENTRA_TENANT_ID: 't', ENTRA_CLIENT_ID: 'c', ENTRA_CLIENT_SECRET: 's', ENTRA_DOMINIOS: 'ctctech.com.br' }

describe('lerConfiguracao', () => {
  it('sem AUTENTICACAO=aberta exige login Microsoft e https (falha fechada)', () => {
    expect(() => lerConfiguracao(base)).toThrow(/Faltam: .*ENTRA_TENANT_ID/)
    expect(() => lerConfiguracao({ ...base, ...entra })).toThrow(/https/)
    const c = lerConfiguracao({ ...base, ...entra, URL_PUBLICA: 'https://radar.exemplo.com.br' })
    expect(c.entra?.redirectUri).toBe('https://radar.exemplo.com.br/auth/callback')
    expect(c.acessoAberto).toBeNull()
  })

  it('qualquer valor diferente de "aberta" não abre o acesso', () => {
    for (const v of ['true', '1', 'sim', 'aberto', '']) {
      expect(() => lerConfiguracao({ ...base, ACESSO_ABERTO_EMAIL: 'a@b.com', AUTENTICACAO: v })).toThrow(/Configuração incompleta/)
    }
  })

  it('modo aberto: dispensa Entra, aceita http e exige a identidade fixa explícita', () => {
    expect(() => lerConfiguracao({ ...base, AUTENTICACAO: 'aberta' })).toThrow(/ACESSO_ABERTO_EMAIL/)
    const c = lerConfiguracao({ ...base, AUTENTICACAO: 'aberta', ACESSO_ABERTO_EMAIL: ' Radar@CTCTech.com.br ' })
    expect(c.entra).toBeNull()
    expect(c.acessoAberto).toEqual({ email: 'radar@ctctech.com.br' })
    expect(c.urlPublica.origin).toBe('http://10.10.101.172')
  })

  it('modo aberto continua exigindo segredo forte, banco e e-mail válido', () => {
    const ok = { ...base, AUTENTICACAO: 'aberta', ACESSO_ABERTO_EMAIL: 'a@b.com' }
    expect(() => lerConfiguracao({ ...ok, SESSAO_SEGREDO: 'curto' })).toThrow(/pelo menos/)
    expect(() => lerConfiguracao({ ...ok, DATABASE_URL: '' })).toThrow(/DATABASE_URL/)
    expect(() => lerConfiguracao({ ...ok, ACESSO_ABERTO_EMAIL: 'sem-arroba' })).toThrow(/e-mail válido/)
    expect(() => lerConfiguracao({ ...ok, URL_PUBLICA: 'ftp://x' })).toThrow(/http/)
  })

  it('modo local: login por senha no banco, sem Entra, http aceito, exige o banco da aplicação', () => {
    const ok = { ...base, AUTENTICACAO: ' Local ', DATABASE_URL_APP: 'postgres://app@localhost/radar' }
    const c = lerConfiguracao(ok)
    expect(c.local).toBe(true)
    expect(c.entra).toBeNull()
    expect(c.acessoAberto).toBeNull()
    expect(() => lerConfiguracao({ ...ok, DATABASE_URL_APP: '' })).toThrow(/DATABASE_URL_APP/)
    expect(() => lerConfiguracao({ ...ok, SESSAO_SEGREDO: 'curto' })).toThrow(/pelo menos/)
    expect(() => lerConfiguracao({ ...ok, URL_PUBLICA: 'ftp://x' })).toThrow(/http/)
  })

  it('modo local nunca vira acesso aberto (e vice-versa)', () => {
    const l = lerConfiguracao({ ...base, AUTENTICACAO: 'local', DATABASE_URL_APP: 'postgres://a@h/r', ACESSO_ABERTO_EMAIL: 'a@b.com' })
    expect(l.acessoAberto).toBeNull()
    expect(lerConfiguracao({ ...base, AUTENTICACAO: 'aberta', ACESSO_ABERTO_EMAIL: 'a@b.com' }).local).toBe(false)
  })

  it('nunca repassa ACESSO_PUBLICO às rotas', () => {
    const c = lerConfiguracao({ ...base, AUTENTICACAO: 'aberta', ACESSO_ABERTO_EMAIL: 'a@b.com', ACESSO_PUBLICO: '1' })
    expect(c.envRotas.ACESSO_PUBLICO).toBeUndefined()
  })
})
