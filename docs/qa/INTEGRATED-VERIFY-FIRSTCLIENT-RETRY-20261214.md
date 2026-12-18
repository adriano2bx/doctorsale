# Verificação integrada local · retomada QA · 2026-12-14

## Escopo e resultado

Executei o stack de `scripts/verify-local.sh` no Compose exclusivo `doctorsale-firstclient-audit-20261214`, com API Node 22, PostgreSQL 16, runner Chrome/E2E Node 20.19.2 e somente dados sintéticos. `db-checks` passou 102/102 e a suíte E2E principal passou 114, falhou 0 e declarou 2 skips.

Passaram também: CONV-40 API/UI (2/2 cada); CONV-36 API 1/1 e UI 2/2; CONV-32 API 2/2, configuração UI 1/1 e prévia UI 3/3; roteamento CONV-09/10 9/9; CTT-19 7/7; FLW-19 UI 1/1; PRM-R10/D-31 1/1; CONV-39 UI 7/7; BL-01 UI 6/6; D-34 UI 1/1; C-11/PRD-09 UI 1/1; CONV-12 UI/API 1/1; logout UI 10/10; CTT-27 UI 1/1; CTT-28 UI 12/12; persistência 1/1. Regressão de transferência para fila inativa: PostgreSQL 13/13.

O seed foi recusado sob `NODE_ENV=production`. Readiness respondeu 503 com o DB QA parado e 200 após seu retorno. Varredura de logs encontrou zero segredos, cookies ou padrões de teste definidos. Resumos, TAPs e saídas estão em `artifacts/qa/20261214T070649Z/`; o TAP de transferência tem SHA-256 `64ed9e60d86cd9a08f1b38258688e30bba1c6cd3adfbaec0e89f58838327c2cc`.

## Limite do runner e retomada

O wrapper `scripts/verify-local.sh` terminou com código 143 depois que a prova BL-01 completou 6/6; não houve falha de asserção nessa prova. Verifiquei os artefatos e retomei as etapas restantes manualmente no mesmo projeto Compose, usando as variáveis de QA explicitamente. A primeira tentativa manual da prova de persistência não passou por falta de `MARKER_FILE`; corrigi o ambiente e a repetição passou 1/1. Portanto, os resultados por etapa estão registrados, mas o wrapper como um único processo **não** terminou com exit 0.

O projeto Compose exato foi encerrado. Containers, redes e imagens próprios foram removidos; volumes sintéticos `doctorsale-firstclient-audit-20261214-pgdata` e `...-files` foram preservados. O projeto preexistente `doctorsale-verify` permaneceu saudável. Nenhum servidor, produção, EasyPanel ou serviço existente foi alterado.

Uma nova tentativa integral em `doctorsale-firstclient-rerun-20261214` repetiu Compose/health, DB 102/102 e o checker; o processo recebeu exit 143 durante a E2E principal, após o subteste 33 iniciar (artefatos parciais em `artifacts/qa/20261214T072434Z/`). Encerrei somente os quatro containers e duas redes com esse nome exato, sem remover os volumes sintéticos; a porta 18475 ficou livre. Não atribuo falha de asserção a essa interrupção nem uso esta tentativa como passe integral. A execução anterior documentada acima continua sendo a base para os passes por etapa.

## Estado de prontidão

Esta execução amplia evidência local, mas não encerra a auditoria semântica de permissões, as lacunas de produto, os gates de privacidade/fornecedor nem o aceite do primeiro cliente. Não é CI do GitHub, deploy ou aprovação para produção.
