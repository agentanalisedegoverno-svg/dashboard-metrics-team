# Arquitetura atual: Radar no servidor da empresa

> **Esta é a página de referência da arquitetura em produção:** o servidor `srv-radar-prevendas` (`http://10.10.101.172`, só intranet/VPN), versão publicada **`onprem-25-12bce59`**, migrações do banco **até a 035** (`035_escopo_executivo.sql`). Os desenhos (SVG e Mermaid) estão em [DIAGRAMAS.md](DIAGRAMAS.md) e mostram exatamente esta arquitetura. Instalação e operação do servidor: [ONPREM.md](ONPREM.md). A governança de como uma mudança chega aqui: [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md).

## 1. Resumo em uma página

| Tema | Como é hoje |
|---|---|
| Endereço | `http://10.10.101.172` (intranet/VPN; o nginx só aceita redes privadas) |
| Aplicação | **um serviço Node** (`radar.service`, `127.0.0.1:3000`) atrás do **nginx** (porta 80): SPA, `/api/*`, `/auth/*`, API externa, API de leitura e MCP |
| Login | **local**: e-mail e senha (hash scrypt no banco), cookie `HttpOnly` assinado de 8 h; perfis por pessoa (administrador, editor, visualizador) |
| Banco | **PostgreSQL 17 no próprio servidor** (db `radar`), papéis de menor privilégio |
| Rotinas | **timers do systemd**: e-mails (5 em 5 min), expurgo, backup, puxada de versão, status; monitor de licitações desligado |
| Backup | `pg_dump` local (03:30, 09:30, 15:30, 21:30) + **Veeam** (04:00); retenção de 14 dias |
| Entrega | PR → CI → merge pela pessoa responsável → pacote → **aprovação do ambiente `onprem`** → o servidor **puxa** (`radar-puxar`, 5 min) → verificação → reversão se preciso (§6) |
| Única entrada pela internet | **Cloudflare Worker `radar-api-externa` + Tunnel** (`cloudflared`, só saída): só GET/POST em `/api/externo/*`, com chave `rdr_...` |
| API para IA | **MCP remoto somente leitura** em `POST /api/externo/mcp`, com perfil de chave "leitura" (completo) ou "executivo" (diretoria) (§5) |
| Observabilidade | página aberta `/status/` (serviços, timers, sondas, carga do banco) e `/healthz` |

O que **não faz parte** da arquitetura: ver §9.

## 2. Visão geral

Desenho completo e variações (contexto, contêineres, implantação, camadas, rede e portas): [D1](DIAGRAMAS.md#d1--contexto-c4-nível-1), [D2](DIAGRAMAS.md#d2--contêineres-c4-nível-2), [D3](DIAGRAMAS.md#d3--implantação-onde-cada-coisa-roda), [D20](DIAGRAMAS.md#d20--arquitetura-em-camadas-servidor-da-empresa) e [D21](DIAGRAMAS.md#d21--rede-e-portas-quem-inicia-a-conexão-em-que-porta).

```mermaid
flowchart LR
  U(["Pessoa do time<br/>(rede interna ou VPN)"])
  SAAS(["Aplicação externa<br/>(SaaS que cria oportunidades)"])
  IA(["Agente de IA / diretoria<br/>(chave de leitura ou diretoria)"])

  subgraph cf["Cloudflare (só para a API externa)"]
    W["Worker radar-api-externa<br/>só GET/POST em /api/externo/*"]
    VPC["Workers VPC: serviço radar-app"]
    T["Tunnel radar-onprem"]
  end

  subgraph srv["srv-radar-prevendas · 10.10.101.172"]
    NG["nginx :80<br/>/ · /status/ · /healthz"]
    APP["radar.service (Node)<br/>127.0.0.1:3000<br/>SPA + /api/* + /auth/*<br/>API externa, leitura e MCP"]
    CFD["cloudflared<br/>(saída 7844)"]
    PG[("PostgreSQL 17<br/>db radar")]
    ST["radar-status<br/>(coletor, 1 min)"]
    TM["Timers: e-mails · expurgo<br/>monitor (desligado)"]
    BK["radar-backup (pg_dump)"]
    PU["radar-puxar<br/>(deploy por puxada)"]
  end

  GH["GitHub<br/>Releases onprem-N-sha"]
  GM["Gmail SMTP :465"]
  VM[("Veeam 04:00<br/>/var/backups/radar")]

  U -->|"http"| NG --> APP
  IA -->|"http, rede interna ou VPN"| NG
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

**Ideia central:** cada componente conecta ao banco com um **papel de menor privilégio** ([D18](DIAGRAMAS.md#d18--papéis-do-banco-e-privilégios)). Quem lê não escreve; quem cadastra só chama funções que validam e auditam; o painel de status só lê estatísticas do banco; credenciais locais e hashes de chaves só são alcançados por funções.

## 3. Componentes no servidor

| Componente | O que faz | Usuário | Observação |
|---|---|---|---|
| `nginx` | porta 80; serve a aplicação (proxy para `127.0.0.1:3000`), `/status/`, `/healthz`; restringe a redes privadas (`allow`) | `www-data` | conf em `deploy/onprem/nginx/radar-http.conf` |
| `radar.service` | servidor da aplicação (`servidor/`): SPA, API `/api/*`, login `/auth/*`, API externa, API de leitura e MCP | `radar` | só escuta em loopback |
| `postgresql` | banco `radar` (PostgreSQL 17) | `postgres` | papéis em uso: `radar_leitor`, `radar_app`, `radar_email`, `radar_expurgo`, `radar_monitor`, `radar_backup` (o `radar_planner` existe, sem uso) |
| `cloudflared` | túnel de **saída** até a Cloudflare (4 conexões); permite ao Worker alcançar `127.0.0.1:3000` | `cloudflared` | nenhuma porta de entrada aberta |
| `radar-emails.timer` | envia a fila de e-mails (nova oportunidade e mudança de status), de 5 em 5 min | `radar` | só no modo `producao`; lê `/etc/radar/tarefas.env` |
| `radar-expurgo.timer` | expurgo de oportunidades arquivadas (03:17; a função do banco só age a cada 10 dias) | `radar` | só no modo `producao` |
| `radar-monitor.timer` | monitor de licitações (PNCP), a cada 30 min | `radar` | **desligado por padrão** |
| `radar-backup.timer` | `pg_dump` consistente com verificação, criptografia opcional (AES-256) e retenção de 14 dias | `postgres` | 03:30, 09:30, 15:30, 21:30; Veeam leva os arquivos às 04:00 |
| `radar-puxar.timer` | confere se há versão nova publicada, valida SHA-256 e instala; mantém a anterior para voltar | `radar-deploy` | a cada 5 min |
| `radar-status.timer` | gera `/var/lib/radar-status/status.json` (serviços, timers, sondas, carga do banco, histórico) | `radar` | a cada 1 min |

Comandos do operador (root): `radar-modo` (paralelo/producao), `radar-senha <email>` (definir senha local), `radar-backup`, `radar-comparar`; para voltar a versão: `sudo -u radar-deploy /opt/radar/bin/reverter.sh` (volta o código e trava novos deploys). Arquivos de configuração em `/etc/radar/`: `radar.env` (aplicação), `tarefas.env` (SMTP e `APP_URL`), `modo`, `backup.env`, `backup.pass`. **Segredos nunca vão para o Git nem para chat.**

### Modos do servidor

- `paralelo`: validação; as tarefas que **enviam** (e-mail) ou **apagam** (expurgo) ficam desligadas.
- `producao`: liga e-mails e expurgo (`sudo radar-modo producao --confirmo`). É decisão da gestão.

## 4. Acesso e login

[D5](DIAGRAMAS.md#d5--jornada-do-usuário) (jornada) e [D6](DIAGRAMAS.md#d6--perfis-e-permissões-identidade-e-acesso) (perfis e escopos de chave).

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
- Login Microsoft (Entra ID): implementado, **desligado** (§9).

## 5. API externa e MCP para IA

[D12](DIAGRAMAS.md#d12--api-externa-e-mcp-para-ia-somente-leitura) mostra quem chama, a autenticação, os perfis de chave e os caminhos de alcance.

```mermaid
flowchart LR
  S["Aplicação externa"] -->|"POST https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/oportunidades<br/>Authorization: Bearer rdr_..."| W["Worker"]
  W -->|"binding RADAR (Workers VPC)"| T["Tunnel radar-onprem"] --> C["cloudflared no servidor"] --> A["radar :3000 /api/externo/*"]
  IA["Agente de IA ou diretoria"] -->|"Bearer rdr_... (rede interna ou VPN)"| A
  A --> V{"chave válida?<br/>escopo? limite 60/min?"}
  V -->|sim| DB[("banco")]
  V -->|não| R["401 / 403 / 429"]
```

- O Worker só repassa **GET e POST** em `/api/externo/*` (corpo máx. 64 KB, cabeçalhos em lista branca; PUT → 405; outro caminho → 404) e informa o IP de origem (`x-real-ip`) para o limite de uso.
- Chaves `rdr_...` ficam como **hash** em `api_clientes`, criadas em Administração → API (sistemas). Três **escopos**, exclusivos entre si:

| Escopo | O que a chave faz | Papel do banco |
|---|---|---|
| `escrita` | cria oportunidades (`POST /api/externo/oportunidades`; `?simular=true` valida sem gravar; `Idempotency-Key` evita duplicidade) | `radar_app` |
| `leitura` | consulta oportunidades e campos (`GET /api/externo/oportunidades`, `campos`) e usa o **MCP completo** | `radar_leitor` |
| `executivo` (perfil **diretoria**) | só o resumo executivo agregado: `GET /api/externo/resumo-executivo` e a ferramenta `resumo_executivo` do MCP; nunca vê oportunidades individuais | `radar_leitor` |

- **MCP remoto** (Streamable HTTP) em `POST /api/externo/mcp`, **somente leitura**. Ferramentas: `listar_oportunidades`, `ver_oportunidade`, `listar_campos`, `resumo_executivo`; o perfil diretoria só enxerga `resumo_executivo`. Tela: Administração → IA (MCP). Guia de conexão por cliente de IA: [MCP-REMOTO.md](MCP-REMOTO.md).
- **Alcance do MCP:** (a) direto na rede interna/VPN, em `http://10.10.101.172/api/externo/mcp`; (b) pelo **Worker público em HTTPS**, que já repassa `POST /api/externo/mcp` ao servidor e exige a chave (sem chave, 401; só GET e POST passam, sem DELETE). Uso por IA em nuvem (ChatGPT, Gemini, Claude no navegador) é **viável em princípio, mas não foi validado** com um cliente real. **Decisão de segurança a registrar** (roadmap N42 e N43): expor o MCP no Worker é uma escolha; o que falta é decidir e validar, não criar endereço. O perfil **diretoria** limita o que uma chave exposta enxerga (só `resumo_executivo`).
- Manual: [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md). Contrato e campos: [API-EXTERNA.md](API-EXTERNA.md); leitura: [API-LEITURA.md](API-LEITURA.md).

## 6. Entrega (código → servidor)

[D15](DIAGRAMAS.md#d15--entrega-e-testes-ci) (o que o CI confere) e [D16](DIAGRAMAS.md#d16--governança-da-entrega-esteira) (a esteira com aprovações). Referência completa: [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md).

```mermaid
flowchart LR
  BR["Branch + Pull Request"] --> CI{"CI / CI ok<br/>typecheck, testes, build,<br/>E2E + acessibilidade,<br/>auditoria de dependências, CodeQL"}
  CI -->|verde| MG["Revisão e merge squash<br/>pela pessoa responsável<br/>(ruleset da main)"]
  MG --> PK["Workflow 'Pacote on-prem'<br/>gera Release onprem-N-sha<br/>(+ SHA-256)"]
  PK --> AP{"Ambiente 'onprem'<br/>revisor obrigatório<br/>deploy só da main"}
  AP -->|aprovado| GR[("GitHub Releases")]
  S["radar-puxar.timer<br/>(servidor, 5 min)"] -->|"baixa"| GR
  S --> I["confere SHA-256, backup pré-deploy,<br/>migrações, troca de versão, /healthz"]
  I -->|falhou| RV["reverter.sh<br/>volta o código e trava novos deploys"]
```

- **A `main` tem ruleset ativo:** exige pull request, merge por *squash*, o check **CI / CI ok** verde e bloqueia *force-push* e exclusão.
- **O pacote só publica depois da aprovação** do ambiente GitHub `onprem` (revisor obrigatório; só a branch `main`). Depois disso, **o servidor puxa; o GitHub nunca empurra.** Não há runner nem porta de entrada. Um PR de fora não executa nada no servidor.
- Migrações do banco (`db/migrations/`) são aditivas e aplicadas pelo `puxar.sh` com backup antes.
- A **reversão** é `sudo -u radar-deploy /opt/radar/bin/reverter.sh`; como as migrações são aditivas, o banco não precisa voltar.
- **Cuidado: o workflow *Pipeline* (Cloudflare, sistema antigo congelado) ainda existe** e gera um run **Production** a cada push na `main`, que fica aguardando aprovação. **Esse run nunca deve ser aprovado.** A desativação do job está no roadmap (N47).
- Versão em execução: `http://10.10.101.172/healthz` (campo `versao`).

## 7. Observabilidade: `/status/`

Página aberta (sem login, só rede interna) atualizada a cada minuto: estado geral (ok/atenção/falha), serviços systemd, timers (última e próxima execução), sondas (aplicação, túnel, API externa via Worker, Gmail 465), carga do sistema e do banco (conexões, cache hit, tabelas, commits/min, histórico). JSON para monitores externos (Zabbix, Uptime Kuma): `/status/status.json`. Link na tela de login e no cabeçalho do Radar. Detalhes: [ONPREM.md](ONPREM.md) §6.3. Para diagnosticar uma resposta de erro: [D22](DIAGRAMAS.md#d22--anatomia-de-uma-requisição-api-onde-cada-marca-é-criada) e [DIAGNOSTICO.md](DIAGNOSTICO.md).

## 8. Dados, backup e recuperação

[D19](DIAGRAMAS.md#d19--modelo-de-dados-er) (modelo de dados) e [D14](DIAGRAMAS.md#d14--backup-restauração-e-resiliência) (backup).

- Banco `radar`: migrações até a **036**. Tabelas de aplicação em uso: `oportunidades` e `oportunidades_historico`, `usuarios`, `credenciais_locais` (senhas locais, hash scrypt; **nenhum papel de aplicação lê direto**), `opcoes`, `linhas_torre`, `codigo_sequencia`, `metas_quarter`, `api_clientes` (hash da chave, escopo e validade), `api_idempotencia`, `email_config`, `email_destinatarios`, `email_fila` e `expurgo_arquivadas_log`.
- **Backup:** `pg_dump` (formato custom, nível 9) a cada 6 h, verificado (`pg_restore --list`, tabelas essenciais), SHA-256, criptografia opcional, retenção de 14 dias (+10 pré-deploy), em `/var/backups/radar`. **Veeam** copia os arquivos às 04:00. O backup inclui `credenciais_locais`.
- **RPO** de até cerca de 6 h; **RTO** ainda não definido formalmente (servidor único).
- **Restauração:** criar o banco com `criar-banco.sh` e carregar o dump com `pg_restore --data-only`, passo a passo em [BACKUP.md](BACKUP.md). Teste a restauração em um banco descartável antes de precisar dela.

## 9. O que não faz parte da arquitetura atual

| Item | Situação |
|---|---|
| Integração com o Microsoft Planner | **não roda** (decisão de 16/12/2026); o código segue no repositório, desligado |
| Login Microsoft (Entra ID) | implementado (`servidor/entra.ts`), **desligado**; só volta com `AUTENTICACAO` diferente de `local`, DNS e https |
| Monitor de licitações (PNCP) | disponível, **desligado** (`systemctl enable --now radar-monitor.timer` para ligar) |
| ConLicitações / fontes com IP fixo | exigem IP de saída autorizado pelo fornecedor; o IP de saída do servidor é o da empresa (revalidar) |
| HTTPS/DNS interno | pendente de pedido à TI ([ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md)) |
| MCP para IA na nuvem | alcançável pelo Worker público com chave, mas sem validação com cliente real e com a exposição ainda a decidir e registrar (N42 e N43) |

Aposentados e sem papel na produção: Cloudflare Pages/Access, Azure Database for PostgreSQL, Neon, espelho no Supabase, backup para o Google Drive, GitHub Actions como executor de e-mail/backup/expurgo/monitor, carga da planilha e o Render (apenas homologação, fora da produção).

## 10. Segurança (resumo)

Fluxo de dados e controles por ameaça: [D17](DIAGRAMAS.md#d17--fluxo-de-dados-e-fronteiras-de-confiança-stride).

- Superfície na internet: **apenas** o Worker (GET/POST, `/api/externo/*`, exige chave). O servidor não abre porta de entrada; o túnel é de saída.
- Aplicação em loopback; nginx restringe a redes privadas (ajustar `allow` para as sub-redes reais da VPN).
- Papéis de banco com mínimo privilégio; MCP e API de leitura só com `radar_leitor` (SELECT); perfil diretoria só enxerga agregados. Senhas e tokens só em `/etc/radar/*.env` (root:radar 0640); nada de segredo no Git.
- Cabeçalhos de segurança (CSP, `X-Frame-Options`, `nosniff`), CSRF por cabeçalho + origem, cookie `HttpOnly` assinado.
- Falha fechada: configuração inválida de autenticação impede o serviço de subir.
- Entrega com aprovação humana registrada (PR, CI verde, ambiente `onprem`) e atestado de origem do pacote.
- Entradas em [SECURITY.md](../SECURITY.md).

## 11. Riscos conhecidos e dependências

| Risco | Mitigação |
|---|---|
| Servidor único (sem alta disponibilidade) | backups a cada 6 h + Veeam; `reverter.sh`; restauração testada |
| Senha em texto claro na rede interna (http) | rede privada/VPN; pedir DNS e certificado à TI |
| Worker/túnel dependem da conta Cloudflare | só a API externa é afetada; o uso interno independe da Cloudflare |
| Gmail com senha de app (limites de envio) | volume baixo; rotacionar a senha de app se vazar |
| Workflow *Pipeline* ainda gera o run *Production* (Cloudflare) | **nunca aprovar**; desativar o job (N47) |
| Chave de API vazada | revogar em Administração → API; chaves de leitura e diretoria nunca escrevem |
| Segredos expostos em capturas de tela durante a implantação | rotacionar (lista em [ONPREM-VIRADA.md](ONPREM-VIRADA.md), "Pendências de segurança") |

## 12. Mapa dos documentos

| Quero... | Documento |
|---|---|
| Entender a arquitetura atual | este documento e [DIAGRAMAS.md](DIAGRAMAS.md) |
| Saber como uma mudança chega à produção | [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md) |
| Instalar/operar o servidor, painel de status | [ONPREM.md](ONPREM.md) |
| Histórico da virada | [ONPREM-VIRADA.md](ONPREM-VIRADA.md) |
| Pedido à TI (DNS, certificado, rede, VPN) | [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md) |
| Criar usuário, redefinir senha | [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md) |
| Integrar outra aplicação ou uma IA | [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md), [API-EXTERNA.md](API-EXTERNA.md), [MCP-REMOTO.md](MCP-REMOTO.md) |
| Regras de negócio e modelo de dados | [DIAGRAMAS.md](DIAGRAMAS.md) (D7 a D11, D19), [CADASTRO-OPORTUNIDADES.md](CADASTRO-OPORTUNIDADES.md) |
| Operação do dia a dia | [OPERACAO.md](OPERACAO.md) (seção on-prem) |
