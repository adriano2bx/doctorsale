#!/usr/bin/env sh
# Verificação local repetível do MVP DoctorSale, isolada do stack principal.
# Usa projeto Compose, volume, porta e imagens só de QA. Nunca executa "down", "down -v", remoção de volume,
# nem qualquer comando contra o projeto doctorsale-mvp, o volume doctorsale-mvp-pgdata ou a porta 18080.
# Padrões: projeto doctorsale-verify, volume de banco doctorsale-verify-pgdata, volume de arquivos
# doctorsale-verify-product-files, porta 18280.
# Sobrescrita opcional: DOCTORSALE_QA_PROJECT, DOCTORSALE_QA_PGDATA_VOLUME, DOCTORSALE_QA_PRODUCT_FILES_VOLUME,
# DOCTORSALE_QA_PORT. Os nomes de imagem derivam do projeto (<projeto>-api:local e <projeto>-web:local).
# Os dois volumes de QA precisam ser distintos entre si e nunca podem usar o prefixo doctorsale-mvp.
# Checkout limpo: todas as variáveis de QA são passadas explicitamente ao Compose, então o script não depende de .env.
# Os segredos de QA são criados por scripts/local-secrets.sh (sem imprimir valores) e lidos só pelos passos de login
# e de varredura de logs, nunca exibidos.
# Remover o volume de QA é ação manual separada, fora deste script.
# Evidência sanitizada em artifacts/qa/<UTC>/.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# ---- Valores do stack principal, que este script jamais pode usar ----
MAIN_PROJECT=doctorsale-mvp
MAIN_VOLUME=doctorsale-mvp-pgdata
MAIN_PORT=18080

# ---- Valores de QA (validados antes de qualquer chamada ao Docker) ----
QA_PROJECT="${DOCTORSALE_QA_PROJECT:-doctorsale-verify}"
QA_VOLUME="${DOCTORSALE_QA_PGDATA_VOLUME:-doctorsale-verify-pgdata}"
QA_PRODUCT_FILES_VOLUME="${DOCTORSALE_QA_PRODUCT_FILES_VOLUME:-doctorsale-verify-product-files}"
QA_PORT="${DOCTORSALE_QA_PORT:-18280}"

refuse() { echo "RECUSADO antes de qualquer comando Docker: $1" >&2; exit 2; }
case "$QA_PROJECT" in ''|*[!a-z0-9_-]*) refuse "projeto QA inválido ($QA_PROJECT); use minúsculas, dígitos, _ ou -";; esac
case "$QA_VOLUME" in ''|*[!a-z0-9_-]*) refuse "volume QA inválido ($QA_VOLUME); use minúsculas, dígitos, _ ou -";; esac
[ "$QA_PROJECT" != "$MAIN_PROJECT" ] || refuse "o projeto $MAIN_PROJECT é o stack principal"
[ "$QA_VOLUME" != "$MAIN_VOLUME" ] || refuse "o volume $MAIN_VOLUME guarda os dados principais"
case "$QA_PRODUCT_FILES_VOLUME" in ''|*[!a-z0-9_-]*) refuse "volume de arquivos QA inválido ($QA_PRODUCT_FILES_VOLUME); use minúsculas, dígitos, _ ou -";; esac
case "$QA_PRODUCT_FILES_VOLUME" in doctorsale-mvp*) refuse "volume de arquivos QA ($QA_PRODUCT_FILES_VOLUME) usa o prefixo do stack principal";; esac
[ "$QA_PRODUCT_FILES_VOLUME" != "$QA_VOLUME" ] || refuse "o volume de arquivos QA não pode ser igual ao volume de banco QA ($QA_VOLUME)"
[ "$QA_PRODUCT_FILES_VOLUME" != "$MAIN_VOLUME" ] || refuse "o volume $MAIN_VOLUME guarda os dados principais"
case "$QA_PORT" in ''|*[!0-9]*) refuse "porta QA não numérica ($QA_PORT)";; esac
[ "$QA_PORT" -ge 1024 ] && [ "$QA_PORT" -le 65535 ] || refuse "porta QA fora de 1024–65535 ($QA_PORT)"
[ "$QA_PORT" != "$MAIN_PORT" ] || refuse "a porta $MAIN_PORT pertence ao stack principal"

RUN="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$ROOT/artifacts/qa/$RUN"
mkdir -p "$OUT"
export EVIDENCE_DIR="$OUT"
export MARKER_FILE="$OUT/marker.json"
export BASE_URL="http://127.0.0.1:$QA_PORT"
export SECRETS_DIR="$ROOT/secrets/"
# Variáveis lidas pelo compose.yaml: só sobrescrevem os padrões do stack principal nesta execução.
export DOCTORSALE_WEB_PORT="$QA_PORT"
export DOCTORSALE_PGDATA_VOLUME="$QA_VOLUME"
# Sem esta exportação o Compose raiz falha em "config" (variável obrigatória) num checkout limpo.
export DOCTORSALE_PRODUCT_FILES_VOLUME="$QA_PRODUCT_FILES_VOLUME"
export DOCTORSALE_COMPOSE_PROJECT="$QA_PROJECT"
export DOCTORSALE_API_IMAGE="$QA_PROJECT-api:local"
export DOCTORSALE_WEB_IMAGE="$QA_PROJECT-web:local"

# Todo comando Compose passa por aqui: projeto explícito, nunca o padrão do arquivo.
dc() { docker compose -p "$QA_PROJECT" "$@"; }
step() { echo "== $1"; }
fail() { echo "FALHOU: $1" | tee -a "$OUT/summary.txt"; exit 1; }
assert_cfg() { grep -qF -- "$1" "$OUT/compose-config.yaml" || fail "configuração renderizada sem: $2"; }
forbid_cfg() { if grep -qF -- "$1" "$OUT/compose-config.yaml"; then fail "configuração renderizada contém recurso principal: $2"; fi; }

step "segredos locais"
sh scripts/local-secrets.sh > "$OUT/secrets-status.txt"

step "validação do Compose (projeto $QA_PROJECT, volume $QA_VOLUME, porta $QA_PORT)"
# Renderiza e confere antes de subir qualquer coisa: se a configuração apontar para o principal, para aqui.
dc config > "$OUT/compose-config.yaml" 2> "$OUT/compose-config.err" || { cat "$OUT/compose-config.err"; fail "compose inválido"; }
dc config --format json > "$OUT/compose-config.json" 2>> "$OUT/compose-config.err" || fail "Compose JSON inválido"
assert_cfg "name: $QA_PROJECT" "projeto $QA_PROJECT"
assert_cfg "name: $QA_VOLUME" "volume $QA_VOLUME"
assert_cfg "name: $QA_PRODUCT_FILES_VOLUME" "volume de arquivos $QA_PRODUCT_FILES_VOLUME"
assert_cfg "127.0.0.1:$QA_PORT" "porta $QA_PORT no loopback"
assert_cfg "PUBLIC_ORIGIN: http://127.0.0.1:$QA_PORT" "origem pública QA"
if grep -qx -- "name: $MAIN_PROJECT" "$OUT/compose-config.yaml"; then fail "configuração renderizada usa o projeto principal $MAIN_PROJECT"; fi
forbid_cfg "$MAIN_VOLUME" "volume principal"
forbid_cfg "$MAIN_PORT" "porta principal"
forbid_cfg "doctorsale-mvp-api:local" "imagem principal da API"
forbid_cfg "doctorsale-mvp-web:local" "imagem principal do web"
node - "$OUT/compose-config.json" "$QA_PROJECT" "$QA_VOLUME" "$QA_PORT" "$QA_PRODUCT_FILES_VOLUME" <<'NODE' || fail "segredo do limitador não está restrito à API ou configuração de QA divergiu"
const fs = require('node:fs');
const [file, project, volume, port, productVolume] = process.argv.slice(2);
const c = JSON.parse(fs.readFileSync(file, 'utf8'));
const secrets = (service) => (service.secrets ?? []).map(x => typeof x === 'string' ? x : x.source);
if (c.name !== project || c.volumes?.pgdata?.name !== volume) process.exit(1);
// Arquivos de Produtos: volume próprio de QA, distinto do banco, montado somente na API.
if (c.volumes?.product_files?.name !== productVolume || productVolume === volume) process.exit(1);
const mounts = (service) => (service?.volumes ?? []).filter(v => v.source === 'product_files').length;
if (mounts(c.services?.api) !== 1) process.exit(1);
if (['db', 'migrate', 'web'].some(s => mounts(c.services?.[s]) !== 0)) process.exit(1);
if (c.services?.web?.ports?.[0]?.published !== String(port)) process.exit(1);
if (c.services?.api?.environment?.LOGIN_THROTTLE_KEY_FILE !== '/run/secrets/login_throttle_key') process.exit(1);
if (!secrets(c.services.api).includes('login_throttle_key')) process.exit(1);
if (secrets(c.services.migrate).includes('login_throttle_key')) process.exit(1);
if (!c.secrets?.login_throttle_key?.file?.endsWith('/secrets/login_throttle_key.txt')) process.exit(1);
console.log('segredo do limitador montado somente na API; projeto, volume e porta de QA conferidos');
NODE
echo "configuração QA verificada: projeto, volumes (banco e arquivos), porta, origem e imagens exclusivos" | tee "$OUT/config-check.txt"

step "subida (build + health)"
dc up -d --build --wait --wait-timeout 300 > "$OUT/up.txt" 2>&1 || { cat "$OUT/up.txt"; fail "subida"; }
dc ps --format '{{.Service}} {{.State}} {{.Health}}' > "$OUT/ps.txt"
cat "$OUT/ps.txt"

step "migração e seed idempotentes (inclui usuários novos do roteiro)"
dc run --rm --no-deps migrate sh -c 'node dist/migrate.js && node dist/seed.js' > "$OUT/migrate.txt" 2>&1 || { cat "$OUT/migrate.txt"; fail "migrate"; }
grep -E 'migrate_ok|seed_ok' "$OUT/migrate.txt"

step "verificações de banco (papel de runtime, dentro da API)"
ORG_A_ID=$(node -e "fetch('$BASE_URL/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:'$BASE_URL'},body:JSON.stringify({orgSlug:'clinica-demo',email:'coordenacao@clinica-demo.example.test',password:require('fs').readFileSync('secrets/seed_password.txt','utf8').trim()})}).then(async r=>{const c=r.headers.getSetCookie()[0].split(';')[0];const m=await fetch('$BASE_URL/api/me',{headers:{cookie:c}});process.stdout.write((await m.json()).org.id)})")
ORG_B_ID=$(node -e "fetch('$BASE_URL/api/auth/login',{method:'POST',headers:{'content-type':'application/json',origin:'$BASE_URL'},body:JSON.stringify({orgSlug:'clinica-qa',email:'coordenacao@clinica-qa.example.test',password:require('fs').readFileSync('secrets/seed_password.txt','utf8').trim()})}).then(async r=>{const c=r.headers.getSetCookie()[0].split(';')[0];const m=await fetch('$BASE_URL/api/me',{headers:{cookie:c}});process.stdout.write((await m.json()).org.id)})")
dc exec -T -e CHECK_ORG_ID="$ORG_A_ID" -e CHECK_OTHER_ORG_ID="$ORG_B_ID" api node dist/db-checks.js > "$OUT/db-checks.json" 2>"$OUT/db-checks.err" || { cat "$OUT/db-checks.json"; fail "db-checks"; }
cat "$OUT/db-checks.json"

step "testes e2e (jornada, isolamento, acesso, empresa, invariantes e auth)"
node --test --test-concurrency=1 tests/e2e/security.test.mjs tests/e2e/journey.test.mjs tests/e2e/conversation-message-replies.test.mjs tests/e2e/conversation-delivery-status.test.mjs tests/e2e/sensitive-hidden.test.mjs tests/e2e/scope-loss.test.mjs tests/e2e/acesso-usuarios.test.mjs tests/e2e/last-master-concurrency.test.mjs tests/e2e/sobre-empresa.test.mjs tests/e2e/contact-tags.test.mjs tests/e2e/contact-search.test.mjs tests/e2e/contact-filters.test.mjs tests/e2e/contact-first-contact.test.mjs tests/e2e/contact-marketing-consent.test.mjs tests/e2e/contact-email-type.test.mjs tests/e2e/contact-qualification-options.test.mjs tests/e2e/contact-similarity.test.mjs tests/e2e/contact-status-automation.test.mjs tests/e2e/personal-quick-replies.test.mjs tests/e2e/company-quick-replies.test.mjs tests/e2e/contact-health.test.mjs tests/e2e/contact-change-history.test.mjs > "$OUT/e2e-1.txt" 2>&1 || { tail -40 "$OUT/e2e-1.txt"; fail "e2e-1"; }
grep -E '^# (tests|pass|fail)' "$OUT/e2e-1.txt"

step "seed recusado em produção"
if dc run --rm --no-deps -e NODE_ENV=production migrate node dist/seed.js > "$OUT/seed-prod.txt" 2>&1; then fail "seed executou em produção"; fi
echo "seed recusado em produção: ok (saída não-zero verificada)"

step "persistência: reinício de db e api (somente projeto QA)"
dc restart db api web > "$OUT/restart.txt" 2>&1
dc up -d --wait --wait-timeout 300 >> "$OUT/restart.txt" 2>&1
node --test --test-concurrency=1 tests/e2e/persistence.test.mjs > "$OUT/e2e-2.txt" 2>&1 || { tail -30 "$OUT/e2e-2.txt"; fail "persistencia"; }
grep -E '^# (tests|pass|fail)' "$OUT/e2e-2.txt"

step "readiness com banco indisponível (somente projeto QA)"
dc stop db > /dev/null
sleep 3
CODE=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/health/ready" || true)
echo "readiness com db parado: $CODE" | tee "$OUT/readiness.txt"
dc start db > /dev/null
dc up -d --wait --wait-timeout 300 > /dev/null 2>&1
CODE2=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/health/ready" || true)
echo "readiness após db voltar: $CODE2" | tee -a "$OUT/readiness.txt"
[ "$CODE" = "503" ] || fail "readiness deveria ser 503 com banco parado"
[ "$CODE2" = "200" ] || fail "readiness deveria voltar a 200"

step "varredura de logs (sem segredos, cookies ou dados sintéticos sensíveis)"
dc logs --no-color > "$OUT/logs.txt" 2>&1 || true
LEAKS=0
for f in secrets/postgres_password.txt secrets/db_migrator_password.txt secrets/db_app_password.txt secrets/seed_password.txt secrets/login_throttle_key.txt; do
  v=$(cat "$f")
  if grep -qF "$v" "$OUT/logs.txt"; then LEAKS=$((LEAKS+1)); fi
done
for pat in 'ds_session=' 'scrypt\$' '00000000001' '00900000001' 'Authorization'; do
  if grep -q -- "$pat" "$OUT/logs.txt"; then LEAKS=$((LEAKS+1)); echo "padrão encontrado nos logs: $pat"; fi
done
echo "ocorrências sensíveis em logs: $LEAKS" | tee "$OUT/log-scan.txt"
[ "$LEAKS" = "0" ] || fail "vazamento em logs"
# Remove os logs brutos da evidência após a varredura (evita reter dados de teste desnecessariamente).
rm -f "$OUT/logs.txt" "$OUT/marker.json"

step "concluído"
dc ps --format '{{.Service}} {{.State}} {{.Health}}' | tee "$OUT/ps-final.txt"
echo "projeto: $QA_PROJECT · volume: $QA_VOLUME · volume de arquivos: $QA_PRODUCT_FILES_VOLUME · porta: $QA_PORT" >> "$OUT/summary.txt"
echo "evidência: $OUT" | tee -a "$OUT/summary.txt"
