# Radar: roteiro da virada para o servidor da empresa

> Preparado em 16/12/2026. A produção passa de **Cloudflare Pages + Azure PostgreSQL** para **`http://10.10.101.172`** (intranet/VPN, sem login, banco local). Pré-requisitos já cumpridos: release `onprem-6` no ar em modo aberto, dados copiados do Azure em 16/12 13:32 (1098 oportunidades), identidade `radar-intranet@ctctech.com.br` cadastrada, homologação com a equipe.
>
> Onde rodar: **[S]** terminal do servidor (`prevendas@srv-radar-prevendas`); **[A]** Azure; **[G]** GitHub; **[C]** Cloudflare; **[X]** quem executa a comunicação.

## 0. Antes de começar (5 min)

- [ ] Homologação sem pendência bloqueante. Anotar ajustes pequenos para depois.
- [ ] Janela combinada e comunicada (ver modelo de aviso em `docs/ONPREM.md` §6.2). Duração prevista: 20 a 30 min.
- [ ] Perfil da identidade única decidido (`editor` ou `admin`). Sem login, **todos** terão esse perfil.
- [ ] Credencial de leitura do Azure para o dump (admin redefinido). Quem digita é você; não passa por chat.

## 1. Congelar o sistema antigo [C]

Para ninguém gravar no Azure durante a cópia: avisar a equipe e, se possível, pausar o acesso ao `radar-prevendas.pages.dev` (Cloudflare Zero Trust → Access → Applications → Radar → desativar a política ou o aplicativo). **Esse é o ponto sem volta fácil**: tudo o que for gravado no site antigo depois do dump se perde.

## 2. Cópia final dos dados [S]

```bash
# 2.1 dump (pede a senha do admin do Azure; não aparece na tela)
pg_dump "host=radar-prevendas-pg.postgres.database.azure.com port=5432 dbname=radar user=radaradmin sslmode=require" \
  --data-only --format=custom --no-owner --no-privileges --exclude-table-data=schema_migracoes \
  --file=/tmp/azure-dados.dump && chmod 644 /tmp/azure-dados.dump && ls -lh /tmp/azure-dados.dump
```

O arquivo deve ter algumas centenas de KB ou mais. Depois, a restauração (substitui os dados locais, mantém o esquema). Peça ao assistente o `restaurar-dump.sh` em `/tmp` ou use o `radar-replicar` se o `replica.env` estiver pronto:

```bash
sudo -u postgres bash /tmp/restaurar-dump.sh     # termina com "Oportunidades locais: N"
shred -u /tmp/azure-dados.dump
```

**Conferir:** `N` igual à contagem do Azure no painel do site antigo no momento do congelamento. Se divergir, **não seguir**: refazer o dump.

## 3. Perfil e acesso [S]

```bash
sudo -u postgres bash /tmp/usuario-intranet.sh editor     # ou admin, conforme a decisão
curl -s http://10.10.101.172/api/me                       # confere o perfil
```

## 4. Virar o modo [S]

```bash
sudo radar-modo producao --confirmo
radar-modo                       # deve mostrar: Modo atual: producao
```

Isso desliga a cópia noturna do Azure (que apagaria dados reais) e liga **e-mails e expurgo** locais. Pendências ligadas a isso:

- **E-mails:** só funcionam com o SMTP configurado em `/etc/radar/tarefas.env` (item 6 do pedido à TI). Sem isso, o timer falha e **ninguém recebe resumo**. Se o SMTP ainda não existe, desligar: `sudo systemctl disable --now radar-emails.timer` e avisar a equipe.
- **Expurgo:** apaga definitivamente oportunidades arquivadas após o prazo (`EXPURGO_DIAS`). Conferir que `EXPURGO_REAL` está como se espera antes de deixar rodando.
- **Monitor de licitações e Planner:** seguem desligados (fase 2).

## 5. Desligar o que ainda aponta para o Azure [G]

Para não duplicar e-mails nem agir sobre uma base velha, desativar em GitHub → Actions → cada workflow → "Disable workflow":

| Workflow | Motivo |
|---|---|
| Enviar e-mails (`enviar-emails.yml`) | passa a rodar no servidor; senão sai e-mail duplicado e de base antiga |
| Expurgo de arquivadas | idem |
| Planner / Monitoramento de licitações | fora da fase 1; usam o Azure |
| Backup do banco / verificar backup / restore-test / testes não funcionais | leem o Azure; o backup agora é o do servidor (`pg_dump` a cada 6 h + Veeam) |

**Não desativar:** CI, CodeQL, Pacote on-prem. O `Pipeline` continua publicando o site antigo no Cloudflare; ele pode ser pausado depois.

## 6. Validar [S ou estação na VPN]

1. `curl -s http://10.10.101.172/healthz` → `ok`, `banco: true`, `versao: onprem-6-…`.
2. Abrir `http://10.10.101.172`; conferir total de oportunidades, abrir uma, editar e salvar um campo de teste (reverter depois) e ver o histórico.
3. `systemctl list-timers 'radar-*'` → backup e puxar ativos; replicar **não** deve aparecer.
4. Primeiro backup pós-virada: `ls -lt /var/backups/radar | head`.

## 7. Comunicar [X]

Enviar o aviso (modelo em `docs/ONPREM.md` §6.2) com `http://10.10.101.172` e a regra de VPN. Trocar favoritos. O endereço antigo deve ser desativado em data combinada.

## 8. Voltar atrás (rollback)

- **Até a Etapa 4:** nada mudou para os usuários: reabrir o Access no Cloudflare e seguir como antes.
- **Depois da Etapa 4:** os dados gravados no servidor novo **não voltam sozinhos** para o Azure. Voltar só é viável se o Azure continuar ativo; **o crédito de teste acaba em 17/12/2026** (a suspensão derruba o site antigo e a base do Azure). Por isso, **não contar com rollback** depois de 17/12.
- Para voltar ao modo de cópia no servidor: `sudo radar-modo paralelo` (a próxima cópia **apaga** os dados locais; só usar antes de gravar algo real).

## 9. Depois da virada (dias seguintes)

- [ ] Backup do servidor conferido (arquivo diário e ponto no Veeam, com **teste de restauração**).
- [ ] Sub-redes da VPN no nginx (trocar os `allow` genéricos), `ufw` por sub-rede, senha do `prevendas` trocada e SSH só por chave.
- [ ] Remover a chave `claude-radar-onprem` de `~prevendas/.ssh/authorized_keys`.
- [ ] Azure: guardar um dump final (`pg_dump -Fc`) fora do servidor antes de a assinatura ser suspensa; depois remover regras de firewall abertas e a role `radar_replica`, se criada.
- [ ] Redefinir/rotacionar segredos que passaram pelo chat ou por captura de tela.
- [ ] Fase 2: SMTP, Planner, monitor e ConLicitações (IP de saída `177.136.204.92`).

## Resumo em uma tela

1. [C] congelar o site antigo → 2. [S] dump + restauração + conferência → 3. [S] perfil → 4. [S] `radar-modo producao --confirmo` → 5. [G] desativar workflows que usam o Azure → 6. validar → 7. avisar a equipe.
