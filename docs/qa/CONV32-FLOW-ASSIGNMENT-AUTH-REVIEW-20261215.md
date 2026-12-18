# CONV-32 · autorização da atribuição automática de Flow · 2026-12-15

## Achado

A revisão de autorização de Flows de 2026-12-14 não cobriu as rotas de encerramento de conversa. A prévia devolvia todas as etapas abertas do modelo e todos os usuários ativos do tenant; o POST de fechamento aceitava `stageId` e `responsibleUserId` escolhidos pelo agente. Isso permitia movimentar/atribuir Flows sem `flow.move` ou `flow.assign`, ambas sugestões indisponíveis no catálogo.

## Decisão e correção

CONV-32 aprova criar o Flow conforme regra configurada pelo administrador, mas não aprova conceder ao agente escolha de etapa ou responsável. Mantivemos a automação da regra e removemos a escolha desses campos na prévia e no modal. A etapa e o responsável ficam fixados pela regra; título e opção de pular continuam sujeitos à regra. O servidor rejeita overrides divergentes com HTTP 403 `flow_assignment_unavailable`. Nenhuma sugestão de permissão foi habilitada.

O contrato em `docs/contracts/MVP-LOCAL-HTTP.md` foi atualizado antes da implementação. Código: `backend/src/app.ts` e `frontend/src/Atendimento.tsx`. Regressões: `tests/e2e/conversation-close-flow.test.mjs` e `tests/e2e/conversation-close-flow-preview-ui.test.mjs`.

## Evidência de validação local sintética

- API/PostgreSQL 16, banco e projeto Docker exclusivos, recém-criados com seed sintético: CONV-32 2/2. Overrides de etapa/responsável retornam 403 e a conversa permanece aberta; fluxo válido e revisão obsoleta também são cobertos.
- Chrome sintético, bundle construído no Docker: prévia sem candidato, um candidato e candidatos ambíguos, 3/3. Etapa/responsável são somente leitura e o payload não contém os campos de override.
- Typecheck backend passou. Build de produção do frontend passou dentro do Docker.
- A primeira tentativa usou um banco que não foi comprovadamente vazio: migration reportou nenhuma alteração, mas o seed retornou `already_present` e executa uma atualização idempotente de visibilidade de fixtures sintéticas. O login de teste falhou porque `TEST_ORIGIN` não coincidia com a origem configurada; a tentativa foi interrompida, sem restauração do volume. A validação aprovada usou outro volume, cuja ausência foi conferida com `docker volume inspect` antes da criação, seed `applied` e `TEST_ORIGIN` correto. Nenhuma produção foi acessada.

## Limites

Esta é uma correção focal, não uma revisão independente nem aceite do cliente. O relatório histórico `CONV32-CLOSE-FLOW-QA-20261213.md` descreve a implementação anterior; para criação de Flow por motivo, leia este adendo como substituição da escolha de etapa/responsável. CONV-32 e o módulo Flows continuam PARCIAIS; `semantic_authorization_reviewed` permanece `false`. Não houve deploy, publicação, merge ou alteração do servidor/EasyPanel.
