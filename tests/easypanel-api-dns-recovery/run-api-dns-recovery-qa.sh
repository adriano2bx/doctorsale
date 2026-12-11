#!/usr/bin/env bash
# QA: o proxy web (nginx) volta a alcançar a API após recriação da API com IP novo?
#
# Uso: bash run-api-dns-recovery-qa.sh <before|after> <nginx.conf> <dir-evidencia> <dir-trabalho>
#   before  espera reproduzir a falha: após a troca de IP, /api/ não responde com a API nova.
#   after   espera recuperação: a API nova responde pelo proxy sem recarregar o nginx.
#
# Ambiente descartável: rede bridge exclusiva com `internal: true` (sem egress), sub-rede 10.250.x.0/24 livre,
# imagem base local nginx:alpine (sem pull), contêineres com prefixo próprio. A "API" é um nginx stand-in
# que responde em api:3000; não é a API do DoctorSale. Só remove recursos com o prefixo desta execução.
# Contêineres alheios são comparados por ID e nome antes e depois.
set -u
MODE=${1:-}; CONF=${2:-}; OUT=${3:-}; WORK=${4:-}
case "$MODE" in before|after) ;; *) echo "uso: $0 <before|after> <nginx.conf> <dir-evidencia> <dir-trabalho>" >&2; exit 2;; esac
[ -f "$CONF" ] || { echo "nginx.conf ausente: $CONF" >&2; exit 2; }
REPO=$(cd "$(dirname "$0")/../.." && pwd)
DIST="$REPO/frontend/dist"
[ -f "$DIST/index.html" ] || { echo "dist ausente: $DIST" >&2; exit 2; }
mkdir -p "$OUT/probes" "$OUT/logs" "$WORK" || exit 2

TS=$(date -u +%Y%m%d%H%M%S)
P="dsqa-dnsrec-$MODE-$TS-$$"
NET="$P-net"; API="$P-api"; WEB="$P-web"; IMG="$P-web:qa"; CTX="$WORK/$P-ctx"
LOG="$OUT/run-$MODE.log"
fail=0
say() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$LOG"; }
check() { # $1 descrição, $2 resultado (0 = ok)
  if [ "$2" -eq 0 ]; then say "OK    $1"; else say "FALHA $1"; fail=1; fi
}

CLEANED=0
cleanup() {
  [ "$CLEANED" = 1 ] && return
  CLEANED=1
  docker rm -f "$WEB" "$API" >/dev/null 2>&1
  docker network rm "$NET" >/dev/null 2>&1
  docker image rm "$IMG" >/dev/null 2>&1
  left=$(docker ps -a --format '{{.Names}}' | grep -c "^$P" || true)
  nets=$(docker network ls --format '{{.Name}}' | grep -c "^$NET\$" || true)
  imgs=$(docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -c "^$IMG\$" || true)
  say "LIMPEZA contêineres_restantes=$left redes_restantes=$nets imagens_restantes=$imgs"
  docker ps -a --no-trunc --format '{{.ID}} {{.Names}}' | sort > "$OUT/foreign-containers-after-$MODE.txt"
  # Falha só se algum contêiner que existia antes sumiu ou trocou de ID. Contêineres criados por outras
  # sessões durante a execução são listados à parte, sem ação.
  gone=$(comm -23 "$OUT/foreign-containers-before-$MODE.txt" "$OUT/foreign-containers-after-$MODE.txt" | wc -l)
  added=$(comm -13 "$OUT/foreign-containers-before-$MODE.txt" "$OUT/foreign-containers-after-$MODE.txt" | wc -l)
  if [ "$gone" -eq 0 ]; then say "OK    nenhum contêiner alheio existente foi removido ou alterado (novos alheios, sem ação: $added)"
  else say "FALHA $gone contêiner(es) alheio(s) existente(s) sumiu(ram)"; fail=1; fi
  [ "$left$nets$imgs" = "000" ] || fail=1
  rm -rf "$CTX"
}
trap 'cleanup' EXIT

say "INÍCIO modo=$MODE prefixo=$P"
say "nginx.conf sha256=$(sha256sum "$CONF" | cut -d' ' -f1) (arquivo testado: $CONF)"
docker ps -a --no-trunc --format '{{.ID}} {{.Names}}' | sort > "$OUT/foreign-containers-before-$MODE.txt"

# Sub-rede livre dentro de 10.250.0.0/16
used=$(docker network ls -q | xargs -r docker network inspect --format '{{range .IPAM.Config}}{{.Subnet}}{{"\n"}}{{end}}' | sort -u)
for i in $(seq 0 255); do s="10.250.$i.0/24"; grep -qxF "$s" <<<"$used" || break; done
IP1="10.250.$i.10"; IP2="10.250.$i.11"
say "sub-rede=$s IP_API_1=$IP1 IP_API_2=$IP2"

# Contexto de build: mesmo runtime de frontend/Dockerfile (nginx:alpine + nginx.conf + dist), sem npm.
mkdir -p "$CTX/dist" && cp "$CONF" "$CTX/nginx.conf" && cp -r "$DIST/." "$CTX/dist/"
printf '%s\n' 'FROM nginx:alpine' 'COPY nginx.conf /etc/nginx/nginx.conf' 'COPY dist /usr/share/nginx/html' \
  'RUN chown -R 101:101 /var/cache/nginx' 'USER 101' 'EXPOSE 8080' > "$CTX/Dockerfile"
if docker build --network none -q -t "$IMG" "$CTX" >"$OUT/logs/build-$MODE.log" 2>&1; then
  check "build da imagem web a partir de nginx:alpine local, sem rede" 0
else
  check "build da imagem web a partir de nginx:alpine local, sem rede" 1; exit 1
fi

if docker network create --internal --driver bridge --subnet "$s" "$NET" >/dev/null 2>&1; then
  check "rede interna exclusiva (internal=true)" 0
else
  check "rede interna exclusiva (internal=true)" 1; exit 1
fi
say "rede internal=$(docker network inspect "$NET" --format '{{.Internal}}')"

# Stand-in da API: nginx que devolve gen e a URI recebida, para provar qual instância respondeu e o caminho preservado.
mkapi() { # $1 geração, $2 arquivo de saída
cat > "$2" <<CONF
worker_processes 1;
pid /tmp/standin.pid;
events {}
http {
  access_log off;
  server {
    listen 3000;
    location /api/ {
      default_type application/json;
      add_header X-Standin-Gen $1 always;
      return 200 '{"gen":"$1","uri":"\$request_uri"}';
    }
    location / { return 404; }
  }
}
CONF
}
mkapi gen1 "$WORK/$P-api-gen1.conf"; mkapi gen2 "$WORK/$P-api-gen2.conf"

start_api() { # $1 geração, $2 IP
  docker run -d --name "$API" --network "$NET" --ip "$2" --network-alias api \
    -v "$WORK/$P-api-$1.conf:/etc/nginx/nginx.conf:ro" nginx:alpine >/dev/null
}
start_api gen1 "$IP1" && say "API stand-in gen1 iniciada em $IP1"

docker run -d --name "$WEB" --network "$NET" --cap-drop ALL --security-opt no-new-privileges:true \
  --tmpfs /tmp "$IMG" >/dev/null && say "web iniciado"

# Requisição HTTP bruta a partir do contêiner web (rede sem egress). Grava resposta completa.
probe() { # $1 nome, $2 caminho -> imprime o código de status
  local f="$OUT/probes/$MODE-$1.txt"
  # O sleep mantém o envio aberto até o nginx responder: com a API fora, o connect ao IP antigo só falha após
  # proxy_connect_timeout (3 s), e um fechamento antecipado descartaria a resposta.
  docker exec "$WEB" sh -c "(printf 'GET $2 HTTP/1.1\r\nHost: web.test\r\nConnection: close\r\n\r\n'; sleep 6) | nc -w 12 127.0.0.1 8080" >"$f" 2>&1
  head -n1 "$f" | tr -d '\r' | awk '{print $2}'
}
body_gen() { sed -n 's/.*"gen":"\([^"]*\)".*/\1/p' "$1" | head -n1; }

# Espera a web e a API ficarem respondendo antes da linha de base
for n in $(seq 1 30); do [ "$(probe healthz-wait /healthz)" = "200" ] && break; sleep 1; done
check "linha de base: /healthz 200" "$([ "$(probe baseline-healthz /healthz)" = 200 ]; echo $?)"
s_api=$(probe baseline-api "/api/health/live?qa=1")
check "linha de base: /api/ 200 via gen1 com query preservada" "$([ "$s_api" = 200 ] && grep -q 'uri":"/api/health/live?qa=1' "$OUT/probes/$MODE-baseline-api.txt"; echo $?)"
s_up=$(probe baseline-upload "/api/products/0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d/files")
check "linha de base: rota de upload (regex) 200 com caminho preservado" "$([ "$s_up" = 200 ] && grep -q '/files' "$OUT/probes/$MODE-baseline-upload.txt"; echo $?)"
check "linha de base: cabeçalhos de segurança e Cache-Control no-store em /api/" "$(grep -qi 'Cache-Control: no-store' "$OUT/probes/$MODE-baseline-api.txt" && grep -qi 'X-Frame-Options: DENY' "$OUT/probes/$MODE-baseline-api.txt" && grep -qi 'Content-Security-Policy' "$OUT/probes/$MODE-baseline-api.txt"; echo $?)"
docker exec "$WEB" getent hosts api >"$OUT/probes/$MODE-dns-before-recreate.txt" 2>&1
say "DNS api antes da recriação (getent): $(awk '{print $1}' "$OUT/probes/$MODE-dns-before-recreate.txt" | head -n1)"

# Recriação da API: remove o contêiner antigo e sobe outro com IP diferente.
docker rm -f "$API" >/dev/null && say "API antiga removida (IP $IP1)"
g1=$(probe gap-1 /api/health/live); g2=$(probe gap-2 /api/health/live)
say "durante a ausência da API: status=$g1,$g2 (gateway: 502 ou 504 por timeout de connect; ambos são erro de gateway)"
cp "$OUT/probes/$MODE-gap-1.txt" "$OUT/probes/$MODE-gap-1-body-ref.txt" 2>/dev/null
start_api gen2 "$IP2" && say "API nova gen2 iniciada em $IP2"
say "IP atual da API: $(docker inspect "$API" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')"
docker exec "$WEB" getent hosts api >"$OUT/probes/$MODE-dns-after-recreate.txt" 2>&1
say "DNS api após recriação (getent, resolvido pelo DNS do Docker): $(awk '{print $1}' "$OUT/probes/$MODE-dns-after-recreate.txt" | head -n1)"

# Observação: 12 amostras a cada 5 s (60 s) após a API nova subir.
ok_gen2=0; first_ok=""; t0=$(date +%s)
for k in $(seq -w 1 10); do
  sleep 2
  st=$(probe "recover-$k" /api/health/live)
  gen=$(body_gen "$OUT/probes/$MODE-recover-$k.txt")
  el=$(( $(date +%s) - t0 ))
  say "amostra $k (+${el}s desde a subida da API nova): status=$st gen=${gen:-none}"
  if [ "$st" = 200 ] && [ "$gen" = gen2 ]; then ok_gen2=$((ok_gen2+1)); [ -z "$first_ok" ] && first_ok="+${el}s"; fi
done
say "amostras 200 via gen2: $ok_gen2/10${first_ok:+ (primeira em $first_ok)}"

# Controle causal: um reload do nginx (novo processo de resolução) deve restaurar o /api/ com a API nova.
docker exec "$WEB" nginx -s reload >"$OUT/logs/reload-control-$MODE.log" 2>&1; sleep 3
ctrl=$(probe control-reload /api/health/live); ctrl_gen=$(body_gen "$OUT/probes/$MODE-control-reload.txt")
say "controle após nginx -s reload: status=$ctrl gen=${ctrl_gen:-none}"

docker logs "$WEB" >"$OUT/logs/web-$MODE.log" 2>&1
docker logs "$API" >"$OUT/logs/api-standin-$MODE.log" 2>&1

if [ "$MODE" = before ]; then
  check "REGRESSÃO REPRODUZIDA: após troca de IP, /api/ não recupera (0 amostras via gen2)" "$([ "$ok_gen2" -eq 0 ]; echo $?)"
  check "CONTROLE: nginx -s reload restaura /api/ via gen2 (resolução fixada na inicialização)" "$([ "$ctrl" = 200 ] && [ "$ctrl_gen" = gen2 ]; echo $?)"
else
  check "RECUPERAÇÃO: /api/ volta a responder via gen2 sem recarregar o nginx" "$([ "$ok_gen2" -gt 0 ]; echo $?)"
fi
check "durante a ausência a API responde erro de gateway (502/504)" "$(case "$g1$g2" in 502502|502504|504502|504504) echo 0;; *) echo 1;; esac)"
cleanup
exit $fail
