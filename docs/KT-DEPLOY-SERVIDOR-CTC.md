# KT Deploy servidor CTC

**Status:** em andamento  
**Início:** 15/12/2026  
**Escopo:** implantação do Radar Pré-Vendas no servidor Linux da CTC, sem alterar a produção Cloudflare/Azure até a conclusão dos testes e aprovação da virada.

> Este documento é o registro operacional da implantação. Cada alteração de código deve ter um commit/PR próprio. Senhas, segredos, tokens, chaves privadas e valores de `ENTRA_CLIENT_SECRET` nunca devem ser registrados neste arquivo ou no Git.

## 1. Objetivo

Disponibilizar o Radar Pré-Vendas no servidor próprio da CTC com:

- aplicação Node.js 22;
- PostgreSQL 17 local, acessível somente no próprio servidor;
- login Microsoft Entra ID feito no servidor;
- cookie de sessão assinado, HTTP-only, Secure e com validade de 8 horas;
- nginx terminando HTTPS;
- deploy por puxada a partir de release aprovada no GitHub;
- backup local do PostgreSQL e cópia no Veeam;
- modo paralelo com replicação somente de leitura do Azure;
- validação completa antes da virada.

## 2. Ambiente confirmado

Servidor:

- Hostname: `srv-radar-prevendas`
- Sistema: Ubuntu 24.04.5 LTS, x86-64, VMware
- IP interno: `10.10.101.172`
- IP público: `177.136.204.146`
- Usuário operacional: `prevendas`
- Node.js instalado: `v22.24.0`
- npm instalado: `10.9.9`
- nginx instalado: `1.24.0`
- jq instalado: `1.7`
- PostgreSQL: `17.12`, serviço ativo
- PostgreSQL: escutando em `127.0.0.1:5432`
- SSH: porta 22 acessível pela rede interna/VPN
- Disco raiz: 39 GB, 30 GB livres no primeiro diagnóstico

O disco disponível é menor que os 80 GB previstos no dimensionamento original e deve ser confirmado pela infraestrutura antes de habilitar retenção de backups locais ou carga completa.

## 3. Histórico commit a commit

### 3.1 Fase 1 da solução on-prem

- **PR #186 — merge commit `c1ddb81b8266ab091918f150345b37b6a9f312b9`**
  - Entregou o servidor Node, autenticação Entra ID, sessão por cookie, scripts on-prem, PostgreSQL local, backup, replicação em modo paralelo, workflow de pacote e documentação operacional.
  - Motivo: preparar a hospedagem própria sem instalar ou alterar a produção existente.
  - Verificações declaradas: typecheck, lint, 875 testes, testes de sessão/login, subida em Linux/WSL e validações de scripts/systemd.
  - Limitação conhecida: os scripts reais precisavam ser validados em Linux com PostgreSQL 17.

### 3.2 Correção do bootstrap do banco

- **PR #188 — merge commit `6734f026fcaca9196814e33d0dc9ad15f40b9034`**
  - Arquivo: `deploy/onprem/criar-banco.sh`
  - Problema: as senhas geradas no shell eram removidas pelo `sudo` antes de chegar ao `psql`.
  - Sintoma: erro de sintaxe na primeira etapa ao usar `:'pw_owner'`.
  - Correção: preservar somente as variáveis temporárias necessárias no processo PostgreSQL.
  - Resultado: papéis, banco e schema foram criados no servidor.

### 3.3 Correção do registro de migrações

- **PR #189 — merge commit `7108db0911886fd6dca3f653f9c26ad7cfdfe12b`**
  - Arquivo: `deploy/onprem/migrar-local.sh`
  - Problema: a migração 001 foi aplicada, mas o registro em `schema_migracoes` falhou na chamada do `psql`.
  - Sintoma: erro de sintaxe em `values (:'nome', 'onprem')`.
  - Correção: registrar o nome do arquivo controlado pelo diretório versionado sem depender daquela substituição de variável do `psql`.
  - Observação: a migração 001 é idempotente; o script pode ser retomado sem recriar o banco.

## 4. Ações já executadas no servidor

1. Acesso SSH validado pela VPN:
   `ssh prevendas@10.10.101.172`.
2. Confirmado Ubuntu 24.04.5 LTS e PostgreSQL 17 ativo.
3. Confirmado PostgreSQL local em `127.0.0.1:5432`.
4. Instalados nginx, jq, certificados CA, curl e git.
5. Instalado Node.js 22.24.0 e npm 10.9.9.
6. Repositório clonado em `/opt/radar-src`.
7. Código atualizado até o merge commit da PR #189.
8. Executado o bootstrap do banco:
   - banco `radar` criado;
   - papéis e credenciais gerados;
   - schema aplicado;
   - migração 001 aplicada;
   - execução interrompida no registro da migração, corrigido pela PR #189;
   - retomada pendente após atualizar o clone.

## 5. Fases planejadas

### Fase 0 — Segurança e pré-requisitos

- trocar a senha inicialmente compartilhada;
- manter somente chave SSH;
- confirmar disco e política de expansão;
- confirmar hostname definitivo, DNS e certificado;
- confirmar saída HTTPS para GitHub, Microsoft e SMTP;
- confirmar SMTP, remetente e política de firewall;
- confirmar Veeam e teste de restauração.

### Fase 1 — Banco local

- atualizar `/opt/radar-src`;
- retomar `criar-banco.sh`;
- confirmar todas as migrações aplicadas;
- validar papéis, permissões, RLS e conexão local;
- guardar credenciais somente em `/etc/radar`, nunca no Git ou no terminal compartilhado.

### Fase 2 — Aplicação

- instalar dependências de produção;
- preencher `/etc/radar/radar.env`;
- configurar Entra ID e redirect URI;
- configurar nginx e HTTPS;
- instalar unidades systemd;
- iniciar em modo paralelo;
- validar `/healthz`, redirecionamento ao login e API sem sessão retornando 401.

### Fase 3 — Backup e recuperação

- configurar `pg_dump` local às 03:30 e demais agendas previstas;
- manter Veeam das 04:00;
- incluir `/var/backups/radar` no Veeam;
- executar restauração de teste;
- documentar tempo e resultado da restauração.

### Fase 4 — Modo paralelo

- liberar IP do servidor no firewall Azure;
- criar login Azure somente leitura;
- configurar cópia noturna;
- manter e-mails e expurgo desligados;
- comparar contagens, amostras e cargas;
- não permitir escrita ou exclusão no Azure.

### Fase 5 — Homologação operacional

- testar login Entra ID real;
- testar domínio permitido e rejeição de convidados;
- testar HTTPS, SMTP, healthcheck e logs;
- testar backup, restauração e rollback;
- medir uso de CPU, memória, disco e banco;
- registrar evidências neste documento.

### Fase 6 — Aprovação da virada

- aprovar janela e responsáveis;
- congelar alterações;
- executar backup final;
- bloquear replicação que possa apagar dados reais;
- habilitar e-mails/expurgo somente após aprovação;
- validar usuários e integrações.

### Fase 7 — Pós-virada

- monitorar healthcheck, logs, e-mails, banco e backups;
- manter plano de rollback;
- registrar incidentes e decisões;
- revisar vulnerabilidades Dependabot;
- decidir a integração Planner em fase separada.

## 6. Pendências e responsáveis

- **Infra/TI:** VPN/bastion/MFA, DNS, certificado, saída HTTPS/SMTP, disco, backup e restauração.
- **TI/Entra:** Tenant ID, Client ID, segredo por canal seguro e redirect URI.
- **Azure:** firewall e usuário somente leitura.
- **GitHub:** environment `onprem` com revisor obrigatório; pacote on-prem somente pela `main`.
- **Gestão:** aprovação da virada, conversão da assinatura Azure e decisão sobre Planner.
- **Aplicação:** concluir banco, configurar aplicação, homologar e documentar evidências.

## 7. Regras de operação

- Não executar a virada diretamente: sempre validar primeiro em modo paralelo.
- Não usar ou registrar senhas em commits, issues, terminal compartilhado ou documentos.
- Não expor PostgreSQL publicamente.
- Não habilitar e-mails ou expurgo durante a replicação paralela.
- Toda correção de código deve ter commit, motivo, teste e PR registrados.
- Toda alteração no servidor deve ser registrada neste documento com data, comando resumido, resultado e responsável.


## 8. Registro da conclusão do banco — 15/12/2026

O bootstrap parcial foi recuperado sem recriar ou apagar o banco.

Resultado observado no servidor:

- `recuperar-banco.sh`: concluído em 3/3 etapas;
- credenciais dos papéis locais redefinidas;
- arquivos protegidos criados em `/etc/radar`;
- `migrar-local.sh`: concluído sem erro;
- banco confirmado: `radar`;
- migrações aplicadas: 29 arquivos existentes, de `001` até `030`;
- `012` não aparece como arquivo de migração no diretório versionado;
- nenhuma migração pendente ao final da execução.

### 8.1 Incidentes e correções adicionais

- **PR #191 / merge `d380a0691204a43305833a9bf9b28f0e53a167fa`**
  - adicionou recuperação para banco já criado sem `/etc/radar/deploy.env`.

- **PR #192 / merge `1022a3fadbac2b2bcf6129cd5ffe0248d3027a7c`**
  - passou a criar papéis de tarefas ausentes durante a recuperação.

- **PR #193 / merge `e24028464f2a91195e77a3083597e269a61683b4`**
  - corrigiu o delimitador PostgreSQL do bloco `DO` usado na recuperação.

- **PR #194 / merge `8b56149385fecbd2cd533400f7a091dce4b026ab`**
  - corrigiu a criação do usuário `radar-deploy` quando o grupo já existia.

O próximo marco é configurar a aplicação Node, os arquivos de ambiente, o nginx, o Entra ID e as unidades systemd.

## 9. Estado atualizado — 16/12/2026

### Concluído

- Servidor acessível por SSH via VPN:
  - hostname: `srv-radar-prevendas`;
  - Ubuntu 24.04.5 LTS;
  - IP interno `10.10.101.172`.
- Node.js 22.24.0, npm 10.9.9, nginx, jq, curl e git instalados.
- PostgreSQL 17.12 ativo e escutando somente em `127.0.0.1:5432`.
- Banco local `radar` criado.
- 29 migrações existentes aplicadas, da `001` à `030`; não existe arquivo `012`.
- Usuários e papéis locais criados/recuperados.
- Arquivos protegidos em `/etc/radar` criados.
- Instalador on-prem concluído.
- Timers systemd ativos:
  - `radar-puxar.timer`;
  - `radar-backup.timer`;
  - `radar-replicar.timer`.
- Modo atual: `paralelo`.
- Deploy por puxada validado: o servidor consultou o GitHub e encerrou normalmente quando ainda não havia release.
- Workflow independente do pacote on-prem corrigido para não depender do Pipeline de produção.
- Release publicada com sucesso: `onprem-4-5ef4af8`.
- O workflow do pacote passou por validação, build, empacotamento, atestação e publicação.

### Ainda não feito

- A release ainda não foi confirmada no servidor como instalada.
- A aplicação Node ainda não foi validada em `/healthz`.
- `URL_PUBLICA`, Entra ID, SMTP, hostname e certificado interno ainda não foram configurados.
- Nenhuma role ou connection string de Azure/Neon foi configurada para replicação.
- Nenhum firewall de banco foi alterado.
- Nenhum dado foi replicado.
- Nenhum acesso de usuário foi disponibilizado.
- A produção Cloudflare e o banco Azure não foram alterados.

### Incidentes de código registrados

- PRs #188 e #189 corrigiram o bootstrap e o registro de migrações.
- PRs #191 a #194 corrigiram a recuperação de bootstrap parcial, papéis ausentes, quoting PostgreSQL e grupos de sistema.
- PR #196 corrigiu o instalador para grupos já existentes.
- PR #197 removeu a dependência do Pipeline de produção para empacotar on-prem.
- PR #198 corrigiu a instalação de dependências no workflow do pacote devido ao lockfile desatualizado.

## 10. Próximos passos ordenados

1. **Publicar/confirmar a release no servidor**
   - aguardar o `radar-puxar.timer`;
   - conferir `journalctl -u radar-puxar.service`;
   - confirmar a versão instalada e o resultado de `curl http://127.0.0.1:3000/healthz`.

2. **Definir o acesso interno**
   - adotar `radar.intra.ctctech.com.br`;
   - criar DNS interno para `10.10.101.172`;
   - obter certificado TLS da CA interna;
   - restringir a porta 443 à VPN/intranet;
   - configurar nginx e `URL_PUBLICA`.

3. **Configurar Entra ID**
   - registrar o aplicativo como tenant único;
   - cadastrar `https://radar.intra.ctctech.com.br/auth/callback`;
   - obter Tenant ID, Client ID e segredo;
   - inserir o segredo diretamente no servidor;
   - validar login e bloqueio de convidados/domínios não permitidos.

4. **Preparar a origem de dados**
   - confirmar se a origem é Azure ou Neon;
   - não usar credencial compartilhada no chat;
   - criar uma role temporária somente leitura para replicação;
   - liberar apenas o IP de saída necessário no firewall;
   - inserir a connection string diretamente em `/etc/radar/replica.env`;
   - testar conexão sem executar escrita ou exclusão.

5. **Executar o modo paralelo**
   - rodar a primeira replicação manual;
   - comparar contagens e amostras;
   - manter e-mails, expurgo e monitor desligados;
   - testar login e navegação com usuários autorizados;
   - registrar evidências no KT.

6. **Configurar backup**
   - executar um backup local manual;
   - confirmar arquivos em `/var/backups/radar`;
   - confirmar inclusão dessa pasta no Veeam;
   - executar teste de restauração.

7. **Disponibilizar para usuários da intranet**
   - validar acesso pela VPN;
   - validar HTTPS e certificado confiável;
   - validar Entra ID;
   - entregar o endereço interno aos usuários;
   - manter o modo `paralelo` até aprovação formal.

8. **Virada**
   - somente após homologação, backup e aprovação da gestão;
   - executar cópia final;
   - bloquear replicação;
   - mudar para produção com confirmação explícita;
   - habilitar e-mails e expurgo;
   - manter plano de rollback.

> Nenhuma credencial, senha, token ou connection string deve ser adicionada ao repositório ou enviada pelo chat.

## 11. Registro de 15/12/2026 (noite): primeiro deploy no servidor

**Pedido consolidado à TI e à gestão: [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md).**

### Alterações feitas no servidor (registro)

| Quem | O quê | Resultado |
|---|---|---|
| Responsável do projeto | Instalou a chave SSH do assistente de implantação (`claude-radar-onprem`) em `~prevendas/.ssh/authorized_keys` | Acesso por chave, somente leitura na prática (o `sudo` exige senha). **Remover ao final.** |
| Responsável do projeto | `sudo usermod -aG adm,systemd-journal prevendas` | O usuário lê os logs do `journalctl` |
| Responsável do projeto | `sudo chgrp radar-deploy /opt/radar && sudo chmod 1775 /opt/radar` | Corrigiu a falha `ln: failed to create symbolic link '/opt/radar/current.novo': Permission denied` (PR #201 leva a correção ao instalador) |
| Responsável do projeto | `sudo systemctl start radar-puxar.service` | Criou `/opt/radar/current -> releases/onprem-4-5ef4af8`; backup pré-deploy e migrações (29 aplicadas, 0 pendentes) OK |

### Estado depois do primeiro deploy

- A release `onprem-4-5ef4af8` está instalada e o `radar.service` foi reiniciado, mas **recusa iniciar de propósito** sem configuração de login: `Configuração incompleta. Faltam: URL_PUBLICA, ENTRA_TENANT_ID, ENTRA_CLIENT_ID, ENTRA_CLIENT_SECRET.` (a aplicação falha fechada).
- Como o `healthz` não respondeu em 60 s, a puxada gravou o arquivo `/opt/radar/shared/PIN` (deploy travado). **Para liberar:** `sudo rm /opt/radar/shared/PIN` depois de configurar o Entra ID. O serviço fica em reinício automático até lá; `sudo systemctl stop radar.service` interrompe o ruído no log.
- Modo: `paralelo`. Nenhum usuário tem acesso. Nada foi replicado. Cloudflare e Azure não foram alterados.

### Verificações de rede feitas a partir do servidor (somente leitura)

| Destino | Resultado |
|---|---|
| `login.microsoftonline.com` (chaves de validação do login) | 200 |
| `api.github.com` (releases) | 200 |
| PNCP (endpoint de consulta usado pela aplicação) | 200 |
| Compras.gov | 302 (normal) |
| `radar-prevendas-pg.postgres.database.azure.com:5432` | Alcança (falta liberar o IP no firewall do Azure, com aprovação) |
| `smtp.office365.com:587` | Alcança |
| `radar.intra.ctctech.com.br` (DNS) | **Não resolve** (pedido ao DNS interno) |
| NTP | Sincronizado |
| IP público de **saída** | **`177.136.204.92`**, diferente do `177.136.204.146` informado como IP público. Confirmar com a TI qual vale para o firewall do Azure e para a ConLicitações. |
| `ufw` | Ativo; falta regra de entrada 443/80 para a LAN/VPN |

### Correções de código desta etapa

- PR #200: script `radar-comparar` (compara Azure x local, contagem e checksum, somente leitura).
- PR #201: `/opt/radar` com escrita para o grupo `radar-deploy` (sticky), para criar o link `current`.
- PR #202: nginx restrito à rede interna (`listen` no IP interno e `allow`/`deny` nas redes privadas).

### Registro de 16/12/2026: CI, Cloudflare, Azure e gate da homolog

| Item | O que foi feito | Motivo / resultado |
|---|---|---|
| `package-lock.json` | 3 hotfixes diretos na `main` (`bec5b04`, `3be207f`, `6c9928b`). O lock passou a ser gerado **no Linux com npm 10** | `npm ci` falhava no CI (lock gerado com npm 11 no Windows não trazia os binários nativos de todas as plataformas). Detalhe em OPERACAO.md |
| `@vitest/istanbul-lib-report` | Fixado em `2.1.1` via `overrides` no `package.json` | A `2.1.2` não tem chave de assinatura no registro npm e quebrava `npm audit signatures` (reproduzido fora do CI). **Remover o override quando o registro publicar a chave** |
| Execução antiga do Pipeline `47919273312` (deploy do #184, aguardando aprovação desde 07/12) | Cancelada | Ocupava a vaga única de deploy de produção; a `main` atual já contém o #184 |
| Azure PostgreSQL `radar-prevendas-pg` | Criada a regra de firewall `radar-onprem-177-136-204-92` (só o IP de saída do servidor) | Replicação em modo paralelo. **Já existe a regra `liberar-cloudflare-github` (0.0.0.0 a 255.255.255.255), banco acessível de qualquer IP; avaliar remover** |
| Cloudflare Pages `radar-prevendas` | **Deploys automáticos da integração Git desativados** (produção e preview) | A integração buildava sem comando de build e sem instalar dependências, falhando em todos os commits desde o #179 (`Could not resolve "zod"`). A produção é publicada só pelo Pipeline (`wrangler pages deploy`), com aprovação |
| Pipeline: job Homolog | **Deixou de bloquear a production** (espera de 10 min; falha vira aviso) | O Render é só para teste e não será mantido. A aprovação manual de `production` continua |

O site de produção no Cloudflare ficou no commit `55bb236` (29/11) até a próxima aprovação de deploy; as mudanças desde então são de dependências, documentação e arquivos on-prem.

### Decisões registradas

- Conceito **intranet**: sem exposição à internet; HTTPS com certificado de **CA interna** continua obrigatório (o Entra ID só aceita redirecionamento HTTPS, e o cookie de sessão é `Secure`).
- Origem dos dados da replicação: **Azure** (`radar-prevendas-pg`, banco `radar`); as menções a Neon são históricas.
- Prazo crítico: crédito do Azure termina ≈ **17/12/2026**.