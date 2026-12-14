# PERM-04 · escopo na conclusão de atividade de contato · 2026-12-14

## Falha encontrada

A rota `POST /api/contacts/:id/activities/:activityId/complete` verificava `contact_view` antes da conclusão, mas bloqueava somente a linha da atividade; a leitura final da resposta não repetia o filtro de contato. Se outro processo trocasse o gerente entre a checagem e a conclusão, a pessoa poderia concluir a atividade e receber descrição/responsáveis depois de perder acesso ao contato.

## Correção

A autorização agora bloqueia em conjunto as linhas do contato e da atividade (`FOR UPDATE OF ct,a`), serializando a conclusão com troca concorrente de gerente. A leitura usada na resposta reaplica `contactVisibilitySql`; se o contato não estiver mais visível, retorna 404 e a transação reverte a conclusão e a auditoria.

## Verificação

- Backend TypeScript `npm run typecheck`: passou.
- Regressão concorrente adicionada a `tests/e2e/contact-module-view.test.mjs`: uma conexão PostgreSQL separada altera e bloqueia o gerente enquanto o ator conclui. A API espera a alteração, responde 404, conserva a atividade como programada e mantém a mudança de gerente concorrente. Resultado focal: 1/1; zero falhas/skips; PostgreSQL 16 sintético. TAP: `artifacts/qa/20261214T172932Z/contact-activity-completion-scope.tap`.
- O teste foi executado em projeto Compose local dedicado; somente seus quatro containers foram parados e volumes sintéticos preservados. Outros projetos/volumes e serviços de produção não foram tocados.
- O CI oficial para esta alteração ainda depende do push/PR da branch.

## Limites

A regressão demonstra esse interleaving de autorização em PostgreSQL; não substitui o restante da auditoria de autorização de 247 handlers nem teste de carga de todos os interleavings. Revisão semântica global permanece `false`.
