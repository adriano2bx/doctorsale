# Regressão backend local · Node 22 · 2026-12-12

## Escopo e ambiente

- Código: worktree `codex/prod-readiness-local`, com a migration PRM-R8 `0061_admin_session_revocation.sql` ainda local e não publicada.
- Runtime: Node.js v22.23.4, conforme `engines.node >=22` e CI.
- Banco: PostgreSQL 16.16 em contêiner descartável, porta efêmera publicada somente em `127.0.0.1`, diretório de dados em tmpfs; nenhum volume nomeado foi usado.
- As migrações `0001`–`0061` foram aplicadas antes da suíte backend. Credenciais aleatórias temporárias foram gravadas em arquivos com modo 0600 e removidas no cleanup.

## Resultado

- `npm test` na versão final incluindo novos testes PRM-R6: 850 testes contabilizados, 843 aprovados, 0 falhas, 7 skips declarados; exit 0.
- `test/bootstrap-admin.test.ts` foi executado separadamente, pois exige um cluster limpo e conexão ao banco administrativo `postgres`: 15/15 aprovados, 0 falhas ou skips; exit 0.
- Integração PRM-R6/R8 com `doctorsale_app`: 7/7; inclui criação/edição de perfil, tentativa de escalada, atribuição de perfil e proteção do usuário Master, além de revogação de sessões, auditoria, idempotência e isolamento tenant. `db-checks` 69/69. QA integrada: E2E 81 aprovados, 0 falhas, 2 skips; persistência 1/1; readiness 503 com banco parado e 200 após reinício; varredura sensível 0; navegador confirmou 401 para token revogado.

## Reinterpretação da tentativa anterior

Uma execução anterior produziu `SIGSEGV` em subprocessos de teste, mas usava o Node do sistema (v20.19.2), abaixo da versão exigida pelo projeto. A execução alinhada ao CI com Node 22 completou a suíte sem `SIGSEGV`. Portanto, a tentativa com Node 20 não é evidência válida de falha no código; não se afirma que a diferença de runtime tenha sido a única causa sem uma reprodução controlada adicional.

## Limites

Este resultado cobre a regressão automatizada local e requisitos técnicos sob dados sintéticos. Não comprova todos os requisitos de produto, a integração EasyPanel, provedores externos, privacidade/base legal, aceite de uma empresa, operação ou prontidão para uso real. Nenhum dado real, serviço externo ou servidor de produção foi usado ou alterado. Os logs TAP brutos não foram retidos; o resumo acima registra as saídas agregadas observadas.

## Reexecução após PRM-R9 · 2026-12-12

- Branch `codex/prod-readiness-local`, incluindo a trava de perfil e handoff PRM-R9. Node.js v22.23.4; PostgreSQL 16 em contêiner com armazenamento tmpfs; migrations `0001`–`0061`; `DATABASE_URL` privilegiada apenas para fixtures sintéticas e `DATABASE_APP_URL` como `doctorsale_app` para testes de runtime.
- Suíte `backend/test/*.test.ts`: **852 testes contabilizados, 845 aprovados, 0 falhas, 7 skips declarados**, exit 0. Isso substitui a contagem 850/843 da execução anterior para este snapshot.
- A execução sem banco, feita antes, terminou com hook failures porque alguns testes usam conexão DB obrigatória sem marcar o conjunto como skipped. Não é válida como regressão; a execução com banco acima é a evidência aplicável.
- A integração PRM-R6/R8/R9 foi executada dentro da suíte: 9/9, incluindo destino ausente/inválido, redistribuição de conversas/Flows/tarefas, revogação efetiva de acesso na próxima requisição e bloqueio da retirada de acesso por perfil com trabalho aberto. Typecheck backend e typecheck/build frontend em scratchpad também passaram nesta rodada.
- Contêiner descartável, credenciais e log TAP temporário foram removidos. Este resultado não inclui E2E de navegador, `db-checks`, carga, revisão independente nem integração externa. Nenhum serviço pré-existente ou servidor foi alterado.
- Complemento da verificação Compose QA isolada (mesmo snapshot): `db-checks` 69/69; E2E focal 81/83 com 2 skips e zero falhas; persistência 1/1; readiness 503 sem banco e 200 após retorno; varredura de logs 0. Evidência em `artifacts/qa/20261212T212313Z/`; projeto, containers, redes, volumes e segredos nomeados exclusivamente para este ensaio foram removidos. Nenhum serviço existente foi reiniciado.

## Reexecução após onboarding 0062 · 2026-12-12

- Banco PostgreSQL 16 descartável, Node 22.23.4; migrations `0001`–`0062`; integração completa como runtime `doctorsale_app`.
- Suíte `backend/test/*.test.ts`: **853 contabilizados, 846 aprovados, 0 falhas e 7 skips declarados**, exit 0. Contempla o cenário de convite aceito/replay/revogado.
- Typecheck/build frontend e backend aprovados; stack Compose integrado, isolamento e cleanup registrados em `docs/qa/ONBOARDING-VERIFY-20261212.md`.
- Tentativa anterior de tsc que escreveu em `backend/dist` foi recusada por permissões (o diretório veio do container). A execução final usou tsx para migrar/testar diretamente a fonte; nenhum build artefato versionado foi alterado.
