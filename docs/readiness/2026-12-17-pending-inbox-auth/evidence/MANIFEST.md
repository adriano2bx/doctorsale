# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit: `85978cc05450708fdbabb5342a083ac4eaa8a197`.
- Arquivos: `backend/src/conv-pending.ts`, `backend/test/access-routes.test.ts`.
- `git diff --check`: passou antes do commit.
- CI GitHub push: run `50119981832`, aguardando conclusão; CI PR será lido de volta.
- O teste modela revogação pós-auth com pool mockado; não prova concorrência real em PostgreSQL.
- Nenhum dado de cliente foi usado.
