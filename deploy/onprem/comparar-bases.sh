#!/usr/bin/env bash
# Compara o banco de PRODUÇÃO (Azure) com o banco LOCAL do servidor, tabela por tabela: contagem de linhas e uma impressão digital
# (checksum) do conteúdo. Serve para validar a replicação em modo paralelo antes de liberar usuários.
#
# SÓ LEITURA nos dois lados: as duas sessões abrem com default_transaction_read_only=on. Nada é gravado, nada é apagado.
# Não imprime a URL nem a senha. Rodar como "postgres" (ou root): sudo -u postgres /usr/local/sbin/radar-comparar [--rapido]
#
#   (sem opção)  contagem + checksum do conteúdo de cada linha (mais lento em tabelas grandes; ainda assim só lê)
#   --rapido     só contagem (segundos)
#
# Saída: uma linha por tabela (OK / DIFERENTE / SÓ NO AZURE / SÓ NO LOCAL) e um resumo. Código de saída: 0 tudo igual, 1 há diferenças,
# 2 não conseguiu comparar (acesso, migrações diferentes).
#
# Observações para interpretar:
#  - Se a replicação (02:00) e os usuários do Azure estiverem gravando durante a comparação, pequenas diferenças são esperadas. Compare
#    logo depois de uma replicação e rode de novo para confirmar.
#  - O checksum usa a representação em texto da linha, com fuso fixo em UTC. Diferença só no checksum, com a contagem igual, quer dizer
#    "conteúdo diferente": não ignore; peça análise.
set -euo pipefail

RAPIDO=0
case "${1:-}" in
  "") ;;
  --rapido) RAPIDO=1 ;;
  *) echo "Uso: radar-comparar [--rapido]" >&2; exit 2 ;;
esac

# shellcheck disable=SC1091
. /etc/radar/replica.env
: "${DATABASE_URL_AZURE:?Falta DATABASE_URL_AZURE em /etc/radar/replica.env}"

# Só leitura, fuso fixo e valores numéricos com a mesma precisão nos dois lados.
export PGOPTIONS="-c default_transaction_read_only=on -c timezone=UTC -c extra_float_digits=1 -c statement_timeout=0"

az()  { psql "$DATABASE_URL_AZURE" -At -q -v ON_ERROR_STOP=1 "$@"; }
loc() { psql -d radar -At -q -v ON_ERROR_STOP=1 "$@"; }

az -c 'select 1' >/dev/null 2>&1 || { echo "Não consegui ler o Azure (firewall? senha? role temporária?)." >&2; exit 2; }
loc -c 'select 1' >/dev/null 2>&1 || { echo "Não consegui ler o banco local 'radar'." >&2; exit 2; }

migr_az="$(az -c 'select arquivo from schema_migracoes order by 1')"
migr_lo="$(loc -c 'select arquivo from schema_migracoes order by 1')"
if [ "$migr_az" != "$migr_lo" ]; then
  echo "As migrações do Azure e do local DIFEREM: a comparação não faz sentido." >&2
  diff <(printf '%s\n' "$migr_az") <(printf '%s\n' "$migr_lo") >&2 || true
  exit 2
fi

LISTA='select tablename from pg_tables where schemaname = '"'"'public'"'"' and tablename <> '"'"'schema_migracoes'"'"' order by 1'
tab_az="$(az -c "$LISTA")"
tab_lo="$(loc -c "$LISTA")"

# Para uma tabela devolve "contagem|checksum". O checksum não depende da ordem das linhas.
medir() { # $1 = az|loc  $2 = tabela
  local f="$1" t="$2" sql
  if [ "$RAPIDO" = 1 ]; then
    sql="select count(*) || '|-' from public.\"$t\""
  else
    sql="select count(*) || '|' || coalesce(md5(string_agg(h, '' order by h)), 'vazia') from (select md5(x::text) as h from public.\"$t\" x) s"
  fi
  "$f" -c "$sql"
}

iguais=0; difer=0; so_az=0; so_lo=0
printf '%-40s %12s %12s  %s\n' TABELA AZURE LOCAL RESULTADO
while IFS= read -r t; do
  [ -n "$t" ] || continue
  em_az=0; em_lo=0
  printf '%s\n' "$tab_az" | grep -Fxq -- "$t" && em_az=1
  printf '%s\n' "$tab_lo" | grep -Fxq -- "$t" && em_lo=1
  if [ "$em_az" = 1 ] && [ "$em_lo" = 0 ]; then
    printf '%-40s %12s %12s  %s\n' "$t" "?" "-" "SÓ NO AZURE"; so_az=$((so_az+1)); continue
  fi
  if [ "$em_az" = 0 ] && [ "$em_lo" = 1 ]; then
    printf '%-40s %12s %12s  %s\n' "$t" "-" "?" "SÓ NO LOCAL"; so_lo=$((so_lo+1)); continue
  fi
  ra="$(medir az "$t")"; rl="$(medir loc "$t")"
  ca="${ra%%|*}"; cl="${rl%%|*}"
  if [ "$ra" = "$rl" ]; then
    printf '%-40s %12s %12s  %s\n' "$t" "$ca" "$cl" OK; iguais=$((iguais+1))
  else
    motivo="contagem"; [ "$ca" = "$cl" ] && motivo="CONTEÚDO (mesma contagem)"
    printf '%-40s %12s %12s  DIFERENTE (%s)\n' "$t" "$ca" "$cl" "$motivo"; difer=$((difer+1))
  fi
done < <(printf '%s\n%s\n' "$tab_az" "$tab_lo" | sort -u)

echo
modo="completa"; [ "$RAPIDO" = 1 ] && modo="rápida (só contagem)"
echo "Comparação $modo em $(date '+%F %T'): iguais=$iguais diferentes=$difer só_no_azure=$so_az só_no_local=$so_lo"
if [ "$difer" -gt 0 ] || [ "$so_az" -gt 0 ] || [ "$so_lo" -gt 0 ]; then
  echo "HÁ DIFERENÇAS. Rode de novo logo após uma replicação para descartar gravações em andamento." >&2
  exit 1
fi
echo "Bases equivalentes."
