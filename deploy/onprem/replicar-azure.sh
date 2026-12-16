#!/usr/bin/env bash
# FASE PARALELA: copia os DADOS do banco de produção (Azure) para o banco local, para validar o servidor novo com dados reais sem tocar
# na produção. É uma cópia de LEITURA do Azure (só pg_dump) e de SUBSTITUIÇÃO no banco local. Roda como "postgres".
#
# TRAVA DE SEGURANÇA: só roda se /etc/radar/modo contiver "paralelo". Depois da virada o modo passa a "producao" e este script se recusa
# a rodar, para nunca apagar dados reais do servidor novo.
#
# Cuidados que o script toma:
#  - confere que o Azure e o banco local têm exatamente as MESMAS migrações; se diferirem, para (copiar dados entre esquemas diferentes
#    falha ou corrompe);
#  - copia só os dados (o esquema do local vem das migrações), sem donos e sem privilégios do Azure;
#  - exclui schema_migracoes (o local mantém o próprio histórico);
#  - ao final compara a contagem de oportunidades.
# Pré-requisito (feito por pessoas, não pelo script): liberar o IP do servidor no firewall do Azure e criar um login de SÓ LEITURA para o dump
# (por exemplo o papel radar_backup). A URL fica em /etc/radar/replica.env (DATABASE_URL_AZURE), legível só por root e postgres.
set -euo pipefail

[ "$(tr -d '[:space:]' < /etc/radar/modo 2>/dev/null || true)" = "paralelo" ] || { echo "Recusado: /etc/radar/modo não é 'paralelo'."; exit 0; }
# shellcheck disable=SC1091
. /etc/radar/replica.env
: "${DATABASE_URL_AZURE:?Falta DATABASE_URL_AZURE em /etc/radar/replica.env}"

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
exec 9>/var/lock/radar-replicar.lock; flock -n 9 || { echo "Replicação já em andamento."; exit 0; }

migr_azure="$(psql "$DATABASE_URL_AZURE" -At -q -c 'select arquivo from schema_migracoes order by 1')" || { echo "Não consegui ler o Azure (firewall? senha?)." >&2; exit 1; }
migr_local="$(psql -d radar -At -q -c 'select arquivo from schema_migracoes order by 1')"
if [ "$migr_azure" != "$migr_local" ]; then
  echo "As migrações do Azure e do local DIFEREM. Nada foi copiado." >&2
  diff <(printf '%s\n' "$migr_azure") <(printf '%s\n' "$migr_local") >&2 || true
  exit 2
fi

echo "Baixando dados do Azure..."
pg_dump "$DATABASE_URL_AZURE" --data-only --format=custom --no-owner --no-privileges --exclude-table-data=schema_migracoes --exclude-table-data=credenciais_locais --file="$TMP/dados.dump"
[ "$(stat -c %s "$TMP/dados.dump")" -ge 1000 ] || { echo "Dump do Azure suspeito (muito pequeno)." >&2; exit 1; }

echo "Substituindo os dados do banco local..."
psql -d radar -v ON_ERROR_STOP=1 -q <<'SQL'
do $$
declare lista text;
begin
  select string_agg(format('%I.%I', schemaname, tablename), ', ') into lista
  from pg_tables where schemaname = 'public' and tablename not in ('schema_migracoes', 'credenciais_locais');
  if lista is not null then execute 'truncate ' || lista || ' restart identity cascade'; end if;
end $$;
SQL
pg_restore --dbname=radar --data-only --disable-triggers --no-owner --exit-on-error "$TMP/dados.dump"
psql -d radar -q -c 'analyze'

az="$(psql "$DATABASE_URL_AZURE" -At -q -c 'select count(*) from oportunidades')"
lo="$(psql -d radar -At -q -c 'select count(*) from oportunidades')"
echo "Oportunidades: Azure=$az local=$lo"
[ "$az" = "$lo" ] || { echo "ATENÇÃO: contagens diferentes (pode ser alteração durante a cópia; rode de novo para conferir)." >&2; exit 3; }
echo "Replicação concluída em $(date '+%F %T')."
