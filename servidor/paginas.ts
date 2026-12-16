/** Páginas do login local (HTML simples, sem JavaScript). Todo texto vindo de fora passa por `esc`. CSP do site: scripts só do próprio site; estilo inline permitido. */
export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

const CSS = `body{font-family:system-ui,sans-serif;background:#0f1522;color:#e8ecf4;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#18202f;border:1px solid #2a3550;border-radius:12px;padding:2rem;width:min(26rem,92vw)}
h1{font-size:1.25rem;margin:0 0 .25rem}p.sub{color:#9aa8c3;margin:0 0 1.25rem;font-size:.9rem}
label{display:block;font-size:.85rem;margin:.9rem 0 .3rem}input,select{width:100%;box-sizing:border-box;padding:.6rem;border-radius:8px;border:1px solid #33415f;background:#0f1522;color:inherit;font-size:1rem}
button{margin-top:1.25rem;width:100%;padding:.7rem;border:0;border-radius:8px;background:#e2a93b;color:#1a1305;font-weight:600;font-size:1rem;cursor:pointer}
.erro{background:#3a1d22;border:1px solid #7a2f3a;padding:.6rem;border-radius:8px;margin-bottom:.5rem;font-size:.9rem}
.ok{background:#14301f;border:1px solid #2f7a4a;padding:.6rem;border-radius:8px;margin-bottom:.5rem;font-size:.9rem}
code{font-size:1.15rem;letter-spacing:.05em;background:#0f1522;padding:.2rem .4rem;border-radius:6px}a{color:#e2a93b}`

const moldura = (titulo: string, corpo: string) =>
  `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titulo)}</title><style>${CSS}</style><body><main>${corpo}</main></body></html>`

const aviso = (erro?: string | null, ok?: string | null) =>
  (erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : '') + (ok ? `<div class="ok" role="status">${esc(ok)}</div>` : '')

export const paginaLogin = (o: { erro?: string | null; email?: string; destino?: string }) =>
  moldura('Entrar no Radar', `<h1>Radar Pré-Vendas</h1><p class="sub">Entre com seu e-mail corporativo e sua senha.</p>${aviso(o.erro)}
<form method="post" action="/auth/login"><input type="hidden" name="destino" value="${esc(o.destino ?? '/')}">
<label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="username" required autofocus value="${esc(o.email ?? '')}">
<label for="senha">Senha</label><input id="senha" name="senha" type="password" autocomplete="current-password" required>
<button type="submit">Entrar</button></form>
<p class="sub" style="margin-top:1rem">Esqueceu a senha? Peça a um administrador para redefinir.</p>
<p class="sub" style="margin:.25rem 0 0"><a href="/status/">Status do servidor</a></p>`)

export const paginaSenha = (o: { erro?: string | null; ok?: string | null; email: string; obrigatoria: boolean }) =>
  moldura('Trocar senha', `<h1>${o.obrigatoria ? 'Defina uma nova senha' : 'Trocar senha'}</h1><p class="sub">${esc(o.email)}${o.obrigatoria ? ' · a senha atual é temporária.' : ''}</p>${aviso(o.erro, o.ok)}
<form method="post" action="/auth/senha">
<label for="atual">Senha atual</label><input id="atual" name="atual" type="password" autocomplete="current-password" required>
<label for="nova">Nova senha (mínimo 10 caracteres)</label><input id="nova" name="nova" type="password" autocomplete="new-password" minlength="10" required>
<label for="confirma">Repita a nova senha</label><input id="confirma" name="confirma" type="password" autocomplete="new-password" minlength="10" required>
<button type="submit">Salvar senha</button></form>${o.obrigatoria ? '' : '<p class="sub" style="margin-top:1rem"><a href="/">Voltar ao Radar</a></p>'}`)

export const paginaAdmin = (o: { erro?: string | null; usuarios: { nome: string; email: string }[]; temporaria?: { email: string; senha: string } }) =>
  moldura('Redefinir senha', `<h1>Redefinir senha</h1><p class="sub">Somente administradores. A senha temporária aparece uma única vez; a pessoa troca no primeiro acesso.</p>${aviso(o.erro)}
${o.temporaria ? `<div class="ok" role="status">Senha temporária de <b>${esc(o.temporaria.email)}</b>:<br><code>${esc(o.temporaria.senha)}</code><br>Envie por um canal seguro. Ela não será mostrada de novo.</div>` : ''}
<form method="post" action="/auth/admin"><label for="alvo">Pessoa</label>
<select id="alvo" name="alvo" required>${o.usuarios.map((u) => `<option value="${esc(u.email)}">${esc(u.nome)} · ${esc(u.email)}</option>`).join('')}</select>
<button type="submit">Gerar senha temporária</button></form><p class="sub" style="margin-top:1rem"><a href="/">Voltar ao Radar</a></p>`)
