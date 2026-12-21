# Arquitetura atual: Radar no servidor da empresa

> **Esta é a página de referência da arquitetura em produção** (a partir da virada para o servidor `srv-radar-prevendas`, `http://10.10.101.172`). Os documentos anteriores ([ARQUITETURA.md](ARQUITETURA.md), [REQUISITOS-INFRA.md](REQUISITOS-INFRA.md), [DIAGRAMAS.md](DIAGRAMAS.md)) descrevem a fase em nuvem (Cloudflare Pages + Azure + GitHub Actions) e seguem valendo como **histórico e como fundamento das regras de negócio**; onde divergirem deste documento, vale este. Roteiro da virada: [ONPREM-VIRADA.md](ONPREM-VIRADA.md). Instalação e operação do servidor: [ONPREM.md](ONPREM.md).

## 1. Resumo em uma página

| Tema | Antes (nuvem) | Agora (servidor da empresa) |
|---|---|---|
| Endereço | `https://radar-prevendas.pages.dev` | `http://10.10.101.172` (intranet/VPN) |
| Aplicação | Cloudflare Pages + Functions | **um serviço Node** (`radar.service`, `127.0.0.1:3000`) atrás do **nginx** (porta 80) |
| Login | Cloudflare Access (código por e-mail) | **login local**: e-mail e senha (hash scrypt no banco), perfil por pessoa (administrador, editor, visualizador) |
| Banco | Azure Database for PostgreSQL | **PostgreSQL 17 no próprio servidor** (db `radar`) |
| Rotinas | GitHub Actions (e-mail, backup, monitor, expurgo) | **timers do systemd** no servidor |
| Backup | pg_dump → Google Drive (+ espelho Supabase) | **pg_dump local** (03:30, 09:30, 15:30, 21:30) + **Veeam** (04:00); retenção 14 dias |
| Deploy | GitHub → Cloudflare (aprovação no environment) | **por puxada**: o servidor baixa a versão publicada (`radar-puxar.timer`, a cada 5 min); o GitHub não entra na rede |
| API externa | Cloudflare Pages (`/api/externo/*`) | **Cloudflare Worker + Tunnel** (única entrada pela internet; só GET/POST em `/api/externo/*`) |
| E-mails | GitHub Actions + SMTP Gmail | `radar-emails.timer` (5 em 5 min) + **SMTP Gmail** (senha de app) |
| Planner | GitHub Actions (`planner-auto`) | **fora desta versão** (não roda; ver §9) |
| Observabilidade | log do GitHub / Cloudflare | **página aberta `/status/`** (serviços, timers, sondas, carga do banco) + `/healthz` |

O que **não mudou**: o código do painel (React) e as regras de negócio (cadastro, validações, histórico, bloqueio otimista, perfis, privilégios mínimos por papel no banco, migrações).

## 2. Visão geral

```mermaid
flowchart LR
  U(["Pessoa do time<br/>(rede interna ou VPN)"])
  SAAS(["Aplicação externa<br/>(SaaS que cria oportunidades)"])

  subgraph cf["Cloudflare (só para a API externa)"]
    W["Worker radar-api-externa<br/>só GET/POST em /api/externo/*"]
    VPC["Workers VPC: serviço radar-app"]
    T["Tunnel radar-onprem"]
  end

  subgraph srv["srv-radar-prevendas · 10.10.101.172"]
    NG["nginx :80<br/>/ · /status/ · /healthz"]
    APP["radar.service (Node)<br/>127.0.0.1:3000<br/>SPA + /api/* + /auth/*"]
    CFD["cloudflared<br/>(saída 7844)"]
    PG[("PostgreSQL 17<br/>db radar")]
    ST["radar-status<br/>(coletor, 1 min)"]
    TM["Timers: e-mails · expurgo<br/>monitor (opcional)"]
    BK["radar-backup (pg_dump)"]
    PU["radar-puxar<br/>(deploy por puxada)"]
  end

  GH["GitHub<br/>Releases onprem-N-sha"]
  GM["Gmail SMTP :465"]
  VM[("Veeam 04:00<br/>/var/backups/radar")]

  U -->|"http"| NG --> APP
  APP -->|"radar_leitor · radar_app"| PG
  SAAS -->|"https + Bearer rdr_..."| W --> VPC --> T --> CFD --> APP
  TM --> PG
  TM -->|"SMTP"| GM
  ST --> PG
  ST -->|"status.json"| NG
  BK --> PG
  BK --> VM
  PU -->|"baixa (saída HTTPS)"| GH
  PU -->|"troca a versão"| APP
```

**Ideia central (mantida):** cada componente conecta ao banco com um **papel de menor privilégio**. Quem lê não escreve; quem cadastra só chama funções que validam e auditam; o painel de status só lê estatísticas do banco.

## 3. Componentes no servidor

| Componente | O que faz | Usuário | Observação |
|---|---|---|---|
| `nginx` | porta 80; serve a aplicação (proxy para `127.0.0.1:3000`), `/status/`, `/healthz`; restringe a redes privadas (`allow`) | `www-data` | conf em `deploy/onprem/nginx/radar-http.conf` |
| `radar.service` | servidor da aplicação (`servidor/`): SPA, API `/api/*`, login `/auth/*`, API externa, API de leitura | `radar` | só escuta em loopback |
| `postgresql` | banco `radar` (PostgreSQL 17) | `postgres` | papéis: `radar_leitor`, `radar_app`, `radar_email`, `radar_expurgo`, `radar_monitor`, `radar_backup` (o `radar_planner` existe, sem uso nesta versão) |
| `cloudflared` | túnel de **saída** até a Cloudflare (4 conexões); permite ao Worker alcançar `127.0.0.1:3000` | `cloudflared` | nenhuma porta de entrada aberta |
| `radar-emails.timer` | envia a fila de e-mails de novas oportunidades (5 em 5 min) | `radar` | só no modo `producao`; lê `/etc/radar/tarefas.env` |
| `radar-expurgo.timer` | expurgo de oportunidades arquivadas (03:17; a função do banco só age a cada 10 dias) | `radar` | só no modo `producao` |
| `radar-monitor.timer` | monitor de licitações (PNCP), a cada 30 min | `radar` | **desligado por padrão** (como na nuvem) |
| `radar-backup.timer` | `pg_dump` consistente com verificação, criptografia opcional (AES-256) e retenção de 14 dias | `postgres` | 03:30, 09:30, 15:30, 21:30; Veeam leva os arquivos às 04:00 |
| `radar-puxar.timer` | confere se há versão nova publicada, valida SHA-256 e instala; mantém a anterior para voltar | `radar-deploy` | a cada 5 min |
| `radar-status.timer` | gera `/var/lib/radar-status/status.json` (serviços, timers, sondas, carga do banco, histórico) | `radar` | a cada 1 min |
| `radar-replicar.timer` | cópia noturna do Azure **só no modo paralelo** | `postgres` | **desativado** (replicação abandonada; a virada usa dump final) |

Comandos do operador (root): `radar-modo` (paralelo/producao), `radar-senha <email>` (definir senha local), `radar-backup`, `radar-comparar`; para voltar a versão: `sudo -u radar-deploy /opt/radar/bin/reverter.sh` (volta o código e trava novos deploys). Arquivos de configuração em `/etc/radar/`: `radar.env` (aplicação), `tarefas.env` (SMTP e `APP_URL`), `modo`, `backup.env`, `backup.pass`. **Segredos nunca vão para o Git nem para chat.**

### Modos do servidor

- `paralelo`: validação; as tarefas que **enviam** (e-mail) ou **apagam** (expurgo) ficam desligadas.
- `producao`: a virada. `sudo radar-modo producao --confirmo` liga e-mails e expurgo. É decisão da gestão.

## 4. Acesso e login

```mermaid
sequenceDiagram
  participant P as Pessoa
  participant N as nginx
  participant A as radar (Node)
  participant B as PostgreSQL
  P->>N: GET / (sem sessão)
  N->>A: proxy
  A-->>P: 302 /auth/login
  P->>A: POST /auth/login (e-mail + senha, mesma origem)
  A->>B: verifica hash scrypt (função do banco) e perfil em usuarios
  B-->>A: ok + perfil
  A-->>P: cookie HttpOnly, assinado (HMAC), validade 8 h
  P->>A: GET /api/rows (cookie)
  A->>B: radar_leitor
  A-->>P: dados
```

- Perfis: **administrador** (tudo), **editor** (cadastra/edita), **visualizador** (consulta). Vêm da tabela `usuarios` (Administração → Usuários e perfis).
- Senhas: só hash **scrypt** em `credenciais_locais`; senha temporária gerada pelo administrador em Administração → Usuários e perfis (botão **Redefinir**; API `POST /api/auth/redefinir-senha`, só administrador), com troca obrigatória no primeiro acesso; `sudo radar-senha` para o primeiro administrador. Manual: [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md).
- Proteções: 5 falhas por e-mail e 30 por IP em 10 min bloqueiam; resposta igual para e-mail inexistente e senha errada; POST só da própria origem; escritas exigem `x-radar-csrf`.
- **Limitação aceita:** em `http` puro a senha trafega sem criptografia **na rede interna/VPN**. Se a empresa fornecer DNS e certificado, basta `URL_PUBLICA=https://...` e usar `nginx/radar.conf` (o cookie passa a `Secure`).
- Quem usa o painel não passa pela internet: o nginx só aceita redes privadas.

## 5. API externa (única superfície na internet)

```mermaid
flowchart LR
  S["Aplicação externa"] -->|"POST https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/oportunidades<br/>Authorization: Bearer rdr_..."| W["Worker"]
  W -->|"binding RADAR (Workers VPC)"| T["Tunnel radar-onprem"] --> C["cloudflared no servidor"] --> A["radar :3000 /api/externo/*"]
  A --> V{"chave válida?<br/>escopo? limite 60/min?"}
  V -->|sim| DB[("banco")]
  V -->|não| R["401 / 403 / 429"]
```

- O Worker só repassa **GET e POST** em `/api/externo/*` (corpo máx. 64 KB, cabeçalhos em lista branca; PUT → 405; outro caminho → 404) e informa o IP de origem (`x-real-ip`) para o limite de uso.
- Chaves `rdr_...` ficam como **hash** em `api_clientes`, criadas em Administração → API, com escopo (escrita/leitura); `?simular=true` valida sem gravar; `Idempotency-Key` evita duplicidade.
- A chave que a aplicação externa já usava continua válida (o hash veio no dump). Só muda a **URL base** (para o Worker) e o método (POST).
- Manual: [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md). Contrato e campos: [API-EXTERNA.md](API-EXTERNA.md).

## 6. Entrega (código → servidor)

```mermaid
flowchart LR
  D["Push na main"] --> CI["CI: typecheck, testes, build,<br/>E2E + acessibilidade, auditoria"]
  CI --> PK["Workflow 'Pacote on-prem'<br/>gera Release onprem-N-sha<br/>(+ SHA-256)"]
  PK --> GR[("GitHub Releases")]
  S["radar-puxar.timer<br/>(servidor, 5 min)"] -->|"baixa"| GR
  S --> I["confere SHA-256, backup pré-deploy,<br/>migrações, troca de versão, healthz"]
  I -->|falhou| RV["volta à versão anterior"]
```

- **O servidor puxa; o GitHub nunca empurra.** Não há runner nem porta de entrada. Um PR de fora não executa nada no servidor.
- Migrações do banco (`db/migrations/`) são aditivas e aplicadas pelo `puxar.sh` com backup antes.
- **Cuidado:** o workflow **Pipeline** (Cloudflare/Azure, antigo) deve ficar **desativado** após a virada; **nunca aprove** o job *Production* dele (ver [ONPREM-VIRADA.md](ONPREM-VIRADA.md)).
- Versão em execução: `http://10.10.101.172/healthz` (campo `versao`).

## 7. Observabilidade: `/status/`

Página aberta (sem login, só rede interna) atualizada a cada minuto: estado geral (ok/atenção/falha), serviços systemd, timers (última e próxima execução), sondas (aplicação, túnel, API externa via Worker, Gmail 465), carga do sistema e do banco (conexões, cache hit, tabelas, commits/min, histórico). JSON para monitores externos (Zabbix, Uptime Kuma): `/status/status.json`. Link na tela de login e no cabeçalho do Radar. Detalhes: [ONPREM.md](ONPREM.md) §6.3.

## 8. Dados, backup e recuperação

- Banco `radar`: mesmas tabelas e funções da nuvem (migrações até a 031). Novidade: `credenciais_locais` (senhas locais, hash scrypt; **nenhum papel de aplicação lê direto**).
- **Backup:** `pg_dump` (formato custom, nível 9) a cada 6 h, verificado (`pg_restore --list`, tabelas essenciais), SHA-256, criptografia opcional, retenção de 14 dias (+10 pré-deploy), em `/var/backups/radar`. **Veeam** copia o disco/arquivos às 04:00. O backup precisa incluir `credenciais_locais` (inclui).
- **Restauração:** `deploy/onprem/recuperar-banco.sh` (em `/opt/radar/current/deploy/onprem/`) e [BACKUP.md](BACKUP.md). Teste a restauração em um banco descartável antes de precisar dela.
- O banco do Azure fica como **cópia final fora do servidor** (dump da virada) até o fim do crédito (≈ 17/12/2026); guarde o dump em local seguro.
- Os workflows antigos de backup para o Drive e o espelho no Supabase **não fazem mais sentido** (apontam para o Azure) e são desativados na virada.

## 9. O que não faz parte desta versão

| Item | Situação |
|---|---|
| Integração com o Microsoft Planner | **não roda** (decisão de 16/12/2026); o histórico e o código ficam no repositório ([INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md)) |
| Login Microsoft (Entra ID) | implementado (`servidor/entra.ts`), **desligado**; só volta com `AUTENTICACAO` diferente de `local`, DNS e https |
| ConLicitações / fontes com IP fixo | exigem IP de saída autorizado pelo fornecedor; o IP de saída do servidor passa a ser o da empresa (revalidar) |
| Monitor de licitações (PNCP) | disponível, **desligado** (`systemctl enable --now radar-monitor.timer` para ligar) |
| HTTPS/DNS interno | pendente de pedido à TI ([ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md)) |

## 10. Segurança (resumo)

- Superfície na internet: **apenas** o Worker (GET/POST, `/api/externo/*`, exige chave). O servidor não abre porta de entrada; o túnel é de saída.
- Aplicação em loopback; nginx restringe a redes privadas (ajustar `allow` para as sub-redes reais da VPN).
- Papéis de banco com mínimo privilégio; senhas e tokens só em `/etc/radar/*.env` (root:radar 0640); nada de segredo no Git.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`), CSRF por cabeçalho + origem, cookie `HttpOnly` assinado.
- Falha fechada: configuração inválida de autenticação impede o serviço de subir.
- Entradas em [SECURITY.md](../SECURITY.md).

## 11. Riscos conhecidos e dependências

| Risco | Mitigação |
|---|---|
| Servidor único (sem alta disponibilidade) | backups a cada 6 h + Veeam; `reverter.sh`; restauração testada |
| Senha em texto claro na rede interna (http) | rede privada/VPN; pedir DNS e certificado à TI |
| Worker/túnel dependem da conta Cloudflare | só a API externa é afetada; o uso interno independe da Cloudflare |
| Gmail com senha de app (limites de envio) | volume baixo; rotacionar a senha de app se vazar |
| Workflows antigos ainda existentes | desativar na virada (lista em ONPREM-VIRADA) |
| Segredos expostos em capturas de tela durante a implantação | rotacionar (lista em ONPREM-VIRADA, "Pendências de segurança") |

## 12. Mapa dos documentos

| Quero... | Documento |
|---|---|
| Entender a arquitetura atual | este documento |
| Fazer a virada | [ONPREM-VIRADA.md](ONPREM-VIRADA.md) |
| Instalar/operar o servidor, painel de status | [ONPREM.md](ONPREM.md) |
| Pedido à TI (DNS, certificado, rede, VPN) | [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md) |
| Criar usuário, redefinir senha | [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md) |
| Integrar outra aplicação | [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md), [API-EXTERNA.md](API-EXTERNA.md) |
| Regras de negócio e modelo de dados | [ARQUITETURA.md](ARQUITETURA.md) §2–§8, [CADASTRO-OPORTUNIDADES.md](CADASTRO-OPORTUNIDADES.md) |
| Operação do dia a dia | [OPERACAO.md](OPERACAO.md) (seção on-prem) |
