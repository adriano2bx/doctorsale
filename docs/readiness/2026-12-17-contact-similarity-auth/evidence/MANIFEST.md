# Manifesto de evidências

- Capturado: 2026-12-17 17:06 UTC (14:06 America/Sao_Paulo).
- Checkout: `/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local`.
- Código revisado: `ac16728a205a9ab684b8e91f0e9e0a5111ba2620`.
- Fontes: `backend/src/app.ts`, `backend/test/contact-search.test.ts`, `docs/qa/CONTACT-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`.
- SHA-256 do relatório `../reports/CONTACT-SIMILARITY-ACCESS-REVIEW.md`: `50bab3b4c97744fc485633bf3d279623e78cc7f319c68c110ff69747cdb2441d`.
- CI push `50109148761` e PR `50109167238`: sucesso, 5/5 jobs cada; backend/PostgreSQL executou a regressão focal.
- Nenhum dado de paciente/cliente, segredo, log bruto ou resposta real foi incluído.
- Limite: regressão com pool mockado; sem prova de interleaving real PostgreSQL. Sem acesso/escrita em produção, merge ou deploy.
