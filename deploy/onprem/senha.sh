#!/usr/bin/env bash
# Define a senha de uma pessoa no login local (instalado como /usr/local/sbin/radar-senha). Rodar como root:
#     sudo radar-senha pessoa@ctctech.com.br
# A pessoa precisa existir e estar ativa na tabela de usuários do Radar. A senha é pedida no terminal (não aparece na tela).
# Só o hash vai para o banco. Depois cada pessoa troca a própria em /auth/senha e os administradores redefinem as demais em /auth/admin.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)." >&2; exit 2; }
email="${1:-}"
[ -n "$email" ] || { echo "Uso: radar-senha pessoa@ctctech.com.br" >&2; exit 2; }
exec runuser -u radar -- bash -c 'set -a; . /etc/radar/radar.env; exec node /opt/radar/current/app/tarefas/definir-senha.mjs "$1"' _ "$email"
