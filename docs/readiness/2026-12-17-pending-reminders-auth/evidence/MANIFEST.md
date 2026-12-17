# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit: `df8b7335f74ae2774daae356929f6d26e5bfa62b`.
- Arquivos de código: `backend/src/conv-pending.ts`, `backend/test/access-routes.test.ts`.
- `git diff --check`: passou antes do commit.
- CI push `50122505306` e PR `50122519549`: 5/5 jobs cada.
- Teste focal com pool mockado; sem prova de concorrência real PostgreSQL.
- Nenhum dado real de cliente foi usado.
