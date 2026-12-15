#!/usr/bin/env bash
# Backup lógico do banco local (pg_dump), com verificação e retenção. Roda como o usuário "postgres" (autenticação local, sem senha).
# Complementa o Veeam: o Veeam copia o DISCO uma vez por dia (4h); um arquivo de disco de um Postgres em uso pode ficar inconsistente,
# por isso o pg_dump (consistente) roda ANTES (03:30) e o Veeam leva esses arquivos junto.
#
# Uso: backup-local.sh [--pre-deploy]     (instalado como /usr/local/sbin/radar-backup)
# Variáveis opcionais (/etc/radar/backup.env): BACKUP_DIR (padrão /var/backups/radar), RETENCAO_DIAS (14), RETENCAO_PRE_DEPLOY (10 arquivos)
# Criptografia (recomendado): crie /etc/radar/backup.pass (somente root e postgres) com uma frase longa. Guarde-a em cofre separado:
# sem ela o backup criptografado não abre.
set -euo pipefail

[ -r /etc/radar/backup.env ] && . /etc/radar/backup.env
DIR="${BACKUP_DIR:-/var/backups/radar}"
RET="${RETENCAO_DIAS:-14}"
RET_PRE="${RETENCAO_PRE_DEPLOY:-10}"
PASS=/etc/radar/backup.pass
tipo="diario"; [ "${1:-}" = "--pre-deploy" ] && tipo="pre-deploy"
carimbo="$(date -u +%Y-%m-%dT%H%MZ)"
base="$DIR/radar-$tipo-$carimbo.dump"

install -d -m 0750 "$DIR"
exec 9>"$DIR/.lock"; flock -n 9 || { echo "Outro backup em andamento."; exit 0; }

pg_dump --dbname=radar --format=custom --compress=9 --no-owner --no-privileges --file="$base"
tamanho="$(stat -c %s "$base")"
# Dump vazio ou minúsculo = falha silenciosa (ex.: banco errado ou sem permissão).
[ "$tamanho" -ge 20000 ] || { echo "Dump suspeito ($tamanho bytes)." >&2; rm -f "$base"; exit 1; }
lista="$(pg_restore --list "$base")"
for t in oportunidades oportunidades_historico opcoes usuarios; do
  grep -q "TABLE public $t " <<<"$lista" || { echo "Tabela $t ausente no dump." >&2; rm -f "$base"; exit 1; }
done

if [ -r "$PASS" ]; then
  openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$PASS" -in "$base" -out "$base.enc"
  rm -f "$base"; base="$base.enc"
fi
( cd "$DIR" && sha256sum "$(basename "$base")" > "$(basename "$base").sha256" )
chmod 0640 "$base" "$base.sha256"
echo "Backup $tipo: $(basename "$base") ($(stat -c %s "$base") bytes)"

# Retenção: diários por idade; pré-deploy por quantidade.
find "$DIR" -maxdepth 1 -name 'radar-diario-*' -mtime +"$RET" -delete
ls -1t "$DIR"/radar-pre-deploy-*.dump* 2>/dev/null | grep -v '\.sha256$' | tail -n +"$((RET_PRE + 1))" | while read -r velho; do rm -f "$velho" "$velho.sha256"; done
