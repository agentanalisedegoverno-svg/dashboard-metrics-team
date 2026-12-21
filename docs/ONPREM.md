# Radar no servidor da empresa (on-prem)

> **Estado (dezembro/2026): servidor instalado e em modo paralelo, pronto para a virada.** O Radar roda em `http://10.10.101.172` (nginx + serviço Node + PostgreSQL 17), com **login local** (e-mail e senha), painel de status em `/status/`, e-mails por SMTP do Gmail, backup local + Veeam e API externa pelo Worker + túnel da Cloudflare. A arquitetura vigente está em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md); o roteiro da virada, em [ONPREM-VIRADA.md](ONPREM-VIRADA.md).
> **Pedido à TI e à gestão (DNS, certificado, Entra ID, rede, SMTP, backup): [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md). Registro do deploy no servidor: [KT-DEPLOY-SERVIDOR-CTC.md](KT-DEPLOY-SERVIDOR-CTC.md).**
>
> **Princípio:** a produção antiga (Cloudflare Pages + Azure) continua intacta até a virada. O servidor novo recebe os dados por um dump final e só vira produção por decisão da gestão (`sudo radar-modo producao --confirmo`). Voltar atrás é reabrir o site antigo (plano em ONPREM-VIRADA).

## 1. Como fica

```text
GitHub (CI, aprovação, release)
   │   o servidor consulta de 5 em 5 min (conexão de SAÍDA, HTTPS) e baixa a versão aprovada
   ▼
Servidor da empresa (10.10.101.172)                         Pessoas (intranet ou internet)
  ┌──────────────────────────────────────────────┐   80     ┌──────────────┐
  │ nginx  ──►  radar (Node, 127.0.0.1:3000)      │◄────────│ navegador    │
  │                      │  login local (e-mail e senha)      └──────────────┘
 │                      ▼
 │                 PostgreSQL 17 (local)  ◄── pg_dump 03:30 ──► Veeam 04:00
 └──────────────────────────────────────────────┘
```

| Peça | Hoje (nuvem) | No servidor da empresa |
|---|---|---|
| Front | Cloudflare Pages | arquivos servidos pelo próprio serviço Node |
| API | Cloudflare Functions | **o mesmo código** das rotas, em um serviço Node (`servidor/servidor.ts`) |
| Login | Cloudflare Access | **login local** (e-mail e senha, hash scrypt no banco; perfil por pessoa), `servidor/senha.ts`. O login Microsoft (Entra ID, `servidor/entra.ts`) existe, mas está **desligado** (ver §6.1.1) |
| Banco | Azure PostgreSQL + Hyperdrive | PostgreSQL 17 local, sem Hyperdrive |
| Deploy | GitHub empurra para o Cloudflare | **o servidor puxa** a release aprovada (`deploy/onprem/puxar.sh`) |
| E-mails, expurgo, monitor | GitHub Actions | tarefas agendadas do systemd no servidor (e-mails pelo SMTP do Gmail) |
| API externa | Cloudflare Pages | Cloudflare **Worker + Tunnel** até `127.0.0.1:3000` (única entrada pela internet) |
| Observabilidade | - | página aberta `/status/` e `/healthz` |
| Planner | GitHub Actions | **fora desta versão** |
| Backup | Actions → Google Drive | `pg_dump` local 4x ao dia + Veeam diário |

O código das rotas, as regras do banco e o front **não foram reescritos**: o pacote do servidor troca só dois módulos (conexão com o banco e verificação de identidade), do mesmo modo que a homologação já faz.

## 2. Fases

| Fase | O que é | Quem | Estado |
|---|---|---|---|
| 1 | Código do servidor, deploy por puxada, scripts, workflow do pacote, este roteiro | Dev | ✅ pronta (este PR) |
| 2 | Preparar o servidor: instalar, criar o banco, nginx, login local, Worker e túnel | Infra + Dev | ✅ feita |
| 3 | **Modo paralelo**: validação com o time; tarefas que enviam/apagam desligadas | Infra + Dev + pré-vendas | ✅ em andamento (a cópia noturna do Azure foi abandonada; a virada usa dump final) |
| 4 | **Virada**: janela curta, dump final, restauração, `radar-modo producao --confirmo`, API externa para o Worker | Gestão decide | ⬜ roteiro em [ONPREM-VIRADA.md](ONPREM-VIRADA.md) |
| 5 | Desligar Cloudflare e Azure depois de alguns dias sem problema | Gestão | ⬜ |

**Prazo do Azure:** o crédito do teste gratuito acaba por volta de 17/12/2026. A migração **não** fica pronta até lá; é preciso converter a assinatura do Azure antes (decisão de custo da gestão). O servidor novo não depende disso para ser preparado.

## 3. Roteiro para a infra (Fase 2)

Pré-requisitos já atendidos pelo servidor entregue: PostgreSQL 17 e acesso SSH interno. Falta confirmar: **Node 22 ou mais novo**, `nginx`, `jq`, `curl`, `psql`/`pg_dump`/`pg_restore` (cliente 17) e **saída HTTPS** para `api.github.com`, `github.com`, `login.microsoftonline.com`, `pncp.gov.br`, `dadosabertos.compras.gov.br` e `smtp.gmail.com:465` (e-mails).

1. **Segurança primeiro:** a senha do usuário `prevendas` foi compartilhada em conversa; **troque-a** e passe a usar chave SSH. Defina o fuso do servidor como `America/Sao_Paulo` (os horários dos agendamentos são do relógio local).
2. **Baixar o primeiro pacote** (público; confira o SHA-256 antes):
   ```bash
   cd /tmp && curl -fsSLO https://github.com/agentanalisedegoverno-svg/dashboard-metrics-team/releases/download/<tag>/radar-<tag>.tar.gz
   curl -fsSLO .../radar-<tag>.tar.gz.sha256 && sha256sum -c radar-<tag>.tar.gz.sha256
   mkdir radar-inst && tar -xzf radar-<tag>.tar.gz -C radar-inst --strip-components=1 && cd radar-inst
   ```
3. `sudo bash deploy/onprem/instalar.sh` (usuários `radar` e `radar-deploy`, pastas, serviços, sudoers mínimo; liga o deploy por puxada, o backup e a cópia do Azure).
4. `sudo bash deploy/onprem/criar-banco.sh` (papéis, esquema e migrações; **gera senhas fortes** e grava em `/etc/radar/*.env`; se o banco já existir, não faz nada).
5. **Registrar o aplicativo no Entra ID** (TI, seção 4) e preencher `/etc/radar/radar.env`: `URL_PUBLICA`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`.
6. **Endereço e certificado:** nome no DNS (por exemplo `radar.ctctech.com.br`) → o servidor; certificado da autoridade certificadora interna (uso só pela intranet) ou público (acesso de fora). Instalar `deploy/onprem/nginx/radar.conf` trocando o nome e os caminhos do certificado.
7. O `radar-puxar.timer` instala a release na sequência (ou rode `sudo -u radar-deploy /opt/radar/bin/puxar.sh`). Conferir: `curl -s http://127.0.0.1:3000/healthz` deve trazer `"ok":true,"banco":true` e a versão.
8. Backup: `sudo systemctl start radar-backup.service` e conferir o arquivo em `/var/backups/radar`. Recomendado criptografar: criar `/etc/radar/backup.pass` (`root:postgres`, 0640) com uma frase longa e guardá-la em cofre **fora** do servidor.

**Cuidado com o Veeam:** copiar o disco de um PostgreSQL em uso pode dar uma cópia inconsistente. Por isso o `pg_dump` roda às 03:30 e os arquivos de `/var/backups/radar` é que valem como backup do banco; peça à infra para **incluir essa pasta no job do Veeam** e fazer um teste de restauração.


> **Nota (dezembro/2026):** esta seção (Entra ID) só vale se a empresa optar por voltar ao login Microsoft, com DNS e https. A produção usa o **login local** (§6.1.1) e **não precisa** de registro no Entra ID.
## 4. Registro no Entra ID (para a TI)

1. Entra ID → **Registros de aplicativo** → **Novo registro**. Nome: `Radar Pré-Vendas`. Tipo de conta: **somente este diretório** (locatário único).
2. **URI de redirecionamento** (plataforma **Web**): `https://<endereço do Radar>/auth/callback`.
3. **Certificados e segredos** → novo segredo do cliente. Anote o **valor** (aparece uma vez) e a **data de validade** (agende a troca antes de vencer).
4. Permissões de API: as padrão (`openid`, `profile`, `email`, delegadas). Não é preciso consentimento de administrador.
5. **Aplicativos empresariais** → Radar Pré-Vendas → Propriedades → **Atribuição necessária = Sim**; em **Usuários e grupos** adicione quem pode usar (um grupo do time de pré-vendas é o ideal).
6. Entregar à infra: **ID do locatário**, **ID do aplicativo (cliente)** e o **segredo**.

Quem não estiver atribuído é barrado pela própria Microsoft. Além disso o servidor só aceita e-mails dos domínios em `ENTRA_DOMINIOS` (padrão `ctctech.com.br`; convidados externos são recusados). As permissões dentro do Radar (administrador, pré-vendas) continuam sendo as da tabela de usuários do banco, como hoje.

## 5. Modo paralelo (Fase 3)

O arquivo `/etc/radar/modo` guarda `paralelo` ou `producao`. Em **paralelo**:

- toda noite às 02:00 o servidor **copia os dados** do Azure para o banco local (`radar-replicar`, só leitura no Azure). Se as migrações dos dois lados forem diferentes, a cópia **para** e avisa;
- e-mails, expurgo e monitor ficam **desligados** (senão as pessoas receberiam e-mails duplicados e o expurgo poderia apagar dados da cópia);
- o que os pilotos gravarem no servidor novo é **descartado** na próxima cópia. É um ambiente de validação.

Pré-requisitos **que dependem de decisão de pessoas** (nenhum foi feito):

- **Liberar o IP do servidor no firewall do Azure** (`177.136.204.146`, ou o IP de saída real): só com aprovação do responsável pela conta. Alternativa sem abrir firewall: gerar o dump no Azure/Cloud Shell e levá-lo ao servidor.
- Um login de **somente leitura** no Azure para o dump (o papel `radar_backup` já serve ao backup atual). A URL vai em `/etc/radar/replica.env` (`DATABASE_URL_AZURE=...`, `root:postgres`, 0640).
- Conferir, **no Azure**, quais papéis têm `BYPASSRLS` (o painel ficou vazio uma vez porque o papel de leitura não tinha) e comparar com o local:
  ```sql
  select rolname, rolbypassrls from pg_roles where rolname like 'radar%' order by 1;
  ```
  O `criar-banco.sh` dá `BYPASSRLS` a `radar_leitor`, `radar_app`, `radar_email`, `radar_expurgo` e `radar_monitor`.

Checklist de validação com o time de pré-vendas: entrar com a conta corporativa; comparar totais do painel (Azure × novo); abrir, filtrar e editar uma oportunidade; exportar/arquivar; conferir a aba Licitações; testar de um navegador de fora do grupo autorizado (deve ser barrado).

## 6. Virada (Fase 4) e volta

**Antes:** última cópia verificada; backup do Azure e do local; janela combinada; comunicação aos usuários; segredo do Entra ID válido; `radar-modo` ainda em `paralelo`.

1. Congelar o uso do Radar atual (aviso aos usuários; opcional: tirar o acesso no Cloudflare Access por alguns minutos).
2. `sudo -u postgres /usr/local/sbin/radar-replicar` (última cópia) e conferir com `sudo -u postgres /usr/local/sbin/radar-comparar` (contagem + checksum por tabela, só leitura; `--rapido` só conta). Só seguir com "Bases equivalentes".
3. `sudo radar-modo producao --confirmo` (desliga a cópia do Azure e liga e-mails e expurgo).
4. Apontar o endereço do Radar (DNS) para o servidor novo, se o nome de teste for diferente do definitivo; atualizar `URL_PUBLICA`, o URI do Entra ID e `APP_URL`.
5. Conferir login, painel, uma gravação e um e-mail de teste.

> **Roteiro detalhado da virada de 16/12/2026 (passo a passo, rollback e pós-virada): [`ONPREM-VIRADA.md`](ONPREM-VIRADA.md).**

### 6.1 Modo intranet sem login (decisão de 16/12/2026)

O link fica **aberto, sem login, só na rede interna/VPN**; nesse modo não há Entra ID nem certificado. Configuração em `/etc/radar/radar.env`:

```
AUTENTICACAO=aberta
ACESSO_ABERTO_EMAIL=radar-intranet@ctctech.com.br   # identidade única registrada como autor das alterações
URL_PUBLICA=http://10.10.101.172                    # EXATAMENTE o endereço que os usuários digitam (as gravações conferem a origem)
SESSAO_SEGREDO=...  DATABASE_URL=...                # como antes (as variáveis ENTRA_* não são usadas)
```

- Só `AUTENTICACAO=aberta` (por extenso) liga o modo; qualquer outro valor mantém o login Microsoft e a exigência de https (falha fechada). O serviço continua escutando só em `127.0.0.1:3000`, atrás do nginx.
- nginx: usar `deploy/onprem/nginx/radar-http.conf` (porta 80 no IP interno) e trocar os blocos `allow` pelas sub-redes reais da VPN/LAN. **A rede é o único controle de acesso.**
- Consequências assumidas: todos compartilham a mesma identidade (histórico não distingue pessoas; sem perfis por pessoa — o perfil é o da conta de `ACESSO_ABERTO_EMAIL` na tabela `usuarios`); tráfego em HTTP dentro da rede; botões "copiar" do navegador podem não funcionar fora de `localhost` (contexto não seguro).
- Voltar ao login Microsoft: remover `AUTENTICACAO`/`ACESSO_ABERTO_EMAIL`, preencher `ENTRA_*`, usar https e `radar.conf`.

### 6.1.1 Modo intranet com login local (`AUTENTICACAO=local`): segregação por pessoa, sem TI

Mantém administrador, editor e visualizador **por pessoa**, sem Entra ID, sem certificado e sem DNS. O perfil continua vindo da tabela `usuarios` (tela Administração → Usuários e perfis); a prova de identidade é e-mail e senha, guardada **só como hash scrypt** em `credenciais_locais` (migração 031, nenhum papel lê a tabela direto).

`/etc/radar/radar.env`: `AUTENTICACAO=local`, `URL_PUBLICA=http://10.10.101.172` (o endereço que as pessoas digitam), `SESSAO_SEGREDO`, `DATABASE_URL`, `DATABASE_URL_APP`. Não usa `ACESSO_ABERTO_EMAIL` nem `ENTRA_*`.

- **Primeira senha (administrador):** `sudo radar-senha pessoa@ctctech.com.br` (a senha é pedida no terminal, não aparece na tela). A pessoa precisa estar ativa e com e-mail em `usuarios`. Faça isso **antes** de trocar para `AUTENTICACAO=local`, senão ninguém entra.
- **Demais pessoas:** o administrador abre *Administração → Usuários e perfis*, clica em **Redefinir** na linha da pessoa e gera uma **senha temporária** (aparece uma vez); a pessoa entra e é obrigada a definir a própria em `/auth/senha`.
- **Trocar a própria senha:** `/auth/senha` (mínimo 10 caracteres). **Esqueceu:** o administrador redefine em *Administração → Usuários e perfis → Redefinir*; sem administrador, `sudo radar-senha`.
- Proteções: 5 falhas por e-mail e 30 por endereço em 10 minutos bloqueiam a entrada; resposta igual para e-mail inexistente e senha errada; POST só da própria origem; o cookie só é `Secure` quando o endereço é https (em http puro a senha trafega em texto claro na rede interna: aceito para intranet/VPN).
- Desativar uma pessoa em `usuarios` impede novo login, mas a sessão já aberta vale até expirar (8 h por padrão, `SESSAO_HORAS`). Mudanças de perfil valem na hora.
- A cópia de dados do Azure **não pode apagar as senhas**: ao copiar, excluir a tabela (`pg_dump --exclude-table-data=credenciais_locais` e esvaziar as demais sem `credenciais_locais`; ver `ONPREM-VIRADA.md`).

### 6.2 Aviso aos usuários (modelo)

> O Radar Pré-Vendas passou a rodar na rede interna da CTC. Novo endereço: **http://10.10.101.172** (acesse conectado à rede da empresa ou à VPN; não há login). O endereço antigo (radar-prevendas.pages.dev) será desativado em DD/MM. Atualize seus favoritos. Dúvidas: [responsável].

**Voltar (enquanto o Azure estiver de pé):** `sudo radar-modo paralelo` e apontar o endereço de volta. Dados gravados no servidor novo depois da virada **não voltam sozinhos** para o Azure; por isso a virada é feita em janela curta e o Azure só é desligado depois de dias sem problema.

### 6.3 Painel de status (observabilidade): `http://10.10.101.172/status/`

Página **aberta, sem login**, só para as redes permitidas no nginx (a mesma restrição do site). Mostra, atualizando a cada 15 s:
- **Serviços:** aplicação, nginx, PostgreSQL e túnel Cloudflare (ativo e desde quando).
- **Sondas ponta a ponta:** healthz do app, conexões prontas do túnel, **API externa pelo Worker** (espera 401 sem chave) e saída para o Gmail.
- **Trabalhadores agendados:** deploy automático, backup, e-mails, expurgo, monitor e o próprio coletor: estado, última execução (resultado e duração) e próxima. Os que só valem em `producao` aparecem como "desligado" no modo paralelo (e o contrário gera "atenção").
- **Servidor:** carga, memória, disco, uptime e gráfico de carga das últimas ~3 h.
- **Banco:** tamanho, conexões (com gráfico), commits por minuto, rollbacks, cache hit, deadlocks e as 20 maiores tabelas (linhas, tamanho, inserções/atualizações/exclusões, último vacuum).

`http://10.10.101.172/status/status.json` traz os mesmos dados para um monitor (Zabbix, Uptime Kuma, script). O campo `estado_geral` é `ok`, `atencao` ou `falha`.

**Como funciona:** `radar-status.timer` roda `radar-status.sh` **a cada minuto** como o usuário `radar`, consulta o systemd e as **visões de estatística** do PostgreSQL com o login só leitura e grava `/var/lib/radar-status/status.json`. O nginx serve esse arquivo e a página estática (`/opt/radar/bin/status-index.html`). **Não passa pelo app nem lê tabelas de dados.** Não sai nada de oportunidades, pessoas, e-mails, segredos ou logs. Se o coletor parar, a página avisa que os dados estão velhos (mais de 3 min).

**Instalar (uma vez, depois que o pacote com este painel estiver no ar):**
```bash
sudo bash /opt/radar/current/deploy/onprem/instalar.sh
sudo cp /opt/radar/current/deploy/onprem/nginx/radar-http.conf /etc/nginx/sites-available/radar.conf
sudo nginx -t && sudo systemctl reload nginx
systemctl list-timers 'radar-status*'     # deve listar o timer
```
Se o `reload` não aplicar, use `sudo systemctl restart nginx`. Conferir: `curl -s http://10.10.101.172/status/status.json | jq .estado_geral`.

A sonda da API externa usa a URL do Worker em `radar-status.service` (`STATUS_API_URL`); apague essa linha para desligar a sonda.

### 6.4 Trocar o endereço (nome em vez do IP) ou usar um prefixo

- **Nome em vez do IP (recomendado):** a TI cria um registro DNS interno apontando para `10.10.101.172` (por exemplo `radar.ctctech.com.br`). No servidor, trocar `URL_PUBLICA` em `/etc/radar/radar.env` e `APP_URL` em `/etc/radar/tarefas.env` para o nome novo, reiniciar (`sudo systemctl restart radar`) e avisar os usuários. **Depois da troca o IP deixa de servir para entrar e salvar** (o servidor só aceita formulários vindos do endereço configurado em `URL_PUBLICA`); por isso troque tudo de uma vez e teste o login antes de avisar. Com um certificado, dá para passar a `https` (nginx/radar.conf); com isso o cookie vira `Secure` e a senha deixa de trafegar em texto claro. Enquanto não houver DNS, cada pessoa pode usar só o IP.
- **Prefixo no caminho (por exemplo `http://10.10.101.172/radar`):** **não é suportado hoje.** O front, os redirecionamentos de login, o cookie e a API assumem a raiz `/`; mudar isso exige alterar o código (base path do front e das rotas) e o nginx. Só vale a pena se o servidor passar a hospedar outras aplicações no mesmo nome; nesse caso é mais simples usar um nome DNS por aplicação.
- A API externa **não depende** desse endereço (entra pelo Worker); trocar o nome interno não a afeta.
## 7. Dia a dia

| Quero... | Comando (no servidor) |
|---|---|
| Ver o estado de tudo | painel `http://10.10.101.172/status/` (§6.3) |
| Ver a versão e a saúde | `curl -s http://127.0.0.1:3000/healthz` |
| Ver o log do serviço | `journalctl -u radar -n 100 --no-pager` |
| Ver o deploy | `journalctl -t radar-puxar -n 50 --no-pager` |
| Publicar uma versão | GitHub → Actions → **Pacote on-prem** → Run workflow → aprovar o environment `onprem`. O servidor instala em até 5 minutos. |
| Reverter | `sudo -u radar-deploy /opt/radar/bin/reverter.sh` (volta o código e **trava** novos deploys) |
| Destravar depois do conserto | `sudo rm /opt/radar/shared/PIN` |
| Ver os agendamentos | `systemctl list-timers 'radar-*'` |
| Backup agora | `sudo systemctl start radar-backup.service` |
| Mudar o modo | `radar-modo` (mostra) / `radar-modo paralelo` / `radar-modo producao --confirmo` |

**Ligar o workflow:** o GitHub só aceita rodar `Pacote on-prem` depois que ele estiver na `main`, e o environment `onprem` precisa existir com **Required reviewers** (Settings → Environments). Sem revisor configurado a etapa **não** pede aprovação.

## 8. Segurança (resumo)

- Só a porta 443 é exposta. O Radar escuta em `127.0.0.1`; o PostgreSQL só escuta localmente.
- **Nada do GitHub entra na rede**: o servidor só baixa. Um PR de fora não executa nada no servidor (não há runner). Só vira versão o que passou no CI, foi gerado pelo workflow, foi **aprovado** no environment `onprem`, teve o SHA-256 conferido e (opcional) a atestação de origem (`RADAR_VERIFICAR_ATESTACAO=1`, exige o GitHub CLI no servidor).
- Os scripts de operação ficam em `/opt/radar/bin` e `/usr/local/sbin`, de propriedade do root: um pacote novo não consegue trocar o programa que o instala.
- Privilégios mínimos: `radar` roda o app, `radar-deploy` só faz o deploy (e só pode reiniciar o serviço e pedir o backup pré-deploy), cada tarefa usa o próprio papel de banco. O login do **dono** do banco fica só em `deploy.env`.
- Sessão: cookie `HttpOnly`, `Secure`, `SameSite=Lax`, assinado (HMAC) e com validade (8 h). Nenhum token da Microsoft vai ao navegador. Escritas continuam exigindo o cabeçalho `x-radar-csrf` e a origem do próprio site.
- Falha fechada: sem configuração completa o serviço nem sobe; sem sessão válida nenhuma rota responde (a API devolve 401; páginas redirecionam ao login).

## 9. O que **não** está nesta fase (pendências)

| Item | Situação |
|---|---|
| **Integração com o Planner** | Fica de fora: hoje é um programa Python (`planner-auto`) com estado criptografado no banco, que roda no GitHub. Precisa de decisão: rodar no servidor (Python + login Microsoft do Planner) ou manter fora. |
| **Monitor de licitações** | Empacotado, mas **desligado**, como na nuvem (`systemctl enable --now radar-monitor.timer` quando decidirem). |
| **ConLicitações** | O token ficou sem IP cadastrado; com o servidor novo existe um **IP público fixo** que pode ser informado à ConLicitações (confirmar o IP de **saída** real do servidor). |
| **Disparo imediato de e-mail ao cadastrar** | Na nuvem o Radar acordava o GitHub na hora; aqui o envio é por tarefa agendada (a cada 5 min). Se precisarem de "na hora", dá para acionar a tarefa direto do serviço (ajuste pequeno, Fase 2). |
| **Cache do painel** | O cache por requisição da Cloudflare não existe aqui (a consulta vai ao banco local, que é rápido). Medir na Fase 3. |
| **Workflows na nuvem** | Backup do Azure, expurgo, e-mails, monitor e migração **seguem como estão** enquanto o Azure for a produção. Depois da virada, desligar os que apontam para o Azure. |
| **Atualização de dependência no servidor** | O servidor não tem `npm`: o pacote traz tudo. Dependências são atualizadas pelo repositório, como hoje. |

## 10. O que foi e o que não foi verificado

**Verificado (15/12/2026, na máquina de desenvolvimento):** build do pacote; testes de sessão e de login Microsoft (validação de assinatura, emissor, público, nonce, `state`, PKCE, domínio, convidado externo, expiração); o servidor sobe; sem sessão a página redireciona para o login Microsoft e a API responde 401; o cabeçalho de identidade do Cloudflare enviado por fora é ignorado; cabeçalhos de segurança aplicados; tipos, lint e os testes do repositório.

**NÃO verificado (precisa do servidor real):** `instalar.sh`, `criar-banco.sh`, `puxar.sh`, `backup-local.sh`, `replicar-azure.sh` e as unidades do systemd contra um PostgreSQL 17 e um Linux de verdade; o fluxo completo de login contra o seu locatário Microsoft; desempenho; a replicação a partir do Azure. Estes scripts foram escritos com cuidado, mas **devem ser rodados primeiro em paralelo**, nunca direto na virada.
