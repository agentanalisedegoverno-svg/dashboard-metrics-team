#!/usr/bin/env bash
# Aplica, em ordem, as migrações de db/migrations/ que ainda não constam em schema_migracoes, no banco LOCAL (servidor próprio).
# Mesma lógica de scripts/migrar-banco.sh (usado na nuvem), só que com o psql do servidor, sem Docker.
# Cada arquivo roda numa transação (tudo ou nada) e só é registrado se der certo. Imprime só nomes de arquivo e contagens.
#
# Variáveis (de /etc/radar/deploy.env):
#   DATABASE_URL_MIGRACAO  conexão do dono do banco (radar_owner). Nunca é impressa.
#   BANCO_ESPERADO         padrão "radar": se a URL apontar para outro banco, para antes de qualquer alteração.
#   LISTAR=true            só lista o que seria aplicado.
# Rodar de dentro da pasta da versão (onde existe db/migrations).
set -euo pipefail

ENV_DEPLOY="${RADAR_ENV_DEPLOY:-/etc/radar/deploy.env}"
# shellcheck disable=SC1090
[ -r "$ENV_DEPLOY" ] && . "$ENV_DEPLOY"
: "${DATABASE_URL_MIGRACAO:?Falta DATABASE_URL_MIGRACAO}"
BANCO_ESPERADO="${BANCO_ESPERADO:-radar}"
LISTAR="${LISTAR:-false}"
[ -d db/migrations ] || { echo "Rode de dentro da pasta da versão (falta db/migrations)." >&2; exit 2; }

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
psqlx() { PGOPTIONS='--client-min-messages=warning' psql "$DATABASE_URL_MIGRACAO" -v ON_ERROR_STOP=1 "$@"; }

banco="$(psqlx -At -q -c 'select current_database()')"
if [ "$banco" != "$BANCO_ESPERADO" ]; then echo "A URL aponta para o banco '$banco', mas o esperado era '$BANCO_ESPERADO'. Nada foi alterado." >&2; exit 3; fi
[ "$(psqlx -At -q -c "select to_regclass('public.schema_migracoes') is not null")" = "t" ] || { echo "schema_migracoes não existe em '$banco'. Rode criar-banco.sh primeiro." >&2; exit 4; }

aplicadas="$(psqlx -At -q -c 'select arquivo from schema_migracoes order by 1')"
echo "Banco: $banco. Já aplicadas: $(printf '%s\n' "$aplicadas" | grep -c . || true)"

pendentes=0
for f in $(ls db/migrations/*.sql | sort); do
  nome="$(basename "$f")"
  if printf '%s\n' "$aplicadas" | grep -qx "$nome"; then continue; fi
  pendentes=$((pendentes + 1))
  echo "Pendente: $nome"
  [ "$LISTAR" = "true" ] && continue
  sed 's/;;/;/g' "$f" > "$TMP/$nome"
  psqlx --single-transaction -q -f "$TMP/$nome" >/dev/null
  psqlx -q -v nome="$nome" -c "insert into schema_migracoes (arquivo, origem) values (:'nome', 'onprem')" >/dev/null
  echo "Aplicada: $nome"
done
echo "Migrações pendentes: $pendentes"
