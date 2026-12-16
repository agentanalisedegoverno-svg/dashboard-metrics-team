# Operação do Radar Pré-Vendas

> **Produção no servidor da empresa (dezembro/2026):** o dia a dia on-prem (serviços, timers, backup, deploy, painel /status/, senhas, API externa) está em [ONPREM.md](ONPREM.md) e na arquitetura em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md). Este guia descreve a operação em nuvem; as seções sobre GitHub Actions, Cloudflare Pages/Access e Azure só valem se voltarmos à nuvem (plano de volta em [ONPREM-VIRADA.md](ONPREM-VIRADA.md)).

> **Atenção (18/11/2026):** o banco de produção migrou do Neon para o **Azure Database for PostgreSQL**. Onde este documento diz "Neon", leia o banco do Azure; veja [`MIGRACAO-AZURE.md`](MIGRACAO-AZURE.md) e [`PLANO-DE-ACAO-BANCO.md`](PLANO-DE-ACAO-BANCO.md).

Guia do dia a dia: como o sistema roda, onde ficam as configurações, como resolver problemas e como fazer manutenção. A visão de arquitetura está em [ARQUITETURA.md](ARQUITETURA.md) e o que vem a seguir em [ROADMAP.md](ROADMAP.md).

> **Regra de ouro:** nenhuma senha, token ou string de conexão vai para o Git. Este repositório é público.

## 1. Mapa de configuração

| O quê | Onde fica | Tipo | Quem altera |
|---|---|---|---|
| `DATABASE_URL` (papel `radar_leitor`) | Cloudflare Pages → `radar-prevendas` → Settings → Variables and Secrets (Production) | **Secret** | Administrador |
| `DATABASE_URL_APP` (papel `radar_app`, cadastro) | Cloudflare Pages → mesmo local | **Secret** | Administrador |
| `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD` | `wrangler.toml` `[vars]` | público | Pull request |
| `ACESSO_PUBLICO` | `wrangler.toml` (ausente = API protegida) | público | Pull request (**não usar**) |
| ~~`DATABASE_URL_WRITER`~~ (papel `radar_escritor`) | **Descontinuada em 27/10/2026** (fim da carga da planilha); pode ser removida da máquina | — | Administrador |
| `SUPABASE_DB_URL` (espelho do banco no Supabase) e, opcional, `SUPABASE_URL` (variável) / `SUPABASE_ANON_KEY` | GitHub (Actions) | **Secret** (a URL é variável) | Administrador |
| `DATABASE_URL_PLANNER` (papel `radar_planner`) | **GitHub (Actions)** (e, só para a contingência no Windows, variável de usuário da máquina) | **Segredo** | Administrador |
| `PLANNER_EVENTOS_DIR` | só na contingência do Windows (`...\planner-auto\eventos\entrada`); na nuvem é uma pasta temporária | caminho | Administrador |
| `DATABASE_URL_BACKUP` (papel `radar_backup`) | GitHub → Settings → Secrets and variables → Actions | **Secret** | Administrador |
| `DATABASE_URL_RESTORE` (papel `radar_restore`, só no branch `teste-restauracao`) | GitHub (Actions) | **Secret** | Administrador |
| `DATABASE_URL_EMAIL` (papel `radar_email`), `SMTP_USER`, `SMTP_PASS` (senha de app do Gmail), `SMTP_FROM` (opcional) e variável `APP_URL` | GitHub (Actions) | **Secret** (`APP_URL` é variável) | Administrador |
| `GITHUB_DISPATCH_TOKEN` (token do GitHub só com permissão Actions do repositório) e, opcional, `GITHUB_REPO` | Cloudflare Pages → Settings → Variables and Secrets | **Secret** (criado em 27/10/2026; aciona o e-mail **e** o Planner ao salvar) | Administrador |
| `DATABASE_URL_PLANNER` (papel `radar_planner`), `PLANNER_ESTADO_CHAVE` (chave de cifra do estado; guardar cópia no cofre), `PLANNER_CLIENT_ID`, `PLANNER_TENANT_ID` | GitHub (Actions) | **Secret** (criados em 27/10/2026) | Administrador |
| `BACKUP_PASSPHRASE` | GitHub (Actions) **e** cofre de senhas da empresa | **Secret** | Administrador |
| `RCLONE_DRIVE_TOKEN` | GitHub (Actions) | **Secret** | Administrador |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub (Actions) | **Secret** | Administrador |
| `DEMO_MODE` | GitHub → Actions → Variables (ausente = produção real) | variável | Administrador |
| Política de acesso (quem entra) | Cloudflare Zero Trust → Access → Applications → Radar Pré-Vendas → Policies | configuração | Administrador |
| Perfis, usuários e listas de opções | Aba **Administração** (só administradores) | dados | Administrador do Radar |
| Mapa de planos/buckets do Planner | `config/planner-mapa.json` | público | Pull request |

## 2. Rotinas

### 2.1 Carga da planilha — **DESCONTINUADA em 27/10/2026**
> O banco deixou de ser alimentado pela planilha: tudo é cadastrado e editado no Radar web. A tarefa `Radar-Carga-Planilha` foi **desativada** e os scripts removidos. Veja [DECISAO-FIM-DA-CARGA-DA-PLANILHA.md](DECISAO-FIM-DA-CARGA-DA-PLANILHA.md). O texto abaixo é só histórico.
- A tarefa **`Radar-Carga-Planilha`** (Agendador de Tarefas do Windows) exporta a planilha e a copia para o banco **por merge** (`scripts/carga-planilha.cmd` → `exportar_planilha.py` + `sync-db.mjs`), sem agente de IA. Detalhes: [AGENTE-DE-CARGA.md](AGENTE-DE-CARGA.md). Log: `%USERPROFILE%\.radar\carga.log`.
- **O merge não apaga nada:** atualiza o que mudou, insere o novo, preserva o que foi editado na web e marca como "ausente" o que sumiu da planilha.
- **Pré-condições:** máquina ligada, OneDrive sincronizado ("sempre neste dispositivo") e `DATABASE_URL_WRITER` definida.
- **Verificar a última carga:** o painel mostra "Última atualização". No console do Neon (SQL Editor):
  ```sql
  select ultima_carga_em, total_linhas, fonte, erro from carga_status;
  ```
- **Carga manual:** na pasta do projeto, com a planilha exportada em `aba.json`:
  ```
  node scripts/sync-db.mjs aba.json --dry-run        # valida e mostra o relatório de qualidade, sem gravar
  node scripts/sync-db.mjs aba.json --fonte "manual"
  ```
- **Trava final (feita em 22/10/2026):** a carga total antiga (que apagava tudo) foi revogada do `radar_escritor` (migração 002); ele só executa o merge.

### 2.2 Cadastro e administração (aba Oportunidades)
- **Perfis:** *Administrador* (tudo), *Editor* (cadastra e edita; é o padrão de todo `@ctctech.com.br`) e *Visualizador* (só consulta). **Só o administrador** arquiva/restaura e administra listas e usuários.
- **Colocar alguém como visualizador (ou administrador):** aba **Administração** → *Usuários e perfis* → *Adicionar usuário* → nome, **e-mail** e **perfil** (o padrão é *Visualizador*: dar mais acesso é um passo explícito). Para quem já está na lista, troque o **perfil** na linha da pessoa. **Remover do grupo** = mudar o perfil (quem não está listado é editor).
- O sistema não deixa remover o **último administrador**, e **ninguém altera o próprio perfil nem se desativa** (a linha dela fica travada com a marca "você"): outro administrador faz isso. Administradores hoje: João Henrique, Flávio Santanna e Jefferson Oliveira.
- **Novo pré-vendas:** aba **Administração** → *Usuários e perfis* → informar nome e **e-mail** (o e-mail é o que atribui o cartão no Planner).
- **Linha → torre:** *Administração → Linha → Torre*: o administrador troca a torre de uma linha (lista suspensa) e cadastra linha nova já com a torre. As torres disponíveis são as da lista *Torre* (em Listas). Vale para os próximos cadastros e para o que for salvo de novo; o que já está gravado não muda sozinho (migração 024).
- **Nova opção de lista** (modalidade, site, motivos…): aba **Administração** → *Listas de opções*. Itens desativados somem do cadastro, mas continuam válidos em registros que já os usam.
- **Nova linha de serviço que não seja ITS:** incluir em `linhas_torre` (Neon → SQL Editor): `insert into linhas_torre (linha, torre) values ('Nome exato da linha', 'DIGITAL');` (ou `'HEALTH'`). Linha sem mapeamento resulta em **ITS**, como na planilha.
- **Consulta de CNPJ fora do ar:** o cadastro segue; a tela avisa e a razão social é consultada de novo ao salvar.
- **Pendências da migração:** a grade tem o filtro "Só com pendências"; corrigir o registro e salvar remove a pendência.

### 2.2 API externa (chaves e Cloudflare Access)
- **Criar/revogar chaves:** *Administração → API* (só administrador). A chave aparece uma única vez; o banco guarda só o hash. Uma chave por aplicação; revogar tem efeito imediato.
- **Cloudflare Access (uma vez):** em Zero Trust → Access → Applications, crie uma regra **Bypass** (*Include: Everyone*) **só para o caminho `/api/externo/*`** do domínio do Radar. Sem ela as chamadas recebem 302 para o login. Esse caminho passa a ser protegido pela chave; a função aplica um limite de requisições por IP e por chave (resposta `429`, ver [API-EXTERNA.md](API-EXTERNA.md)); a regra de WAF do Cloudflare depende de domínio próprio (roadmap de segurança).
- **Documentação para quem integra:** [API-EXTERNA.md](API-EXTERNA.md). **Ao mudar um campo da oportunidade, atualize esse documento** (um teste avisa) e avise as aplicações.
- **Auditoria:** as oportunidades criadas pela API têm `criado_por = api:<aplicação>` e `solicitante`; o histórico registra o mesmo.

### 2.3 Integração com o Planner e e-mails

> **Desde 27/10/2026 a rotina principal roda na nuvem** (GitHub Actions, workflow `planner-integracao.yml`, disparado pelo Radar ao salvar e a cada 5 minutos em dias úteis, 08h–19h). Detalhes e como conferir: [INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md#rodar-na-nuvem-sem-depender-de-computador-github-actions). A tarefa do Windows abaixo vira **contingência**: com o workflow em produção ela deve ficar **desativada** (`Disable-ScheduledTask`), porque as duas rodando juntas podem duplicar cartões.

Tarefa do Windows (contingência):
- Tarefa do Windows **`Radar-Planner integracao`**: seg–sex, 08h–19h, **de 5 em 5 minutos**, executa `planner-auto\rodar-integracao.cmd` (exportador → `processar-eventos --sim` → envio de e-mails, se configurado). Se uma rodada demorar, a seguinte não se sobrepõe (`IgnoreNew`).
- **Mudar o intervalo:** `$t = Get-ScheduledTask -TaskName "Radar-Planner integracao"; $t.Triggers[0].Repetition.Interval = 'PT5M'; Set-ScheduledTask -InputObject $t` (`PT5M` = 5 minutos). **Antes de encurtar mais, leia a conta da cota do banco na seção 5.**
- **E-mails de nova oportunidade (mesma rotina):** a etapa de e-mail só roda se estas variáveis de **usuário** existirem nesta máquina (fora do Git; a tarefa as enxerga no próximo login): `DATABASE_URL_EMAIL` (papel `radar_email`), `SMTP_USER` e `SMTP_PASS` (senha de app do Gmail) e, opcionalmente, `SMTP_FROM` e `APP_URL`. Defina cada uma com `[Environment]::SetEnvironmentVariable("SMTP_PASS", "<valor>", "User")`. Elas são **opcionais**: o envio não depende desta máquina, porque o GitHub dispara o envio ao cadastrar a oportunidade (segredo `GITHUB_DISPATCH_TOKEN` no Cloudflare Pages) e roda de 15 em 15 minutos no horário comercial. Sem elas, a etapa é pulada aqui. Quando a máquina e o GitHub rodam ao mesmo tempo, o banco garante que cada e-mail sai **uma vez só**.
- **Log:** `C:\Users\CTC\planner-auto\logs\integracao.log` (procure `[ERRO]`). Eventos com problema ficam em `eventos\erros\` com um `.erro.txt`.
- **Rodar agora:** `Start-ScheduledTask -TaskName "Radar-Planner integracao"`.
- **Pausar:** `Disable-ScheduledTask -TaskName "Radar-Planner integracao"` (reativar com `Enable-ScheduledTask`).
- **Ver o que seria feito sem gravar:** `python planner_auto.py processar-eventos --dry-run`.
- **Login do Microsoft expirado** (após ~90 dias sem uso): `python planner_auto.py login` e aprovar em `https://login.microsoft.com/device`.
- Regras, contrato e limitações: [INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md).

### 2.4 Backup e restauração
- **Diário (agendado 03:00 Brasília; na prática ~08:30, por atraso do GitHub)**, pelo GitHub Actions ("Backup do banco"): `pg_dump` criptografado enviado ao Google Drive (`diario/` por 14 dias; `semanal/` aos domingos, por 12 semanas). Falha → e-mail do GitHub.
- **Vigia do backup** (diário, 12:00): falha e avisa por e-mail se o último backup bem-sucedido tiver mais de 30 horas ou o último teste de restauração mais de 40 dias.
- **Teste de restauração:** mensal (dia 1) e sob demanda em *Actions → Teste de restauração do backup → Run workflow* (campo *alvo*: ambos, temporário ou neon). Restaura num Postgres temporário **e** no branch real `teste-restauracao` do Neon e confere linhas, códigos, soma, histórico, funções, gatilhos e um cadastro de teste.
- **Restaurar de verdade:** ver [BACKUP.md](BACKUP.md).

### 2.4.1 Aparência (tema claro/escuro)
- No canto superior direito do cabeçalho há três botões: **Tema do sistema** (padrão, acompanha o computador, inclusive quando ele troca de claro para escuro), **Tema claro** e **Tema escuro**. A escolha fica salva **no navegador** de cada pessoa (`localStorage`, chave `radar-tema`) e vale também após recarregar. Se o navegador bloquear o armazenamento, a escolha vale só na sessão.
- Técnica: o script `public/tema-init.js` define `data-theme` no `<html>` antes da primeira pintura (sem "pisca"); as cores vêm dos tokens de `src/index.css`.

### 2.5 Dar ou tirar acesso ao painel
- **Todo o time `@ctctech.com.br` já entra.**
- **Liberar um e-mail de fora do domínio:** Zero Trust → Access → Applications → *Radar Pré-Vendas* → Policies → regra *Include → Emails*.
- **Derrubar a sessão de alguém:** Zero Trust → Access → *Users* (ou *Logs*) → revogar. A sessão dura 24 h.
- **Restringir a lista nominal:** trocar *Emails ending in* por *Emails* com os endereços permitidos.

### 2.6 Deploy
- Merge na `main` → o pipeline roda os testes e publica em produção automaticamente (~2 min). **Com a homolog ligada** (variável `HOMOLOG_ENABLED`; ver [HOMOLOG.md](HOMOLOG.md)), o merge publica primeiro na **homolog** (Render, dados fictícios, link aberto) e a production só segue depois da **sua aprovação** (*Review deployments*); a migração do banco de produção roda nessa etapa, antes do deploy.
- **Atenção:** se um commit for empurrado ao PR **depois** do merge, ele não entra na `main`. Confira que o PR foi mergeado com tudo ou abra um PR novo.
- **Rollback:** GitHub → Actions → *Pipeline* → *Run workflow* → campo `ref` com o commit ou tag anterior (e **pular_homolog** se for urgente).
- **Migração manual do banco:** Actions → *Migrar banco* (escolha o ambiente; comece por *só listar*). Ela **não** roda mais sozinha a cada merge.
- Cada PR gera um preview `https://pr-N.radar-prevendas.pages.dev` (sem dados reais; o cadastro não funciona no preview).

## 3. Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Painel pede login a cada acesso / não aceita o código | E-mail fora de `@ctctech.com.br` ou código no spam | Conferir a política do Access; olhar o spam |
| "Não foi possível carregar os dados" | API fora do ar ou 502 | Ver os erros abaixo |
| CNPJ: "Receita indisponível agora" | BrasilAPI fora do ar ou limite de consultas | Salvar mesmo assim (consulta refeita no salvamento) e conferir depois |
| Aba Oportunidades: "Não foi possível carregar o cadastro" | `DATABASE_URL_APP` ausente/errado, ou 401/503 | Ver a tabela abaixo |
| `/api/*` responde **401** | JWT do Access ausente/expirado (ex.: curl) | Esperado sem login. No navegador: sair e entrar de novo |
| `/api/*` responde **503** "Autenticação não configurada" | `CF_ACCESS_*` ausentes | Restaurar as variáveis e redeployar |
| `/api/*` responde **503** "Banco de dados não configurado" | Falta `DATABASE_URL` (painel) ou `DATABASE_URL_APP` (cadastro) | Criar o secret e **redeployar** (secret só vale para deploys novos) |
| `/api/*` responde **502** | Senha/URL errada ou Neon indisponível | Conferir a string (sem espaço/quebra de linha); testar no console do Neon |
| Cadastro: **409** "Outra pessoa alterou este registro" | Edição simultânea | Usar "Descartar e recarregar" e refazer a alteração |
| Cadastro: **422** com campos destacados | Regra de negócio violada | Corrigir os campos indicados |
| Cadastro: **403** ao arquivar | Usuário não é administrador | Mudar o perfil para Administrador em *Administração → Usuários e perfis* (por outro admin) |
| Cadastro/edição: **403** "Seu perfil é somente leitura" | A pessoa está marcada como *Visualizador* | Um administrador muda o perfil dela em *Administração → Usuários e perfis* |
| "Deve existir ao menos um administrador ativo" | Tentativa de rebaixar/desativar o último admin | Promover outro administrador antes |
| Painel com número de oportunidades acima do esperado | Linhas "ausentes" sendo contadas | Não deve ocorrer (a API as ignora); se ocorrer, verificar a versão publicada |
| "Última atualização" parada há dias | Ninguém cadastrou ou editou oportunidades (agora ela mostra a última alteração feita no Radar) | Normal em dias sem movimento; se houve cadastro e não mudou, ver os logs da função no Cloudflare |
| Cartão não aparece no Planner | Tarefa parada, login expirado ou evento em `erros\` | Ver `logs\integracao.log` e a pasta `erros\`; `python planner_auto.py login` se preciso |
| Evento em `erros\`: "bucket/rótulo não encontrado" | Nome mudou no Planner | Atualizar `config/planner-mapa.json` (e rodar `inspecionar`) |
| Evento em `erros\`: "responsável não encontrado" | E-mail do pré-vendas errado | Corrigir o e-mail em *Administração → Usuários e perfis* |
| Pipeline falha no `npm ci` ("Missing ... from lock file") | `package-lock.json` fora de sincronia | Regenerar o lockfile a partir do `package.json` limpo e validar com `npm ci`. **Gerar no Linux (WSL) com npm 10** (`npx npm@10.9.2 install --ignore-scripts` numa pasta sem `node_modules`): gerado no Windows ou com npm 11, o lock perde os binários nativos de outras plataformas e o `npm ci` do CI falha (`Missing ...` / `Cannot find native binding`). Conferir com `npm ci --dry-run` em npm 10 e 11. Se `npm audit signatures` falhar com `EMISSINGSIGNATUREKEY`, o pacote citado está sem chave no registro: fixar a versão anterior em `overrides` (hoje: `@vitest/istanbul-lib-report` 2.1.1) |
| Pipeline falha no "Deploy produção" | Token da Cloudflare sem permissão/expirado | Novo token *Pages: Edit* **sem filtro de IP**; atualizar `CLOUDFLARE_API_TOKEN` |
| Backup falha ao enviar | `RCLONE_DRIVE_TOKEN` inválido/expirado | Refazer `rclone authorize "drive"` e atualizar o secret |
| E-mail "Vigia do backup" falhou | Backup sem sucesso há mais de 30 h, ou teste de restauração com mais de 40 dias | Abrir *Actions → Backup do banco*, ver o erro e rodar de novo; rodar o teste de restauração |
| E-mail de nova oportunidade não chegou | Módulo desligado, status não marcado, workflow `Enviar e-mails` sem secrets/falhando ou senha de app inválida | *Administração → E-mails* (envios recentes mostram o motivo); ver [EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md) |
| Teste de restauração falha no destino `neon` | Branch/papel `radar_restore` apagado ou secret `DATABASE_URL_RESTORE` antigo | Ver [BACKUP.md](BACKUP.md) (Manutenção do branch de teste) |

**Erro 9109 da Cloudflare** ("Cannot use the access token from location"): o token tem filtro de IP. Para o GitHub Actions o token não pode ter filtro de IP.

## 4. Manutenção de segurança

### 4.1 Trocar a senha de um papel do banco
O banco é o **Azure Database for PostgreSQL** (`radar-prevendas-pg`, banco `radar`). Papéis com senha: `radar_leitor`, `radar_hd`, `radar_app`, `radar_escritor`, `radar_planner`, `radar_email`, `radar_monitor`, `radar_expurgo`, `radar_backup` e o dono (migração).

**Como rodar o SQL (precisa do login de admin do servidor):**

1. Se não souber a senha do admin: Azure → servidor `radar-prevendas-pg` → Overview → **Reset password** (só a do admin; os papéis do Radar não mudam). O nome do admin está em Overview → *Administrator login*.
2. Azure → ícone `>_` (Cloud Shell) → **Bash** (o prompt termina em `$`; em PowerShell o comando não funciona). Conecte ao banco `postgres` ou `radar`:
   `psql "host=radar-prevendas-pg.postgres.database.azure.com port=5432 dbname=radar user=<admin> sslmode=require"` e digite a senha do admin (ela não aparece).
3. `ALTER ROLE <papel> PASSWORD '<nova senha>';` Use **24 caracteres ou mais, aleatórios, só letras e números**: sem aspas simples e sem `@ : / ? # %`, que quebram a string de conexão. Não reaproveite senhas e não digite a senha em chats.
4. Observação: o Cloud Shell traz o `psql` 16 e o servidor é 17; `\l` dá erro de coluna. Para listar bancos use `SELECT datname FROM pg_database WHERE NOT datistemplate;` e, para papéis, `\du` (não mostra "Member of"; use `\drg <papel>`).
5. Atualizar **onde o papel é usado**:

| Papel | Atualizar |
|---|---|
| `radar_leitor` | secret `DATABASE_URL` no Pages + redeploy |
| `radar_hd` | Cloudflare → Hyperdrive → `radar-leitor` → Settings → Connection Details (senha) |
| `radar_app` | secret `DATABASE_URL_APP` no Pages + redeploy |
| `radar_escritor` | sem uso (carga da planilha descontinuada) |
| `radar_planner` | secret `DATABASE_URL_PLANNER` no GitHub (Actions) |
| `radar_backup` | secret `DATABASE_URL_BACKUP` no GitHub |
| `radar_email` | secret `DATABASE_URL_EMAIL` no GitHub |
| `radar_monitor` | secret `DATABASE_URL_MONITOR` no GitHub |
| `radar_expurgo` | secret `DATABASE_URL_EXPURGO` no GitHub |
| dono do banco | secret `DATABASE_URL_MIGRACAO` no GitHub |

6. Conferir: o painel carrega, o cadastro salva, a próxima integração, e-mail, backup e espelho funcionam; `/api/diagnostico` com os 3 `checks` em `ok`.
7. **Ordem para não derrubar nada:** troque a senha no banco e atualize o secret logo em seguida, um papel por vez e fora do pico (por volta das 15h). Para `radar_leitor` e `radar_app` o painel dá erro entre as duas etapas; no `radar_hd` não, porque a leitura volta sozinha para a `DATABASE_URL`.

### 4.2 Trocar o token de deploy da Cloudflare
1. Cloudflare → Manage Account → Account API Tokens → *Create Token* → **Cloudflare Pages → Edit**, sem filtro de IP, com validade.
2. Atualizar `CLOUDFLARE_API_TOKEN` no GitHub; reexecutar o pipeline; só então revogar o antigo.

### 4.3 Trocar a senha de criptografia do backup
Trocar `BACKUP_PASSPHRASE` vale **só para backups novos**: guarde as senhas antigas no cofre enquanto houver backups feitos com elas (retenção de até 12 semanas).

### 4.4 Calendário sugerido
| Frequência | Ação |
|---|---|
| Semanal | Em Cloudflare → Workers & Pages → projeto → Metrics: **Errors** (procurar "Exceeded CPU Time Limits") e **CPU time p99**; conferir se o monitor de disponibilidade (4.6) está verde |
| Mensal | O teste de restauração roda sozinho (dia 1): conferir o resumo; revisar PRs do Dependabot |
| Trimestral | Trocar as senhas dos papéis do banco |
| Antes do vencimento | Renovar o token do pipeline |
| ~90 dias | Refazer o login do `planner-auto` se ficar sem uso |
| Quando alguém sair do time | Conferir a política do Access, as sessões ativas, os usuários do Radar e as atribuições no Planner |

### 4.5 Se uma credencial vazar
1. **Banco:** trocar a senha do papel (4.1) imediatamente.
2. **Token da Cloudflare, do GitHub ou do Drive:** revogar no painel correspondente e criar outro.
3. **Dados:** se a base foi alterada indevidamente, restaurar pelo **backup** ([BACKUP.md](BACKUP.md)) ou pelo *Backup and restore* do servidor no Azure (ponto no tempo).

### 4.6 Disponibilidade: monitor externo e proteção da `main`

Hoje ninguém é avisado se o site cair; descobre-se quando alguém reclama. Duas configurações fecham isso (não exigem código e não custam nada). **Quem faz:** o responsável pelo projeto, uma única vez.

**A) Monitor de disponibilidade (gratuito, ex.: UptimeRobot ou Better Stack)**
1. Criar um monitor HTTP(S) com intervalo de 5 min e aviso por e-mail (e Teams, se a ferramenta permitir) para o responsável e um substituto.
2. **O que monitorar:**
   - `https://radar-prevendas.pages.dev/`: responde 302 para o login do Access e depois 200. Prova que o Cloudflare Pages e o Access estão de pé (não prova a API nem o banco).
   - `https://radar-prevendas.pages.dev/api/externo/campos`: sem chave devolve **401 com o cabeçalho `x-radar-origem: funcao`**. Prova que as Functions estão no ar. 401 é o resultado **saudável**: a ferramenta precisa aceitar 401 como sucesso (ex.: Better Stack permite escolher o código esperado; no UptimeRobot, 4xx conta como queda, então use só o primeiro).
3. Para cobrir também o banco, o caminho limpo é um endpoint público de saúde (`/api/externo/saude`) que só confirma a conexão e devolve `{"ok":true}`, sem dado nenhum. **Ainda não existe** (é um PR pequeno; a rota fica no Bypass do Access, como o resto de `/api/externo/*`).
4. Quando o alerta chegar: abrir o painel e seguir [DIAGNOSTICO.md](DIAGNOSTICO.md) (origem do erro). Sem `x-radar-origem` = Cloudflare/rede, nada a reverter.

**B) Proteção da `main` (GitHub → Settings → Branches → Add branch ruleset / protection rule, branch `main`)**
1. Marcar *Require a pull request before merging*.
2. Marcar *Require status checks to pass before merging* e escolher os checks do **Pipeline** (o job `CI`; eles só aparecem na busca depois de rodarem em algum PR) e **CodeQL**.
3. *Require approvals*: 1 aprovação **só se houver uma segunda pessoa que revise**; com um único mantenedor, deixe 0 aprovações (as verificações automáticas já bloqueiam) para não travar os próprios merges.
4. Marcar *Do not allow bypassing the above settings* e desmarcar *Allow force pushes* e *Allow deletions*.
5. Conferir: um push direto na `main` deve ser recusado e o botão de merge só liberar com os checks verdes.

**C) Pico de uso (erro 503 / "Exceeded CPU Time Limits")**
O plano gratuito do Cloudflare Workers limita a CPU por requisição. `/api/rows` e `/api/status` ficam guardados por 60 s (cabeçalho `x-radar-cache`, ver [DIAGNOSTICO.md](DIAGNOSTICO.md)); o cache é **por ponto de presença**, então a 1ª leitura de cada ponto depois de expirar paga a conexão com o banco. Se os "Exceeded CPU" voltarem nas Metrics: 1º Hyperdrive (seção 4.7, camada gratuita), 2º plano pago do Workers.

### 4.7 Ligar o Hyperdrive (conexões já abertas com o Postgres)

O código já usa o Hyperdrive **quando o binding `HYPERDRIVE` existe** e volta para a conexão direta (`DATABASE_URL`) se ele falhar; sem o binding, nada muda. Ele tira da CPU do Worker o TLS e a autenticação por requisição, que é o que estourava o limite do plano gratuito num "miss" do cache. Camada gratuita: 100 mil consultas por dia.

1. **Cloudflare → Storage & Databases → Hyperdrive → Create configuration.** Nome: `radar-leitor`. Informe o host do Azure, a porta 5432, o banco (`radar`) e o usuário/senha do papel **`radar_hd`** (somente leitura: criado com `CREATE ROLE radar_hd LOGIN PASSWORD '...'; GRANT radar_leitor TO radar_hd;`, rodado pelo admin no `psql`, por exemplo no Cloud Shell do Azure). Use um papel próprio para o Hyperdrive: assim trocar a senha dele não derruba a `DATABASE_URL`. A senha é digitada por você; ela não passa por chat nem por commit. **Deixe o cache de consultas do Hyperdrive desligado** (Settings → Caching → Disable): o painel já tem o cache de 60 s e, com os dois, quem acaba de gravar veria dado antigo. Salve e copie o **ID** da configuração (o ID não é segredo). Configuração atual: ID `9e141ecbf9794cb3985536ce49e152b7`. Para trocar a senha do `radar_hd`: `ALTER ROLE radar_hd PASSWORD '...'` e atualize a senha em Hyperdrive → Settings → Connection Details.
2. **No repositório,** em `wrangler.toml`, o bloco `[[hyperdrive]]` (`binding = "HYPERDRIVE"`, com o `id` da configuração) já está ativo. Este arquivo é a fonte da verdade do projeto no Cloudflare Pages; por isso o binding entra aqui e não no painel. Abra um PR e faça o merge; o deploy leva o binding.
3. **Conferir:** abra o painel logado e rode no Console `fetch('/api/diagnostico').then(r => r.json()).then(console.log)`. Deve aparecer `config.hyperdrive: true` e os três `checks` em `ok`. Depois acompanhe em Workers & Pages → Metrics o **Errors** ("Exceeded CPU Time Limits") e o **CPU time p99**.
4. **Se algo der errado:** a leitura já volta sozinha para a conexão direta (o log mostra "Hyperdrive falhou; usando a conexão direta"). Para desligar de vez, comente o bloco no `wrangler.toml` e faça o deploy.

Limites: o Hyperdrive aqui cobre só a **leitura do painel** (`/api/rows`, `/api/status` e `/api/diagnostico`). O cadastro e a API externa seguem pela conexão direta.

### 4.8 Firewall do banco (Azure) e quem se conecta

Em 28/11/2026 o servidor tem a regra `liberar-cloudflare-github` com a faixa **0.0.0.0 – 255.255.255.255** (Azure → `radar-prevendas-pg` → Networking). Ela existe porque os clientes recorrentes não têm IP fixo:

| Cliente | Papel | Onde roda |
|---|---|---|
| Painel, API de leitura, diagnóstico | `radar_leitor` / `radar_hd` | Cloudflare Pages Functions (Hyperdrive) |
| Cadastro e API externa | `radar_app` | Cloudflare Pages Functions |
| Planner (5 min), e-mails (15 min), monitor de licitações (30 min) | `radar_planner`, `radar_email`, `radar_monitor` | GitHub Actions |
| Backups (4 por dia), teste de restauração, testes semanais | `radar_backup` | GitHub Actions |
| Expurgo das arquivadas (a cada 10 dias) | `radar_expurgo` | GitHub Actions |
| Migração do banco (manual) | dono | GitHub Actions |

**Não apague a regra sem substituir o acesso:** o painel e os agendamentos param. Enquanto ela existir, a defesa é a senha e o TLS:

1. Senhas **longas e aleatórias** em todos os papéis (4.1), trocadas a cada trimestre; nenhum papel com senha de uso pessoal.
2. Cada papel só com o privilégio mínimo e com limite de conexões (`ALTER ROLE <papel> CONNECTION LIMIT 20`).
3. TLS obrigatório (`require_secure_transport = ON`, já é o padrão do Azure).
4. Apagar as regras de IP pessoais que não são mais usadas (a de IP avulso e a `FirewallIPAddress_...`): confira se o IP ainda é seu antes de apagar.
5. Acompanhar *Monitoring → Logs* do servidor por conexões de IPs inesperados.

Fechamento de verdade (projeto, não troca de regra): Hyperdrive por **Cloudflare Tunnel** para o Worker e IP fixo (runner dedicado ou túnel) para o GitHub Actions; só então restringir o firewall a essas origens. Está no [ROADMAP.md](ROADMAP.md).

### 4.9 Expurgo das oportunidades arquivadas (a cada 10 dias)

> **ESTADO EM 29/11/2026: ✅ LIGADO, APAGANDO DE VERDADE desde 29/11/2026.**
>
> - Migração `030` aplicada; papel `radar_expurgo` com login; secret `DATABASE_URL_EXPURGO` e variáveis `EXPURGO_ENABLED = true` e `EXPURGO_REAL = true` criados.
> - A simulação do dia (59 oportunidades) foi conferida e a primeira execução real apagou 59 oportunidades arquivadas há 10 dias ou mais (206 linhas de histórico, 49 itens da fila de e-mail, 57 vínculos do Planner, 51 chaves de idempotência).
> - Para voltar à simulação: apague `EXPURGO_REAL` ou troque o valor. Para parar de vez: `EXPURGO_ENABLED = false`.

**O que faz.** Apaga **de vez** as oportunidades arquivadas há **10 dias ou mais**, junto com o histórico de alterações, a fila de e-mail, o vínculo de exportação do Planner e as chaves de idempotência da API. O monitor de licitações sai em cascata. **Os cartões do Planner não são apagados** (o Radar nunca apaga cartão). Quem arquivou e depois **restaurou** nunca é apagado.

**Como funciona.** O workflow *Expurgo de arquivadas* roda **todo dia**, mas a função do banco `expurgar_arquivadas` (migração `030`) só age quando passaram **10 dias** do último registro; o intervalo é do banco, não da agenda. O papel `radar_expurgo` só executa essa função: não lê nem apaga nenhuma tabela diretamente. A retenção mínima é de 7 dias (a função recusa menos). O registro `expurgo_arquivadas_log` guarda **só contagens**.

**Importante:** com retenção de 10 dias, o administrador tem **10 dias** para restaurar uma oportunidade arquivada por engano (aba Oportunidades → ver arquivadas). Depois disso só o **backup** ([BACKUP.md](BACKUP.md)) recupera.

**Começa em SIMULAÇÃO** (só conta, não apaga). Para ligar, uma vez e nesta ordem (quem faz: o responsável pelo projeto; a senha é digitada por você, nunca em chat ou commit):

1. **Aplicar a migração:** GitHub → Actions → *Migrar banco* → rodar primeiro com *só listar* e depois aplicar (cria o papel `radar_expurgo` sem login, a função e o registro).
2. **Dar login ao papel** (Cloud Shell em Bash, como em 4.1): `ALTER ROLE radar_expurgo WITH LOGIN PASSWORD '<24+ caracteres aleatórios, só letras e números>';`
3. **Secret:** GitHub → Settings → Secrets and variables → Actions → **Secrets** → `DATABASE_URL_EXPURGO` = `postgresql://radar_expurgo:<senha>@radar-prevendas-pg.postgres.database.azure.com:5432/radar?sslmode=require`.
4. **Ligar a agenda em simulação:** **Variables** → `EXPURGO_ENABLED` = `true`. Para testar já: Actions → *Expurgo de arquivadas* → *Run workflow* com **forcar** marcado. O resumo mostra "SIMULAÇÃO (nada foi apagado)" e quantas oportunidades **seriam** apagadas.
5. **Conferir** o resumo por uma ou duas execuções (a simulação também respeita o intervalo de 10 dias; use *forcar* para repetir).
6. **Ligar o apagamento real:** **Variables** → `EXPURGO_REAL` = `true`. Para voltar à simulação: apague a variável ou troque o valor (só o valor exato `true` liga o apagamento). Para parar de vez: `EXPURGO_ENABLED` = `false`.

Variáveis opcionais: `EXPURGO_DIAS` (retenção, padrão 10, mínimo 7) e `EXPURGO_INTERVALO_DIAS` (padrão 10).

**Conferir o que já foi feito:** no banco, `select executado_em, simulacao, oportunidades, historico from expurgo_arquivadas_log order by id desc limit 10;` (como admin). **Se apagou algo por engano:** restaurar do backup mais recente ([BACKUP.md](BACKUP.md)); o apagamento é permanente.

## 5. Recursos e limites (planos gratuitos)

| Serviço | Limite relevante | Situação |
|---|---|---|
| Neon | **100 CU-horas de computação por mês** (o banco usa 0,25 CU, ou seja, ~400 h ligado); armazenamento; histórico de 6 h | armazenamento folgado. **Computação: ver a conta abaixo (~82 de 100)** |
| Cloudflare Pages | builds e requisições da Function | uso interno: folgado |
| Cloudflare Zero Trust (Free) | até 50 usuários | confirmar se o time cabe |
| GitHub Actions | minutos mensais (repositório público: ilimitado) | folgado |
| Google Drive | cota da conta do backup | dumps de ~130 KB: irrelevante |

### A conta da computação do Neon (por que o intervalo é de 5 minutos e não menos)

O Neon gratuito desliga o banco depois de **5 minutos sem uso** e só cobra computação enquanto ele está ligado. Cada rodada da rotina consulta o banco; com rodadas de 5 em 5 minutos o banco fica **ligado o tempo todo na janela da rotina**:

| Origem | Horas ligado por mês | CU-horas (× 0,25) |
|---|---|---|
| Rotina de 5 em 5 min, seg–sex, 08h–19h (≈ 22 dias × 11 h) | ≈ 242 h | ≈ 61 |
| GitHub (e-mail): de 15 em 15 min no horário comercial (mesma janela da rotina: o banco já está ligado, não soma), de hora em hora à noite e nos fins de semana | ≈ 45 h | ≈ 11 |
| Carga, backup, vigia, uso das pessoas | ≈ 40 h | ≈ 10 |
| **Total estimado** |  | **≈ 82 de 100** |

Folga de ~18%. Por isso: **não encurte o intervalo abaixo de 5 minutos nem amplie a janela** sem refazer esta conta, e não estenda o agendamento de 15 minutos do e-mail para fora de seg–sex, 08h–19h (dentro da janela o banco já fica ligado pela rotina; se a rotina do Windows for desligada, o GitHub passa a ser quem o mantém ligado nessa mesma janela, com o mesmo custo). Se a cota acabar, o Neon suspende o banco até o mês seguinte e **o Radar inteiro sai do ar**.

**Como acompanhar:** no console do Neon (*Billing → Usage*) ou pelo CLI/API, o campo `compute_time_seconds` do projeto (em CU-segundos; divida por 3.600). No dia 20 do mês, o consumo deveria estar abaixo de ~60 CU-h; acima disso, aumente o intervalo (ex.: `PT10M`) até virar o mês. Antes da rotina de 5 minutos, o consumo era de ~6 CU-h por mês.

## 6. Referências
- [ARQUITETURA.md](ARQUITETURA.md): diagramas e decisões
- [ROADMAP.md](ROADMAP.md): melhorias futuras
- [CADASTRO-OPORTUNIDADES.md](CADASTRO-OPORTUNIDADES.md): especificação do cadastro web
- [INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md): Radar → Planner
- [BACKUP.md](BACKUP.md): backup e restauração
- [CARGA-DE-DADOS.md](CARGA-DE-DADOS.md) e [AGENTE-DE-CARGA.md](AGENTE-DE-CARGA.md): carga da planilha
- [`db/migrations/`](../db/migrations/): esquema, funções e privilégios
- [README.md](../README.md): visão do projeto e esteira CI/CD

## Arquivar Radar-TIC em lote (administradores)

Na aba **Oportunidades**, as linhas no status **Radar-TIC** (e só elas) têm uma caixa de seleção. Marque uma ou mais (ou use "Selecionar todas as Radar-TIC da lista", que respeita os filtros), clique em **Arquivar selecionadas** e confirme. Máximo de 200 por vez. O servidor confere de novo que todas são Radar-TIC ativas: se alguma não for (outro status, já arquivada), **nada** é arquivado. Cada arquivamento entra no histórico; para desfazer, use "Incluir arquivadas" e **Restaurar** (uma a uma). Rota: `POST /api/oportunidades/arquivar-lote`.
