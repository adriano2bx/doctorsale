# Regressão completa do backend · Node 22 · 2026-12-13

## Ambiente e resultados

- PostgreSQL **16.16** descartável em container com volume efêmero e porta publicada somente em `127.0.0.1:18543`; credenciais locais sintéticas lidas de arquivos e não impressas.
- Migrations reais **0001–0072** aplicadas em ordem, incluindo CTT-13/CTT-22. `npm test` em Node **22.23.4**: **870 testes contabilizados, 863 aprovados, 0 falhas, 7 skips declarados**, exit 0. Saída TAP em `artifacts/qa/backend-regression-20261213/backend-tests.tap`.
- Os focais de banco que são omitidos sem URL explícita foram exercitados separadamente: login throttle PostgreSQL **8/8** (`login-throttle-db.tap`); guardas de papel do runtime em cluster vazio **17/17** (`runtime-config-hardening.tap`); bootstrap inicial Master em cluster vazio **15/15** (`bootstrap-admin.tap`).
- `git diff --check` passou. Os containers de banco foram removidos após os testes; não foram usados volumes Docker nomeados. Os segredos de QA permaneceram nos arquivos locais existentes com permissões restritas e não apareceram nos resultados.
- Typecheck do backend em Node 22.23.4 passou. `npm audit --package-lock-only --omit=dev` (API) e `npm audit --package-lock-only` (web) retornaram **0 vulnerabilidades** para os lockfiles consultados em 2026-12-13; nenhuma dependência foi instalada/atualizada.
- SHA-256 dos artefatos de teste e migração está em `artifacts/qa/backend-regression-20261213/SHA256SUMS`; verificação dos hashes passou.

## Incidente do ensaio e validade

Uma tentativa de combinar login throttle e runtime-role no mesmo cluster já migrado passou pelos 8 testes do limitador, mas o hook do teste runtime recusou concluir ao encontrar o papel `doctorsale_app` e falhar ao removê-lo (o teste exige cluster exclusivo/vazio). Nenhum teste runtime desse ensaio foi considerado aprovado; ele foi repetido num cluster limpo e passou 17/17. O ensaio incompleto está preservado como `db-integration-focused.tap` para proveniência e não compõe os resultados verdes acima.

## Limites

Esta regressão é local, com bancos e dados sintéticos. Não é revisão independente nem validação de EasyPanel, provedores externos, contrato/retention, aceite do cliente ou go-live. Nenhum servidor ou serviço preexistente foi alterado. O servidor de produção continua intocado por instrução expressa.
