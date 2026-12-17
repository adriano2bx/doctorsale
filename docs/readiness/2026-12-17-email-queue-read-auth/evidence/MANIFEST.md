# Manifesto de evidências

- Repositório/branch: `adriano2bx/doctorsale`, `codex/prod-readiness-local`.
- Commit de código: `aca49dcd03119fa8871689a63a4c62afa8949f27`.
- Diff revisado: `backend/src/email-queue.ts`, `backend/test/access-routes.test.ts`.
- Verificação local não executada: suíte/build. `git diff --check` passou.
- CI GitHub push `50118250188` e PR `50118261394` concluíram com sucesso, 5/5 jobs cada: backend/PostgreSQL, frontend, Compose, secret scanning e builds/scan OCI/SBOM/proxy smoke.
- Referência de código: `backend/test/access-routes.test.ts`, teste “leituras da caixa de e-mail revalidam conv.view antes de consultar conteúdo”.

O teste é uma regressão modelada com pool mockado; não é evidência de concorrência real em PostgreSQL. Nenhum conteúdo de e-mail foi incluído.
