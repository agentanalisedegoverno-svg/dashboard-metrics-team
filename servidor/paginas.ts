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

/** Layout da tela de entrada: painel de marca (nome, frase e desenho de automação/inteligência) + cartão de login. Só HTML/CSS/SVG inline, sem JavaScript. */
const CSS_LOGIN = `body{display:block;background:#0f1522;background-image:radial-gradient(60rem 40rem at 18% 12%,rgba(224,169,74,.13),transparent 60%),radial-gradient(40rem 30rem at 95% 90%,rgba(124,172,255,.09),transparent 60%)}
body::before{content:"";position:fixed;inset:0;pointer-events:none;background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:44px 44px;-webkit-mask-image:radial-gradient(70% 70% at 30% 40%,#000,transparent);mask-image:radial-gradient(70% 70% at 30% 40%,#000,transparent)}
.shell{position:relative;display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);min-height:100vh;align-items:center}
.hero{padding:2rem clamp(1.5rem,5vw,4.5rem);display:flex;flex-direction:column;gap:1.1rem}
.marca{display:flex;align-items:center;gap:.75rem;font-weight:600;letter-spacing:.02em}
.marca svg{flex:none}
.marca small{display:block;font-weight:400;color:#9aa8c3;font-size:.75rem;letter-spacing:.14em;text-transform:uppercase}
.hero h2{font-family:Georgia,'Times New Roman',serif;font-weight:600;font-size:clamp(1.8rem,3.1vw,2.6rem);line-height:1.12;margin:0;max-width:18ch}
.hero h2 em{font-style:normal;color:#e0a94a}
.hero p.lead{margin:0;color:#b4bfd6;max-width:46ch;line-height:1.55}
.arte{width:100%;max-width:31rem;height:auto;margin:.25rem 0}
.chips{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;margin:0;padding:0}
.chips li{border:1px solid #2a3550;background:rgba(24,32,47,.7);border-radius:999px;padding:.35rem .8rem;font-size:.8rem;color:#c4cde0}
.chips li::before{content:"";display:inline-block;width:.45rem;height:.45rem;border-radius:50%;background:#e0a94a;margin-right:.5rem}
.painel{display:grid;place-items:center;padding:2rem clamp(1rem,4vw,3rem)}
.painel main{width:min(26rem,100%);box-shadow:0 20px 60px rgba(0,0,0,.45);background:rgba(24,32,47,.92)}
.painel h1{font-family:Georgia,'Times New Roman',serif;font-size:1.5rem}
.rodape{margin:1.25rem 0 0;color:#6f7d99;font-size:.75rem}
.varre{transform-origin:170px 200px;animation:gira 7s linear infinite}
.eco{transform-box:fill-box;transform-origin:center;animation:pulsa 3.2s ease-out infinite}
.fluxo{stroke-dasharray:5 7;animation:corre 1.6s linear infinite}
.engr{transform-box:fill-box;transform-origin:center;animation:gira 14s linear infinite}
@keyframes gira{to{transform:rotate(360deg)}}
@keyframes pulsa{0%{transform:scale(.6);opacity:1}70%,100%{transform:scale(2.6);opacity:0}}
@keyframes corre{to{stroke-dashoffset:-24}}
@media (max-width:900px){.shell{grid-template-columns:1fr;align-items:start}.hero{padding-bottom:0}.arte,.chips{display:none}.hero h2{font-size:1.75rem}}
@media (prefers-reduced-motion:reduce){.varre,.eco,.fluxo,.engr{animation:none}}`

const ARTE = `<svg class="arte" viewBox="0 0 560 400" aria-hidden="true" focusable="false">
<defs>
<linearGradient id="varr" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#e0a94a" stop-opacity="0"/><stop offset="1" stop-color="#e0a94a" stop-opacity=".55"/></linearGradient>
<radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#e0a94a" stop-opacity=".16"/><stop offset="1" stop-color="#e0a94a" stop-opacity="0"/></radialGradient>
</defs>
<circle cx="170" cy="200" r="150" fill="url(#halo)"/>
<g fill="none" stroke="#2a3550" stroke-width="1.2"><circle cx="170" cy="200" r="44"/><circle cx="170" cy="200" r="88"/><circle cx="170" cy="200" r="132"/><path d="M38 200H302M170 68V332" stroke-dasharray="3 5"/></g>
<g class="varre"><path d="M170 200L302 200A132 132 0 0 0 270.7 115.2Z" fill="url(#varr)"/><path d="M170 200L302 200" stroke="#e0a94a" stroke-width="2" stroke-linecap="round"/></g>
<g fill="#e0a94a"><circle cx="226" cy="146" r="4.5"/><circle cx="118" cy="244" r="4"/><circle cx="214" cy="262" r="3.5"/><circle cx="140" cy="132" r="3.5"/>
<circle class="eco" cx="226" cy="146" r="4.5"/><circle class="eco" style="animation-delay:1s" cx="118" cy="244" r="4"/><circle class="eco" style="animation-delay:2s" cx="214" cy="262" r="3.5"/></g>
<circle cx="170" cy="200" r="5" fill="#0f1522" stroke="#e0a94a" stroke-width="2"/>
<g fill="none" stroke="#e0a94a" stroke-opacity=".7" stroke-width="1.5" stroke-linecap="round"><path class="fluxo" d="M226 146C300 130 330 52 372 52"/><path class="fluxo" d="M302 200C330 200 340 148 372 148"/><path class="fluxo" d="M214 262C300 268 330 244 372 244"/><path class="fluxo" d="M214 262C280 330 330 340 372 340"/></g>
<g>
<rect x="372" y="20" width="184" height="64" rx="12" fill="#18202f" stroke="#2a3550"/><text x="428" y="49" fill="#eef0f6" font-size="13" font-weight="600" font-family="system-ui,sans-serif">Detecta</text><text x="428" y="66" fill="#8b93a8" font-size="10.5" font-family="system-ui,sans-serif">PNCP · Compras.gov · API</text>
<g transform="translate(404 52)"><g class="engr" fill="#e0a94a"><circle r="9" fill="none" stroke="#e0a94a" stroke-width="3"/><rect x="-2" y="-14" width="4" height="6" rx="1"/><rect x="-2" y="8" width="4" height="6" rx="1"/><rect x="-14" y="-2" width="6" height="4" rx="1"/><rect x="8" y="-2" width="6" height="4" rx="1"/></g></g>
<rect x="372" y="116" width="184" height="64" rx="12" fill="#18202f" stroke="#e0a94a" stroke-opacity=".55"/><text x="428" y="145" fill="#eef0f6" font-size="13" font-weight="600" font-family="system-ui,sans-serif">Qualifica</text><text x="428" y="162" fill="#8b93a8" font-size="10.5" font-family="system-ui,sans-serif">regras e inteligência</text>
<path transform="translate(404 148)" d="M0-14 3.6-3.6 14 0 3.6 3.6 0 14-3.6 3.6-14 0-3.6-3.6Z" fill="#e0a94a"/><circle cx="418" cy="134" r="2.2" fill="#e0a94a"/><circle cx="391" cy="162" r="1.8" fill="#e0a94a"/>
<rect x="372" y="212" width="184" height="64" rx="12" fill="#18202f" stroke="#2a3550"/><text x="428" y="241" fill="#eef0f6" font-size="13" font-weight="600" font-family="system-ui,sans-serif">Decide</text><text x="428" y="258" fill="#8b93a8" font-size="10.5" font-family="system-ui,sans-serif">Go / No Go com histórico</text>
<circle cx="404" cy="244" r="13" fill="none" stroke="#e0a94a" stroke-width="2.5"/><path d="M397.5 244.5l5 5 9-10" fill="none" stroke="#e0a94a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
<rect x="372" y="308" width="184" height="64" rx="12" fill="#18202f" stroke="#2a3550"/><text x="428" y="337" fill="#eef0f6" font-size="13" font-weight="600" font-family="system-ui,sans-serif">Acompanha</text><text x="428" y="354" fill="#8b93a8" font-size="10.5" font-family="system-ui,sans-serif">prazos e avisos por e-mail</text>
<g transform="translate(404 340)" fill="none" stroke="#e0a94a" stroke-width="2.5" stroke-linecap="round"><circle r="13"/><path d="M0-7V0l5 4"/></g>
</g>
</svg>`

const MARCA = `<svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true" focusable="false"><circle cx="19" cy="19" r="17" fill="#18202f" stroke="#e0a94a" stroke-width="1.6"/><circle cx="19" cy="19" r="9" fill="none" stroke="#2a3550" stroke-width="1.4"/><path d="M19 19L33 14" stroke="#e0a94a" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="19" r="2.4" fill="#e0a94a"/><circle cx="27" cy="25" r="2" fill="#e0a94a"/></svg>`

const molduraLogin = (titulo: string, corpo: string) =>
  `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(titulo)}</title><style>${CSS}${CSS_LOGIN}</style><body><div class="shell">
<section class="hero"><div class="marca">${MARCA}<div>Radar Pré-Vendas<small>CTC Tech</small></div></div>
<h2>Cada oportunidade no <em>radar</em>. Cada decisão no tempo certo.</h2>
<p class="lead">Do edital ao Go / No Go: automação que captura, inteligência que organiza e um histórico que sustenta a decisão do time de pré-vendas.</p>
${ARTE}
<ul class="chips"><li>Detecção automática</li><li>Regras e alertas</li><li>Go / No Go com dados</li></ul></section>
<div class="painel"><main>${corpo}<p class="rodape">Uso interno · acesso restrito a colaboradores da CTC Tech.</p></main></div></div></body></html>`

const aviso = (erro?: string | null, ok?: string | null) =>
  (erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : '') + (ok ? `<div class="ok" role="status">${esc(ok)}</div>` : '')

export const paginaLogin = (o: { erro?: string | null; email?: string; destino?: string }) =>
  molduraLogin('Entrar no Radar Pré-Vendas', `<h1>Entrar</h1><p class="sub">Use seu e-mail corporativo e sua senha.</p>${aviso(o.erro)}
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
