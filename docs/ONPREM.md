# Radar no servidor da empresa (on-prem): instalação e operação

> Atualizado em 28/12/2026. **Produção:** servidor `srv-radar-prevendas` (`http://10.10.101.172`, só rede interna/VPN), versão publicada `onprem-24` (commit `8979aee`). Esta página é o manual do servidor: como ele é montado, configurado, operado e reinstalado. A visão da arquitetura está em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md); a rotina do dia a dia, problemas e troca de senhas em [OPERACAO.md](OPERACAO.md); a entrega (PR até o servidor) em [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md).

## 1. Como fica

```text
GitHub (CI, aprovação, Releases onprem-N-sha)
   │   o servidor consulta de 5 em 5 min (conexão de SAÍDA, HTTPS) e baixa a versão aprovada
   ▼
Servidor da empresa (10.10.101.172)                         Pessoas (rede interna ou VPN)
  ┌───────────────────────────────────────────────┐   80    ┌──────────────┐
  │ nginx ──► radar (Node, 127.0.0.1:3000)         │◄────────│ navegador    │
  │                  │  login local (e-mail e senha)         └──────────────┘
  │                  ▼
  │             PostgreSQL 17 (local) ── pg_dump 4x/dia ──► Veeam 04:00
  └───────────────────────────────────────────────┘
        ▲ cloudflared (túnel de saída) ◄── Worker radar-api-externa ◄── aplicação externa (internet)
```

| Peça | Como é |
|---|---|
| Front e API | arquivos e rotas servidos pelo próprio serviço Node (`servidor/servidor.ts`, `radar.service`); o nginx faz o proxy na porta 80 |
| Login | **login local**: e-mail e senha (hash scrypt no banco), perfil por pessoa (`servidor/senha.ts`). O login Microsoft (Entra ID, `servidor/entra.ts`) existe no código, mas está **desligado** (§6) |
| Banco | PostgreSQL 17 local (`radar`), papéis de mínimo privilégio, migrações aditivas (hoje até a 035) |
| Deploy | **o servidor puxa** a release aprovada (`deploy/onprem/puxar.sh`, `radar-puxar.timer`) |
| E-mails, expurgo, monitor | timers do systemd (e-mails pelo SMTP do Gmail) |
| API externa e MCP | Cloudflare **Worker + Tunnel** até `127.0.0.1:3000`: única entrada pela internet (só `GET`/`POST` em `/api/externo/*`) |
| Observabilidade | página aberta `/status/` e `/healthz` |
| Backup | `pg_dump` local 4x ao dia + Veeam diário |
| Planner | **não roda** ([INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md)) |

## 2. Servidor e pré-requisitos

- Ubuntu Server 24.04 LTS (VM), PostgreSQL 17 (escutando só em `127.0.0.1:5432`), Node 22 ou mais novo, `nginx`, `jq`, `curl`, `psql`/`pg_dump`/`pg_restore` (cliente 17), fuso `America/Sao_Paulo` (os horários dos timers são do relógio local) e NTP ativo.
- Saída HTTPS para `api.github.com`, `github.com`, `pncp.gov.br`, `dadosabertos.compras.gov.br`, `smtp.gmail.com:465` (e-mails) e para a Cloudflare (túnel, porta 7844 de saída). Nenhuma porta de entrada vinda da internet.
- Acesso SSH só pela VPN, com chave. O servidor não tem `npm`: o pacote traz tudo.

## 3. Instalação do zero (ou reinstalação)

1. **Segurança primeiro:** SSH só por chave, senha do usuário operacional trocada, `ufw` com a porta 80 liberada só para as sub-redes do item 1 de [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md).
2. **Baixar o pacote** (a release é pública; confira o SHA-256 antes):
   ```bash
   cd /tmp && curl -fsSLO https://github.com/agentanalisedegoverno-svg/dashboard-metrics-team/releases/download/<tag>/radar-<tag>.tar.gz
   curl -fsSLO .../radar-<tag>.tar.gz.sha256 && sha256sum -c radar-<tag>.tar.gz.sha256
   mkdir radar-inst && tar -xzf radar-<tag>.tar.gz -C radar-inst --strip-components=1 && cd radar-inst
   ```
3. `sudo bash deploy/onprem/instalar.sh`: cria os usuários `radar` e `radar-deploy`, as pastas, os serviços e timers e o `sudoers` mínimo; liga o deploy por puxada e o backup.
4. `sudo bash deploy/onprem/criar-banco.sh`: papéis, esquema e migrações; **gera senhas fortes** e grava em `/etc/radar/*.env`. Se o banco já existir, não faz nada (para banco parcial, `recuperar-banco.sh`).
5. **Configurar o login local** e o endereço em `/etc/radar/radar.env` (§6) e o SMTP em `/etc/radar/tarefas.env` ([EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md)).
6. **nginx:** `sudo cp deploy/onprem/nginx/radar-http.conf /etc/nginx/sites-available/radar.conf`, `ln -sf` em `sites-enabled`, trocar os blocos `allow` pelas sub-redes reais da VPN/rede, `sudo nginx -t && sudo systemctl reload nginx`.
7. **Primeira release:** o `radar-puxar.timer` instala sozinho (ou `sudo -u radar-deploy /opt/radar/bin/puxar.sh`). Conferir: `curl -s http://127.0.0.1:3000/healthz` deve trazer `"ok":true,"banco":true` e a versão.
8. **Backup:** `sudo systemctl start radar-backup.service` e conferir o arquivo em `/var/backups/radar`. Recomendado criptografar: criar `/etc/radar/backup.pass` (`root:postgres`, 0640) com uma frase longa guardada em cofre **fora** do servidor, com custódia de duas pessoas.
9. **Primeiro administrador:** `sudo radar-senha pessoa@ctctech.com.br` (§6).
10. **API externa:** túnel `cloudflared` e Worker `radar-api-externa` conforme [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md); o token do túnel e a conta Cloudflare ficam com o responsável.

**Cuidado com o Veeam:** copiar o disco de um PostgreSQL em uso pode dar uma cópia inconsistente. Por isso o `pg_dump` roda **antes** (03:30) e os arquivos de `/var/backups/radar` é que valem como backup do banco; a pasta precisa estar no job do Veeam, com teste de restauração ([BACKUP.md](BACKUP.md)).

## 4. Arquivos de configuração (`/etc/radar/`)

Todos `root:radar` (ou `root:postgres`) com permissão `0640`. **Segredos nunca vão para o Git nem para chat; não os imprima em tela compartilhada.**

| Arquivo | Para quê |
|---|---|
| `radar.env` | serviço da aplicação: `AUTENTICACAO`, `URL_PUBLICA`, `SESSAO_SEGREDO`, `DATABASE_URL` (papel `radar_leitor`), `DATABASE_URL_APP` (papel `radar_app`) |
| `tarefas.env` | timers: `DATABASE_URL_EMAIL`, `DATABASE_URL_EXPURGO`, `DATABASE_URL_MONITOR`, `APP_URL`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EXPURGO_*` |
| `deploy.env` | deploy por puxada (`RADAR_REPO`, conexão do dono do banco para migrações); só o `radar-deploy` e o root leem |
| `modo` | `paralelo` ou `producao` (§5) |
| `backup.env`, `backup.pass` | opções e frase de criptografia do backup |

## 5. Modos: `producao` e `paralelo`

O arquivo `/etc/radar/modo` guarda o modo (`radar-modo` mostra; `sudo radar-modo producao --confirmo` ou `sudo radar-modo paralelo` troca).

- **`producao` (modo atual):** liga e-mails e expurgo. É o modo normal.
- **`paralelo`:** modo de validação: as tarefas que **enviam** (e-mail) ou **apagam** (expurgo) ficam desligadas, para não duplicar e-mails nem apagar dados de uma cópia. Serve para testar numa instalação nova ou numa restauração. Os scripts de cópia a partir do Azure (`replicar-azure.sh`, `comparar-bases.sh`, `radar-replicar.timer`) pertencem à migração já concluída; o Azure está congelado e **não é mais fonte de dados**.

## 6. Login local (`AUTENTICACAO=local`)

Mantém administrador, editor e visualizador **por pessoa**, sem certificado e sem DNS. O perfil vem da tabela `usuarios` (Administração → Usuários e perfis); a prova de identidade é e-mail e senha, guardada **só como hash scrypt** em `credenciais_locais` (migração 031; nenhum papel de aplicação lê a tabela diretamente).

`/etc/radar/radar.env`: `AUTENTICACAO=local`, `URL_PUBLICA=http://10.10.101.172` (o endereço **exato** que as pessoas digitam: as gravações conferem a origem), `SESSAO_SEGREDO`, `DATABASE_URL`, `DATABASE_URL_APP`.

- **Primeira senha (administrador):** `sudo radar-senha pessoa@ctctech.com.br` (a senha é pedida no terminal e não aparece). A pessoa precisa estar ativa e com e-mail em `usuarios`.
- **Demais pessoas:** o administrador abre *Administração → Usuários e perfis*, clica em **Redefinir** e gera uma **senha temporária** (aparece uma vez); a pessoa entra e define a própria em `/auth/senha` (mínimo 10 caracteres). Passo a passo: [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md).
- **Esqueceu a senha:** o administrador redefine; sem administrador disponível, `sudo radar-senha`.
- **Proteções:** 5 falhas por e-mail e 30 por endereço em 10 minutos bloqueiam a entrada; resposta igual para e-mail inexistente e senha errada; POST só da própria origem; escritas exigem `x-radar-csrf`; o cookie só é `Secure` quando o endereço é https. Em `http` puro a senha trafega sem criptografia **na rede interna/VPN** (risco aceito; ver §8).
- Desativar uma pessoa impede novo login, mas a sessão já aberta vale até expirar (8 h por padrão, `SESSAO_HORAS`). Mudanças de perfil valem na hora.
- **Restaurar ou copiar dados para o servidor não pode apagar `credenciais_locais`:** as senhas só existem aqui.
- **Emergência (login local com defeito):** só na rede interna, trocar em `radar.env` para `AUTENTICACAO=aberta` e `ACESSO_ABERTO_EMAIL=<e-mail de um administrador cadastrado>` e reiniciar (`sudo systemctl restart radar`). Nesse modo **não há login** e a rede é o único controle de acesso; **volte para `local` assim que resolver**. Só o valor exato `aberta` liga o modo.
- **Login Microsoft (Entra ID), desligado:** só volta com DNS, https e o registro do aplicativo na TI (redirecionamento `https://<endereço>/auth/callback`, variáveis `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, `AUTENTICACAO` diferente de `local`). Item opcional N26 do [ROADMAP.md](ROADMAP.md).

## 7. Painel de status: `http://10.10.101.172/status/`

Página **aberta, sem login**, só para as redes permitidas no nginx (a mesma restrição do site). Atualiza a cada 15 s e mostra:

- **Serviços:** aplicação, nginx, PostgreSQL e túnel Cloudflare (ativo e desde quando).
- **Sondas ponta a ponta:** `healthz` do app, conexões prontas do túnel, **API externa pelo Worker** (espera 401 sem chave) e saída para o Gmail.
- **Trabalhadores agendados:** deploy, backup, e-mails, expurgo, monitor e o próprio coletor: estado, última execução (resultado e duração) e próxima. Os que só valem em `producao` aparecem como "desligado" no modo paralelo.
- **Servidor:** carga, memória, disco, uptime e gráfico de carga das últimas ~3 h.
- **Banco:** tamanho, conexões, commits por minuto, rollbacks, cache hit, deadlocks e as 20 maiores tabelas.

`http://10.10.101.172/status/status.json` traz os mesmos dados para um monitor (Zabbix, Uptime Kuma, script); o campo `estado_geral` é `ok`, `atencao` ou `falha`.

**Como funciona:** `radar-status.timer` roda `radar-status.sh` **a cada minuto** como o usuário `radar`, consulta o systemd e as **visões de estatística** do PostgreSQL com o login só leitura e grava `/var/lib/radar-status/status.json`. O nginx serve esse arquivo e a página estática (`/opt/radar/bin/status-index.html`). **Não passa pelo app nem lê tabelas de dados**: não sai nada de oportunidades, pessoas, e-mails, segredos ou logs. Se o coletor parar, a página avisa que os dados estão velhos (mais de 3 min). A sonda da API externa usa a URL do Worker em `radar-status.service` (`STATUS_API_URL`).

Se mudar a configuração do nginx: `sudo nginx -t && sudo systemctl reload nginx` (se o `reload` não aplicar, `sudo systemctl restart nginx`).

## 8. Endereço (nome em vez do IP) e HTTPS

- **Hoje:** `http://10.10.101.172`, sem DNS e sem certificado (pedido à TI pendente: [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md); item N18 do roadmap).
- **Nome em vez do IP (recomendado):** a TI cria um registro DNS interno apontando para `10.10.101.172` (por exemplo `radar.ctctech.com.br`). No servidor, trocar `URL_PUBLICA` em `/etc/radar/radar.env` e `APP_URL` em `/etc/radar/tarefas.env` para o nome novo, reiniciar (`sudo systemctl restart radar`) e avisar os usuários. **Depois da troca o IP deixa de servir para entrar e salvar** (o servidor só aceita formulários vindos do endereço de `URL_PUBLICA`): troque tudo de uma vez e teste o login antes de avisar. Com certificado, usar `nginx/radar.conf` e `https`: o cookie vira `Secure` e a senha deixa de trafegar em texto claro.
- **Prefixo no caminho (`/radar`):** **não é suportado**. O front, os redirecionamentos de login, o cookie e a API assumem a raiz `/`.
- A API externa **não depende** desse endereço (entra pelo Worker).

## 9. Dia a dia (comandos no servidor)

| Quero... | Comando |
|---|---|
| Ver o estado de tudo | painel `http://10.10.101.172/status/` |
| Ver a versão e a saúde | `curl -s http://127.0.0.1:3000/healthz` |
| Ver o log do serviço | `journalctl -u radar -n 100 --no-pager` |
| Ver o deploy | `journalctl -t radar-puxar -n 50 --no-pager` |
| Publicar uma versão | GitHub → Actions → **Pacote on-prem** → Run workflow (só a partir da `main`) → um revisor aprova o ambiente `onprem`; o servidor instala em até 5 minutos ([GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md)) |
| Reverter | `sudo -u radar-deploy /opt/radar/bin/reverter.sh` (volta o código e **trava** novos deploys) |
| Destravar depois do conserto | `sudo rm /opt/radar/shared/PIN` |
| Ver os agendamentos | `systemctl list-timers 'radar-*'` |
| Backup agora | `sudo systemctl start radar-backup.service` |
| Definir ou trocar senha | `sudo radar-senha <e-mail>` |
| Ver ou mudar o modo | `radar-modo` / `sudo radar-modo producao --confirmo` |

Se a versão nova não responder em `/healthz` (versão e banco) em 60 s, a puxada **volta sozinha** para a anterior e grava `/opt/radar/shared/PIN`, que trava novos deploys até uma pessoa liberar.

## 10. Segurança (resumo)

- Só a API externa é exposta, pelo Worker; o Radar escuta em `127.0.0.1` e o PostgreSQL só escuta localmente. O túnel é de saída.
- **Nada do GitHub entra na rede**: o servidor só baixa. Um PR de fora não executa nada no servidor (não há runner). Só vira versão o que passou no CI, foi gerado pelo workflow, foi **aprovado** no ambiente `onprem`, teve o SHA-256 conferido e (opcional) a atestação de origem (`RADAR_VERIFICAR_ATESTACAO=1`, exige o GitHub CLI no servidor).
- Os scripts de operação ficam em `/opt/radar/bin` e `/usr/local/sbin`, de propriedade do root: um pacote novo não consegue trocar o programa que o instala.
- Privilégios mínimos: `radar` roda o app, `radar-deploy` só faz o deploy (e só pode reiniciar o serviço e pedir o backup pré-deploy), cada tarefa usa o próprio papel de banco. O login do **dono** do banco fica só em `deploy.env`.
- Sessão: cookie `HttpOnly`, assinado (HMAC), validade de 8 h; escritas exigem `x-radar-csrf` e a origem do próprio site.
- Falha fechada: sem configuração completa o serviço nem sobe; sem sessão válida nenhuma rota responde (a API devolve 401; páginas redirecionam ao login).
- Pendências de segurança do servidor (rotação de segredos, sub-redes do nginx, chave SSH do assistente de implantação): [ROADMAP.md](ROADMAP.md) (N8, N9, N10).

## 11. O que não faz parte da versão atual

| Item | Situação |
|---|---|
| Integração com o Planner | não roda; decisão pendente (N24) |
| Monitor de licitações (PNCP) | empacotado, **desligado** (`sudo systemctl enable --now radar-monitor.timer` para ligar; N25) |
| ConLicitações | exige IP de saída autorizado pelo fornecedor; o IP de saída do servidor é o da empresa (revalidar; N27) |
| E-mail imediato ao cadastrar | o envio é por timer, no próximo ciclo (até 5 minutos) |
| Cache do painel | não existe aqui (a consulta vai ao banco local, que é rápido) |
| Atualizar dependências | pelo repositório (o servidor não tem `npm`) |

Para a reinstalação ou a recuperação do banco a partir de um backup, veja [BACKUP.md](BACKUP.md) e [ONPREM-VIRADA.md](ONPREM-VIRADA.md) (validação e emergência).
