#!/usr/bin/env bash
# Volta para a versão anterior (ou para uma tag indicada) e TRAVA novos deploys, para o puxar.sh não reinstalar a versão ruim.
# Uso (como radar-deploy ou root):  reverter.sh [tag]      ex.: reverter.sh onprem-41-a1b2c3d
# Para destravar depois de uma versão corrigida:  rm /opt/radar/shared/PIN
# Atenção: reverter troca só o CÓDIGO. Migrações são aditivas e continuam aplicadas (a versão anterior funciona com elas).
set -euo pipefail

BASE="${RADAR_BASE:-/opt/radar}"
PORTA="${RADAR_PORTA:-3000}"
atual="$(basename "$(readlink -f "$BASE/current")")"
alvo="${1:-}"
if [ -z "$alvo" ]; then
  alvo="$(ls -1dt "$BASE"/releases/onprem-* | xargs -n1 basename | grep -vx "$atual" | head -n1 || true)"
fi
[ -n "$alvo" ] && [ -d "$BASE/releases/$alvo" ] || { echo "Não há versão anterior disponível em $BASE/releases." >&2; exit 1; }
[[ "$alvo" =~ ^onprem-[A-Za-z0-9._-]+$ ]] || { echo "Tag inválida." >&2; exit 2; }

echo "Revertendo: $atual -> $alvo"
ln -sfn "releases/$alvo" "$BASE/current.novo"; mv -Tf "$BASE/current.novo" "$BASE/current"
sudo -n systemctl restart radar.service
for _ in $(seq 1 30); do
  sleep 2
  if curl -fsS --max-time 5 "http://127.0.0.1:$PORTA/healthz" | jq -e --arg v "$alvo" '.ok==true and .versao==$v' >/dev/null 2>&1; then
    echo "$alvo no ar. Deploys automáticos TRAVADOS (remova $BASE/shared/PIN para liberar)."
    echo "revertido de $atual para $alvo em $(date '+%F %T')" > "$BASE/shared/PIN"
    exit 0
  fi
done
echo "A versão $alvo não respondeu saudável em 60 s. Veja: journalctl -u radar -n 100" >&2
exit 1
