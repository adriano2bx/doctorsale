# Manifesto de evidências

- Capturado: 2026-12-17 16:20 UTC (13:20 America/Sao_Paulo).
- Checkout: `/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local`.
- Código revisado: `8a6bb39296d33981fdf7a93146f98f1872ac4950`.
- Comandos: inspeção de `backend/src/products.ts`, `backend/src/access-scope.ts` e `backend/src/app.ts`; `git diff --check`; GitHub CLI read-back do workflow `50099152879` e do PR #1.
- Artefato SHA-256: `../reports/PRODUCT-AUTH-REVALIDATION.md` — `4875496b859ba4c04a9a4a15b5003d4203cfe9628a177140604baf22142c8151`.
- CI push `50099152879`: sucesso, 5/5 jobs.
- Limites: sem testes locais/dedicados de concorrência, sem dados de produção, sem acesso ou alteração no servidor e sem deploy. PR #1 OPEN/DRAFT.

- Follow-up de build da branch HEAD `0ba0a5803735bae3dd5d420ddaeb113963f08457`: CI push `50100906018` e PR `50100927527`, ambos sucesso 5/5 jobs. A falha intermediária dos runs `50100127565`/`50100151034` foi corrigida no Dockerfile após o repositório Alpine remover `r34`; a imagem web e seus scans passaram no follow-up.

- CI da reconciliação documental `06dd97ede042e6dee64522a8f9e461a184243328`: push `50101720689` e PR `50101743384`, ambos sucesso 5/5 jobs.
