#!/usr/bin/env sh
# Verificação local repetível do MVP DoctorSale, isolada do stack principal.
# Usa projeto Compose, volume, porta e imagens só de QA. Nunca executa "down", "down -v", remoção de volume,
# nem qualquer comando contra o projeto doctorsale-mvp, o volume doctorsale-mvp-pgdata ou a porta 18080.
# Padrões: projeto doctorsale-verify, volume de banco doctorsale-verify-pgdata, volume de arquivos
# doctorsale-verify-product-files, porta 18280.
# Sobrescrita opcional: DOCTORSALE_QA_PROJECT, DOCTORSALE_QA_PGDATA_VOLUME, DOCTORSALE_QA_PRODUCT_FILES_VOLUME,
# DOCTORSALE_QA_PORT, DOCTORSALE_QA_BACKEND_SUBNET, DOCTORSALE_QA_EDGE_SUBNET e DOCTORSALE_QA_BUILD
# (1 força build; 0 reutiliza imagens já construídas). Em execuções paralelas, use duas sub-redes /24 livres
# e diferentes por projeto; Docker recusa sobreposição antes de criar containers.
# Os nomes de imagem derivam do projeto (<projeto>-api:local e <projeto>-web:local).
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
QA_BUILD="${DOCTORSALE_QA_BUILD:-1}"
QA_BACKEND_SUBNET="${DOCTORSALE_QA_BACKEND_SUBNET:-10.254.182.0/24}"
QA_EDGE_SUBNET="${DOCTORSALE_QA_EDGE_SUBNET:-10.254.183.0/24}"

refuse() { echo "RECUSADO no preflight de isolamento: $1" >&2; exit 2; }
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
[ "$QA_BUILD" = "0" ] || [ "$QA_BUILD" = "1" ] || refuse "DOCTORSALE_QA_BUILD deve ser 0 ou 1"
[ "$QA_BACKEND_SUBNET" != "$QA_EDGE_SUBNET" ] || refuse "sub-redes QA backend/edge precisam ser diferentes"

# A configuração isolada ainda poderia reutilizar estado de uma execução anterior com o mesmo nome.
# Recusar qualquer colisão antes de criar segredos/evidências ou executar Compose.
docker info >/dev/null 2>&1 || refuse "não foi possível confirmar o daemon Docker"
PROJECT_CONTAINERS=$(docker ps -aq --filter "label=com.docker.compose.project=$QA_PROJECT") \
  || refuse "não foi possível verificar containers do projeto QA $QA_PROJECT"
[ -z "$PROJECT_CONTAINERS" ] || refuse "o projeto QA $QA_PROJECT já possui containers; escolha um nome exclusivo"
EXISTING_VOLUMES=$(docker volume ls --format '{{.Name}}') \
  || refuse "não foi possível verificar volumes Docker"
printf '%s\n' "$EXISTING_VOLUMES" | grep -Fxq -- "$QA_VOLUME" \
  && refuse "o volume QA $QA_VOLUME já existe; escolha um nome exclusivo"
printf '%s\n' "$EXISTING_VOLUMES" | grep -Fxq -- "$QA_PRODUCT_FILES_VOLUME" \
  && refuse "o volume de arquivos QA $QA_PRODUCT_FILES_VOLUME já existe; escolha um nome exclusivo"
EXISTING_NETWORKS=$(docker network ls --format '{{.Name}}') \
  || refuse "não foi possível verificar redes Docker"
printf '%s\n' "$EXISTING_NETWORKS" | grep -Fxq -- "${QA_PROJECT}_backend" \
  && refuse "a rede ${QA_PROJECT}_backend já existe; escolha um nome de projeto exclusivo"
printf '%s\n' "$EXISTING_NETWORKS" | grep -Fxq -- "${QA_PROJECT}_edge" \
  && refuse "a rede ${QA_PROJECT}_edge já existe; escolha um nome de projeto exclusivo"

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
export DOCTORSALE_QA_BACKEND_SUBNET="$QA_BACKEND_SUBNET"
export DOCTORSALE_QA_EDGE_SUBNET="$QA_EDGE_SUBNET"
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
assert_cfg "subnet: $QA_BACKEND_SUBNET" "sub-rede backend QA"
assert_cfg "subnet: $QA_EDGE_SUBNET" "sub-rede edge QA"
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

if [ "$QA_BUILD" = "1" ]; then
  step "subida (build + health)"
  dc up -d --build --wait --wait-timeout 300 > "$OUT/up.txt" 2>&1 || { cat "$OUT/up.txt"; fail "subida"; }
else
  step "subida (imagens QA existentes + health; sem acesso externo ao registry)"
  dc up -d --wait --wait-timeout 300 > "$OUT/up.txt" 2>&1 || { cat "$OUT/up.txt"; fail "subida"; }
fi
dc ps --format '{{.Service}} {{.State}} {{.Health}}' > "$OUT/ps.txt"
cat "$OUT/ps.txt"

step "migração e seed idempotentes (inclui usuários novos do roteiro)"
dc run --rm --no-deps migrate sh -c 'node dist/migrate.js && node dist/seed.js' > "$OUT/migrate.txt" 2>&1 || { cat "$OUT/migrate.txt"; fail "migrate"; }
grep -E 'migrate_ok|seed_ok' "$OUT/migrate.txt"

step "verificações de banco (papel de runtime, dentro da API)"
ORG_A_ID=$(dc exec -T db psql -U postgres -d doctorsale -Atc "SELECT id FROM public.organizations WHERE slug='clinica-demo'")
ORG_B_ID=$(dc exec -T db psql -U postgres -d doctorsale -Atc "SELECT id FROM public.organizations WHERE slug='clinica-qa'")
[ -n "$ORG_A_ID" ] && [ -n "$ORG_B_ID" ] || fail "organizações sintéticas não encontradas no banco QA"
dc exec -T -e CHECK_ORG_ID="$ORG_A_ID" -e CHECK_OTHER_ORG_ID="$ORG_B_ID" api node dist/db-checks.js > "$OUT/db-checks.json" 2>"$OUT/db-checks.err" || { cat "$OUT/db-checks.json"; fail "db-checks"; }
cat "$OUT/db-checks.json"

step "inventário estático de referências às permissões (não substitui revisão semântica)"
node scripts/check-permission-references.mjs > "$OUT/permission-reference-check.json" || { cat "$OUT/permission-reference-check.json"; fail "permission-reference-check"; }
cat "$OUT/permission-reference-check.json"

step "testes e2e (jornada, isolamento, acesso, empresa, atividades, fotos, documentos, auth e modelo de processo)"
DOCTORSALE_E2E_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_E2E_DB_NAME=doctorsale DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" node --test --test-concurrency=1 tests/e2e/security.test.mjs tests/e2e/journey.test.mjs tests/e2e/conversation-message-replies.test.mjs tests/e2e/conversation-delivery-status.test.mjs tests/e2e/sensitive-hidden.test.mjs tests/e2e/scope-loss.test.mjs tests/e2e/acesso-usuarios.test.mjs tests/e2e/last-master-concurrency.test.mjs tests/e2e/sobre-empresa.test.mjs tests/e2e/contact-tags.test.mjs tests/e2e/contact-professional-tags.test.mjs tests/e2e/contact-search.test.mjs tests/e2e/contact-filters.test.mjs tests/e2e/contact-first-contact.test.mjs tests/e2e/contact-account-manager.test.mjs tests/e2e/contact-marketing-consent.test.mjs tests/e2e/contact-email-type.test.mjs tests/e2e/contact-qualification-options.test.mjs tests/e2e/contact-similarity.test.mjs tests/e2e/contact-status-automation.test.mjs tests/e2e/activity-types.test.mjs tests/e2e/contact-activities.test.mjs tests/e2e/contact-activity-reminders.test.mjs tests/e2e/contact-timeline-filters.test.mjs tests/e2e/company-professional.test.mjs tests/e2e/contact-module-view.test.mjs tests/e2e/contact-operations.test.mjs tests/e2e/contact-social-profiles.test.mjs tests/e2e/contact-photo.test.mjs tests/e2e/ctt22-documents.test.mjs tests/e2e/personal-quick-replies.test.mjs tests/e2e/company-quick-replies.test.mjs tests/e2e/contact-health.test.mjs tests/e2e/contact-change-history.test.mjs tests/e2e/flow-definition-default-responsible.test.mjs tests/e2e/proposal-permissions.test.mjs > "$OUT/e2e-1.txt" 2>&1 || { tail -40 "$OUT/e2e-1.txt"; fail "e2e-1"; }
grep -E '^(#|ℹ) (tests|pass|fail)' "$OUT/e2e-1.txt"

step "CTT-18/CONV-09: revogação de fila preferencial direta e por grupo sob concorrência"
BASE_URL="$BASE_URL" DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_TEST_API_CONTAINER="$(dc ps -q api)" DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" \
  node --test --test-concurrency=1 tests/e2e/conv10-account-manager-routing.test.mjs \
  > "$OUT/preferred-queue-scope-race.txt" 2>&1 || { tail -80 "$OUT/preferred-queue-scope-race.txt"; fail "preferred-queue-scope-race"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/preferred-queue-scope-race.txt"

step "CONV-40: encerramento de conversas em lote (API/PostgreSQL, projeto QA isolado)"
BASE_URL="$BASE_URL" DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" \
  node --test --test-concurrency=1 tests/e2e/conversation-bulk-close.test.mjs \
  > "$OUT/conversation-bulk-close.txt" 2>&1 || { tail -80 "$OUT/conversation-bulk-close.txt"; fail "conversation-bulk-close"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-bulk-close.txt"
step "CONV-36: aplicação manual de tags com permissão dedicada (API/PostgreSQL, tenant sintético)"
BASE_URL="$BASE_URL" DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" \
  node --test --test-concurrency=1 tests/e2e/conversation-tags.test.mjs \
  > "$OUT/conversation-tags.txt" 2>&1 || { tail -80 "$OUT/conversation-tags.txt"; fail "conversation-tags"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-tags.txt"
step "CONV-36: interface de tags de conversa (Chrome sintético, sem dados reais)"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/conversation-tags-ui.test.mjs \
  > "$OUT/conversation-tags-ui.txt" 2>&1 || { tail -80 "$OUT/conversation-tags-ui.txt"; fail "conversation-tags-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-tags-ui.txt"

step "CONV-32: Flow por motivo de encerramento (API/PostgreSQL, tenant sintético)"
BASE_URL="$BASE_URL" DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" \
  node --test --test-concurrency=1 tests/e2e/conversation-close-flow.test.mjs \
  > "$OUT/conversation-close-flow.txt" 2>&1 || { tail -80 "$OUT/conversation-close-flow.txt"; fail "conversation-close-flow"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-close-flow.txt"
step "CONV-31: criação manual de Flow vinculada à conversa (API/PostgreSQL, tenant sintético)"
BASE_URL="$BASE_URL" DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" \
  node --test --test-concurrency=1 tests/e2e/conversation-create-flow.test.mjs \
  > "$OUT/conversation-create-flow.txt" 2>&1 || { tail -80 "$OUT/conversation-create-flow.txt"; fail "conversation-create-flow"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-create-flow.txt"
step "CONV-31: criação vinculada na interface Atendimento (Chrome sintético)"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/conversation-create-flow-ui.test.mjs \
  > "$OUT/conversation-create-flow-ui.txt" 2>&1 || { tail -60 "$OUT/conversation-create-flow-ui.txt"; fail "conversation-create-flow-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-create-flow-ui.txt"
step "CONV-32/D-40: configuração da movimentação por tag (Chrome sintético)"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/conversion-tag-flow-ui.test.mjs \
  > "$OUT/conversion-tag-flow-ui.txt" 2>&1 || { tail -80 "$OUT/conversion-tag-flow-ui.txt"; fail "conversion-tag-flow-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversion-tag-flow-ui.txt"
step "CONV-32/D-40: prévia da movimentação no modal de encerramento (Chrome sintético)"
BASE_URL="$BASE_URL" CONV32_PREVIEW_EVIDENCE_DIR="$OUT/conversion-preview" node --test --test-concurrency=1 tests/e2e/conversation-close-flow-preview-ui.test.mjs \
  > "$OUT/conversation-close-flow-preview-ui.txt" 2>&1 || { tail -80 "$OUT/conversation-close-flow-preview-ui.txt"; fail "conversation-close-flow-preview-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-close-flow-preview-ui.txt"
step "CONV-40: interface de seleção e confirmação (Chrome sintético, sem envio)"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/conversation-bulk-close-ui.test.mjs \
  > "$OUT/conversation-bulk-close-ui.txt" 2>&1 || { tail -80 "$OUT/conversation-bulk-close-ui.txt"; fail "conversation-bulk-close-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-bulk-close-ui.txt"

step "CONV-09/10: fila preferencial e gerente offline (API/PostgreSQL, tenant sintético isolado)"
BASE_URL="$BASE_URL" DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" \
  DOCTORSALE_TEST_API_CONTAINER="$(dc ps -q api)" DOCTORSALE_E2E_QA_PROJECT="$QA_PROJECT" \
  node --test --test-concurrency=1 tests/e2e/conv10-account-manager-routing.test.mjs \
  > "$OUT/conv09-conv10-routing.txt" 2>&1 || { tail -60 "$OUT/conv09-conv10-routing.txt"; fail "conv09-conv10-routing"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conv09-conv10-routing.txt"

step "CTT-19: Flows vinculados por empresa (API/PostgreSQL e UI Chrome sintética)"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/flows-opportunity-won-automation.test.mjs > "$OUT/ctt19-company-flows.txt" 2>&1 || { tail -60 "$OUT/ctt19-company-flows.txt"; fail "ctt19-company-flows"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/ctt19-company-flows.txt"

step "UI sintética FLW-19: responsável padrão do modelo de processo"
BASE_URL="$BASE_URL" APP_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/flow-definition-default-responsible-ui.test.mjs > "$OUT/flow-default-responsible-ui.txt" 2>&1 || { tail -60 "$OUT/flow-default-responsible-ui.txt"; fail "flow-default-responsible-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/flow-default-responsible-ui.txt"

step "PRM-R10/D-31: custo e margem ocultos fora da permissão própria"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/products-cost-access.test.mjs > "$OUT/products-cost-access.txt" 2>&1 || { tail -50 "$OUT/products-cost-access.txt"; fail "products-cost-access"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/products-cost-access.txt"

step "UI sintética CONV-39: encerramento na Entrada (web QA recém-construído)"
CONV39_EVIDENCE_DIR="$OUT/conversation-close-in-queue-ui" node --test --test-concurrency=1 tests/e2e/conversation-close-in-queue.test.mjs > "$OUT/conversation-close-in-queue-ui.txt" 2>&1 || { tail -40 "$OUT/conversation-close-in-queue-ui.txt"; fail "conv39-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conversation-close-in-queue-ui.txt"

step "UI sintética BL-01: permissões sem implementação não concedíveis"
node --test --test-concurrency=1 tests/e2e/access-permission-grantability-ui.test.mjs > "$OUT/access-permission-grantability-ui.txt" 2>&1 || { tail -40 "$OUT/access-permission-grantability-ui.txt"; fail "bl01-permission-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/access-permission-grantability-ui.txt"

step "UI/API sintética D-34: prévia e confirmação de importação CSV de Produtos"
PRODUCT_IMPORT_EVIDENCE_DIR="$OUT/products-import-ui" BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/products-import-browser.test.mjs > "$OUT/products-import-ui.txt" 2>&1 || { tail -50 "$OUT/products-import-ui.txt"; fail "products-import-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/products-import-ui.txt"

step "C-11/PRD-09: regra categorizada em Configurações (UI/API sintética)"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/products-payment-settings-ui.test.mjs > "$OUT/products-payment-settings-ui.txt" 2>&1 || { tail -50 "$OUT/products-payment-settings-ui.txt"; fail "products-payment-settings-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/products-payment-settings-ui.txt"


step "UI/API sintética CONV-12: pendências e lembrete interno no sino"
DOCTORSALE_E2E_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_E2E_DB_NAME=doctorsale APP_URL="$BASE_URL" \
  EVIDENCE_DIR="$OUT/conv12-pendentes-ui" node --test --test-concurrency=1 tests/e2e/conv12-pendentes-ui.test.mjs \
  > "$OUT/conv12-pendentes-ui.txt" 2>&1 || { tail -50 "$OUT/conv12-pendentes-ui.txt"; fail "conv12-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/conv12-pendentes-ui.txt"

step "UI/API sintética CONV-01/12: três destinos ao sair com conversas"
DOCTORSALE_TEST_DB_CONTAINER="$(dc ps -q db)" DOCTORSALE_TEST_DB_PROJECT="$QA_PROJECT" APP_URL="$BASE_URL" \
  EVIDENCE_DIR="$OUT/conv01-logout-ui" node tests/e2e/conv01-logout-disposition-ui.test.mjs \
  > "$OUT/conv01-logout-ui.txt" 2>&1 || { tail -50 "$OUT/conv01-logout-ui.txt"; fail "conv01-logout-ui"; }
grep -E '^(PASS|FAIL|#|ℹ)' "$OUT/conv01-logout-ui.txt"

step "UI/API CTT-27: importação, exportação e ações em lote de contatos"
BASE_URL="$BASE_URL" node --test --test-concurrency=1 tests/e2e/contact-operations-ui.test.mjs > "$OUT/contact-operations-ui.txt" 2>&1 || { tail -50 "$OUT/contact-operations-ui.txt"; fail "contact-operations-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/contact-operations-ui.txt"

step "UI/API sintética CTT-28: tags profissionais no cadastro"
DIST_CONTAINER="${QA_PROJECT}-web-dist"
docker create --name "$DIST_CONTAINER" "$DOCTORSALE_WEB_IMAGE" > /dev/null || fail "container auxiliar do bundle web QA"
mkdir -p "$OUT/frontend-dist"
docker cp "$DIST_CONTAINER:/usr/share/nginx/html/." "$OUT/frontend-dist/" > /dev/null || { docker rm "$DIST_CONTAINER" > /dev/null; fail "extração do bundle web QA"; }
docker rm "$DIST_CONTAINER" > /dev/null
FRONTEND_DIST_DIR="$OUT/frontend-dist" node --test --test-concurrency=1 tests/e2e/contact-drawer-ui.test.mjs > "$OUT/contact-professional-tags-ui.txt" 2>&1 || { tail -50 "$OUT/contact-professional-tags-ui.txt"; fail "ctt28-professional-tags-ui"; }
grep -E '^(#|ℹ) (tests|pass|fail|skipped)' "$OUT/contact-professional-tags-ui.txt"

step "seed recusado em produção"
if dc run --rm --no-deps -e NODE_ENV=production migrate node dist/seed.js > "$OUT/seed-prod.txt" 2>&1; then fail "seed executou em produção"; fi
echo "seed recusado em produção: ok (saída não-zero verificada)"

step "persistência: reinício de db e api (somente projeto QA)"
dc restart db api web > "$OUT/restart.txt" 2>&1
dc up -d --wait --wait-timeout 300 >> "$OUT/restart.txt" 2>&1
node --test --test-concurrency=1 tests/e2e/persistence.test.mjs > "$OUT/e2e-2.txt" 2>&1 || { tail -30 "$OUT/e2e-2.txt"; fail "persistencia"; }
grep -E '^(#|ℹ) (tests|pass|fail)' "$OUT/e2e-2.txt"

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
