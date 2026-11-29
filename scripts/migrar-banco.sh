#!/usr/bin/env bash
# Aplica, em ordem, as migrações de db/migrations/ que ainda não constam em schema_migracoes, em UM banco, conferindo antes que é o banco certo.
# Usado pelo workflow "Pipeline" (homologação e produção) e pelo workflow manual "Migrar banco". Cada arquivo roda numa transação
# (ou tudo, ou nada) e só é registrado se der certo. O log deste repositório é público: só nomes de arquivo e contagens são impressos.
#
# Variáveis de ambiente:
#   DATABASE_URL_MIGRACAO  string do dono do banco (nunca é impressa)
#   BANCO_ESPERADO         nome do banco que a URL DEVE apontar (radar = produção, radar_hml = homologação). OBRIGATÓRIA: se a URL
#                          apontar para outro banco, o script para antes de qualquer alteração.
#   LISTAR=true            só lista o que seria aplicado (não altera nada)
#   BOOTSTRAP=true         banco NOVO (homologação): se schema_migracoes não existir, aplica db/schema.sql e a cria
set -euo pipefail

: "${DATABASE_URL_MIGRACAO:?Falta DATABASE_URL_MIGRACAO}"
: "${BANCO_ESPERADO:?Falta BANCO_ESPERADO (radar ou radar_hml)}"
LISTAR="${LISTAR:-false}"
BOOTSTRAP="${BOOTSTRAP:-false}"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Roda o psql num contêiner; a URL só existe no ambiente dele. Os SQL vão em arquivo (evita aspas dentro de aspas).
rodar() { # $1 = argumentos do psql
  docker run --rm -i -e DATABASE_URL_MIGRACAO -v "$TMP:/m:ro" postgres:17 sh -c "psql \"\$DATABASE_URL_MIGRACAO\" -v ON_ERROR_STOP=1 $1"
}
consulta() { printf '%s\n' "$1" > "$TMP/q.sql"; rodar '-At -q -f /m/q.sql'; }
executar() { rodar "--single-transaction -q -f /m/$1" > /dev/null; } # $1 = arquivo dentro de $TMP

banco="$(consulta 'select current_database()')"
if [ "$banco" != "$BANCO_ESPERADO" ]; then
  echo "::error::A URL aponta para o banco '$banco', mas o esperado era '$BANCO_ESPERADO'. Nada foi alterado."
  exit 3
fi
echo "Banco: $banco"

existe="$(consulta "select to_regclass('public.schema_migracoes') is not null")"
if [ "$existe" != "t" ] && [ "$BOOTSTRAP" = "true" ]; then
  echo "Banco novo: aplicaria db/schema.sql e criaria schema_migracoes."
  if [ "$LISTAR" != "true" ]; then
    cp db/schema.sql "$TMP/schema.sql"
    executar schema.sql
    printf '%s\n' 'create table schema_migracoes (arquivo text primary key, aplicada_em timestamptz not null default now(), origem text);' > "$TMP/tabela.sql"
    executar tabela.sql
    existe="t"
    echo "Aplicado: db/schema.sql"
  fi
elif [ "$existe" != "t" ]; then
  echo "::error::schema_migracoes não existe em '$banco' (use BOOTSTRAP=true só em banco novo de homologação)."
  exit 4
fi

aplicadas=""
if [ "$existe" = "t" ]; then aplicadas="$(consulta 'select arquivo from schema_migracoes order by 1')"; fi
echo "Já aplicadas: $(printf '%s\n' "$aplicadas" | grep -c . || true)"

pendentes=0
for f in $(ls db/migrations/*.sql | sort); do
  nome="$(basename "$f")"
  if printf '%s\n' "$aplicadas" | grep -qx "$nome"; then continue; fi
  pendentes=$((pendentes + 1))
  echo "Pendente: $nome"
  if [ "$LISTAR" = "true" ]; then continue; fi
  # ';;' separa os comandos nas migrações (para o PGlite e o driver); no psql basta um ';'.
  sed 's/;;/;/g' "$f" > "$TMP/$nome"
  executar "$nome"
  printf '%s\n' "insert into schema_migracoes (arquivo, origem) values ('$nome', 'github-actions');" > "$TMP/registro.sql"
  rodar '-q -f /m/registro.sql'
  echo "Aplicada: $nome"
done

echo "Migrações pendentes: $pendentes"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Migrações ($banco): $pendentes pendente(s)"
    if [ "$LISTAR" = "true" ]; then echo "(modo só listar: nada foi alterado)"; fi
  } >> "$GITHUB_STEP_SUMMARY"
fi
