#!/usr/bin/env bash
# Recupera um bootstrap parcial: o banco e os papéis existem, mas os arquivos
# /etc/radar ainda não foram gravados. Não recria nem apaga o banco.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)." >&2; exit 2; }
command -v openssl >/dev/null || { echo "openssl é obrigatório." >&2; exit 2; }
command -v psql >/dev/null || { echo "psql é obrigatório." >&2; exit 2; }
[ "$(sudo -u postgres psql -Atqc "select count(*) from pg_database where datname='radar'")" = "1" ] || { echo "Banco radar não existe; use criar-banco.sh." >&2; exit 2; }
[ "$(sudo -u postgres psql -d radar -Atqc "select to_regclass('public.schema_migracoes') is not null")" = "t" ] || { echo "schema_migracoes não existe; bootstrap inconsistente." >&2; exit 2; }

gerar() { openssl rand -base64 36 | tr -d '/+=\n' | cut -c1-32; }
export PW_OWNER PW_LEITOR PW_APP PW_EMAIL PW_EXPURGO PW_MONITOR
PW_OWNER="$(gerar)"; PW_LEITOR="$(gerar)"; PW_APP="$(gerar)"
PW_EMAIL="$(gerar)"; PW_EXPURGO="$(gerar)"; PW_MONITOR="$(gerar)"

echo "1/3 Atualizando credenciais dos papéis..."
sudo --preserve-env=PW_OWNER,PW_LEITOR,PW_APP,PW_EMAIL,PW_EXPURGO,PW_MONITOR -u postgres psql -v ON_ERROR_STOP=1 -q -d radar <<'SQL'
\getenv pw_owner PW_OWNER
\getenv pw_leitor PW_LEITOR
\getenv pw_app PW_APP
\getenv pw_email PW_EMAIL
\getenv pw_expurgo PW_EXPURGO
\getenv pw_monitor PW_MONITOR
DO $recovery$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radar_app') THEN CREATE ROLE radar_app; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radar_email') THEN CREATE ROLE radar_email; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radar_expurgo') THEN CREATE ROLE radar_expurgo; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radar_monitor') THEN CREATE ROLE radar_monitor; END IF;
END $recovery$;
alter role radar_owner login createrole password :'pw_owner';
alter role radar_leitor login noinherit bypassrls password :'pw_leitor';
alter role radar_app login bypassrls password :'pw_app';
alter role radar_email login bypassrls password :'pw_email';
alter role radar_expurgo login bypassrls password :'pw_expurgo';
alter role radar_monitor login bypassrls password :'pw_monitor';
SQL

echo "2/3 Criando arquivos protegidos..."
getent group radar >/dev/null || groupadd --system radar
getent group radar-deploy >/dev/null || groupadd --system radar-deploy
id radar-deploy >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin --no-create-home --groups radar-deploy radar-deploy
install -d -m 0755 -o root -g root /etc/radar
base='postgresql://%s:%s@127.0.0.1:5432/radar'
u() { printf "$base" "$1" "$2"; }
umask 077
cat > /etc/radar/radar.env <<EOF
URL_PUBLICA=
ENTRA_TENANT_ID=
ENTRA_CLIENT_ID=
ENTRA_CLIENT_SECRET=
ENTRA_DOMINIOS=ctctech.com.br
SESSAO_SEGREDO=$(openssl rand -hex 32)
SESSAO_HORAS=8
PORT=3000
DATABASE_SSL=disable
DATABASE_URL=$(u radar_leitor "$PW_LEITOR")
DATABASE_URL_APP=$(u radar_app "$PW_APP")
CONLICITACAO_TOKEN=
EOF
cat > /etc/radar/tarefas.env <<EOF
DATABASE_SSL=disable
DATABASE_URL_EMAIL=$(u radar_email "$PW_EMAIL")
DATABASE_URL_EXPURGO=$(u radar_expurgo "$PW_EXPURGO")
DATABASE_URL_MONITOR=$(u radar_monitor "$PW_MONITOR")
APP_URL=
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
EXPURGO_REAL=false
EOF
cat > /etc/radar/deploy.env <<EOF
RADAR_REPO=agentanalisedegoverno-svg/dashboard-metrics-team
DATABASE_URL_MIGRACAO=$(u radar_owner "$PW_OWNER")
BANCO_ESPERADO=radar
RADAR_VERIFICAR_ATESTACAO=0
EOF
chown root:root /etc/radar/radar.env /etc/radar/tarefas.env /etc/radar/deploy.env
chmod 0640 /etc/radar/radar.env /etc/radar/tarefas.env /etc/radar/deploy.env
chgrp radar /etc/radar/radar.env /etc/radar/tarefas.env
chgrp radar-deploy /etc/radar/deploy.env

echo "3/3 Configuração recuperada."
echo "Próximo passo: sudo bash deploy/onprem/migrar-local.sh"
