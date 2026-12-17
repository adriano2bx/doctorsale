# Manifesto de evidências

- Capturado: 2026-12-17 16:45 UTC (13:45 America/Sao_Paulo).
- Checkout: `/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local`.
- Código revisado: `2d653a2eff7a7820cc3fcfcdc4cfcebb2e5a93e1`.
- Fontes e comandos: `backend/src/contact-activity-reminders.ts`; `docs/qa/CONTACT-ACTIVITY-REMINDER-READ-AUTHORIZATION-RACE-REVIEW-20261216.md`; `git diff --check`; GitHub CLI read-back dos runs push/PR `50103792083`/`50103806033` e do PR #1.
- SHA-256 do relatório `../reports/NOTIFICATION-INBOX-AUTH-REVIEW.md`: `fdb05db98688f91b9e489ed01481a9f7ab1392a73365274ec62dd2c6b389f862`.
- CI push `50103792083` e PR `50103806033`: sucesso, 5/5 jobs cada. O novo teste focal foi adicionado após esses runs; validação CI dele está pendente.
- Evidências não incluem logs brutos, dados pessoais, screenshots, segredos ou conteúdo de contatos.
- Limites: sem teste dedicado de interleaving, sem acesso a dados de produção e sem deploy/alteração no servidor. A revisão global e o primeiro cliente continuam abertos.
