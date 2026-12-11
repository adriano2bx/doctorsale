#!/bin/sh
# Testes negativos isolados dos guardas de QA. Não executa banco, Docker real, build, deploy nem rede.
# - backend/scripts/init-qa-db.js: cada recusa deve sair com código 2 antes de qualquer conexão.
#   Só o plano de QA_DB_DRY_RUN=1 com todas as variáveis válidas sai com código 0.
# - scripts/verify-local.sh: cada recusa deve ocorrer antes de qualquer chamada ao Docker. Um "docker" falso,
#   criado num diretório temporário, registra chamadas; nenhuma pode existir.
# Uso: sh scripts/test-release-guards.sh
# Temporários em diretório mktemp, removido ao final. Nada é gravado no repositório.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
fails=0

check() { # $1 = descrição, $2 = resultado (0 = ok)
  if [ "$2" -eq 0 ]; then echo "OK   $1"; else echo "FALHA $1"; fails=$((fails + 1)); fi
}

# ---- init-qa-db.js -------------------------------------------------------------------------------
INIT="$ROOT/backend/scripts/init-qa-db.js"
# Texto sintético sem valor real; serve só para testar a leitura do arquivo de senha (nunca usado em conexão).
printf '%s\n' 'teste-sem-valor-real' > "$WORK/pw.txt"
BASE="QA_DB_HOST=127.0.0.1 QA_DB_PORT=18390 QA_DB_NAME=doctorsale_qa_teste QA_DB_ADMIN_USER=qa_admin QA_DB_ADMIN_PASSWORD_FILE=$WORK/pw.txt QA_DB_CONFIRM=DROP:doctorsale_qa_teste@127.0.0.1:18390"

init_case() { # $1 = descrição, $2 = código esperado, $3 = trecho esperado na saída, demais = variáveis
  desc="$1"; want="$2"; needle="$3"; shift 3
  out=$(env -i PATH="$PATH" "$@" node "$INIT" 2>&1); st=$?
  if [ "$st" -eq "$want" ] && printf '%s' "$out" | grep -qF -- "$needle"; then check "$desc" 0
  else check "$desc" 1; printf '%s\n' "$out" | sed 's/^/     | /'; fi
}

init_case "init-qa-db: sem nenhuma variável é recusado" 2 "variável obrigatória ausente: QA_DB_HOST"
init_case "init-qa-db: host fora de loopback é recusado" 2 "QA_DB_HOST deve ser" $BASE QA_DB_HOST=db.exemplo.test
init_case "init-qa-db: porta do stack principal (18080) é recusada" 2 "reservada" $BASE QA_DB_PORT=18080 QA_DB_CONFIRM=DROP:doctorsale_qa_teste@127.0.0.1:18080
init_case "init-qa-db: porta 5432 é recusada" 2 "reservada" $BASE QA_DB_PORT=5432 QA_DB_CONFIRM=DROP:doctorsale_qa_teste@127.0.0.1:5432
init_case "init-qa-db: nome 'doctorsale' é recusado" 2 "nunca ser \"doctorsale\"" $BASE QA_DB_NAME=doctorsale QA_DB_CONFIRM=DROP:doctorsale@127.0.0.1:18390
init_case "init-qa-db: nome fora do padrão doctorsale_qa_ é recusado" 2 "doctorsale_qa_" $BASE QA_DB_NAME=doctorsale_prod QA_DB_CONFIRM=DROP:doctorsale_prod@127.0.0.1:18390
init_case "init-qa-db: confirmação ausente é recusada" 2 "confirmação ausente ou diferente" \
  QA_DB_HOST=127.0.0.1 QA_DB_PORT=18390 QA_DB_NAME=doctorsale_qa_teste QA_DB_ADMIN_USER=qa_admin QA_DB_ADMIN_PASSWORD_FILE="$WORK/pw.txt"
init_case "init-qa-db: confirmação de outro banco é recusada" 2 "confirmação ausente ou diferente" $BASE QA_DB_CONFIRM=DROP:outro@127.0.0.1:18390
init_case "init-qa-db: usuário administrador sem valor explícito é recusado" 2 "QA_DB_ADMIN_USER" \
  QA_DB_HOST=127.0.0.1 QA_DB_PORT=18390 QA_DB_NAME=doctorsale_qa_teste QA_DB_ADMIN_PASSWORD_FILE="$WORK/pw.txt" QA_DB_CONFIRM=DROP:doctorsale_qa_teste@127.0.0.1:18390
init_case "init-qa-db: plano com entradas válidas (DRY_RUN) sai com 0 sem conectar" 0 "PLANO (sem conexão)" \
  $BASE QA_DB_DRY_RUN=1
init_case "init-qa-db: DRY_RUN sem confirmação continua recusado" 2 "confirmação ausente ou diferente" \
  $BASE QA_DB_CONFIRM= QA_DB_DRY_RUN=1

if grep -qE "password: 'qa-only'|DROP DATABASE IF EXISTS doctorsale'|CREATE ROLE doctorsale_app" "$INIT"; then
  check "init-qa-db: sem senha literal, sem DROP fixo do banco doctorsale e sem role sem senha" 1
else
  check "init-qa-db: sem senha literal, sem DROP fixo do banco doctorsale e sem role sem senha" 0
fi

# ---- verify-local.sh -----------------------------------------------------------------------------
# docker falso: registra a chamada e falha. Se algum guarda deixar passar, o arquivo de registro aparece.
mkdir -p "$WORK/bin"
cat > "$WORK/bin/docker" <<'FAKE'
#!/bin/sh
echo "$*" >> "$DOCKER_CALLS_LOG"
exit 99
FAKE
chmod 700 "$WORK/bin/docker"

refuse_case() { # $1 = descrição, demais = variáveis de ambiente para verify-local.sh
  desc="$1"; shift
  calls="$WORK/docker-calls.txt"; rm -f "$calls"
  out=$(env -i PATH="$WORK/bin:/usr/bin:/bin" DOCKER_CALLS_LOG="$calls" "$@" sh "$ROOT/scripts/verify-local.sh" 2>&1); st=$?
  if [ "$st" -eq 2 ] && [ ! -f "$calls" ] && printf '%s' "$out" | grep -qF 'RECUSADO antes de qualquer comando Docker'; then
    check "$desc" 0
  else
    check "$desc" 1; printf '%s\n' "$out" | sed 's/^/     | /'
    [ -f "$calls" ] && sed 's/^/     docker chamado: | /' "$calls"
  fi
}

refuse_case "verify-local: projeto do stack principal (doctorsale-mvp) é recusado" DOCTORSALE_QA_PROJECT=doctorsale-mvp
refuse_case "verify-local: volume de banco do stack principal é recusado" DOCTORSALE_QA_PGDATA_VOLUME=doctorsale-mvp-pgdata
refuse_case "verify-local: porta 18080 é recusada" DOCTORSALE_QA_PORT=18080
refuse_case "verify-local: volume de arquivos com prefixo doctorsale-mvp é recusado" DOCTORSALE_QA_PRODUCT_FILES_VOLUME=doctorsale-mvp-product-files
refuse_case "verify-local: volume de arquivos igual ao volume de banco de QA é recusado" \
  DOCTORSALE_QA_PGDATA_VOLUME=doctorsale-verify-x DOCTORSALE_QA_PRODUCT_FILES_VOLUME=doctorsale-verify-x
refuse_case "verify-local: volume de arquivos com caractere inválido é recusado" DOCTORSALE_QA_PRODUCT_FILES_VOLUME='Bad Name'

echo
if [ "$fails" -eq 0 ]; then echo "RESULTADO: todos os testes negativos passaram"; exit 0; fi
echo "RESULTADO: $fails falha(s)"; exit 1
