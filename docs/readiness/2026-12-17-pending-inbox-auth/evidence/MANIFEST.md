# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit de código: `85978cc05450708fdbabb5342a083ac4eaa8a197`; integrado no HEAD `df8b7335f74ae2774daae356929f6d26e5bfa62b`.
- Arquivos: `backend/src/conv-pending.ts`, `backend/test/access-routes.test.ts`.
- `git diff --check`: passou antes dos commits.
- CI do HEAD integrado: push `50122505306` e PR `50122519549`, 5/5 jobs cada.
- O teste de revogação usa pool mockado; não prova concorrência real em PostgreSQL.
- Nenhum dado de cliente foi usado.
