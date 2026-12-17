# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit de código: `f8d55a2` — `fix: revalidate access catalog permission`.
- Arquivos de runtime/regressão: `backend/src/app.ts`, `backend/test/access-routes.test.ts`.
- Contrato existente: `docs/contracts/MVP-LOCAL-HTTP.md`, `GET /api/access/catalog` continua exigindo `access.view`; payload inalterado.
- `git diff --check`: passou antes do commit.
- CI push/PR: enfileirado/pendente; atualizar após read-back.
- Teste focal usa somente perfis e organização sintéticos; nenhum dado real foi usado.
