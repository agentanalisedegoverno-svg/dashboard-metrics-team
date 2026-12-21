# Radar: roteiro da virada para o servidor da empresa

> Atualizado em 16/12/2026. A produção passa de **Cloudflare Pages + Azure PostgreSQL** para **`http://10.10.101.172`** (intranet/VPN, **login local por e-mail e senha**, banco local) e a API externa passa a entrar pelo **Worker da Cloudflare + túnel**. Pré-requisitos já cumpridos: release `onprem-7` no ar com `AUTENTICACAO=local`, dados copiados do Azure em 16/12 13:32 (1098 oportunidades), login local testado, túnel `radar-onprem` conectado, Worker `radar-api-externa` publicado.
>
> Onde rodar: **[S]** terminal do servidor (`prevendas@srv-radar-prevendas`); **[A]** Azure; **[G]** GitHub; **[C]** Cloudflare; **[X]** quem executa a comunicação; **[I]** quem mantém a outra solução que envia oportunidades pela API.
>
> Manuais de apoio: [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md) (API) e [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md) (usuários e senhas).

> **Registro da virada (16/12/2026):** site antigo congelado às ~17:35 (Cloudflare Access: política "Time CTC Tech" removida do app Radar Pré-Vendas e bypass da API externa removido; para desfazer, reanexar as duas políticas). Dump final do Azure às 17:40 (571 KB) e restauração no servidor: **1102 oportunidades**, 2 chaves de API, 1 senha preservada. Workflows desativados no GitHub: Enviar e-mails, Expurgo, Monitoramento, Planner, Backup do banco, Backup no Supabase, Teste de restauração, Vigia do backup, Migrar banco, Testes de carga e segurança (ficam ativos: CI, CodeQL, Pacote on-prem, Pipeline). Fila de e-mails vazia; `sudo radar-modo producao --confirmo` executado às ~17:46; painel `/status/` em "ok". **Pendente:** senhas temporárias das pessoas, teste real de e-mail, a outra solução trocar a URL da API (envio diário ao meio-dia), validação com visualizador, pendências de segurança do item 10.

## 0. Antes de começar (10 min)

- [ ] Homologação sem pendência bloqueante. Anotar ajustes pequenos para depois.
- [ ] **Login:** cada administrador entrou ao menos uma vez com a senha definida (`sudo radar-senha <email>`). As demais pessoas ganham senha temporária depois da virada (item 3).
- [ ] **Painel de status** no ar: abrir `http://10.10.101.172/status/` e conferir o selo **"Tudo certo"** (ver [ONPREM.md](ONPREM.md) §6.3). Se `estado_geral` não for `ok`, resolver **antes** de começar. Deixar a página aberta durante toda a janela: é o seu acompanhamento.
- [ ] **API:** túnel `Healthy` no Cloudflare e `systemctl is-active cloudflared` = `active` no servidor. Teste: `curl -s -o /dev/null -w '%{http_code}\n' https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/campos` deve dar `401` (e não `502`).
- [ ] **[I]** avisado da janela e da nova URL (item 5). Combinar que a solução **pare de enviar** durante a janela.
- [ ] Janela combinada e comunicada (modelo de aviso em [ONPREM.md](ONPREM.md) §6.2). Duração prevista: 20 a 30 min.
- [ ] Credencial do admin do Azure para o dump. Quem digita é você; não passa por chat.
- [ ] **Senha de app do Gmail** gerada para a conta que envia os e-mails (item 3.1). Planner fica fora desta versão.

## 1. Congelar o sistema antigo [C] [I]

Para ninguém gravar no Azure durante a cópia:
1. **[I]** pausa o envio de oportunidades pela API para o endereço antigo.
2. Avisar a equipe e pausar o acesso ao `radar-prevendas.pages.dev` (Cloudflare Zero Trust → Access → Applications → Radar → desativar a política ou o aplicativo). Isso bloqueia também o caminho antigo da API (Bypass).

**Esse é o ponto sem volta fácil**: tudo o que for gravado no site antigo depois do dump se perde.

## 2. Cópia final dos dados [S]

> **Não apagar as senhas.** As senhas dos usuários ficam na tabela `credenciais_locais`, que **só existe no servidor novo**. O dump a exclui (`--exclude-table-data=credenciais_locais`) e o restore **não pode esvaziá-la**. O `radar-replicar` do repositório já foi corrigido; o script de restauração abaixo também.

**2.1 Dump** (pede a senha do admin do Azure; não aparece na tela):

```bash
pg_dump "host=radar-prevendas-pg.postgres.database.azure.com port=5432 dbname=radar user=radaradmin sslmode=require" \
  --data-only --format=custom --no-owner --no-privileges \
  --exclude-table-data=schema_migracoes --exclude-table-data=credenciais_locais \
  --file=/tmp/azure-dados.dump && chmod 644 /tmp/azure-dados.dump && ls -lh /tmp/azure-dados.dump
```

O arquivo deve ter algumas centenas de KB ou mais.

**2.2 Script de restauração.** Cole inteiro no terminal (cria `/tmp/restaurar-dump.sh`; roda só em modo `paralelo`):

```bash
cat > /tmp/restaurar-dump.sh <<'EOF'
#!/usr/bin/env bash
# Restaura o dump de DADOS do Azure no banco local "radar". NÃO toca em credenciais_locais (senhas).
set -euo pipefail
DUMP=/tmp/azure-dados.dump
[ "$(tr -d '[:space:]' < /etc/radar/modo)" = "paralelo" ] || { echo "Recusado: modo não é paralelo."; exit 1; }
[ -s "$DUMP" ] || { echo "Dump não encontrado."; exit 1; }
pg_restore -l "$DUMP" >/dev/null || { echo "Dump inválido."; exit 1; }
echo "Esvaziando as tabelas locais (menos schema_migracoes e credenciais_locais)..."
psql -d radar -v ON_ERROR_STOP=1 -q <<'SQL'
do $$
declare lista text;
begin
  select string_agg(format('%I.%I', schemaname, tablename), ', ') into lista
  from pg_tables where schemaname = 'public' and tablename not in ('schema_migracoes', 'credenciais_locais');
  if lista is not null then execute 'truncate ' || lista || ' restart identity cascade'; end if;
end $$;
SQL
echo "Restaurando..."
pg_restore --dbname=radar --data-only --disable-triggers --no-owner --exit-on-error "$DUMP"
psql -d radar -q -c 'analyze'
echo "Oportunidades locais: $(psql -d radar -At -c 'select count(*) from oportunidades')"
echo "Senhas preservadas: $(psql -d radar -At -c 'select count(*) from credenciais_locais')"
echo "Chaves de API: $(psql -d radar -At -c 'select count(*) from api_clientes')"
echo "Concluído em $(date '+%F %T')."
EOF
sudo -u postgres bash /tmp/restaurar-dump.sh
shred -u /tmp/azure-dados.dump /tmp/restaurar-dump.sh
```

**Conferir:**
- `Oportunidades locais: N` igual à contagem do Azure no momento do congelamento. Se divergir, **não seguir**: refazer o dump.
- `Senhas preservadas` com o mesmo número de antes (pelo menos os administradores).
- `Chaves de API` maior que zero: é o que mantém a chave da outra solução valendo.

> **Efeito colateral:** a cópia **substitui** `usuarios` e todo o resto pelos dados do Azure. Pessoas cadastradas só no servidor novo (por exemplo `radar-intranet@ctctech.com.br`) somem de *Usuários e perfis*; as senhas delas ficam órfãs na tabela e voltam a valer se a pessoa for cadastrada de novo com o mesmo e-mail. Confira no item 3 que todos os administradores continuam na lista.

## 3. Perfis e senhas [S] [Radar]

1. Entrar em `http://10.10.101.172` com o seu e-mail e a sua senha. Se não entrar (e-mail fora de *Usuários e perfis* ou sem senha), no servidor: `sudo radar-senha seu.email@ctctech.com.br`.
2. *Administração → Usuários e perfis*: conferir que **todas as pessoas e perfis** estão corretos (administrador, editor, visualizador).
3. Para cada pessoa sem senha: em *Administração → Usuários e perfis*, clicar em **Redefinir** na linha da pessoa e gerar a **senha temporária** e entregar por canal seguro. No primeiro acesso a pessoa define a própria (`/auth/senha`).
4. Remover ou desativar `radar-intranet@ctctech.com.br` se ainda existir (era do modo sem login).

Procedimento completo: [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md).

## 3.1 E-mails pelo Gmail [S]

Decisão de 16/12/2026: continuar usando o **SMTP do Google** (`smtp.gmail.com:465`), o mesmo que o Radar usa hoje pelo GitHub. O servidor já alcança as portas 465 e 587 do Google. **Planner está fora desta versão.** Faça isto **antes** do item 4: ao virar para `producao`, o timer `radar-emails.timer` (a cada 5 minutos) começa a enviar de verdade.

**1. Conta e senha de app [Google]**
- A conta que envia hoje é a do secret `SMTP_USER` (GitHub → Settings → Secrets and variables → Actions; o nome do secret aparece, o valor não). Se não souber qual é, use uma conta de serviço da CTC no Google Workspace.
- Em *Conta Google → Segurança → Verificação em duas etapas → Senhas de app*, gere uma **senha de app nova** (16 caracteres). A antiga do GitHub pode ser revogada **depois** que o servidor estiver enviando.
- Essa senha é sua: **não passa por chat**.

**2. Preencher no servidor [S]**
```bash
sudoedit /etc/radar/tarefas.env
```
Preencher estas linhas (o resto fica como está):
```
APP_URL=http://10.10.101.172
SMTP_USER=conta.que.envia@ctctech.com.br
SMTP_PASS=<senha de app de 16 caracteres, sem espaços>
SMTP_FROM=Radar Pré-Vendas <conta.que.envia@ctctech.com.br>
```
- **`APP_URL` é obrigatório.** Se ficar vazio, os links dos e-mails apontam para o site antigo (`radar-prevendas.pages.dev`), que sai do ar.
- `SMTP_FROM` é opcional. O Gmail pode reescrever o remetente se não for a própria conta ou um alias verificado.
- Só mude `SMTP_HOST`/`SMTP_PORT` se trocar de provedor (padrão: `smtp.gmail.com` / `465`).
- O arquivo é `root:radar` com permissão `0640`: não alargue a permissão.

**3. Testar sem enviar [S]**
```bash
sudo -u radar bash -c 'set -a; . /etc/radar/tarefas.env; set +a; node /opt/radar/current/app/tarefas/enviar-emails.mjs --simular'
```
Imprime só contagens (o que seria enviado), sem enviar e sem gravar. Se der erro de conexão com o banco, o `DATABASE_URL_EMAIL` está errado.

**4. Teste real, um e-mail só [S]**
Só depois de virar o modo (item 4), crie ou edite uma oportunidade de teste e aguarde até 5 minutos. Confirme na caixa de entrada: remetente, link (deve abrir `http://10.10.101.172/...`) e conteúdo. Acompanhe com:
```bash
journalctl -u radar-emails -n 30 --no-pager
```
Erro `Invalid login` ou `535`: a senha de app está errada ou a conta não tem verificação em duas etapas. `ETIMEDOUT`: a saída para o Google está bloqueada (a TI precisa liberar 465/587).

**5. Limites e cuidados**
- Contas Gmail pessoais têm limite diário de envio baixo; Workspace é mais estável.
- O e-mail **não sai na hora** ao cadastrar (no Azure o Radar acordava o GitHub): sai no próximo ciclo do timer, em até 5 minutos.
- O workflow `enviar-emails.yml` do GitHub **precisa estar desativado** (item 6), senão sai e-mail duplicado.
- Depois de tudo funcionando, revogar a senha de app antiga e apagar os secrets `SMTP_*` do GitHub.

## 4. Virar o modo [S]

```bash
sudo radar-modo producao --confirmo
radar-modo                       # deve mostrar: Modo atual: producao
```

**No painel `/status/` (aguarde até 1 min):** o campo **modo** passa a `producao`; "Envio de e-mails" e "Expurgo" saem de *Desligado* e viram **OK** (a primeira execução de e-mails pode levar até 5 min; antes disso aparece *Aguardando*). "Cópia do Azure" continua *Desligado*. Qualquer **Atenção** ou **Falha** aqui é a pista do que corrigir.

Isso desliga a cópia noturna do Azure (que apagaria dados reais) e liga **e-mails e expurgo** locais. Pendências ligadas a isso:

- **E-mails:** só funcionam com o item 3.1 concluído (`APP_URL`, `SMTP_USER`, `SMTP_PASS`). Sem isso, o timer falha e **ninguém recebe aviso**. Se por algum motivo não der para configurar na janela, desligar: `sudo systemctl disable --now radar-emails.timer` e avisar a equipe.
- **Expurgo:** apaga definitivamente oportunidades arquivadas após o prazo (`EXPURGO_DIAS`). Conferir que `EXPURGO_REAL` está como se espera antes de deixar rodando.
- **Monitor de licitações e Planner:** seguem desligados (fase 2).

## 5. Reapontar a API externa [I]

Só **depois** da restauração (item 2) e do modo `producao` (item 4): uma chamada recebida antes seria apagada pela cópia.

1. **[I]** troca a URL base de `https://radar-prevendas.pages.dev/api/externo` para `https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo`. **A chave não muda**: o hash dela veio no dump (`api_clientes`).
2. **[I]** confirma que usa **`POST`** (o `PUT` devolve `405`).
3. **[I]** faz uma chamada com `?simular=true` e confere `200` com `"simulado": true`.
4. **[I]** reenvia o que ficou pendente na janela. Com `Idempotency-Key` não há duplicidade.
5. **[S]** confirmar a chegada: `journalctl -u radar -n 50 --no-pager` e, no Radar, a oportunidade com autor `api:<aplicação>`.

Passo a passo para quem integra: [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md).

**Acompanhar:** a sonda **"API externa (Worker → túnel → app)"** do painel `/status/` testa esse caminho a cada minuto (espera 401 sem chave). Verde = o caminho está de pé; vermelho = ver abaixo.

**Se a API responder `502`:** o túnel ou o servidor está fora do ar. No servidor: `systemctl is-active cloudflared` (se não for `active`: `sudo systemctl restart cloudflared`) e `curl -s http://127.0.0.1:3000/healthz`. No Cloudflare, *Networking → Tunnels → `radar-onprem`* deve estar **Healthy**.

## 6. Desligar o que ainda aponta para o Azure [G]

Para não duplicar e-mails nem agir sobre uma base velha, desativar em GitHub → Actions → cada workflow → "Disable workflow":

| Workflow | Motivo |
|---|---|
| Enviar e-mails (`enviar-emails.yml`) | passa a rodar no servidor; senão sai e-mail duplicado e de base antiga |
| Expurgo de arquivadas | idem |
| Planner / Monitoramento de licitações | fora da fase 1; usam o Azure |
| Backup do banco / verificar backup / restore-test / testes não funcionais | leem o Azure; o backup agora é o do servidor (`pg_dump` a cada 6 h + Veeam) |

**Não desativar:** CI, CodeQL, Pacote on-prem.

**Atenção ao `Pipeline`:** ele publica o site antigo no Cloudflare e aplica migrações **no Azure**. Há uma execução parada aguardando a aprovação do ambiente *Production*: **não aprovar** (levaria a migração `031` ao Azure e publicaria o site antigo). Cancelar a execução ou pausar o workflow `Pipeline` depois da virada.

## 7. Validar [S ou estação na VPN]

1. `curl -s http://10.10.101.172/healthz` → `ok`, `banco: true`, `versao: onprem-N-…`.
2. Abrir `http://10.10.101.172`, entrar com e-mail e senha; conferir total de oportunidades, abrir uma, editar e salvar um campo de teste (reverter depois) e ver o histórico.
3. Entrar com um usuário **visualizador** e conferir que não consegue editar.
4. `systemctl list-timers 'radar-*'` → backup e puxar ativos; replicar **não** deve aparecer.
5. `systemctl is-active cloudflared` → `active`.
6. **Painel `http://10.10.101.172/status/`** (pode substituir vários dos itens acima): selo **"Tudo certo"**; serviços, sondas (healthz, túnel, **API externa pelo Worker**, Gmail) e trabalhadores esperados em **OK**; no **Banco**, o número de conexões e os *commits por minuto* mudando conforme alguém usa o Radar; em *Maiores tabelas*, `oportunidades` com a contagem esperada. Mesmo dado em `http://10.10.101.172/status/status.json` (`estado_geral`).
7. Primeiro backup pós-virada: `ls -lt /var/backups/radar | head`. **O backup precisa incluir `credenciais_locais`** (as senhas só existem aqui).

## 8. Comunicar [X]

Enviar o aviso (modelo em [ONPREM.md](ONPREM.md) §6.2, ajustado para **login com e-mail e senha**) com `http://10.10.101.172`, a regra de VPN e como receber a senha temporária. Trocar favoritos. O endereço antigo deve ser desativado em data combinada.

## 9. Voltar atrás (rollback)

- **Até o item 2:** nada mudou para os usuários: reabrir o Access no Cloudflare e a outra solução volta a enviar ao endereço antigo.
- **Depois do item 4:** os dados gravados no servidor novo **não voltam sozinhos** para o Azure. Voltar só é viável se o Azure continuar ativo; **o crédito de teste acaba em 17/12/2026** (a suspensão derruba o site antigo e a base do Azure). Por isso, **não contar com rollback** depois de 17/12.
- Para voltar ao modo de cópia no servidor: `sudo radar-modo paralelo` (a próxima cópia **apaga** os dados locais, menos as senhas; só usar antes de gravar algo real).
- **Login local com problema:** modo de emergência sem login, só na rede interna: em `/etc/radar/radar.env` trocar para `AUTENTICACAO=aberta` e `ACESSO_ABERTO_EMAIL=<e-mail de um administrador cadastrado>` e `sudo systemctl restart radar.service`. **Voltar para `local` assim que resolver.**

## 10. Depois da virada (dias seguintes)

- [ ] **Monitoramento contínuo:** ligar um monitor (Zabbix, Uptime Kuma ou similar) em `http://10.10.101.172/status/status.json` alertando quando `estado_geral` for diferente de `ok` ou quando `gerado_em` ficar com mais de 3 minutos. Combinar quem recebe o alerta. Olhar o painel nos primeiros dias, principalmente e-mails, backup e *commits por minuto* do banco.
- [ ] Painel `/status/` e as demais rotas: trocar os `allow` genéricos do nginx pelas sub-redes da VPN (vale também para `/status/`, que é aberto sem login).
- [ ] Backup do servidor conferido (arquivo diário e ponto no Veeam, com **teste de restauração**, incluindo as senhas).
- [ ] Todas as pessoas com senha própria; senhas temporárias não usadas, regeneradas.
- [ ] Chave de teste de API (se criada) **revogada**; chaves ativas conferidas em *Administração → API*.
- [ ] Sub-redes da VPN no nginx (trocar os `allow` genéricos), `ufw` por sub-rede, senha do `prevendas` trocada e SSH só por chave.
- [ ] Remover a chave `claude-radar-onprem` de `~prevendas/.ssh/authorized_keys`.
- [ ] Azure: guardar um dump final (`pg_dump -Fc`) fora do servidor antes de a assinatura ser suspensa; depois remover regras de firewall abertas e a role `radar_replica` (criada com senha fraca, **apagar ou trocar**).
- [ ] Redefinir/rotacionar segredos que passaram pelo chat ou por captura de tela (`SESSAO_SEGREDO`, senhas `radar_leitor`/`radar_app`).
- [ ] Worker e túnel: manter o servidor `cloudflared` monitorado; guardar quem é o dono da conta Cloudflare.
- [ ] E-mails conferidos (chegou, link correto); senha de app antiga revogada e secrets `SMTP_*` do GitHub apagados.
- [ ] Fase 2: Planner, monitor e ConLicitações (IP de saída `177.136.204.92`).

## Resumo em uma tela

1. [C][I] congelar o site antigo e pausar a API → 2. [S] dump (sem `credenciais_locais`) + restauração (sem esvaziá-la) + conferência → 3. [S] perfis e senhas → 3.1 [S] e-mails (`APP_URL` e SMTP do Gmail em `tarefas.env`, teste `--simular`) → 4. [S] `radar-modo producao --confirmo` → 5. [I] reapontar a API para o Worker (mesma chave, `POST`) → 6. [G] desativar workflows que usam o Azure (e **não aprovar** o `Pipeline`) → 7. validar (painel `/status/` em "Tudo certo") → 8. avisar a equipe. Durante toda a janela, manter o painel `/status/` aberto.
