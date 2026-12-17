# Caixa de notificações · revogação concorrente na leitura · 2026-12-17

## Escopo

Revisão focal de `GET /api/notifications` em `backend/src/contact-activity-reminders.ts`, para dados de atividade ligados a contatos, grants `contact.read` e `contact.sensitive.read`, destinatário e visão `contact_view`. O POST para marcar como lido tinha revisão focal separada em `docs/qa/CONTACT-ACTIVITY-REMINDER-READ-AUTHORIZATION-RACE-REVIEW-20261216.md`.

## Achado e correção

O GET verificava os grants em `requireAuth`, mas, depois de executar o scheduler, lia nome do contato, tipo e horário da atividade usando o `Principal` anterior à transação. Uma revogação concorrente de `contact.read`, `contact.sensitive.read` ou alteração de `contact_view` podia deixar a leitura usar a sessão antiga.

O commit `2d653a2eff7a7820cc3fcfcdc4cfcebb2e5a93e1` passa a adquirir `lockUserAccessForWrite` dentro da transação tenant-scoped e recarregar usuário, perfil, grants e visão antes das consultas. Usuário/perfil inativo ou ausência do grant atual `contact.read` falha fechado; sem `contact.sensitive.read` a rota mantém a resposta vazia existente. O predicado de contato usa `access.contactView` atual. Os filtros de tenant e `recipient_user_id` permanecem.

O scheduler permanece serviço interno e não envia mensagens. Nenhum grant, regra de negócio, formato de resposta autorizado ou estado REC/PROP foi alterado.

## Evidência

- `git diff --check` passou antes dos commits.
- Código `2d653a2`: CI push `50103792083` e PR `50103806033` passou, ambos 5/5 jobs.
- Teste focal `ae74bc2`: CI push `50106678640` e PR `50106693972` passou, ambos 5/5 jobs; backend/PostgreSQL incluiu o novo caso e concluiu a suíte. A suíte backend/PostgreSQL inclui `contact-activity-reminders.test.mjs`, que cobre leitura, destinatário, visão e resposta vazia para perfil sem acesso sensível; também houve typecheck/build, frontend, Compose, secret scan, build/scan OCI e smoke de headers.
- O read-back do PR confirma o SHA `2d653a2eff7a7820cc3fcfcdc4cfcebb2e5a93e1`.

## Teste focal adicionado

`backend/test/contact-activity-reminders.test.ts` agora registra a rota em Fastify com uma principal de sessão que ainda possui o grant sensível; o scheduler de teste então remove esse grant antes da transação de leitura. O teste exige resposta vazia, confirma lock antes do reload do acesso e garante que a rota não consulta `contact_activity_notifications`. Ele exercita o stale principal entre autenticação e leitura sem acessar dados reais.

## Limites

O teste é determinístico e usa um pool mockado; não prova a interleaving entre duas transações PostgreSQL reais nem o bloqueio de uma revogação simultânea. A nova regressão passou na CI de push e PR; a correção/teste cobre esta rota e não fecha PRM-R5, CTT-21 ou a auditoria semântica global. Nenhuma permissão foi habilitada. Sem acesso ou alteração em produção, banco/volumes, EasyPanel, DNS, mockup, merge ou deploy.
