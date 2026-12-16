import { describe, expect, it } from 'vitest'
import { conferirSenha, criarLimitador, gerarHash, gerarSenhaTemporaria, validarNovaSenha } from './senha.ts'

describe('hash de senha', () => {
  it('confere a senha certa e recusa a errada; o hash é salgado e nunca contém a senha', async () => {
    const h1 = await gerarHash('Uma senha boa 123')
    const h2 = await gerarHash('Uma senha boa 123')
    expect(h1).not.toBe(h2)
    expect(h1).toMatch(/^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/)
    expect(h1).not.toContain('senha boa')
    expect(await conferirSenha('Uma senha boa 123', h1)).toBe(true)
    expect(await conferirSenha('uma senha boa 123', h1)).toBe(false)
    expect(await conferirSenha('', h1)).toBe(false)
  })

  it('hash ausente, malformado ou com parâmetros absurdos nunca confere nem trava', async () => {
    expect(await conferirSenha('qualquer coisa', null)).toBe(false)
    expect(await conferirSenha('qualquer coisa', 'lixo')).toBe(false)
    expect(await conferirSenha('x', 'scrypt$999999999$8$1$YWJj$YWJj')).toBe(false)
  })

  it('senhas equivalentes em Unicode conferem (NFKC)', async () => {
    const h = await gerarHash('Açúcar-Doce-2026')
    expect(await conferirSenha('Açúcar-Doce-2026'.normalize('NFD'), h)).toBe(true)
  })
})

describe('política e senha temporária', () => {
  it('exige tamanho mínimo e recusa e-mail e repetição', () => {
    expect(validarNovaSenha('curta', 'a@b.com')).toMatch(/pelo menos 10/)
    expect(validarNovaSenha('joao.henrique', 'joao.henrique@ctctech.com.br')).toMatch(/igual ao e-mail/)
    expect(validarNovaSenha('aaaaaaaaaaaa', 'a@b.com')).toMatch(/repetir/)
    expect(validarNovaSenha('x'.repeat(200), 'a@b.com')).toMatch(/no máximo/)
    expect(validarNovaSenha('Senha-razoavel-1', 'a@b.com')).toBeNull()
  })

  it('a temporária tem 16 caracteres úteis, é diferente a cada vez e passa na política', () => {
    const a = gerarSenhaTemporaria()
    expect(a.replace(/-/g, '')).toHaveLength(16)
    expect(a).not.toBe(gerarSenhaTemporaria())
    expect(a).not.toMatch(/[0OlI1]/)
    expect(validarNovaSenha(a, 'a@b.com')).toBeNull()
  })
})

describe('limitador de tentativas', () => {
  it('bloqueia depois do limite, informa a espera e libera com o tempo ou com limpar()', () => {
    let t = 0
    const l = criarLimitador(3, 60_000, () => t)
    for (let i = 0; i < 2; i++) l.registrarFalha('k')
    expect(l.bloqueadoPor('k')).toBe(0)
    l.registrarFalha('k')
    expect(l.bloqueadoPor('k')).toBe(60)
    t = 59_000
    expect(l.bloqueadoPor('k')).toBe(1)
    t = 61_000
    expect(l.bloqueadoPor('k')).toBe(0)
    for (let i = 0; i < 3; i++) l.registrarFalha('k')
    l.limpar('k')
    expect(l.bloqueadoPor('k')).toBe(0)
    expect(l.bloqueadoPor('outro')).toBe(0)
  })
})
