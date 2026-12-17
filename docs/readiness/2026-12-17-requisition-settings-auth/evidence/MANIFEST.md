# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit da correção desta família: pendente de commit/push; revisão focal atualmente no worktree.
- Arquivos: `backend/src/requisition-settings.ts`, `backend/test/access-routes.test.ts`.
- `git diff --check`: passou.
- CI: será registrado após commit/push do conjunto atual.
- Teste mockado simula a revogação após auth, mas não comprova concorrência PostgreSQL real.
- Sem dados de cliente/orçamento.
