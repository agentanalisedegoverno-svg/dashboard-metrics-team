#!/usr/bin/env bash
# Cria o banco "radar" LOCAL do zero: papéis, esquema e migrações (mesma receita da homolog, que roda schema + TODAS as migrações), gera
# senhas fortes e grava as credenciais em /etc/radar. Ninguém precisa ver nem digitar senha de banco.
# Rodar UMA vez, como root, de dentro de uma pasta que tenha db/ (a versão baixada ou o repositório):
#     sudo bash deploy/onprem/criar-banco.sh
# Se o banco "radar" já existir, o script para sem mexer em nada (nunca recria nem apaga).
#
# Papéis (como na nuvem): radar_owner (dono; só o deploy usa), radar_leitor (painel, só leitura), radar_app (cadastro), radar_email,
# radar_expurgo, radar_monitor. radar_planner fica sem login (a integração com o Planner é a fase 2).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)." >&2; exit 2; }
[ -f db/schema.sql ] && [ -d db/migrations ] || { echo "Rode de dentro de uma pasta que tenha db/schema.sql e db/migrations." >&2; exit 2; }

PG=(sudo -u postgres psql -v ON_ERROR_STOP=1 -q)
if [ "$("${PG[@]}" -At -c "select count(*) from pg_database where datname='radar'")" != "0" ]; then
  echo "O banco 'radar' já existe. Nada foi feito (este script nunca recria nem apaga)."; exit 0
fi

gerar() { openssl rand -base64 36 | tr -d '/+=\n' | cut -c1-32; }
export PW_OWNER PW_LEITOR PW_APP PW_EMAIL PW_EXPURGO PW_MONITOR
PW_OWNER="$(gerar)"; PW_LEITOR="$(gerar)"; PW_APP="$(gerar)"; PW_EMAIL="$(gerar)"; PW_EXPURGO="$(gerar)"; PW_MONITOR="$(gerar)"

echo "1/5 Papéis e banco..."
# \getenv lê a senha do ambiente do psql (não aparece na lista de processos).
sudo --preserve-env=PW_OWNER,PW_LEITOR -u postgres psql -v ON_ERROR_STOP=1 -q <<'SQL'
\getenv pw_owner PW_OWNER
\getenv pw_leitor PW_LEITOR
create role radar_owner login createrole password :'pw_owner';
create role radar_leitor login noinherit bypassrls password :'pw_leitor';
create role radar_escritor nologin;
create role radar_backup nologin;
create database radar owner radar_owner encoding 'UTF8' template template0;
revoke all on database radar from public;
SQL

URL_OWNER="postgresql://radar_owner:${PW_OWNER}@127.0.0.1:5432/radar"
dono() { psql "$URL_OWNER" -v ON_ERROR_STOP=1 -q "$@"; }

echo "2/5 Esquema base..."
dono -c "create table schema_migracoes (arquivo text primary key, origem text, aplicada_em timestamptz not null default now())"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
sed 's/;;/;/g' db/schema.sql > "$TMP/schema.sql"
dono --single-transaction -f "$TMP/schema.sql" >/dev/null

echo "3/5 Migrações..."
DATABASE_URL_MIGRACAO="$URL_OWNER" BANCO_ESPERADO=radar bash "$(dirname "$0")/migrar-local.sh"

echo "4/5 Logins dos papéis de trabalho..."
"${PG[@]}" -d radar <<'SQL'
\getenv pw_leitor PW_LEITOR
\getenv pw_app PW_APP
\getenv pw_email PW_EMAIL
\getenv pw_expurgo PW_EXPURGO
\getenv pw_monitor PW_MONITOR
-- Tabelas com RLS ligada e sem política só são lidas por quem tem BYPASSRLS (foi o que derrubou o painel quando o radar_hd não tinha).
alter role radar_app     login bypassrls password :'pw_app';
alter role radar_email   login bypassrls password :'pw_email';
alter role radar_expurgo login bypassrls password :'pw_expurgo';
alter role radar_monitor login bypassrls password :'pw_monitor';
grant connect on database radar to radar_leitor, radar_app, radar_email, radar_expurgo, radar_monitor;
SQL

echo "5/5 Arquivos de configuração em /etc/radar..."
# A pasta é legível por todos (o arquivo "modo" precisa ser lido por vários serviços); cada arquivo de segredo tem a própria permissão.
install -d -m 0755 -o root -g root /etc/radar
escrever() { # $1 arquivo  $2 dono:grupo  $3 modo  (conteúdo no stdin). Não sobrescreve.
  if [ -e "$1" ]; then echo "  (mantido) $1 já existe; copie as linhas DATABASE_URL* à mão se precisar."; cat >/dev/null; return; fi
  ( umask 077; cat > "$1" ); chown "$2" "$1"; chmod "$3" "$1"; echo "  criado $1"
}
base="postgresql://%s:%s@127.0.0.1:5432/radar"
u() { printf "$base" "$1" "$2"; }
escrever /etc/radar/radar.env root:radar 0640 <<EOF
# Servidor do Radar (lido pelo serviço radar). Preencha as linhas vazias; o serviço não sobe sem elas.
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
# Opcional: token da ConLicitações (a fonte recusa IPs não cadastrados; ver docs/ONPREM.md).
CONLICITACAO_TOKEN=
EOF
escrever /etc/radar/tarefas.env root:radar 0640 <<EOF
# Tarefas agendadas (e-mails, expurgo, monitor). Só rodam no modo "producao" (ver docs/ONPREM.md).
DATABASE_SSL=disable
DATABASE_URL_EMAIL=$(u radar_email "$PW_EMAIL")
DATABASE_URL_EXPURGO=$(u radar_expurgo "$PW_EXPURGO")
DATABASE_URL_MONITOR=$(u radar_monitor "$PW_MONITOR")
APP_URL=
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
# O expurgo começa em SIMULAÇÃO. Para apagar de verdade: EXPURGO_REAL=true
EXPURGO_REAL=false
EOF
escrever /etc/radar/deploy.env root:radar-deploy 0640 <<EOF
# Usado só pelo deploy (radar-deploy). Contém o login do DONO do banco.
RADAR_REPO=agentanalisedegoverno-svg/dashboard-metrics-team
DATABASE_URL_MIGRACAO=$(u radar_owner "$PW_OWNER")
BANCO_ESPERADO=radar
# 1 = só instala pacotes cuja atestação de origem do GitHub conferir (exige o GitHub CLI, gh, no servidor).
RADAR_VERIFICAR_ATESTACAO=0
EOF
echo "Pronto. Próximos passos: docs/ONPREM.md (preencher radar.env, certificado, nginx)."
