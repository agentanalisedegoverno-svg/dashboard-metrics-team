#!/usr/bin/env bash
# radar-status: coleta o estado dos serviços/agendamentos do servidor e a carga do banco e grava um status.json estático
# (lido pela página /status/, que o nginx serve SEM login, só para a rede interna). Roda a cada minuto (radar-status.timer).
#
# O QUE SAI NO ARQUIVO (público na rede interna): estado de serviços e timers do systemd, horários de execução, carga/memória/disco,
# saúde do túnel, estatísticas do banco (tamanho, conexões, commits, nomes e tamanhos de tabelas). NUNCA: dados de oportunidades,
# pessoas, e-mails, senhas, chaves, trechos de log ou strings de conexão.
set -uo pipefail
umask 022
export LC_ALL=C

DESTINO="${STATUS_DIR:-/var/lib/radar-status}"
API_URL="${STATUS_API_URL:-}"       # opcional: URL pública da API (Worker) para a sonda ponta a ponta
agora="$(date +%s)"
modo="$(tr -d '[:space:]' < /etc/radar/modo 2>/dev/null || true)"; modo="${modo:-desconhecido}"

num() { if [[ "${1:-}" =~ ^[0-9]+$ ]]; then echo "$1"; else echo null; fi; }
ep() { local v="${1#@}"; if [[ "$v" =~ ^[0-9]+$ ]] && [ "$v" -gt 0 ]; then echo "$v"; else echo null; fi; }
prop() { systemctl show --timestamp=unix --value -p "$2" "$1" 2>/dev/null | head -1; }

TIMERS="$(systemctl list-timers --all --output=json --no-pager 2>/dev/null || true)"
jq -e . >/dev/null 2>&1 <<<"$TIMERS" || TIMERS='[]'
timer_us() { # unit campo -> epoch em segundos ou null
  local v; v="$(jq -r --arg u "$1" --arg c "$2" '[.[] | select(.unit == $u) | .[$c]][0] // empty' <<<"$TIMERS")"
  if [[ "$v" =~ ^[0-9]+$ ]] && [ "$v" -gt 0 ]; then echo $((v / 1000000)); else echo null; fi
}

# ---- trabalhadores agendados (timer + serviço) --------------------------------------------------------------------------
trabalhador() { # nome|descricao|servico|timer|esperado_em(sempre|paralelo|producao|nunca)|limite_s (atraso aceitável)
  local nome="$1" desc="$2" svc="$3" tim="$4" esp="$5" lim="$6" esperado=false
  { [ "$esp" = sempre ] || [ "$esp" = "$modo" ]; } && esperado=true
  local t_ativo t_hab resultado codigo ativo ini fim dur=null prox ult estado nota=""
  t_ativo="$(prop "$tim" ActiveState)"; t_hab="$(prop "$tim" UnitFileState)"
  resultado="$(prop "$svc" Result)"; codigo="$(prop "$svc" ExecMainStatus)"; ativo="$(prop "$svc" ActiveState)"
  ini="$(ep "$(prop "$svc" ExecMainStartTimestamp)")"; fim="$(ep "$(prop "$svc" ExecMainExitTimestamp)")"
  prox="$(timer_us "$tim" next)"; ult="$(timer_us "$tim" last)"
  if [ "$ini" != null ] && [ "$fim" != null ] && [ "$fim" -ge "$ini" ]; then dur=$((fim - ini)); fi
  if [ "$esperado" = true ]; then
    if [ "$t_ativo" != active ]; then estado=falha; nota="agendamento parado"
    elif [ -n "$resultado" ] && [ "$resultado" != success ]; then estado=falha; nota="última execução: $resultado (código ${codigo:-?})"
    elif [ "$fim" != null ] && [ $((agora - fim)) -gt "$lim" ]; then estado=atencao; nota="sem execução recente"
    elif [ "$fim" = null ] && [ "$ativo" != active ] && [ "$ativo" != activating ]; then estado=aguardando; nota="ainda não executou"
    else estado=ok
    fi
  else
    if [ "$t_ativo" = active ]; then estado=atencao; nota="ligado fora do modo esperado ($esp)"; else estado=desligado; nota="esperado só no modo: $esp"; fi
  fi
  [ "$ativo" = activating ] || [ "$ativo" = active ] && nota="${nota:+$nota; }executando agora"
  jq -n --arg nome "$nome" --arg desc "$desc" --arg estado "$estado" --arg nota "$nota" --arg esp "$esp" --arg resultado "$resultado" \
    --arg t_hab "$t_hab" --arg t_ativo "$t_ativo" --argjson esperado "$esperado" --argjson ini "$ini" --argjson fim "$fim" \
    --argjson dur "$dur" --argjson prox "$prox" --argjson ult "$ult" --argjson codigo "$(num "$codigo")" \
    '{nome:$nome, descricao:$desc, estado:$estado, nota:$nota, esperado_em:$esp, esperado_agora:$esperado, timer:{ativo:$t_ativo, habilitado:$t_hab, proximo:$prox, ultimo_disparo:$ult},
      execucao:{resultado:$resultado, codigo:$codigo, inicio:$ini, fim:$fim, duracao_s:$dur}}'
}

TRAB="$( {
  trabalhador "Deploy automático" "Busca e instala novas versões do GitHub (a cada 5 min)" radar-puxar.service radar-puxar.timer sempre 900
  trabalhador "Backup local" "pg_dump do banco (a cada 6 h)" radar-backup.service radar-backup.timer sempre 28800
  trabalhador "Cópia do Azure" "Replicação noturna do Azure (abandonada: a cópia é feita por dump manual; deve ficar desligada)" radar-replicar.service radar-replicar.timer nunca 93600
  trabalhador "Envio de e-mails" "Avisos de oportunidades pelo SMTP (a cada 5 min, só em produção)" radar-emails.service radar-emails.timer producao 1800
  trabalhador "Expurgo" "Apaga arquivadas vencidas (só em produção)" radar-expurgo.service radar-expurgo.timer producao 93600
  trabalhador "Monitor de licitações" "Fase 2 (desligado nesta versão)" radar-monitor.service radar-monitor.timer nunca 93600
  trabalhador "Coletor de status" "Gera esta página (a cada minuto)" radar-status.service radar-status.timer sempre 300
} | jq -s '.' )"

# ---- serviços contínuos --------------------------------------------------------------------------------------------------
infra() { # nome|descricao|unidade
  local at ini; at="$(prop "$3" ActiveState)"; ini="$(ep "$(prop "$3" ActiveEnterTimestamp)")"
  local estado=ok; [ "$at" = active ] || estado=falha
  jq -n --arg nome "$1" --arg desc "$2" --arg u "$3" --arg at "$at" --arg estado "$estado" --argjson ini "$ini" \
    '{nome:$nome, descricao:$desc, unidade:$u, estado:$estado, ativo:$at, desde:$ini}'
}
INFRA="$( {
  infra "Aplicação Radar" "Servidor Node (porta 3000, só local)" radar.service
  infra "nginx" "Entrada HTTP da rede interna" nginx.service
  infra "PostgreSQL" "Banco de dados local" postgresql.service
  infra "Túnel Cloudflare" "cloudflared: entrada da API externa" cloudflared.service
} | jq -s '.' )"

# ---- sondas (testes de ponta a ponta) -------------------------------------------------------------------------------------
sonda() { # nome|estado|detalhe|ms
  jq -n --arg nome "$1" --arg estado "$2" --arg det "$3" --argjson ms "$(num "${4:-}")" '{nome:$nome, estado:$estado, detalhe:$det, ms:$ms}'
}
ms() { echo $(( ($(date +%s%N) - $1) / 1000000 )); }

SONDAS="$( {
  t0=$(date +%s%N); h="$(curl -s -m 5 http://127.0.0.1:3000/healthz 2>/dev/null || true)"; d=$(ms "$t0")
  if [ "$(jq -r '.ok // false' <<<"$h" 2>/dev/null)" = true ] && [ "$(jq -r '.banco // false' <<<"$h" 2>/dev/null)" = true ]; then
    sonda "Saúde do app (healthz)" ok "ok, banco conectado, versão $(jq -r '.versao // "?"' <<<"$h")" "$d"
  else sonda "Saúde do app (healthz)" falha "sem resposta válida ou banco indisponível" "$d"; fi

  r="$(curl -s -m 4 http://127.0.0.1:20241/ready 2>/dev/null || true)"; c="$(jq -r '.readyConnections // 0' <<<"$r" 2>/dev/null || echo 0)"
  if [ "${c:-0}" -ge 1 ] 2>/dev/null; then sonda "Túnel Cloudflare (conexões prontas)" ok "$c de 4 conexões prontas" ""
  else sonda "Túnel Cloudflare (conexões prontas)" falha "nenhuma conexão pronta: a API externa responde 502" ""; fi

  if [ -n "$API_URL" ]; then
    t0=$(date +%s%N); code="$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$API_URL/api/externo/campos" 2>/dev/null || true)"; d=$(ms "$t0")
    if [ "$code" = 401 ]; then sonda "API externa (Worker → túnel → app)" ok "caminho completo respondendo (401 sem chave, como esperado)" "$d"
    else sonda "API externa (Worker → túnel → app)" falha "resposta HTTP ${code:-sem resposta} (esperado 401 sem chave)" "$d"; fi
  fi

  if timeout 4 bash -c 'echo > /dev/tcp/smtp.gmail.com/465' 2>/dev/null; then sonda "Saída para o Gmail (465)" ok "porta alcançável" ""
  else sonda "Saída para o Gmail (465)" atencao "porta bloqueada ou sem internet: e-mails não saem" ""; fi
} | jq -s '.' )"

# ---- sistema --------------------------------------------------------------------------------------------------------------
read -r l1 l5 l15 _ < /proc/loadavg
ncpu="$(nproc 2>/dev/null || echo 1)"
mem_total="$(awk '/^MemTotal:/ {print $2*1024}' /proc/meminfo)"; mem_disp="$(awk '/^MemAvailable:/ {print $2*1024}' /proc/meminfo)"
read -r disco_total disco_usado < <(df -B1 --output=size,used / | tail -1)
up="$(awk '{print int($1)}' /proc/uptime)"
SISTEMA="$(jq -n --arg host "$(hostname)" --argjson up "$up" --argjson l1 "$l1" --argjson l5 "$l5" --argjson l15 "$l15" --argjson cpu "$ncpu" \
  --argjson mt "$(num "$mem_total")" --argjson md "$(num "$mem_disp")" --argjson dt "$(num "$disco_total")" --argjson du "$(num "$disco_usado")" \
  '{host:$host, uptime_s:$up, carga:{m1:$l1,m5:$l5,m15:$l15}, cpus:$cpu, memoria:{total:$mt, disponivel:$md}, disco:{total:$dt, usado:$du}}')"
VERSAO="$(basename "$(readlink -f /opt/radar/current 2>/dev/null)" 2>/dev/null || true)"

# ---- banco ----------------------------------------------------------------------------------------------------------------
read -r -d '' SQL <<'EOSQL' || true
select json_build_object(
 'banco', (select json_build_object(
    'versao', current_setting('server_version'),
    'tamanho_bytes', pg_database_size(current_database()),
    'conexoes', (select count(*) from pg_stat_activity where datname = current_database()),
    'max_conexoes', current_setting('max_connections')::int,
    'commits', d.xact_commit, 'rollbacks', d.xact_rollback,
    'cache_hit_pct', round(100.0 * d.blks_hit / nullif(d.blks_hit + d.blks_read, 0), 2),
    'deadlocks', d.deadlocks, 'arquivos_temp_bytes', d.temp_bytes,
    'estatisticas_desde', extract(epoch from d.stats_reset)::bigint,
    'postgres_desde', extract(epoch from pg_postmaster_start_time())::bigint)
   from pg_stat_database d where d.datname = current_database()),
 'tabelas', (select coalesce(json_agg(t), '[]'::json) from (
    select relname as tabela, n_live_tup as linhas, pg_total_relation_size(relid) as bytes,
           n_tup_ins as inseridas, n_tup_upd as atualizadas, n_tup_del as apagadas,
           extract(epoch from greatest(last_autovacuum, last_vacuum))::bigint as vacuum_em
    from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 20) t));
EOSQL
BANCO='null'; BANCO_ERRO=""
if [ -n "${DATABASE_URL:-}" ]; then
  if out="$(PGCONNECT_TIMEOUT=5 timeout 15 psql "$DATABASE_URL" -X -At -v ON_ERROR_STOP=1 -c "$SQL" 2>/dev/null)" && jq -e . >/dev/null 2>&1 <<<"$out"; then BANCO="$out"
  else BANCO_ERRO="consulta ao banco falhou"; fi
else BANCO_ERRO="DATABASE_URL não definido para o coletor"; fi

# ---- junta, calcula taxas e histórico, grava de forma atômica ------------------------------------------------------------
mkdir -p "$DESTINO"
PREV="$(cat "$DESTINO/status.json" 2>/dev/null || true)"; jq -e . >/dev/null 2>&1 <<<"$PREV" || PREV='null'

TMP="$(mktemp "$DESTINO/.status.XXXXXX")"
jq -n --argjson agora "$agora" --arg modo "$modo" --arg versao "$VERSAO" --argjson prev "$PREV" --argjson sistema "$SISTEMA" \
  --argjson trab "$TRAB" --argjson infra "$INFRA" --argjson sondas "$SONDAS" --argjson bd "$BANCO" --arg bd_erro "$BANCO_ERRO" '
  def pior: if any(.[]; . == "falha") then "falha" elif any(.[]; . == "atencao") then "atencao" else "ok" end;
  # commits por minuto (só se o contador não reiniciou entre as duas coletas)
  ( if $bd != null and $prev != null and ($prev.banco.banco.postgres_desde // 0) == ($bd.banco.postgres_desde // -1)
       and ($agora - ($prev.gerado_em // $agora)) > 0 and ($bd.banco.commits >= ($prev.banco.banco.commits // 0))
    then (((($bd.banco.commits - $prev.banco.banco.commits) * 60) / ($agora - $prev.gerado_em)) * 10 | round / 10) else null end ) as $cpm
  | ( [ $trab[] | select(.esperado_agora) | .estado ] + [ $infra[].estado ] + [ $sondas[].estado ] | map(if . == "aguardando" then "ok" else . end) | pior ) as $geral
  | { gerado_em: $agora, modo: $modo, versao: $versao, estado_geral: $geral, sistema: $sistema,
      trabalhadores: $trab, servicos: $infra, sondas: $sondas,
      banco: ( if $bd == null then null else ($bd + {taxa: {commits_por_min: $cpm}}) end ), banco_erro: (if $bd == null then $bd_erro else null end),
      historico: ( (($prev.historico // []) + [ { t: $agora, carga1: $sistema.carga.m1, conexoes: ($bd.banco.conexoes // null), commits_min: $cpm } ]) | .[-180:] ) }
' > "$TMP" && jq -e . "$TMP" >/dev/null && chmod 0644 "$TMP" && mv -f "$TMP" "$DESTINO/status.json" || { rm -f "$TMP"; exit 1; }
