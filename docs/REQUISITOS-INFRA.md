# Radar Pré-Vendas: requisitos de infraestrutura

| | |
|---|---|
| **Versão / data** | 3.0 · 28/12/2026 |
| **Para quem** | time de infraestrutura e segurança (manter, liberar rede, auditar) e quem opera o Radar |
| **O que cobre** | o servidor da empresa onde o Radar roda, os serviços de apoio, a rede, os segredos, a capacidade e os riscos. A **Parte E** é o requisito de IP de saída para a ConLicitações (opcional) |
| **Fonte dos fatos** | o repositório (`deploy/onprem/`, `servidor/`, `functions/`, `db/migrations/`, `package.json`) e os documentos [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md), [ONPREM.md](ONPREM.md) e [CONTAS-E-SERVICOS.md](CONTAS-E-SERVICOS.md). Itens com **(confirmar)** não puderam ser verificados a partir do repositório |

O Radar roda em **um servidor Linux da empresa** (`srv-radar-prevendas`, `10.10.101.172`), acessível só pela rede interna/VPN. Não há mais camada de nuvem gerenciada para a aplicação, o banco ou as rotinas; a única peça fora da empresa é o Worker + túnel da Cloudflare que recebe a API externa.

## Parte A. Arquitetura em uma tela

| Camada | O que é | Onde roda |
|---|---|---|
| **Front** | página única (React 19, TypeScript, Vite, Tailwind 4), arquivos estáticos | servidos pelo serviço Node, atrás do nginx |
| **API e rotinas** | API `/api/*` (painel, cadastro, administração, CNPJ, API externa, MCP, diagnóstico), login `/auth/*` e timers do systemd (e-mails, expurgo, monitor, backup, deploy, status) | `radar.service` (Node, `127.0.0.1:3000`) e `radar-*.timer` |
| **Banco** | PostgreSQL 17 com a regra de negócio, o histórico e os papéis de mínimo privilégio | o mesmo servidor, escutando só em `127.0.0.1:5432` |
| **Borda da API externa** | Worker `radar-api-externa` + Tunnel `radar-onprem` | Cloudflare, até `127.0.0.1:3000` por conexão **de saída** do servidor |

Regra de ouro: nenhum componente fala com o banco com mais privilégio do que precisa; o front nunca fala com o banco, só chama a API. Diagramas: [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md) e [DIAGRAMAS.md](DIAGRAMAS.md).

## Parte B. Requisitos do servidor

### B.1 Máquina e sistema

| Item | Requisito / estado atual |
|---|---|
| Plataforma | VM VMware, Ubuntu Server **24.04 LTS**, hostname `srv-radar-prevendas`, IP interno `10.10.101.172` |
| Disco | o volume raiz medido na implantação tinha **39 GB** (cerca de 30 GB livres), abaixo dos 80 GB previstos no dimensionamento: **confirmar com a infra** antes de aumentar a retenção de backups. O painel `/status/` mostra o uso do disco |
| CPU e memória | **(confirmar)** valores da VM; o serviço `radar` é limitado a 1 GB de memória (`MemoryMax=1G`); uso real no painel `/status/` |
| Software | Node.js **22** (`.nvmrc`, `engines >= 22`), nginx, PostgreSQL **17**, `jq`, `curl`, cliente `psql`/`pg_dump`/`pg_restore` 17. O servidor **não** tem `npm`: o pacote traz tudo |
| Hora e fuso | NTP ativo, fuso `America/Sao_Paulo` (os horários dos timers são do relógio local) |
| Contas de serviço | `radar` (roda o app e as tarefas), `radar-deploy` (só o deploy), `postgres`; scripts de operação em `/opt/radar/bin` e `/usr/local/sbin`, de propriedade do root |
| Disponibilidade | servidor **único**, sem alta disponibilidade; recuperação pelo backup ([BACKUP.md](BACKUP.md)) |
| Build e entrega | pacote gerado no GitHub pelo workflow *Pacote on-prem* (Node 22, **npm 10**; o `package-lock.json` precisa ser gerado com npm 10, senão o `npm ci` do CI falha) e puxado pelo servidor ([GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md)) |

### B.2 Serviços e timers

| Unidade | Função |
|---|---|
| `nginx` | porta 80; proxy para `127.0.0.1:3000`, `/status/`, `/healthz`; só redes privadas (`allow`) |
| `radar.service` | aplicação (SPA, `/api/*`, `/auth/*`, API externa e MCP) |
| `postgresql` | banco `radar` |
| `cloudflared` | túnel de saída até a Cloudflare |
| `radar-puxar.timer` | deploy por puxada, a cada 5 min |
| `radar-backup.timer` | `pg_dump` às 03:30, 09:30, 15:30 e 21:30 |
| `radar-emails.timer` | fila de e-mails, a cada 5 min (modo `producao`) |
| `radar-expurgo.timer` | expurgo de arquivadas, 03:17 (modo `producao`) |
| `radar-monitor.timer` | monitor de licitações (PNCP), a cada 30 min; **desligado** |
| `radar-status.timer` | coletor do painel `/status/`, a cada 1 min |

Detalhes e comandos: [ONPREM.md](ONPREM.md) e [OPERACAO.md](OPERACAO.md).

### B.3 Banco (PostgreSQL 17 local)

| Item | Requisito / estado atual |
|---|---|
| Banco e dono | banco `radar`, dono `radar_owner` (só o deploy usa) |
| Acesso | escuta só em `127.0.0.1:5432`; senhas fortes geradas pelo `criar-banco.sh` e gravadas em `/etc/radar/*.env` |
| Segurança | RLS ligado nas tabelas (sem políticas); papéis com `BYPASSRLS` e `NOINHERIT` onde precisam; funções de escrita sem `EXECUTE` para `PUBLIC` |
| Migrações | `db/migrations/` (001 a 035), aditivas, aplicadas pelo `puxar.sh` na instalação, com backup antes (controle na tabela `schema_migracoes`) |
| Uso hoje | cerca de 1.100 oportunidades; base pequena |

Papéis (quem usa cada um e o que pode): [ARQUITETURA.md](ARQUITETURA.md) §4.

### B.4 Serviços de apoio e fontes externas

| Serviço | Para quê | Estado |
|---|---|---|
| **Cloudflare** (Worker + Tunnel) | única entrada pela internet: API externa e MCP (`GET`/`POST` em `/api/externo/*`) | conta do responsável **(confirmar o dono)** |
| **GitHub** | código, CI, Releases do pacote on-prem | repositório público |
| **Gmail SMTP** (`smtp.gmail.com:465`) | avisos de nova oportunidade e de mudança de status | senha de app; limite de envio do Gmail |
| **Veeam** (TI) | cópia diária (04:00) do disco e de `/var/backups/radar` | job a confirmar com a TI ([ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md)) |
| **ConLicitações (API)** | boletins de licitações | token ainda não configurado; exige IP de saída autorizado (Parte E) |
| **PNCP e Compras.gov** | consulta pública de licitações | APIs públicas, sem chave |
| **APIs de CNPJ** (BrasilAPI, minhareceita.org, publica.cnpj.ws, receitaws) | razão social e matriz/filial | serviços públicos, em sequência; se caírem, o cadastro continua |

## Parte C. Rede, segredos e segurança

### C.1 Quem fala com quem

| Origem | Destino | Porta / protocolo | Observação |
|---|---|---|---|
| Navegador (rede interna/VPN) | nginx do servidor | HTTP 80 | só as faixas liberadas no nginx e no `ufw` |
| Aplicação externa / IA | Worker `radar-api-externa` | HTTPS 443 | chave `rdr_...`; só `GET`/`POST` em `/api/externo/*` |
| Worker | servidor | pelo túnel | o `cloudflared` do servidor abre conexões de **saída** (porta 7844); nada entra |
| Servidor | `api.github.com`, `github.com` | HTTPS 443 | baixar Releases (deploy por puxada) |
| Servidor | `smtp.gmail.com` | SMTP 465 (e 587) + TLS | e-mails |
| Servidor | PNCP, Compras.gov, APIs de CNPJ | HTTPS 443 | consultas públicas |
| Servidor | Cloudflare | TCP/UDP 7844 | túnel |
| Servidor | Veeam | conforme a TI | cópia do backup |

**Entrada:** nenhuma porta aberta para a internet; as portas 80/443 do IP público **não** devem ser encaminhadas para o servidor. **Saída:** apenas os destinos acima.

### C.2 Segredos

Os valores **nunca** ficam no Git (o repositório é público). No servidor, em `/etc/radar/` (`radar.env`, `tarefas.env`, `deploy.env`, `backup.env`, `backup.pass`), com permissão `0640`; lista e rotação em [OPERACAO.md](OPERACAO.md) §1 e §4. No GitHub não há segredo de runtime do servidor; o ambiente `onprem` guarda só a aprovação do deploy. Contas e custódia: [CONTAS-E-SERVICOS.md](CONTAS-E-SERVICOS.md).

### C.3 Camadas de proteção

1. **Rede:** nginx restrito às redes privadas (a trocar pelas sub-redes reais da VPN, N10) e `ufw`; servidor não publicado na internet.
2. **Login local** por e-mail e senha (hash scrypt), perfil por pessoa; sessão assinada de 8 h; bloqueio por tentativas.
3. **CSRF** nas escritas; **Zod** no formato; **regras de negócio no banco** (fonte da verdade).
4. **Banco:** papéis de mínimo privilégio, funções de escrita sem `EXECUTE` para `PUBLIC`, escuta só em loopback.
5. **API externa:** chave por aplicação com escopo (escrita só cria; leitura só consulta; diretoria só o resumo executivo), limite de requisições, validação rígida e consultas pelo papel `radar_leitor`.
6. **Entrega:** só vira versão o que passou no CI, foi aprovado no ambiente `onprem` e teve o SHA-256 conferido; o servidor só puxa.
7. **Dados em IA de terceiros:** quem usa o MCP ou a API de leitura com uma IA envia dados das oportunidades (inclusive valores e custos) a esse provedor; usar contas corporativas e a aprovação de segurança/LGPD, e preferir o perfil Diretoria ([MCP-REMOTO.md](MCP-REMOTO.md)).

## Parte D. Operação, capacidade e riscos

### D.1 Como saber de onde veio um erro

Toda resposta do Radar leva `x-radar-origem`, `x-radar-req` e `server-timing`. **Erro sem `x-radar-origem` não foi gerado pelo Radar** (nginx, rede ou proxy). `GET /api/diagnostico` (com login) testa a configuração e o banco. O painel `/status/` e o `/healthz` mostram o estado geral. Guia: [DIAGNOSTICO.md](DIAGNOSTICO.md).

### D.2 Capacidade e limites

| Recurso | Limite | Uso / risco |
|---|---|---|
| Serviço `radar` | 1 GB de memória, 256 tarefas | folgado para o uso interno (poucas pessoas) |
| Banco: conexões | até 20 por papel | o pool do serviço é pequeno (padrão 5) |
| Disco | **a confirmar** (39 GB medidos) | backups (14 dias, 4 por dia, mais 10 pré-deploy) e logs; acompanhar no `/status/` |
| API externa | 60 requisições por minuto por IP e por chave | limite em memória do processo; regra global no Worker é o N19 |
| E-mail (Gmail) | 500/dia em conta gratuita, 2.000 no Workspace | uso esperado: 15 a 20 por dia |

**RPO:** até cerca de 6 h (backup a cada 6 h). **RTO:** depende de restaurar o dump (e da frase de criptografia, se houver) e de reinstalar o pacote; medir no teste de restauração (N16, N17).

### D.3 Riscos e pendências de infraestrutura

| # | Risco / pendência | Referência |
|---|---|---|
| 1 | **Servidor único** sem alta disponibilidade; backup depende do Veeam e do teste de restauração | N5, N16, N17 |
| 2 | **Senha em `http`** na rede interna/VPN até haver DNS e certificado | N18, [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md) |
| 3 | **nginx com faixas privadas genéricas**; falta fechar nas sub-redes reais da VPN | N10 |
| 4 | **Segredos expostos na implantação** a rotacionar; chave SSH do assistente de implantação a remover | N8, N9 |
| 5 | **Frase do backup** (`backup.pass`) sem custódia de duas pessoas, se estiver em uso | N16 |
| 6 | **Worker/túnel dependem da conta Cloudflare** do responsável; só a API externa é afetada | [CONTAS-E-SERVICOS.md](CONTAS-E-SERVICOS.md) |
| 7 | **Gmail como remetente** (senha de app, limite de envio) | [CONTAS-E-SERVICOS.md](CONTAS-E-SERVICOS.md) |
| 8 | **ConLicitações** exige IP de saída autorizado | Parte E, N27 |
| 9 | **Monitor externo** de disponibilidade ainda não existe | N14 |

---

## Parte E. ConLicitações e IP de saída (opcional)

A API da ConLicitações (`consultaonline.conlicitacao.com.br/api`) autoriza o token por **IP de origem**. Foi confirmado em 12/11/2026 que o token é válido (HTTP 200 a partir de um IP liberado) e que a API recusava as chamadas feitas pela nuvem de borda antiga (HTTP 401, "Token inválido ou IP de origem não cadastrado"). O token **ainda não está configurado** e a fonte não é usada hoje.

Com o servidor da empresa, **o IP de saída passou a ser o da empresa**, o que resolve a causa da restrição: basta pedir à ConLicitações que autorize esse IP, sem máquina dedicada. Passos quando a fonte for ligada (N27):

1. **Confirmar o IP de saída real** do servidor (`curl https://api.ipify.org`, por quem tem acesso) e se ele é fixo (item 4 de [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md)).
2. **Pedir ao suporte da ConLicitações** o cadastro desse IP, e perguntar **quais IPs o token aceita** e **quais limites de chamadas** a API aplica.
3. **Testar** a partir do servidor, com o token numa variável digitada na hora (nunca colada em chat ou arquivo): `curl -s -o /dev/null -w "%{http_code}" -H "X-AUTH-TOKEN: $T" https://consultaonline.conlicitacao.com.br/api/filtros`. `200` confirma; `401` indica IP não cadastrado ou token inválido.
4. **Configurar** `CONLICITACAO_TOKEN` como segredo do servidor (`/etc/radar/radar.env`), reiniciar e validar a fonte na aba Licitações com processos reais.

Se o IP de saída da empresa não puder ser fixo ou autorizado, a alternativa é uma máquina com IP público fixo e saída dedicada, sem nenhuma porta de entrada, que rode o coletor da ConLicitações e entregue o resultado ao Radar por um papel de banco de privilégio mínimo; **não** instalar *self-hosted runner* do GitHub nela (o repositório é público e um runner executaria código de PRs). Segredos fora do Git, logs sem dados sensíveis e acesso administrativo só por VPN.
