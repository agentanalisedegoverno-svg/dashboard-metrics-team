/**
 * Senhas do login local (AUTENTICACAO=local): hash scrypt (padrão do Node, sem dependências), comparação em tempo constante,
 * política mínima, senha temporária aleatória e limite de tentativas. A senha nunca é guardada nem registrada em log; no banco
 * (credenciais_locais) fica só o hash, no formato `scrypt$N$r$p$salt$hash` (base64url).
 */
import { randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

const N = 16384
const R = 8
const P = 1
const TAM = 32

const derivar = (senha: string, salt: Buffer, opcoes: ScryptOptions): Promise<Buffer> =>
  new Promise((ok, erro) => scrypt(senha.normalize('NFKC'), salt, TAM, opcoes, (e, chave) => (e ? erro(e) : ok(chave))))

export const SENHA_MINIMA = 10
export const SENHA_MAXIMA = 128

export async function gerarHash(senha: string): Promise<string> {
  const salt = randomBytes(16)
  const chave = await derivar(senha, salt, { N, r: R, p: P })
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${chave.toString('base64url')}`
}

/** `true` só se a senha confere. Hash ausente ou malformado também gasta o mesmo tempo (não revela se o usuário existe). */
export async function conferirSenha(senha: string, hash: string | null | undefined): Promise<boolean> {
  const partes = (hash ?? '').split('$')
  const valido = partes.length === 6 && partes[0] === 'scrypt' && partes.slice(1, 4).every((x) => /^\d+$/.test(x))
  const [, n, r, p, saltB64, chaveB64] = valido ? partes : ['scrypt', String(N), String(R), String(P), randomBytes(16).toString('base64url'), randomBytes(TAM).toString('base64url')]
  const salt = Buffer.from(saltB64, 'base64url')
  const esperado = Buffer.from(chaveB64, 'base64url')
  if (Number(n) > 1 << 17 || Number(r) > 16 || Number(p) > 4) return false // parâmetros absurdos num hash adulterado: recusa em vez de travar o servidor
  const obtido = await derivar(senha.length > SENHA_MAXIMA ? senha.slice(0, SENHA_MAXIMA) : senha, salt, { N: Number(n), r: Number(r), p: Number(p), maxmem: 256 * 1024 * 1024 })
  return valido && obtido.length === esperado.length && timingSafeEqual(obtido, esperado)
}

/** Mensagem de erro (em português) se a senha não serve; `null` se serve. */
export function validarNovaSenha(senha: string, email: string): string | null {
  if (senha.length < SENHA_MINIMA) return `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`
  if (senha.length > SENHA_MAXIMA) return `A senha pode ter no máximo ${SENHA_MAXIMA} caracteres.`
  if (senha.toLowerCase() === email.toLowerCase() || senha.toLowerCase() === email.split('@')[0].toLowerCase()) return 'A senha não pode ser igual ao e-mail.'
  if (/^(.)\1+$/.test(senha)) return 'A senha não pode repetir o mesmo caractere.'
  return null
}

const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sem 0/O, 1/l/I (ditar por telefone)

/** Senha temporária legível (16 caracteres, ~93 bits). */
export function gerarSenhaTemporaria(): string {
  return Array.from({ length: 16 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('').replace(/(.{4})(?=.)/g, '$1-')
}

/** Limitador em memória (janela deslizante simples): `limite` tentativas por `janelaMs` por chave. */
export function criarLimitador(limite: number, janelaMs: number, agora: () => number = Date.now) {
  const falhas = new Map<string, number[]>()
  const recentes = (chave: string) => {
    const t = agora()
    const lista = (falhas.get(chave) ?? []).filter((x) => t - x < janelaMs)
    if (lista.length) falhas.set(chave, lista)
    else falhas.delete(chave)
    return lista
  }
  return {
    /** Segundos até poder tentar de novo (0 = liberado). */
    bloqueadoPor(chave: string): number {
      const l = recentes(chave)
      return l.length >= limite ? Math.max(1, Math.ceil((l[0] + janelaMs - agora()) / 1000)) : 0
    },
    registrarFalha(chave: string) {
      const l = recentes(chave)
      l.push(agora())
      falhas.set(chave, l)
      if (falhas.size > 10_000) for (const k of falhas.keys()) { if (!recentes(k).length) falhas.delete(k) }
    },
    limpar(chave: string) { falhas.delete(chave) },
  }
}
