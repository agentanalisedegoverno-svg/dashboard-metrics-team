# Backup do banco (servidor da empresa)

> Atualizado em 28/12/2026. O banco de produção é o **PostgreSQL 17 local** do servidor `srv-radar-prevendas`. O backup é feito no próprio servidor (`pg_dump`) e levado para fora dele pelo **Veeam**. Servidor único, sem alta disponibilidade: o backup é a proteção contra erro humano, dado apagado por engano, falha de disco ou perda do servidor.

> **Workflows antigos do repositório.** Os arquivos `.github/workflows/backup-banco.yml`, `backup-supabase.yml`, `migrar-banco.yml`, `restore-test.yml` e `verificar-backup.yml` (e comentários neles que apontam para este documento) pertencem ao **sistema antigo congelado** (banco no Azure, cópias no Google Drive e no Supabase). Estão **desativados no GitHub** e não fazem parte da arquitetura atual; não os reative nem aponte para o banco do servidor. Eles permanecem no repositório só até a limpeza prevista (N23 do [ROADMAP.md](ROADMAP.md)).

## O que roda

| Peça | Quando | O que faz |
|---|---|---|
| `radar-backup.timer` (`radar-backup.service`, script `deploy/onprem/backup-local.sh`, comando `radar-backup`) | **03:30, 09:30, 15:30 e 21:30** | `pg_dump` consistente em `/var/backups/radar` |
| Backup **pré-deploy** (`radar-backup --pre-deploy`) | antes de cada troca de versão pelo `puxar.sh` | cópia de segurança antes de aplicar migrações |
| **Veeam** (TI) | diário, **04:00** | copia o disco e a pasta `/var/backups/radar` para fora do servidor |
| Painel `/status/` | a cada minuto | mostra o trabalhador `backup` (última execução, resultado, duração) |

### O backup local, passo a passo

1. `pg_dump` completo (tabelas, dados, funções, gatilhos), formato *custom*, compressão 9, como o usuário `postgres` (autenticação local, sem senha).
2. **Verifica** o dump: tamanho mínimo (20 KB) e presença das tabelas essenciais (`oportunidades`, `oportunidades_historico`, `opcoes`, `usuarios`) via `pg_restore --list`; se falhar, apaga o arquivo e sai com erro.
3. **Criptografa** com AES-256 (PBKDF2, 600 mil iterações) se existir `/etc/radar/backup.pass` (`root:postgres`, 0640) e gera o `.sha256`.
4. **Retenção:** diários por **14 dias** (`RETENCAO_DIAS`); pré-deploy, os **10** mais recentes (`RETENCAO_PRE_DEPLOY`). Opções em `/etc/radar/backup.env` (`BACKUP_DIR`, padrão `/var/backups/radar`).

Arquivos: `radar-diario-AAAA-MM-DDTHHMMZ.dump[.enc]` e `radar-pre-deploy-...`, cada um com seu `.sha256`.

> **Por que o `pg_dump` e não só o Veeam:** copiar o disco de um PostgreSQL em uso pode dar uma cópia inconsistente. O `pg_dump` consistente é o que vale como backup do banco; o Veeam leva esses arquivos junto.

### A tabela das senhas

O backup **inclui** `credenciais_locais` (as senhas locais, só como hash scrypt): elas só existem neste servidor. Ao restaurar, **não esvazie** essa tabela.

## Frase de criptografia (`backup.pass`)

Sem a frase, o backup criptografado **não abre**. Guarde-a em cofre de senhas **fora do servidor**, com custódia de **duas pessoas**. Trocar a frase vale só para backups novos: guarde as antigas enquanto houver arquivos feitos com elas (retenção de 14 dias).

## Conferir que o backup está saindo

```bash
ls -lt /var/backups/radar | head            # arquivos novos a cada ~6 h
sudo systemctl start radar-backup.service   # gerar agora
journalctl -u radar-backup -n 20 --no-pager
```

No Veeam, o ponto de restauração deve conter os arquivos `radar-diario-*.dump*` (pedido à TI em [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md)).

## Testar a restauração (mensal, em banco descartável)

Nunca teste em cima do banco de produção.

```bash
# 1) conferir o hash
cd /var/backups/radar && sha256sum -c radar-diario-<carimbo>.dump.enc.sha256     # (ou .dump.sha256)

# 2) se for criptografado, descriptografar (usa a frase de /etc/radar/backup.pass)
sudo openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass file:/etc/radar/backup.pass \
  -in radar-diario-<carimbo>.dump.enc -out /tmp/radar-teste.dump

# 3) restaurar num banco descartável
sudo -u postgres createdb radar_teste
sudo -u postgres pg_restore --no-owner --no-privileges --dbname radar_teste /tmp/radar-teste.dump
sudo -u postgres psql -d radar_teste -Atc "select count(*) from oportunidades"   # confere com o painel

# 4) limpar
sudo -u postgres dropdb radar_teste && shred -u /tmp/radar-teste.dump
```

Registre a data, o tempo gasto (o seu **RTO**) e a contagem conferida. Aproveite para confirmar que `credenciais_locais` tem linhas.

## Restaurar de verdade (desastre)

1. **Servidor novo ou banco vazio:** instale o pacote e crie o banco com os papéis, o esquema e as migrações (`deploy/onprem/instalar.sh` e `criar-banco.sh`; [ONPREM.md](ONPREM.md) §3). O `dump` **não leva papéis nem privilégios**: eles vêm das migrações e do `criar-banco.sh`.
2. Coloque o modo em `paralelo` (`sudo radar-modo paralelo`) para que e-mails e expurgo não rodem sobre dados parciais.
3. Pegue o arquivo do backup (de `/var/backups/radar` ou do Veeam), confira o `.sha256` e descriptografe, se preciso (passos 1 e 2 acima).
4. Restaure **só os dados** sobre o esquema recém-criado, esvaziando antes as tabelas do Radar **exceto `schema_migracoes`**:
   ```bash
   sudo -u postgres pg_restore --dbname=radar --data-only --disable-triggers --no-owner --exit-on-error /tmp/radar.dump
   sudo -u postgres psql -d radar -c 'analyze'
   ```
   (se o dump foi feito com `credenciais_locais`, as senhas voltam junto; se for restaurar de uma origem que não as tem, **não** apague as já existentes).
5. Confira: contagem de oportunidades, chaves de API (`api_clientes`), usuários e senhas; painel `/status/` em "Tudo certo".
6. Volte ao modo normal (`sudo radar-modo producao --confirmo`) e avise a equipe.

Meta: perder no máximo ~6 h de dados (RPO) e voltar no tempo medido no teste de restauração (RTO). Pendências: confirmar o conteúdo do backup, o destino do Veeam e a recuperação ponta a ponta (N5, N16, N17).
