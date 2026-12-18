# Notificações de checklist de Flow · autorização e minimização · 2026-12-15

## Escopo

Leitura de `GET /api/flow-checklist-notifications` e `POST /api/flow-checklist-notifications/:id/read` em `backend/src/flows.ts`, conferida com a regra aprovada D-02 e o E2E de Flows existente.

## Controles observados

- Listagem exige sessão e filtra por organização e destinatário atual (`recipient_user_id = p.userId`). A leitura de Flow só seleciona o título se `visibleSql(widestScope(p), ...)` autorizar; caso contrário retorna o rótulo genérico `Flow atribuído`.
- Resposta é projetada para a caixa de notificações: ID opaco, Flow, item, estágio, datas de criação/leitura e título visível ou mascarado. Não retorna contato, empresa ou dados de oportunidade.
- Marcação como lida restringe a mutação por ID, tenant e destinatário; falha uniforme 404 para outro usuário/tenant. Auditoria registra somente a ação e contagem.

## Evidência

Adicionadas assertions E2E para título visível ao responsável, título mascarado ao agente atribuído à checklist sem visibilidade do Flow e chaves permitidas do payload. A suíte integrada `tests/e2e/flows-opportunity-won-automation.test.mjs` passou 7/7 em PostgreSQL 16 sintético e Chrome; inclui tentativa de leitura por outro usuário/tenant, ausência de mutação na recusa e leitura autorizada.

## Conclusão e limite

Não foi necessário alterar o handler. Este recorte passa nos controles examinados; não é revisão independente nem comprova todos os escopos/perfis do módulo Flows. FLW permanece PARCIAL, `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO.
