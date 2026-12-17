#!/bin/sh
# Validação SINTÁTICA do compose.yaml do EasyPanel.
# Uso: sh validate-compose.sh [caminho-do-compose]   (padrão: compose.yaml ao lado deste script)
# - Usa valores sintéticos gerados em memória; nada é gravado em disco nem enviado a lugar algum.
# - Executa apenas `docker compose config`: não cria containers, redes ou volumes e não toca dados.
# - --env-file /dev/null impede que um .env local interfira na validação.
# - Sem `set -e`: cada checagem registra OK/FALHA e o script decide o código de saída no fim.
#   Comandos que podem falhar são executados dentro de `if` ou capturados em variáveis.
set -u

here=$(cd "$(dirname "$0")" && pwd)
file="${1:-$here/compose.yaml}"
project="doctorsale-easypanel-validate"
fail=0

check() { # $1 = descrição, $2 = resultado (0 = ok)
  if [ "$2" -eq 0 ]; then
    echo "OK   $1"
  else
    echo "FALHA $1"
    fail=1
  fi
}

detail() { # $1 = texto de diagnóstico (saída do Compose), indentado
  printf '%s\n' "$1" | sed 's/^/     | /'
}

# Leitura do YAML renderizado por `docker compose config` (sem dependências extras).
svc_names() { # $1 = YAML renderizado; imprime os nomes dos serviços, um por linha
  printf '%s\n' "$1" | awk '
    /^services:/ { insvc = 1; next }
    /^[^ ]/ { insvc = 0 }
    insvc && /^  [^ ]/ { n = $0; sub(/^  /, "", n); sub(/:.*/, "", n); print n }'
}
svc_nets() { # $1 = YAML renderizado, $2 = serviço; imprime as redes do serviço, uma por linha
  printf '%s\n' "$1" | awk -v s="$2" '
    /^services:/ { insvc = 1; next }
    /^[^ ]/ { insvc = 0; innet = 0 }
    insvc && /^  [^ ]/ { cur = $0; sub(/^  /, "", cur); sub(/:.*/, "", cur); innet = 0; next }
    insvc && cur == s && /^    networks:/ { innet = 1; next }
    insvc && innet && /^      [^ ]/ { n = $0; sub(/^      /, "", n); sub(/:.*/, "", n); print n; next }
    insvc && innet && /^    [^ ]/ { innet = 0 }'
}
net_internal() { # $1 = YAML renderizado, $2 = rede; imprime "yes" se a rede top-level tem internal: true
  printf '%s\n' "$1" | awk -v want="$2" '
    /^networks:/ { top = 1; next }
    /^[^ ]/ { top = 0; cur = "" }
    top && /^  [^ ]/ { cur = $0; sub(/^  /, "", cur); sub(/:.*/, "", cur) }
    top && cur == want && /^    internal: true/ { print "yes"; exit }'
}
net_external() { # $1 = YAML renderizado, $2 = rede
  printf '%s\n' "$1" | awk -v want="$2" '
    /^networks:/ { top = 1; next }
    /^[^ ]/ { top = 0; cur = "" }
    top && /^  [^ ]/ { cur = $0; sub(/^  /, "", cur); sub(/:.*/, "", cur) }
    top && cur == want && /^    external: true/ { print "yes"; exit }'
}

# 0. Arquivo precisa existir; sem ele as checagens abaixo seriam falsas aprovações.
if [ ! -f "$file" ]; then
  echo "FALHA arquivo Compose não encontrado: $file"
  echo "RESULTADO: falhou"
  exit 1
fi

# 1. Regras estáticas no arquivo-fonte (sem renderizar).
if grep -Eq '^[[:space:]]*container_name:' "$file"; then check "sem container_name" 1; else check "sem container_name" 0; fi
if grep -Eq '^[[:space:]]*ports:' "$file"; then check "sem ports: (nenhuma porta publicada)" 1; else check "sem ports: (nenhuma porta publicada)" 0; fi
if grep -Eq '^name:' "$file"; then check "sem name: de projeto no topo" 1; else check "sem name: de projeto no topo" 0; fi
if grep -Eq '^[[:space:]]+name:' "$file"; then check "sem name: em volumes ou redes" 1; else check "sem name: em volumes ou redes" 0; fi
if grep -Eq 'NODE_ENV: development' "$file"; then check "sem NODE_ENV=development" 1; else check "sem NODE_ENV=development" 0; fi
if grep -Eq 'pg_isready -h 127\.0\.0\.1 -p 5432 ' "$file"; then check "healthcheck do db testa TCP local (127.0.0.1:5432)" 0; else check "healthcheck do db testa TCP local (127.0.0.1:5432)" 1; fi

# 1b. Contextos de build (relativos ao arquivo Compose, ../../backend e ../../frontend). `config` os renderiza mesmo
#     inexistentes, por isso o validador confere se os Dockerfiles estão lá. Não prova o Build Path do painel.
ctx_root=$(cd "$(dirname "$file")/../.." 2>/dev/null && pwd)
for d in backend frontend; do
  if [ -n "$ctx_root" ] && [ -f "$ctx_root/$d/Dockerfile" ]; then
    check "contexto de build $d/Dockerfile existe (relativo ao arquivo Compose)" 0
    from_count=$(grep -Ec '^FROM ' "$ctx_root/$d/Dockerfile" || true)
    pinned_from_count=$(grep -Ec '^FROM [^[:space:]]+@sha256:[0-9a-f]{64}([[:space:]]|$)' "$ctx_root/$d/Dockerfile" || true)
    if grep -Eq '^# syntax=[^[:space:]]+@sha256:[0-9a-f]{64}$' "$ctx_root/$d/Dockerfile" && \
       [ "$from_count" -gt 0 ] && [ "$from_count" -eq "$pinned_from_count" ]; then
      check "frontend/backend $d fixa frontend e todas as imagens base por digest" 0
    else
      check "frontend/backend $d fixa frontend e todas as imagens base por digest" 1
    fi
  else
    check "contexto de build $d/Dockerfile existe (relativo ao arquivo Compose)" 1
    check "frontend/backend $d fixa frontend e todas as imagens base por digest" 1
  fi
done

if grep -Eq '^[[:space:]]+image: postgres:16\.16-alpine@sha256:5d522d0586817f1c679d9ae2c1952fc2989fefe65d48738982b48501c558f6ee$' "$file"; then
  check "imagem PostgreSQL do Compose fixada por digest" 0
else
  check "imagem PostgreSQL do Compose fixada por digest" 1
fi

# 2. Valores sintéticos aleatórios (não são segredos; não são gravados em disco).
if ! command -v openssl >/dev/null 2>&1; then
  echo "FALHA openssl ausente: necessário para gerar os valores sintéticos"
  echo "RESULTADO: falhou"
  exit 1
fi
syn_pg=$(openssl rand -hex 24 2>/dev/null)
syn_mig=$(openssl rand -hex 24 2>/dev/null)
syn_app=$(openssl rand -hex 24 2>/dev/null)
syn_key=$(openssl rand -hex 32 2>/dev/null)
# Sem esta recusa, valores vazios passariam como caso feliz: o Compose aceita segredo vazio na renderização.
if [ -z "$syn_pg" ] || [ -z "$syn_mig" ] || [ -z "$syn_app" ] || [ -z "$syn_key" ]; then
  echo "FALHA openssl não gerou os valores sintéticos (segredos vazios não seriam detectados)"
  echo "RESULTADO: falhou"
  exit 1
fi
syn_origin="https://validacao.exemplo.test"
good_env="PUBLIC_ORIGIN=$syn_origin DOCTORSALE_POSTGRES_PASSWORD=$syn_pg DOCTORSALE_DB_MIGRATOR_PASSWORD=$syn_mig DOCTORSALE_DB_APP_PASSWORD=$syn_app DOCTORSALE_LOGIN_THROTTLE_KEY=$syn_key"
missing_origin_env="DOCTORSALE_POSTGRES_PASSWORD=$syn_pg DOCTORSALE_DB_MIGRATOR_PASSWORD=$syn_mig DOCTORSALE_DB_APP_PASSWORD=$syn_app DOCTORSALE_LOGIN_THROTTLE_KEY=$syn_key"

# run: ambiente mínimo + variáveis dadas em $@. Define $out (stdout+stderr) e $st (código de saída).
run() {
  out=$(env -i PATH="$PATH" HOME="${HOME:-/tmp}" "$@" \
    docker compose -p "$project" --env-file /dev/null -f "$file" config 2>&1)
  st=$?
}

# 3. Caso feliz: deve renderizar sem erro. As variáveis são palavras sem espaços, por isso a expansão sem aspas é intencional.
run $good_env
check "caso feliz com valores sintéticos renderiza" "$st"
if [ "$st" -ne 0 ]; then detail "$out"; fi
rendered="$out"

# 4. Renderizado (só se o caso feliz passou): nada publicado no host; NODE_ENV e canal fixos; TCP no healthcheck.
if [ "$st" -eq 0 ]; then
  if printf '%s\n' "$rendered" | grep -Eq '^[[:space:]]+published:'; then check "renderizado sem porta publicada (published)" 1; else check "renderizado sem porta publicada (published)" 0; fi
  if printf '%s\n' "$rendered" | grep -Eq 'SIMULATED_CHANNEL: "?0"?$'; then check "SIMULATED_CHANNEL=0 explícito" 0; else check "SIMULATED_CHANNEL=0 explícito" 1; fi
  if [ "$(printf '%s\n' "$rendered" | grep -c 'NODE_ENV: production')" -ge 2 ]; then check "NODE_ENV=production em migrate e api" 0; else check "NODE_ENV=production em migrate e api" 1; fi
  if printf '%s\n' "$rendered" | grep -Eq 'NODE_ENV: development'; then check "nenhum NODE_ENV=development renderizado" 1; else check "nenhum NODE_ENV=development renderizado" 0; fi
  if printf '%s\n' "$rendered" | grep -Eq 'pg_isready -h 127\.0\.0\.1 -p 5432'; then check "healthcheck do db renderizado com TCP local" 0; else check "healthcheck do db renderizado com TCP local" 1; fi
  if printf '%s\n' "$rendered" | grep -Eq 'DOCTORSALE_DEPLOYMENT_MODE: customer$' \
    && printf '%s\n' "$rendered" | grep -Eq 'DOCTORSALE_WEB_MODE: customer$' \
    && printf '%s\n' "$rendered" | grep -Eq 'DOCTORSALE_BOOTSTRAP_MODE: customer$'; then
    check "modo Customer fixo controla API, bootstrap e interface" 0
  else
    check "modo Customer fixo controla API, bootstrap e interface" 1
  fi
else
  check "renderizado: checagens pulada porque o caso feliz falhou" 1
fi

# 4b. Um override acidental para evaluation não deve mudar o Compose de produção EasyPanel.
run $good_env DOCTORSALE_DEPLOYMENT_MODE=evaluation
if [ "$st" -eq 0 ] \
  && printf '%s\n' "$out" | grep -Eq 'DOCTORSALE_DEPLOYMENT_MODE: customer$' \
  && printf '%s\n' "$out" | grep -Eq 'DOCTORSALE_WEB_MODE: customer$' \
  && printf '%s\n' "$out" | grep -Eq 'DOCTORSALE_BOOTSTRAP_MODE: customer$' \
  && [ "$(printf '%s\n' "$out" | grep -c 'image: doctorsale-easypanel-api:customer$')" -eq 4 ] \
  && printf '%s\n' "$out" | grep -Eq 'image: doctorsale-easypanel-web:customer$' \
  && ! printf '%s\n' "$out" | grep -Eq 'image: doctorsale-easypanel-(api|web):avaliacao$'; then
  check "modo Customer fixo em API/bootstrap/web e imagens, mesmo com override evaluation" 0
else
  check "modo Customer fixo em API/bootstrap/web e imagens, mesmo com override evaluation" 1
  detail "$out"
fi

# 5. Caso sem PUBLIC_ORIGIN: deve falhar, e a mensagem precisa citar a variável.
run $missing_origin_env
if [ "$st" -eq 0 ]; then
  check "sem PUBLIC_ORIGIN é recusado" 1
else
  if printf '%s\n' "$out" | grep -q 'PUBLIC_ORIGIN'; then
    check "sem PUBLIC_ORIGIN é recusado com mensagem que cita PUBLIC_ORIGIN" 0
  else
    check "sem PUBLIC_ORIGIN é recusado com mensagem que cita PUBLIC_ORIGIN" 1
    detail "$out"
  fi
fi

# 6. Serviços, perfis e volumes do modelo. Usa apenas leituras do Compose (--services, --profiles, --volumes):
#    não cria containers, redes nem volumes e não toca dados. Sem COMPOSE_PROFILES, os jobs one-shot não existem.
list() { # $1 = opção de leitura do config; demais argumentos = variáveis extras de ambiente
  opt="$1"; shift
  lout=$(env -i PATH="$PATH" HOME="${HOME:-/tmp}" "$@" \
    docker compose -p "$project" --env-file /dev/null -f "$file" config "$opt" 2>&1)
  lst=$?
}
has_line() { printf '%s\n' "$lout" | grep -qx -- "$1"; }

list --services $good_env
if [ "$lst" -eq 0 ]; then
  for s in db migrate api web; do
    if has_line "$s"; then check "serviço $s renderizado no deploy normal" 0; else check "serviço $s renderizado no deploy normal" 1; fi
  done
  if has_line bootstrap-admin; then check "bootstrap-admin ausente sem COMPOSE_PROFILES" 1; else check "bootstrap-admin ausente sem COMPOSE_PROFILES" 0; fi
  if has_line reset-master-password; then check "reset-master-password ausente sem COMPOSE_PROFILES" 1; else check "reset-master-password ausente sem COMPOSE_PROFILES" 0; fi
else
  check "listagem de serviços (config --services) sem erro" 1
  detail "$lout"
fi

list --services COMPOSE_PROFILES=bootstrap $good_env
if [ "$lst" -eq 0 ] && has_line bootstrap-admin; then
  check "bootstrap-admin renderizado somente com COMPOSE_PROFILES=bootstrap" 0
else
  check "bootstrap-admin renderizado somente com COMPOSE_PROFILES=bootstrap" 1
  detail "$lout"
fi

list --services COMPOSE_PROFILES=account-recovery $good_env
if [ "$lst" -eq 0 ] && has_line reset-master-password; then
  check "reset-master-password renderizado somente com COMPOSE_PROFILES=account-recovery" 0
else
  check "reset-master-password renderizado somente com COMPOSE_PROFILES=account-recovery" 1
  detail "$lout"
fi

list --profiles $good_env
if [ "$lst" -eq 0 ] && has_line bootstrap && has_line account-recovery; then check "perfis bootstrap e account-recovery declarados" 0; else check "perfis bootstrap e account-recovery declarados" 1; fi

list --volumes $good_env
if [ "$lst" -eq 0 ] && has_line pgdata && has_line product_files && [ "$(printf '%s\n' "$lout" | grep -c .)" -eq 2 ]; then
  check "volumes pgdata e product_files renderizados (e nenhum outro)" 0
else
  check "volumes pgdata e product_files renderizados (e nenhum outro)" 1
  detail "$lout"
fi

# 7. Topologia de rede renderizada (só leitura do config). Requisitos:
#    (a) api participa somente de `backend` (interna);
#    (b) web participa de `edge`, `backend` e `easypanel`;
#    (c) nenhum serviço que não seja web participa de `edge`; `backend` é internal: true.
#    Prova a renderização, não o alcance em tempo de execução nem o roteamento do EasyPanel.
#    Usa COMPOSE_PROFILES=bootstrap para incluir bootstrap-admin, que também não pode entrar em edge.
run $good_env COMPOSE_PROFILES=bootstrap,account-recovery
if [ "$st" -ne 0 ]; then
  check "topologia de rede: config renderizado sem erro" 1
  detail "$out"
else
  net_out="$out"
  names=$(svc_names "$net_out")
  if printf '%s\n' "$names" | grep -qx api && printf '%s\n' "$names" | grep -qx web; then
    check "topologia de rede: serviços api e web encontrados no render" 0
  else
    check "topologia de rede: serviços api e web encontrados no render" 1
    detail "$names"
  fi
  api_nets=$(svc_nets "$net_out" api)
  web_nets=$(svc_nets "$net_out" web)

  if [ "$api_nets" = "backend" ]; then check "(a) api conectada apenas à rede backend" 0; else check "(a) api conectada apenas à rede backend" 1; detail "redes da api: $(printf '%s' "$api_nets" | tr '\n' ' ')"; fi
  recovery_nets=$(svc_nets "$net_out" reset-master-password)
  if printf '%s\n' "$names" | grep -qx reset-master-password && [ "$recovery_nets" = "backend" ]; then
    check "reset-master-password somente na rede backend" 0
  else
    check "reset-master-password somente na rede backend" 1
    detail "redes do reset-master-password: $(printf '%s' "$recovery_nets" | tr '\n' ' ')"
  fi
  if printf '%s\n' "$web_nets" | grep -qx edge && printf '%s\n' "$web_nets" | grep -qx backend && printf '%s\n' "$web_nets" | grep -qx easypanel; then
    check "(b) web conectado a edge, backend e easypanel" 0
  else
    check "(b) web conectado a edge, backend e easypanel" 1
    detail "redes do web: $(printf '%s' "$web_nets" | tr '\n' ' ')"
  fi

  edge_members=""
  for s in $names; do
    if svc_nets "$net_out" "$s" | grep -qx edge; then edge_members="$edge_members $s"; fi
  done
  if [ "$edge_members" = " web" ]; then
    check "(c) só o serviço web participa de edge" 0
  else
    check "(c) só o serviço web participa de edge" 1
    detail "serviços em edge:$edge_members"
  fi

  if [ "$(net_internal "$net_out" backend)" = "yes" ]; then check "rede backend renderizada com internal: true" 0; else check "rede backend renderizada com internal: true" 1; fi
  if [ "$(net_external "$net_out" easypanel)" = "yes" ]; then check "rede easypanel externa no render" 0; else check "rede easypanel externa no render" 1; fi
  if printf '%s\n' "$net_out" | grep -Fq 'hermes_doctorsale_web'; then check "alias padrão do web preserva o destino atual do EasyPanel" 0; else check "alias padrão do web preserva o destino atual do EasyPanel" 1; fi
fi

# A parallel EasyPanel project must be able to use a distinct overlay alias without
# changing the existing project's routing. This is syntax-only; it does not touch Docker resources.
run $good_env COMPOSE_PROFILES=bootstrap,account-recovery DOCTORSALE_EASYPANEL_WEB_ALIAS=doctorsale_candidate_web
if [ "$st" -eq 0 ] && printf '%s\n' "$out" | grep -Fq 'doctorsale_candidate_web' && ! printf '%s\n' "$out" | grep -Fq 'hermes_doctorsale_web'; then
  check "alias overlay pode ser exclusivo em implantação paralela" 0
else
  check "alias overlay pode ser exclusivo em implantação paralela" 1
  detail "$out"
fi

unset syn_pg syn_mig syn_app syn_key good_env missing_origin_env out rendered lout lst opt
unset net_out names api_nets web_nets recovery_nets edge_members
if [ "$fail" -ne 0 ]; then
  echo "RESULTADO: falhou"
  exit 1
fi
echo "RESULTADO: validação sintática aprovada (não prova execução, build nem prontidão)"
exit 0
