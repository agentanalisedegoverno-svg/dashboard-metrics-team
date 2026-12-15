#!/usr/bin/env bash
# Troca o modo do servidor (instalado como /usr/local/sbin/radar-modo). Rodar como root.
#   radar-modo            mostra o modo atual
#   radar-modo paralelo   fase de validação: dados copiados do Azure toda noite; tarefas que ENVIAM ou APAGAM ficam desligadas
#   radar-modo producao --confirmo   a virada: liga e-mails, expurgo e (se desejado) o monitor; desliga a cópia do Azure
#
# POR QUE existe: na fase paralela o banco local é uma cópia dos dados reais, inclusive a fila de e-mails. Se as tarefas de e-mail
# rodassem ali, as pessoas receberiam e-mails duplicados. E a cópia noturna apagaria dados reais do servidor novo depois da virada.
# Por isso cada tarefa confere o modo antes de rodar (ExecCondition nas unidades) e este comando é a única chave.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo)." >&2; exit 2; }
atual="$(tr -d '[:space:]' < /etc/radar/modo 2>/dev/null || echo paralelo)"
novo="${1:-}"
[ -n "$novo" ] || { echo "Modo atual: $atual"; exit 0; }

case "$novo" in
  paralelo)
    systemctl disable --now radar-emails.timer radar-expurgo.timer radar-monitor.timer 2>/dev/null || true
    echo paralelo > /etc/radar/modo
    systemctl enable --now radar-replicar.timer
    ;;
  producao)
    [ "${2:-}" = "--confirmo" ] || { echo "A virada é uma decisão da gestão. Rode: radar-modo producao --confirmo" >&2; exit 2; }
    systemctl is-active --quiet radar-replicar.service && { echo "Há uma replicação em andamento; espere terminar." >&2; exit 3; }
    systemctl disable --now radar-replicar.timer
    echo producao > /etc/radar/modo
    systemctl enable --now radar-emails.timer radar-expurgo.timer
    echo "Modo producao. O monitor de licitações NÃO foi ligado (segue desligado, como na nuvem). Para ligar: systemctl enable --now radar-monitor.timer"
    ;;
  *) echo "Use: paralelo | producao --confirmo" >&2; exit 2 ;;
esac
echo "Modo: $(cat /etc/radar/modo)"
