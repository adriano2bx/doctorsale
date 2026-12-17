# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit: `5624c765421d7f286f0fc316e0cb44d8f1606d4e`.
- Arquivos: `backend/src/requisition-settings.ts`, `backend/test/access-routes.test.ts`.
- `git diff --check`: passou antes do commit.
- CI push `50121807547` e PR `50121823819`: 5/5 jobs cada, incluindo regressão backend/PostgreSQL.
- Teste focal usa pool mockado; não prova interleaving PostgreSQL real.
- Sem dados de cliente/orçamento.
