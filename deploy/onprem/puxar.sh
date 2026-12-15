#!/usr/bin/env bash
# Deploy por "puxada": consulta as releases do GitHub e instala a mais nova (prefixo "onprem-") que ainda não está no ar.
# Roda como o usuário radar-deploy, a cada poucos minutos (radar-puxar.timer). O servidor SÓ faz conexões de saída (HTTPS) para o GitHub;
# nada entra. A release só existe depois da aprovação no GitHub (workflow "Pacote on-prem", environment onprem).
#
# Passos: baixa o pacote e confere o SHA-256 (e, se configurado, a atestação de origem) -> descompacta -> faz um backup rápido ->
# aplica as migrações -> troca o link "current" -> reinicia -> confere /healthz (versão e banco). Se algo falhar depois da troca, volta
# sozinho para a versão anterior e TRAVA novos deploys (arquivo PIN) até uma pessoa liberar.
#
# Não imprime segredos. Configuração em /etc/radar/deploy.env (RADAR_REPO, DATABASE_URL_MIGRACAO).
set -euo pipefail

BASE="${RADAR_BASE:-/opt/radar}"
ENV_DEPLOY="${RADAR_ENV_DEPLOY:-/etc/radar/deploy.env}"
MODO_ARQ="${RADAR_MODO_ARQ:-/etc/radar/modo}"
PORTA="${RADAR_PORTA:-3000}"
MANTER="${RADAR_MANTER:-5}"

log() { logger -t radar-puxar -- "$*" 2>/dev/null || true; echo "$(date '+%F %T') $*"; }
falha() { log "ERRO: $*"; exit 1; }

# shellcheck disable=SC1090
[ -r "$ENV_DEPLOY" ] && . "$ENV_DEPLOY"
: "${RADAR_REPO:?Falta RADAR_REPO em $ENV_DEPLOY (ex.: agentanalisedegoverno-svg/dashboard-metrics-team)}"
[[ "$RADAR_REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || falha "RADAR_REPO inválido."

mkdir -p "$BASE/releases" "$BASE/shared"
exec 9>"$BASE/shared/puxar.lock"
flock -n 9 || { log "Outra execução em andamento; saindo."; exit 0; }

if [ -e "$BASE/shared/PIN" ]; then log "Deploy travado (PIN: $(head -c 80 "$BASE/shared/PIN")). Remova $BASE/shared/PIN para liberar."; exit 0; fi

atual=""
[ -L "$BASE/current" ] && atual="$(basename "$(readlink -f "$BASE/current")")"

# --- descobre a release mais nova ---------------------------------------------------------------------------------------------
api="https://api.github.com/repos/$RADAR_REPO/releases?per_page=30"
resp="$(curl -fsS --max-time 30 -H 'Accept: application/vnd.github+json' -H 'User-Agent: radar-puxar' "$api")" || falha "Não consegui consultar o GitHub."
linha="$(printf '%s' "$resp" | jq -r '[.[] | select(.draft==false and .prerelease==false and (.tag_name|test("^onprem-[A-Za-z0-9._-]+$")))][0]
  | if .==null then "" else . as $r | [$r.tag_name,
      (([$r.assets[]|select(.name==("radar-"+$r.tag_name+".tar.gz"))|.browser_download_url][0]) // ""),
      (([$r.assets[]|select(.name==("radar-"+$r.tag_name+".tar.gz.sha256"))|.browser_download_url][0]) // "")] | @tsv end')"
[ -n "$linha" ] || { log "Nenhuma release onprem- publicada."; exit 0; }
IFS=$'\t' read -r tag url_pacote url_soma <<<"$linha"
[ -n "$url_pacote" ] && [ -n "$url_soma" ] || falha "Release $tag sem pacote ou sem .sha256."
[ "$tag" = "$atual" ] && exit 0
[ -d "$BASE/releases/$tag" ] && [ "$tag" != "$atual" ] && log "Release $tag já está em releases/ mas não é a atual; reinstalando."

log "Nova versão: $tag (atual: ${atual:-nenhuma})."
tmp="$(mktemp -d "$BASE/shared/baixando.XXXXXX")"; trap 'rm -rf "$tmp"' EXIT

# --- baixa e confere ----------------------------------------------------------------------------------------------------------
pacote="radar-$tag.tar.gz"
for u in "$url_pacote" "$url_soma"; do
  [[ "$u" == "https://github.com/$RADAR_REPO/releases/download/$tag/"* ]] || falha "Endereço de download inesperado."
done
curl -fsSL --max-time 300 -o "$tmp/$pacote" "$url_pacote" || falha "Falha ao baixar o pacote."
curl -fsSL --max-time 60 -o "$tmp/$pacote.sha256" "$url_soma" || falha "Falha ao baixar o SHA-256."
( cd "$tmp" && sha256sum --check --status "$pacote.sha256" ) || falha "SHA-256 do pacote NÃO confere. Nada foi instalado."
if [ "${RADAR_VERIFICAR_ATESTACAO:-0}" = "1" ]; then
  command -v gh >/dev/null || falha "RADAR_VERIFICAR_ATESTACAO=1 exige o GitHub CLI (gh) instalado."
  gh attestation verify "$tmp/$pacote" --repo "$RADAR_REPO" >/dev/null || falha "A atestação de origem do pacote NÃO confere. Nada foi instalado."
  log "Atestação de origem conferida."
fi

# --- descompacta com segurança -----------------------------------------------------------------------------------------------
conteudo="$(tar -tzf "$tmp/$pacote")" || falha "Pacote ilegível."
if grep -Eq '(^/|\.\./)' <<<"$conteudo"; then falha "Pacote com caminhos suspeitos."; fi
rm -rf "$BASE/releases/$tag.novo"; mkdir -p "$BASE/releases/$tag.novo"
tar -xzf "$tmp/$pacote" -C "$BASE/releases/$tag.novo" --strip-components=1 --no-same-owner
[ "$(tr -d '[:space:]' < "$BASE/releases/$tag.novo/VERSAO")" = "$tag" ] || falha "VERSAO do pacote não bate com a tag."
for f in app/servidor.mjs dist/index.html db/migrations; do [ -e "$BASE/releases/$tag.novo/$f" ] || falha "Pacote incompleto (falta $f)."; done
rm -rf "$BASE/releases/$tag"; mv "$BASE/releases/$tag.novo" "$BASE/releases/$tag"

# --- backup rápido e migrações (antes de trocar a versão, como no pipeline da Cloudflare) -----------------------------------------
if [ -x /usr/local/sbin/radar-backup ]; then sudo -n -u postgres /usr/local/sbin/radar-backup --pre-deploy >/dev/null || falha "Backup pré-deploy falhou; nada foi alterado."; fi
( cd "$BASE/releases/$tag" && bash deploy/onprem/migrar-local.sh ) || falha "Migração falhou. A versão $atual continua no ar."

# --- troca e confere -----------------------------------------------------------------------------------------------------------
anterior="$atual"
ln -sfn "releases/$tag" "$BASE/current.novo"; mv -Tf "$BASE/current.novo" "$BASE/current"
sudo -n systemctl restart radar.service || { log "Falha ao reiniciar."; ok=0; }

ok=0
for _ in $(seq 1 30); do
  sleep 2
  if curl -fsS --max-time 5 "http://127.0.0.1:$PORTA/healthz" 2>/dev/null | jq -e --arg v "$tag" '.ok==true and .banco==true and .versao==$v' >/dev/null 2>&1; then ok=1; break; fi
done

if [ "$ok" != 1 ]; then
  log "Versão $tag NÃO ficou saudável."
  if [ -n "$anterior" ] && [ -d "$BASE/releases/$anterior" ]; then
    ln -sfn "releases/$anterior" "$BASE/current.novo"; mv -Tf "$BASE/current.novo" "$BASE/current"
    sudo -n systemctl restart radar.service || true
    log "Voltei para $anterior."
  fi
  echo "$tag falhou em $(date '+%F %T')" > "$BASE/shared/PIN"
  falha "Deploy de $tag revertido e travado (PIN)."
fi

log "Versão $tag no ar."
# Guarda as últimas versões (para reverter) e apaga o resto.
ls -1dt "$BASE"/releases/onprem-* 2>/dev/null | tail -n +"$((MANTER + 1))" | while read -r velha; do
  [ "$(basename "$velha")" = "$tag" ] || rm -rf "$velha"
done
