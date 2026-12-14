# Revisão de autorização de tarefas de Flow · 2026-12-14

## Escopo

Leitura focal dos quatro handlers `GET /api/flow-tasks`, `POST /api/flow-tasks`, `POST /api/flow-tasks/:id/complete` e `POST /api/flow-tasks/:id/reopen`, dos helpers `taskVisibleSql`/`lockTask` e dos testes correspondentes em `backend/test/flows.test.ts`. A referência de comportamento é a decisão delegada “Tarefas locais” e sua matriz de grants em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`.

## Resultado

Não encontrei bypass de autorização neste recorte. Todos os handlers exigem autenticação e `flow.task.manage`. Criar tarefa para outra pessoa também exige `flow.task.assign`; o usuário destinatário precisa estar ativo na organização. Para associar tarefa a Flow, a criação confirma que o Flow pertence à organização e está visível ao ator. Consultar, concluir ou reabrir a tarefa exige que ela tenha sido criada pelo ator ou atribuída a ele; se estiver ligada a Flow, o Flow também precisa continuar visível. O tenant é aplicado nas consultas/mutações e reforçado por RLS.

Os testes cobrem criação pessoal, falta do grant, falta do grant de atribuição, Flow fora da visão retornado como 404, listagem atribuída/criada, conclusão/reabertura e negação para usuário não vinculado (`backend/test/flows.test.ts`, teste “tarefas: pessoal, atribuição a terceiro, conclusão com observação, reabertura e classificação por janela”).

## Limites

Revisão estática focal; não é certificação completa de concorrência para revogação de grants/visão durante uma requisição, nem revisão das demais rotas de Flow. A revisão semântica global dos 247 registros continua incompleta (`semantic_authorization_reviewed:false`). Não houve mudança funcional nem execução de testes nesta revisão.
