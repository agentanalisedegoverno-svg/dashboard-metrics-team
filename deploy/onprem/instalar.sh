#!/usr/bin/env bash
# Prepara o servidor (idempotente: pode rodar de novo a cada atualização dos scripts). Rodar como root, de dentro da pasta da versão:
#     sudo bash deploy/onprem/instalar.sh
# Não instala Node, Postgres nem nginx (já fazem parte do servidor entregue); só confere que existem e instala o que é do Radar:
# usuários, pastas, scripts de operação (donos: root), serviços e agendamentos do systemd, sudoers mínimo.
# Os scripts de operação ficam em /opt/radar/bin e /usr/local/sbin, fora do pacote baixado: um pacote novo NÃO consegue trocar o
# programa que o instala. Atualizar esses scripts é um passo manual (rodar este instalar.sh de uma versão revisada).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)." >&2; exit 2; }
AQUI="$(cd "$(dirname "$0")" && pwd)"
[ -d "$AQUI/systemd" ] || { echo "Rode de dentro da pasta da versão (deploy/onprem/systemd não encontrada)." >&2; exit 2; }

faltando=()
for c in node psql pg_dump pg_restore jq curl tar openssl flock sha256sum systemctl sudo; do command -v "$c" >/dev/null || faltando+=("$c"); done
[ ${#faltando[@]} -eq 0 ] || { echo "Faltam programas: ${faltando[*]}" >&2; exit 3; }
versao_node="$(node -p 'process.versions.node.split(".")[0]')"
[ "$versao_node" -ge 22 ] || { echo "Node $versao_node encontrado; o Radar exige Node 22 ou mais novo." >&2; exit 3; }
command -v nginx >/dev/null || echo "AVISO: nginx não encontrado. O TLS precisa de um proxy reverso (ver docs/ONPREM.md)."

getent group radar >/dev/null || groupadd --system radar
getent group radar-deploy >/dev/null || groupadd --system radar-deploy
id radar >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin --gid radar radar
id radar-deploy >/dev/null 2>&1 || useradd --system --home-dir /opt/radar --shell /usr/sbin/nologin --gid radar-deploy radar-deploy

# /opt/radar: do root, com escrita para o grupo radar-deploy e bit "sticky" (1775). O deploy precisa criar/trocar o link "current"
# (que é dele), mas, por causa do sticky, NÃO consegue renomear nem apagar bin/ (do root): um pacote novo continua sem poder trocar os scripts.
install -d -m 1775 -o root -g radar-deploy /opt/radar
install -d -m 0755 -o root -g root /opt/radar/bin
install -d -m 0755 -o radar-deploy -g radar-deploy /opt/radar/releases
install -d -m 0750 -o radar-deploy -g radar-deploy /opt/radar/shared
# Pasta legível por todos (o arquivo "modo" é lido por vários serviços); cada arquivo de segredo tem a própria permissão (0640).
install -d -m 0755 -o root -g root /etc/radar
install -d -m 0750 -o postgres -g postgres /var/backups/radar 2>/dev/null || install -d -m 0750 /var/backups/radar

install -m 0755 -o root -g root "$AQUI/puxar.sh" /opt/radar/bin/puxar.sh
install -m 0755 -o root -g root "$AQUI/reverter.sh" /opt/radar/bin/reverter.sh
install -m 0755 -o root -g root "$AQUI/backup-local.sh" /usr/local/sbin/radar-backup
install -m 0755 -o root -g root "$AQUI/replicar-azure.sh" /usr/local/sbin/radar-replicar
install -m 0755 -o root -g root "$AQUI/modo.sh" /usr/local/sbin/radar-modo
install -m 0755 -o root -g root "$AQUI/comparar-bases.sh" /usr/local/sbin/radar-comparar
install -m 0755 -o root -g root "$AQUI/senha.sh" /usr/local/sbin/radar-senha
# Painel de status (/status/): coletor e página ficam em /opt/radar/bin, do root (o pacote baixado não consegue trocá-los).
install -m 0755 -o root -g root "$AQUI/status/coletar.sh" /opt/radar/bin/radar-status.sh
install -m 0644 -o root -g root "$AQUI/status/index.html" /opt/radar/bin/status-index.html

# sudoers mínimo: o deploy só pode reiniciar o serviço e pedir o backup pré-deploy. Validado antes de ativar.
tmp="$(mktemp)"; cat > "$tmp" <<'EOF'
radar-deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart radar.service
radar-deploy ALL=(postgres) NOPASSWD: /usr/local/sbin/radar-backup --pre-deploy
EOF
visudo -cf "$tmp" >/dev/null && install -m 0440 -o root -g root "$tmp" /etc/sudoers.d/radar-deploy
rm -f "$tmp"

for u in "$AQUI"/systemd/*.service "$AQUI"/systemd/*.timer; do install -m 0644 -o root -g root "$u" /etc/systemd/system/; done
systemctl daemon-reload

[ -e /etc/radar/modo ] || echo paralelo > /etc/radar/modo
# Sempre ligados: deploy por puxada e backup. Replicação do Azure só no modo "paralelo" (a própria unidade confere). As tarefas de e-mail,
# expurgo e monitor ficam DESLIGADAS: só o comando "radar-modo producao" as liga, na virada.
systemctl enable --now radar-puxar.timer radar-backup.timer radar-replicar.timer radar-status.timer
echo "Instalado. Modo atual: $(cat /etc/radar/modo). Próximo passo: criar-banco.sh e preencher /etc/radar/radar.env (docs/ONPREM.md)."
