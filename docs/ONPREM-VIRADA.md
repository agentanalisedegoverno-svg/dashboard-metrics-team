# Virada para o servidor da empresa: registro, validação e emergência

> Atualizado em 28/12/2026. **A virada foi concluída em 16/12/2026.** Este documento deixou de ser um roteiro: guarda só o que ainda serve (o registro resumido do que foi feito, o roteiro de **validação** do servidor, o que fazer em **emergência** e as **pendências de segurança** que continuam abertas). O passo a passo da operação está em [ONPREM.md](ONPREM.md) e [OPERACAO.md](OPERACAO.md); a arquitetura, em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md).

## 1. O que foi feito (16/12/2026)

- O sistema antigo (Cloudflare Pages + Access, Azure PostgreSQL) foi **congelado** às ~17:35, com o acesso fechado; ele **não faz mais parte da arquitetura** e não há plano de volta a ele.
- Dump final de dados do Azure às 17:40, restaurado no servidor: **1102 oportunidades**, chaves de API e a senha já existente preservadas (a tabela `credenciais_locais` nunca é esvaziada).
- `radar-modo producao --confirmo` executado às ~17:46; painel `/status/` em "ok".
- A API externa passou a entrar pelo Worker `radar-api-externa` + túnel (a chave da outra solução não mudou; só a URL base e o método `POST`).
- Os workflows que apontavam para o Azure foram desativados no GitHub (e-mails, expurgo, monitor, Planner, backups para o Drive e o Supabase, teste de restauração, vigia, migração e testes de carga). Ficam ativos: CI, CodeQL e Pacote on-prem.
- E-mails passaram para o `radar-emails.timer` com SMTP do Gmail ([EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md)).

## 2. Validar o servidor (depois de uma instalação, restauração ou mudança grande)

1. `curl -s http://10.10.101.172/healthz`: `ok`, `banco: true`, `versao: onprem-N-...`.
2. Abrir `http://10.10.101.172`, entrar com e-mail e senha, conferir o total de oportunidades, abrir uma, editar e salvar um campo de teste (reverter depois) e ver o histórico.
3. Entrar com um usuário **visualizador** e conferir que não consegue editar.
4. `systemctl list-timers 'radar-*'`: puxar, backup, e-mails, expurgo e status ativos; o `radar-replicar` não deve estar ativo.
5. `systemctl is-active cloudflared` = `active` e, no Cloudflare, o túnel `radar-onprem` **Healthy**. A API externa deve responder `401` sem chave (`curl -s -o /dev/null -w '%{http_code}\n' https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/campos`); `502` indica túnel ou servidor fora do ar (`sudo systemctl restart cloudflared` e `curl -s http://127.0.0.1:3000/healthz`).
6. **Painel `http://10.10.101.172/status/`**: selo "Tudo certo"; serviços, sondas (healthz, túnel, API externa pelo Worker, Gmail) e trabalhadores em OK; em *Banco*, conexões e commits por minuto mudando conforme o uso; em *Maiores tabelas*, `oportunidades` com a contagem esperada.
7. Backup: `ls -lt /var/backups/radar | head`; o arquivo precisa incluir `credenciais_locais` (as senhas só existem no servidor).
8. E-mail: crie e arquive uma oportunidade de teste e confira remetente e link (`http://10.10.101.172/...`); `journalctl -u radar-emails -n 30 --no-pager`.

## 3. Emergência e reversão

- **Versão nova com defeito:** `sudo -u radar-deploy /opt/radar/bin/reverter.sh` volta o código anterior e **trava** novos deploys; depois do conserto, `sudo rm /opt/radar/shared/PIN`. As migrações são aditivas: o banco não precisa voltar.
- **Login local com defeito:** modo de emergência sem login, só na rede interna: em `/etc/radar/radar.env` usar `AUTENTICACAO=aberta` e `ACESSO_ABERTO_EMAIL=<e-mail de um administrador cadastrado>` e `sudo systemctl restart radar`. **Volte para `local` assim que resolver.**
- **Banco perdido ou corrompido:** restaurar do backup (`criar-banco.sh` + `pg_restore --data-only`, passo a passo em [BACKUP.md](BACKUP.md)). Sem alta disponibilidade: o servidor é único; RPO de até 6 h e RTO a medir no teste de restauração (N16, N17).
- **E-mails indesejados ou duplicados:** `sudo systemctl disable --now radar-emails.timer` e avisar a equipe.

## 4. Pendências de segurança abertas

A lista viva e a ordem de prioridade estão no [ROADMAP.md](ROADMAP.md); as principais:

- Rotacionar segredos que passaram por captura de tela ou conversa durante a implantação (`SESSAO_SEGREDO`, senhas dos papéis de banco, senha de app do Gmail, senha do usuário operacional) — N8.
- Trocar os `allow` genéricos do nginx (e do `/status/`) pelas sub-redes reais da VPN e fechar o `ufw` por sub-rede — N10.
- Remover a chave SSH do assistente de implantação de `~/.ssh/authorized_keys`, por último — N9.
- Azure congelado: desabilitar/remover a role de réplica e as regras de firewall restantes, guardar o dump final fora do servidor e decidir o desligamento da assinatura — N7.
- Backup: confirmar o conteúdo, o Veeam e a recuperação ponta a ponta — N5, N16, N17.
- Monitor externo em `/status/status.json` alertando quando `estado_geral` for diferente de `ok` ou quando `gerado_em` ficar com mais de 3 minutos — N14.
