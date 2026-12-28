# Diagnóstico de erros do painel e da API

> Atualizado em 28/12/2026. Vale para o servidor da empresa (nginx + serviço Node `radar`). O Radar diz **de onde veio o erro** e deixa **rastro no log** (`journalctl`).

Quando uma pessoa vê "Não foi possível carregar os dados" (ou um 503/502), siga este roteiro.

## 1. A pessoa: "Detalhes técnicos para o suporte"

No aviso de erro há um bloco **Detalhes técnicos para o suporte** com a rota, o status, a **origem**, o tempo e o **código da requisição**, e o botão **Copiar diagnóstico completo**. O botão copia um relatório (navegador, falhas recentes e o diagnóstico feito no servidor) para colar no chamado.

## 2. Origem do erro: o cabeçalho `x-radar-origem`

Toda resposta gerada pelo código do Radar (`/api/*`) leva:

| Cabeçalho | Significa |
|---|---|
| `x-radar-origem: funcao` | a resposta foi gerada pelo Radar |
| `x-radar-req: a1b2c3d4` | código da requisição: procure no log |
| `server-timing` | tempo total (`app`) e etapa (em `/api/rows`: `consulta`, com a contagem de linhas e o tamanho da resposta; em `/api/status`: `status`) |

**Regra de ouro:** um erro **sem** `x-radar-origem` **não foi gerado pelo Radar**. Veio do nginx, da rede ou do navegador da pessoa (proxy, firewall, VPN).

| O que o relatório mostra | Causa provável | Onde olhar |
|---|---|---|
| `origem: fora-do-radar`, 502/504 em HTML do nginx | o serviço `radar` está parado, reiniciando ou travado | `systemctl status radar`, `journalctl -u radar -n 100 --no-pager`, painel `/status/` |
| `origem: fora-do-radar`, 403 do nginx | a rede da pessoa não está nas faixas `allow` do nginx (fora da VPN/rede interna) | conferir a VPN e `deploy/onprem/nginx/radar-http.conf` |
| `origem: fora-do-radar`, sem resposta | proxy/firewall/VPN da rede da pessoa | testar de outra estação na VPN e em janela anônima |
| `origem: radar`, 401 | sessão expirada (8 h) ou ausente | sair e entrar de novo |
| `origem: radar`, 503 | configuração ausente no serviço | o corpo diz qual; conferir `/etc/radar/radar.env` (sem imprimir segredos) |
| `origem: radar`, 502 | falha ao falar com o banco | log do `req` + `/api/diagnostico`; `systemctl status postgresql` |
| `origem: radar`, 500 | exceção não tratada | log do `req` (campo `excecao`) |
| `origem: tempo` | o servidor não respondeu em 5 s | `server-timing`, `/api/diagnostico` e a carga no painel `/status/` |
| `origem: rede` | o navegador nem recebeu resposta | conexão, VPN, proxy, extensões |

### Cache de curta duração (`x-radar-cache`)

O código do painel tem um cache de 60 s para `/api/rows` e `/api/status`, que depende de um cache da plataforma Cloudflare. **No servidor da empresa esse cache não existe**: a resposta traz `x-radar-cache: off` e lê do banco local a cada requisição (que é rápido). Os outros valores (`hit`, `miss`, `fresco`) só aparecem no ambiente antigo e podem ser ignorados.

## 3. O log

O Radar escreve **uma linha JSON** só para o que importa: **5xx e 429** (nível erro) e **respostas lentas, a partir de 1,5 s** (nível aviso). Erros comuns (401, 403, 404, 422) não entram. A linha não tem e-mail, query string nem corpo. O login também registra eventos sem dados pessoais (`evt: login`, com `ok` e o motivo da falha).

```json
{"evt":"api","req":"a1b2c3d4","s":503,"ms":312,"m":"GET","rota":"/api/rows","st":"consulta;dur=290;desc=\"1100 linhas, 700 KB\""}
```

Para ver, no servidor: `journalctl -u radar -n 200 --no-pager | grep a1b2c3d4` (troque pelo `req` que a pessoa copiou). Para acompanhar ao vivo: `journalctl -u radar -f`.

Exceção não tratada vira um **500 JSON com o `req`**, nunca uma página sem pista.

## 4. `GET /api/diagnostico` (exige login)

Roda no servidor, de verdade, e devolve: configuração (apenas presente/ausente), conexão com o banco pelos dois papéis e **a mesma consulta do painel** com a contagem de linhas, o tamanho em KB e o tempo. Não devolve segredo, URL de banco nem mensagem de erro do banco (só o tipo, ex.: `ECONNREFUSED`). Limite de 6 chamadas por minuto por usuário. É o que o botão "Copiar diagnóstico completo" inclui no relatório.

Para uma visão do servidor inteiro (serviços, timers, banco, carga), use o painel `http://10.10.101.172/status/` e `http://10.10.101.172/healthz` ([ONPREM.md](ONPREM.md) e [OPERACAO.md](OPERACAO.md)).

## 5. Onde está no código

`functions/_lib/diagnostico.ts` (marcação, log, limite) · `functions/api/_middleware.ts` (aplica a todas as rotas `/api/*`) · `functions/api/diagnostico.ts` · `functions/_lib/painel.ts` (consultas do painel) · `src/data/erroApi.ts` e `src/components/DiagnosticoErro.tsx` (front). Testes: `functions/_lib/diagnostico.test.ts`, `functions/api/diagnostico.test.ts`, `src/data/erroApi.test.ts`, `src/components/DiagnosticoErro.test.ts`.
