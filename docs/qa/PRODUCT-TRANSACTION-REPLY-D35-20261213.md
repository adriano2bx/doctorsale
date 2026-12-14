# D-35 · respostas após commit em rotas de Produtos · 2026-12-13

Uma varredura AST de `backend/src/products.ts` encontrou respostas Fastify emitidas de dentro de callbacks `withTenant`, antes de esses helpers confirmarem a transação. Isso podia retornar sucesso antes do commit e, no caso de categoria/família, já causou erro de FK numa sequência imediata.

Foram corrigidas as rotas afetadas de categoria/família, exclusão de produto, criação/edição/exclusão de regras de pagamento, criação/edição/exclusão de políticas de desconto, teto de perfil, aprovação de desconto e simulador de preço. Mutação e auditoria retornam seus dados do callback; `reply.send()` acontece somente após `withTenant` concluir.

## Evidência

- Scanner AST final: zero `reply.send()` dentro de callbacks `withTenant` em `products.ts`.
- Backend typecheck e build de API em Docker/Node 22 passaram.
- `backend/test/products.test.ts` + `backend/test/products-rules.test.ts`: 51/51 passaram; cobre CRUD e validação de regras, políticas, teto, aprovação e os casos de catálogo.
- Integração limpa após migration 0073 e imagem construída do worktree: DB 96/96; E2E 109/0/2 skips; import UI 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; CONV-12 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; log scan 0. Artefatos e hashes: `artifacts/qa/20261213T110509Z/`.
- `git diff --check` e `sh -n scripts/verify-local.sh` passaram.

Projeto e redes exclusivos de QA foram parados/removidos; volumes de QA preservados. `doctorsale-verify` e serviços existentes permaneceram intocados. Sem alteração em produção, commit, push ou deploy. Isto reduz defeitos de consistência em Produtos; não fecha as lacunas globais nem gates de aceite do primeiro cliente.
