# Manifesto de evidências

- Capturado: 2026-12-17 16:56 UTC (13:56 America/Sao_Paulo).
- Checkout: `/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local`.
- Código revisado: `2d653a2eff7a7820cc3fcfcdc4cfcebb2e5a93e1`.
- Fontes e comandos: `backend/src/contact-activity-reminders.ts`; `docs/qa/CONTACT-ACTIVITY-REMINDER-READ-AUTHORIZATION-RACE-REVIEW-20261216.md`; `git diff --check`; GitHub CLI read-back dos runs push/PR `50103792083`/`50103806033` e do PR #1.
- SHA-256 do relatório `../reports/NOTIFICATION-INBOX-AUTH-REVIEW.md`: `79059995f1e53c2e85059a6df9d1fb76634cadc55a55d9e2407ca352c0a63861`.
- CI do código `2d653a2`: push `50103792083` e PR `50103806033`, sucesso 5/5 jobs cada. CI do teste focal `ae74bc2`: push `50106678640` e PR `50106693972`, sucesso 5/5 jobs cada; backend/PostgreSQL executou a regressão.
- Evidências não incluem logs brutos, dados pessoais, screenshots, segredos ou conteúdo de contatos.
- Limites: sem teste dedicado de interleaving, sem acesso a dados de produção e sem deploy/alteração no servidor. A revisão global e o primeiro cliente continuam abertos.
