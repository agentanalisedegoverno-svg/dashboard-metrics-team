# Operação do Radar Pré-Vendas

> Atualizado em 28/12/2026. Guia do dia a dia do **servidor da empresa** (`srv-radar-prevendas`, `http://10.10.101.172`, só rede interna/VPN): onde ficam as configurações, as rotinas, como resolver problemas e como fazer manutenção. Instalação e comandos do servidor: [ONPREM.md](ONPREM.md). Arquitetura: [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md). O que vem a seguir: [ROADMAP.md](ROADMAP.md).

> **Regra de ouro:** nenhuma senha, token ou string de conexão vai para o Git, para chat ou para tela compartilhada. Este repositório é público.

## 1. Mapa de configuração

Tudo mora no servidor, em `/etc/radar/` (arquivos `root:radar`, permissão `0640`).

| O quê | Onde | Quem altera |
|---|---|---|
| `AUTENTICACAO`, `URL_PUBLICA`, `SESSAO_SEGREDO`, `SESSAO_HORAS` | `/etc/radar/radar.env` | Administrador do servidor |
| `DATABASE_URL` (papel `radar_leitor`, painel e API de leitura) e `DATABASE_URL_APP` (papel `radar_app`, cadastro e API externa) | `/etc/radar/radar.env` | Administrador do servidor |
| `DATABASE_URL_EMAIL`, `DATABASE_URL_EXPURGO`, `DATABASE_URL_MONITOR`, `APP_URL`, `SMTP_USER`, `SMTP_PASS` (senha de app do Gmail), `SMTP_FROM`, `EXPURGO_REAL`, `EXPURGO_DIAS` | `/etc/radar/tarefas.env` | Administrador do servidor |
| `RADAR_REPO`, `DATABASE_URL_MIGRACAO` (dono do banco, só o deploy usa) | `/etc/radar/deploy.env` (`root:radar-deploy`) | Administrador do servidor |
| Modo `producao`/`paralelo` | `/etc/radar/modo` (comando `radar-modo`) | Administrador do servidor |
| Opções e frase do backup (`BACKUP_DIR`, `RETENCAO_DIAS`, `backup.pass`) | `/etc/radar/backup.env` e `/etc/radar/backup.pass` | Administrador do servidor |
| Chaves da API externa e do MCP (`rdr_...`, guardadas como hash) | Banco, tela **Administração → API** e **Administração → IA (MCP)** | Administrador do Radar |
| Perfis, usuários, senhas e listas de opções | Banco, tela **Administração** | Administrador do Radar |
| Token do túnel Cloudflare, Worker `radar-api-externa` | Conta Cloudflare do responsável ([CONTAS-E-SERVICOS.md](CONTAS-E-SERVICOS.md)) | Responsável |
| Regras do repositório, ambiente `onprem` (revisor do deploy) | GitHub ([GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md)) | Responsável |

Para conferir se uma variável existe sem imprimir o valor: `sudo grep -c '^SMTP_USER=' /etc/radar/tarefas.env`.

## 2. Rotinas (timers do systemd)

`systemctl list-timers 'radar-*'` lista tudo; o painel `/status/` mostra a última execução e a próxima de cada uma.

| Timer | Quando | O que faz | Só em `producao` |
|---|---|---|---|
| `radar-puxar` | a cada 5 min | confere se há release nova, valida o SHA-256, faz backup pré-deploy, migra o banco, troca a versão e confere `/healthz` | não |
| `radar-backup` | 03:30, 09:30, 15:30, 21:30 | `pg_dump` verificado em `/var/backups/radar` (Veeam leva às 04:00) | não |
| `radar-emails` | a cada 5 min | envia a fila de e-mails de novas oportunidades e de mudança de status | sim |
| `radar-expurgo` | 03:17 | expurgo de arquivadas (a função do banco só age a cada 10 dias; seção 6) | sim |
| `radar-monitor` | a cada 30 min | monitor de licitações (PNCP) | **desligado** (ligar: `sudo systemctl enable --now radar-monitor.timer`) |
| `radar-status` | a cada 1 min | gera o `status.json` do painel `/status/` | não |

### 2.1 Cadastro e administração (aba Oportunidades)

- **Perfis:** *Administrador* (tudo), *Editor* (cadastra e edita) e *Visualizador* (só consulta). **Só o administrador** arquiva/restaura e administra listas e usuários. Quem não tem conta ativa em *Usuários e perfis* não consegue entrar.
- **Nova pessoa ou mudança de perfil:** aba **Administração** → *Usuários e perfis* → *Adicionar usuário* (nome, **e-mail**, **perfil**; o padrão é *Visualizador*) ou troque o perfil na linha da pessoa. Senha: [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md). Para tirar o acesso, desative a pessoa (a sessão aberta vale até expirar, 8 h).
- O sistema não deixa remover o **último administrador**, e **ninguém altera o próprio perfil nem se desativa**: outro administrador faz isso.
- **Linha → torre:** *Administração → Linha → Torre*: o administrador troca a torre de uma linha e cadastra linha nova já com a torre. Vale para os próximos cadastros e para o que for salvo de novo; o que já está gravado não muda sozinho.
- **Nova opção de lista** (modalidade, site, motivos...): *Administração → Listas de opções*. Itens desativados somem do cadastro, mas continuam válidos em registros que já os usam.
- **Nova linha de serviço que não seja ITS:** também pela tela *Linha → Torre*. Sem mapeamento a linha resulta em **ITS**.
- **Consulta de CNPJ fora do ar:** o cadastro segue; a tela avisa e a razão social é consultada de novo ao salvar.
- **Pendências:** a grade tem o filtro "Só com pendências"; corrigir o registro e salvar remove a pendência.
- **Arquivar Radar-TIC em lote (administradores):** na aba Oportunidades, as linhas no status **Radar-TIC** (e só elas) têm caixa de seleção; marque, clique em **Arquivar selecionadas** e confirme (máximo de 200 por vez; se alguma não for Radar-TIC ativa, **nada** é arquivado). Para desfazer: "Incluir arquivadas" e **Restaurar**, uma a uma.

### 2.2 API externa e MCP (chaves)

- **Criar/revogar chaves:** *Administração → API* (sistemas que criam oportunidades) e *Administração → IA (MCP)* (chaves só de leitura, perfil Diretoria ou Leitura completa). A chave aparece uma única vez; o banco guarda só o hash. Uma chave por aplicação ou pessoa; revogar vale na hora.
- A única entrada pela internet é o Worker `radar-api-externa` (só `GET`/`POST` em `/api/externo/*`); a proteção do caminho é a chave, mais o limite de 60 requisições por minuto por IP e por chave (`429`).
- **Documentação para quem integra:** [API-EXTERNA.md](API-EXTERNA.md), [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md), [API-LEITURA.md](API-LEITURA.md) e [MCP-REMOTO.md](MCP-REMOTO.md). **Ao mudar um campo da oportunidade, atualize a API-EXTERNA** (um teste avisa) e avise as aplicações.
- **Auditoria:** as oportunidades criadas pela API têm `criado_por = api:<aplicação>` e `solicitante`; o histórico registra o mesmo. O painel `/status/` testa a API externa pelo Worker a cada minuto.

### 2.3 E-mails

O envio roda pelo `radar-emails.timer` com o SMTP do Gmail. Regras (quem recebe, quais status) em *Administração → E-mails*; configuração e problemas em [EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md). Log: `journalctl -u radar-emails -n 30 --no-pager`.

### 2.4 Backup e restauração

- `pg_dump` 4 vezes ao dia (03:30, 09:30, 15:30, 21:30), verificado, com SHA-256, criptografia opcional e retenção de 14 dias (mais 10 backups pré-deploy), em `/var/backups/radar`; **Veeam** às 04:00. Agora: `sudo systemctl start radar-backup.service`.
- Conferir: `ls -lt /var/backups/radar | head`. Restauração, teste mensal e custódia da frase: [BACKUP.md](BACKUP.md).

### 2.5 Aparência (tema claro/escuro)

No canto superior direito há três botões: **Tema do sistema** (padrão), **Tema claro** e **Tema escuro**. A escolha fica **no navegador** de cada pessoa (`localStorage`, chave `radar-tema`). O script `public/tema-init.js` define `data-theme` antes da primeira pintura; as cores vêm dos tokens de `src/index.css`.

### 2.6 Dar ou tirar acesso

- **Dar:** cadastrar a pessoa em *Administração → Usuários e perfis* e passar a senha temporária por canal seguro. **Tirar:** desativar a pessoa; para derrubar **todas** as sessões de uma vez, troque `SESSAO_SEGREDO` em `radar.env` e reinicie (`sudo systemctl restart radar`; todo mundo precisa entrar de novo).
- A rede também controla o acesso: quem está fora da VPN/rede interna não alcança o servidor (nginx e `ufw`).

### 2.7 Deploy

A entrega segue a esteira de [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md): branch → PR → CI → merge *squash* pelo revisor → workflow **Pacote on-prem** → aprovação do ambiente `onprem` → o servidor puxa e instala (até 5 minutos) → verificação (`/healthz`, painel `/status/`).

- **Verificar:** `curl -s http://127.0.0.1:3000/healthz` (versão `onprem-N-sha`) e `journalctl -t radar-puxar -n 50 --no-pager`.
- **Reverter:** `sudo -u radar-deploy /opt/radar/bin/reverter.sh` (volta o código e **trava** novos deploys); depois do conserto, `sudo rm /opt/radar/shared/PIN`.
- **Migrações do banco** são aditivas e rodam no deploy, com backup antes. **Atenção:** se um commit for empurrado ao PR depois do merge, ele não entra na `main`.
- O job *Production* da Cloudflare foi removido do workflow **Pipeline** em 29/12/2026 (N13/N47): não há mais run parado para cancelar a cada merge. Se algum run antigo aparecer aguardando aprovação, **nunca aprove** (publicaria o site antigo e aplicaria migrações no Azure).

## 3. Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Não abre a página / timeout | fora da VPN ou da rede interna; nginx ou serviço parado | conferir a VPN; `systemctl status nginx radar`; painel `/status/` |
| 502/504 do nginx | serviço `radar` parado ou reiniciando | `journalctl -u radar -n 100 --no-pager`; `sudo systemctl restart radar` |
| Entra e volta para o login | `URL_PUBLICA` diferente do endereço digitado (o servidor confere a origem) | usar o endereço de `URL_PUBLICA` ou corrigir o valor e reiniciar |
| Não consegue entrar | senha errada, pessoa inativa/sem cadastro, ou bloqueio (5 falhas por e-mail em 10 min) | administrador confere *Usuários e perfis* e redefine a senha; aguardar 10 min; `sudo radar-senha <e-mail>` |
| "Não foi possível carregar os dados" | API fora do ar ou banco indisponível | [DIAGNOSTICO.md](DIAGNOSTICO.md); `/api/diagnostico` |
| `/api/*` responde **401** | sessão expirada (8 h) ou ausente | sair e entrar de novo |
| `/api/*` responde **503** "Configuração incompleta" | variável ausente em `radar.env` | o corpo diz qual; corrigir e reiniciar |
| `/api/*` responde **502** | falha ao falar com o banco | `systemctl status postgresql`; senha do papel em `radar.env` |
| CNPJ: "Receita indisponível agora" | APIs públicas de CNPJ fora do ar ou no limite | salvar mesmo assim (consulta refeita ao salvar) |
| Cadastro: **409** "Outra pessoa alterou este registro" | edição simultânea | "Descartar e recarregar" e refazer a alteração |
| Cadastro: **422** com campos destacados | regra de negócio violada | corrigir os campos indicados |
| Cadastro: **403** ao arquivar | usuário não é administrador | outro administrador muda o perfil em *Usuários e perfis* |
| Cadastro/edição: **403** "Seu perfil é somente leitura" | pessoa marcada como *Visualizador* | administrador muda o perfil |
| "Deve existir ao menos um administrador ativo" | tentativa de rebaixar/desativar o último admin | promover outro administrador antes |
| "Última atualização" parada há dias | ninguém cadastrou ou editou | normal em dias sem movimento |
| E-mail de nova oportunidade não chegou | módulo desligado, status não marcado, `SMTP_*`/`APP_URL` ausentes ou senha de app inválida | *Administração → E-mails* (envios recentes mostram o motivo); [EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md) |
| Deploy não aconteceu / versão não mudou | release não aprovada no ambiente `onprem`, ou deploy travado (`PIN`) | ver a execução do workflow; `ls /opt/radar/shared/PIN`; `journalctl -t radar-puxar` |
| Painel `/status/` em "atenção" ou "falha" | o painel diz qual serviço, sonda ou timer | seguir a pista; `systemctl status <unidade>` |
| API externa responde 502 pelo Worker | túnel ou servidor fora do ar | `systemctl is-active cloudflared` (reiniciar se preciso); túnel `radar-onprem` **Healthy** no Cloudflare |
| `npm ci` falha no CI ("Missing ... from lock file") | `package-lock.json` fora de sincronia | regenerar o lockfile com **npm 10 no Linux** (`npx npm@10.9.2 install --ignore-scripts` numa pasta sem `node_modules`); gerado no Windows ou com npm 11 o lock perde binários nativos de outras plataformas. Conferir com `npm ci --dry-run` em npm 10 e 11. Se `npm audit signatures` falhar com `EMISSINGSIGNATUREKEY`, fixar a versão anterior do pacote em `overrides` (hoje: `@vitest/istanbul-lib-report` 2.1.1) |

## 4. Manutenção de segurança

### 4.1 Trocar a senha de um papel do banco

Papéis com senha: `radar_leitor`, `radar_app`, `radar_email`, `radar_expurgo`, `radar_monitor` e o dono (`radar_owner`, usado só pelo deploy). O backup roda como o usuário `postgres` local, sem senha.

1. No servidor, gere uma senha de **24 caracteres ou mais, aleatórios, só letras e números** (sem aspas e sem `@ : / ? # %`, que quebram a string de conexão): `openssl rand -hex 16`. Não reaproveite senhas e não digite a senha em chats.
2. `sudo -u postgres psql -d radar` e `ALTER ROLE <papel> PASSWORD '<nova senha>';` (o histórico do `psql` fica em `~/.psql_history`: apague a linha depois).
3. Atualize **onde o papel é usado**:

| Papel | Atualizar | Depois |
|---|---|---|
| `radar_leitor` | `DATABASE_URL` em `/etc/radar/radar.env` | `sudo systemctl restart radar` |
| `radar_app` | `DATABASE_URL_APP` em `/etc/radar/radar.env` | `sudo systemctl restart radar` |
| `radar_email` | `DATABASE_URL_EMAIL` em `/etc/radar/tarefas.env` | próximo ciclo do timer |
| `radar_expurgo` | `DATABASE_URL_EXPURGO` em `/etc/radar/tarefas.env` | próximo ciclo |
| `radar_monitor` | `DATABASE_URL_MONITOR` em `/etc/radar/tarefas.env` | próximo ciclo |
| dono do banco | `DATABASE_URL_MIGRACAO` em `/etc/radar/deploy.env` | próximo deploy |

4. Conferir: o painel carrega, o cadastro salva, `/api/diagnostico` com os `checks` em `ok` e o painel `/status/` em "Tudo certo".
5. **Ordem para não derrubar nada:** troque a senha no banco e atualize o arquivo logo em seguida, um papel por vez e fora do pico. Entre as duas etapas o painel dá erro (`radar_leitor`, `radar_app`).

### 4.2 Outros segredos

- **`SESSAO_SEGREDO`:** gerar um valor novo (`openssl rand -hex 32`), gravar em `radar.env` e reiniciar; derruba todas as sessões.
- **Senha de app do Gmail:** gerar outra no Google, atualizar `SMTP_PASS` em `tarefas.env`, confirmar um envio e só então revogar a antiga.
- **Frase do backup (`backup.pass`):** trocar vale **só para backups novos**; guarde as frases antigas no cofre enquanto houver backups feitos com elas (retenção de 14 dias).
- **Chaves de API/MCP:** revogar e criar outra em *Administração*; rotação trimestral recomendada.
- **Token do túnel Cloudflare:** gerado e guardado pelo responsável da conta.

### 4.3 Calendário sugerido

| Frequência | Ação |
|---|---|
| Diária (olhada) | painel `/status/`: estado geral, backup, e-mails, deploy |
| Mensal | teste de restauração em banco descartável (N16); revisar PRs do Dependabot; conferir o expurgo |
| Trimestral | trocar as senhas dos papéis do banco e as chaves de API |
| Quando alguém sair do time | desativar a pessoa em *Usuários e perfis* e revogar as chaves que ela criou ou usava |

### 4.4 Se uma credencial vazar

1. **Banco:** trocar a senha do papel (4.1) imediatamente.
2. **Chave de API/MCP:** revogar em *Administração* e criar outra.
3. **Senha de app do Gmail, token do GitHub ou do Cloudflare:** revogar no painel correspondente e criar outro.
4. **Dados alterados indevidamente:** restaurar pelo backup ([BACKUP.md](BACKUP.md)).
5. Registrar o ocorrido e seguir [SECURITY.md](../SECURITY.md).

### 4.5 Disponibilidade e proteção da `main`

- **Monitor externo (N14):** ligar Zabbix ou Uptime Kuma em `http://10.10.101.172/status/status.json` (alertar quando `estado_geral` ≠ `ok` ou quando `gerado_em` tiver mais de 3 minutos) e em `/healthz`. Quando o alerta chegar, siga [DIAGNOSTICO.md](DIAGNOSTICO.md).
- **Proteção da `main`:** conjunto de regras ativo no GitHub (PR obrigatório, check **CI / CI ok**, *squash*, sem push direto); detalhes e lacunas em [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md).

## 5. Capacidade

Servidor único (VM). Itens a acompanhar no painel `/status/`: disco (o volume é pequeno; backups e dumps ocupam `/var/backups/radar`), memória do serviço (limite de 1 GB no `radar.service`), conexões e tamanho do banco. Banco com cerca de 1.100 oportunidades. Sem alta disponibilidade: o plano de recuperação é o backup ([BACKUP.md](BACKUP.md)).

## 6. Expurgo das oportunidades arquivadas

**O que faz.** Apaga **de vez** as oportunidades arquivadas há **10 dias ou mais**, junto com o histórico de alterações, a fila de e-mail e as chaves de idempotência da API. O monitor de licitações sai em cascata. Quem arquivou e depois **restaurou** nunca é apagado.

**Como funciona.** O `radar-expurgo.timer` roda **todo dia** (03:17), mas a função do banco `expurgar_arquivadas` (migração `030`) só age quando passaram **10 dias** do último registro; o intervalo é do banco, não da agenda. O papel `radar_expurgo` só executa essa função. A retenção mínima é de 7 dias. O registro `expurgo_arquivadas_log` guarda **só contagens**.

**Importante:** o administrador tem **10 dias** para restaurar uma oportunidade arquivada por engano (aba Oportunidades → ver arquivadas). Depois disso só o **backup** recupera.

**Simulação ou apagamento real:** só o valor exato `EXPURGO_REAL=true` em `/etc/radar/tarefas.env` liga o apagamento; qualquer outro valor (ou ausente) é **simulação** (só conta). `EXPURGO_DIAS` (retenção, padrão 10, mínimo 7) e `EXPURGO_INTERVALO_DIAS` (padrão 10) são opcionais. **Confirme o valor no servidor antes de contar com o apagamento** (N6). Para parar de vez: `sudo systemctl disable --now radar-expurgo.timer`.

**Conferir o que já foi feito:** `sudo -u postgres psql -d radar -c "select executado_em, simulacao, oportunidades, historico from expurgo_arquivadas_log order by id desc limit 10;"`. **Se apagou algo por engano:** restaurar do backup mais recente; o apagamento é permanente.

## 7. Referências

- [ONPREM.md](ONPREM.md): instalação e comandos do servidor · [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md): arquitetura atual
- [ARQUITETURA.md](ARQUITETURA.md): regras de negócio, modelo de dados e privilégios · [CADASTRO-OPORTUNIDADES.md](CADASTRO-OPORTUNIDADES.md): especificação do cadastro
- [BACKUP.md](BACKUP.md): backup e restauração · [DIAGNOSTICO.md](DIAGNOSTICO.md): origem dos erros
- [ROADMAP.md](ROADMAP.md): backlog e entregas · [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md): esteira de entrega
- [`db/migrations/`](../db/migrations/): esquema, funções e privilégios · [README.md](../README.md): visão do projeto
