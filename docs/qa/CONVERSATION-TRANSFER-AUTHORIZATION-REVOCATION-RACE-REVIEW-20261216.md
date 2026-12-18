# Transferências e notificações · revalidação contra revogação concorrente · 2026-12-16

## Escopo

Rotas `POST /api/conversations/:id/transfer`, `GET /api/conversation-transfer-notifications`, `POST /api/conversation-transfer-notifications/:id/read` e `GET /api/conversations/:id/transfer-targets` em `backend/src/app.ts`.

## Alteração

As rotas adquirem o lock compartilhado e recarregam usuário/perfil/grants/visão/escopos dentro da transação. A transferência exige `conv.transfer` efetivo e monta a visibilidade atual; listagem/marcação de notificação exigem `conv.view` atual e usam visibilidade atual; a enumeração de destinos revalida `conv.transfer` e a visão atual antes de retornar candidatos.

Elegibilidade do destinatário continua baseada em acesso efetivo do alvo (usuário/perfil ativo, grant, visão, canal e fila) na mesma transação. Os contratos e requisitos não foram alterados.

## Evidência e limites

Revisão estática e `git diff --check`; nenhum teste local foi adicionado ou executado. CI push `49766364334` e PR `49766377958` passaram 5/5 jobs cada, incluindo backend Node 22/PostgreSQL 16, frontend, secret scan, OCI/SBOM/vulnerability scans e Compose guards. As suites existentes não provam especificamente a interleaving. Esta fatia não encerra autorização semântica dos 262 handlers.

Sem alteração de produção, grants, merge ou deploy. `semantic_authorization_reviewed:false`; primeiro cliente NÃO LIBERADO.
