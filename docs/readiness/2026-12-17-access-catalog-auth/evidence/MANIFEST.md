# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit de código: `f8d55a2` — `fix: revalidate access catalog permission`.
- Arquivos de runtime/regressão: `backend/src/app.ts`, `backend/test/access-routes.test.ts`.
- Contrato existente: `docs/contracts/MVP-LOCAL-HTTP.md`, `GET /api/access/catalog` continua exigindo `access.view`; payload inalterado.
- `git diff --check`: passou antes do commit.
- Commit `1517a19`: corrige a regressão para comparar `error.code`; CI push `50130346339` e PR `50130357691` passou 5/5 jobs cada. Backend/PostgreSQL: 1012/1012, caso focal `ok 53`. CI anterior para `f1a3385` falhou só na asserção da resposta (403 com `error.code: forbidden`).
- Teste focal usa somente perfis e organização sintéticos; nenhum dado real foi usado.
