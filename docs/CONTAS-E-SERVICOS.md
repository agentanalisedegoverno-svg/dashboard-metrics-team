# Contas e serviços (mapa para centralização)

> Atualizado em 28/12/2026. Lista **em qual conta/organização cada serviço em uso do Radar está**, para o dia em que tudo for centralizado e para saber de quem depende cada peça. A aplicação, o banco e as rotinas rodam no servidor da empresa ([ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md)); só poucos serviços de fora continuam em uso.

> **O repositório é público.** Aqui ficam: serviço, plano, nomes de organização/projeto, IDs que já são públicos e **nomes** dos segredos. **Nunca** coloque neste arquivo e-mails de login pessoais, senhas, tokens, connection strings ou chaves. O login dono de cada conta fica **somente no cofre de senhas da empresa**; aqui só se registra o *tipo* de conta (pessoal ou corporativa). Itens **(confirmar)** não puderam ser verificados a partir do repositório e precisam ser conferidos no painel do serviço.

## 1. Visão geral

| # | Serviço | Para que serve | Conta / organização | Tipo de conta | Plano |
|---|---|---|---|---|---|
| 1 | **Servidor `srv-radar-prevendas`** (VMware, Ubuntu 24.04) | aplicação, PostgreSQL 17, timers, backup local, painel `/status/` | infraestrutura da CTC (TI), IP `10.10.101.172` | **Corporativa** | infraestrutura própria |
| 2 | **Veeam** | cópia diária (04:00) do disco e de `/var/backups/radar` | TI da CTC | **Corporativa** | licença da TI **(confirmar o destino e a retenção)** |
| 3 | **GitHub** | código, CI, Releases do pacote on-prem, ambiente `onprem` (aprovação do deploy), regra de proteção da `main` | Repositório `agentanalisedegoverno-svg/dashboard-metrics-team` (público) | Conta/organização de usuário **fora da org corporativa `CTC-Tech`** | Free |
| 4 | **Cloudflare** | **somente** o Worker `radar-api-externa` e o Tunnel `radar-onprem` (única entrada pela internet: API externa e MCP) | Conta Cloudflare do responsável pelo projeto | **(confirmar)** pessoal ou corporativa | Free |
| 5 | **Gmail (envio de e-mails)** | remetente SMTP (`smtp.gmail.com:465`) dos avisos de nova oportunidade e de mudança de status | Conta Gmail/Workspace cujo login está em `SMTP_USER` (senha de app em `SMTP_PASS`, no servidor) | **(confirmar)** pessoal ou Workspace | **(confirmar)** |
| 6 | **Render (homolog)** | serviço `radar-homolog`: ambiente de teste com dados fictícios ([HOMOLOG.md](HOMOLOG.md)); **não é produção** | Conta Render do e-mail da conta GitHub do projeto | Mesma conta do repositório (item 3) | Free (dorme sem uso) |
| 7 | **ConLicitações (API)** | fonte externa de boletins de licitações; **não usada hoje** | Token ainda não configurado | **(confirmar)** contrato/conta no portal | — |

Contas e serviços **fora de uso** (não fazem parte da arquitetura atual): o sistema antigo (Cloudflare Pages/Access, Azure PostgreSQL, Neon, espelho no Supabase, backup no Google Drive) está **congelado**; sua desativação e a revogação de credenciais estão no [ROADMAP.md](ROADMAP.md) (N7, N11). O Microsoft 365/Planner e o Entra ID **não rodam** (N24, N26).

## 2. Onde cada segredo mora

Valores **nunca** ficam no repositório. Apenas os nomes:

**No servidor, em `/etc/radar/`** (ver [OPERACAO.md](OPERACAO.md) §1)

| Arquivo | Segredos |
|---|---|
| `radar.env` | `SESSAO_SEGREDO`, `DATABASE_URL` (papel `radar_leitor`), `DATABASE_URL_APP` (papel `radar_app`) |
| `tarefas.env` | `DATABASE_URL_EMAIL`, `DATABASE_URL_EXPURGO`, `DATABASE_URL_MONITOR`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` |
| `deploy.env` | `DATABASE_URL_MIGRACAO` (dono do banco, só o deploy usa) |
| `backup.pass` | frase de criptografia do backup (guardar também no cofre, com custódia de duas pessoas) |

**No GitHub:** nenhum segredo de runtime do servidor. O ambiente `onprem` guarda a aprovação do deploy (revisor obrigatório). Segredos e variáveis antigos (`DATABASE_URL_*`, `SMTP_*`, `CLOUDFLARE_*`, `BACKUP_PASSPHRASE`, `RCLONE_DRIVE_TOKEN`, `SUPABASE_DB_URL` etc.) pertencem ao sistema antigo e devem ser revogados e apagados (N11).

**Na Cloudflare:** o token do túnel `radar-onprem` (também no `cloudflared` do servidor) e a configuração do Worker; ficam com o responsável da conta.

**No banco:** as chaves da API externa e do MCP (`rdr_...`) ficam só como **hash** em `api_clientes` (*Administração → API* e *IA (MCP)*).

## 3. Quem depende de quem

```text
Pessoa ──(VPN/rede interna)──► nginx ──► radar (Node) ──► PostgreSQL 17 ──► pg_dump ──► Veeam
                                  │                │
Aplicação externa / IA ──► Worker (Cloudflare) ──► túnel ──┘
radar-emails.timer ──► Gmail SMTP        radar-puxar.timer ──► GitHub Releases (só baixa)
```

O uso interno **não** depende da Cloudflare: se a conta Cloudflare cair, só a API externa e o MCP público param. O deploy depende do GitHub (para novas versões); o servidor continua funcionando sem ele.

## 4. Pontos de risco hoje

1. **Repositório fora da organização corporativa** (item 3): o código e a aprovação do deploy dependem de uma conta que não é da empresa.
2. **Conta Cloudflare do responsável** (item 4): o Worker e o túnel da API externa dependem de uma única conta; registrar o dono e a recuperação de acesso.
3. **Gmail como remetente** (item 5) com senha de app: limite de envio e dependência de uma conta de e-mail; para a empresa, o ideal é um remetente Workspace ou relay corporativo.
4. **Backup depende do Veeam e da frase do `backup.pass`** (itens 1 e 2): confirmar destino, retenção e teste de restauração (N5, N16, N17).
5. **Credenciais do sistema antigo ainda existentes** (Azure, Cloudflare Pages/Access, Supabase, Drive): revogar e desativar (N7, N11).

## 5. Roteiro de centralização (quando chegar a hora)

Ordem sugerida, do menos para o mais arriscado. Em cada passo, atualizar este documento e o [OPERACAO.md](OPERACAO.md).

1. **Inventário final:** preencher os itens **(confirmar)** acima e registrar os logins no cofre da empresa.
2. **GitHub:** transferir o repositório para a organização corporativa (Settings → Transfer). Conferir a regra da `main`, o ambiente `onprem` e o revisor ([GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md)); o servidor só precisa continuar alcançando `api.github.com` e `github.com` (e o `RADAR_REPO` em `deploy.env`, se o nome do repositório mudar).
3. **Cloudflare:** mover o Worker e o túnel para a conta corporativa (ou convidar a conta corporativa e transferir); recriar o token do túnel no servidor (`cloudflared`) e atualizar a URL do Worker em `radar-status.service` (`STATUS_API_URL`) e em [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md); avisar a aplicação externa se a URL mudar.
4. **Gmail:** trocar para uma conta de serviço do Workspace e regerar `SMTP_*` em `tarefas.env`.
5. **ConLicitações:** quando a fonte for ligada, registrar o contrato, o dono do token e o IP de saída autorizado ([REQUISITOS-INFRA.md](REQUISITOS-INFRA.md), Parte E).
6. **Verificação:** rodar o backup, o teste de restauração, um envio de e-mail e uma chamada à API externa; conferir o painel `/status/`.

Antes de qualquer troca, gerar um backup manual e confirmar que ele restaura ([BACKUP.md](BACKUP.md)).
