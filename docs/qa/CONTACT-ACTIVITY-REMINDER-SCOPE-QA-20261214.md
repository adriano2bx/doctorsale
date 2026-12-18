# PERM-04 · escopo ao marcar lembrete de atividade como lido · 2026-12-14

## Falha encontrada

`POST /api/notifications/:id/read` filtrava o contato por `contact_view` dentro do UPDATE, mas não bloqueava a linha do contato. Uma troca concorrente de gerente podia alterar o escopo enquanto a leitura/mutação avançava.

## Correção

Antes do UPDATE, a rota agora seleciona a notificação, atividade e contato, exigindo recipient autenticado, tenant e `contact_view`, com `FOR UPDATE OF ct,n`. O UPDATE ocorre sob os locks mantidos pela transação; após perder a visão, a resposta é 404 e `read_at` não muda.

## Verificação

- Typecheck Backend Node 22 passou após a alteração de conclusão e lembrete.
- `tests/e2e/contact-module-view.test.mjs` agora cria uma conexão PostgreSQL concorrente que altera o gerente e mantém o lock enquanto o agente tenta concluir uma atividade e marcar um lembrete como lido. Ambos os caminhos são recusados com 404 após a mudança, a atividade permanece programada, `read_at` fica nulo e a alteração concorrente é confirmada. Resultado focal: 1/1; TAP `artifacts/qa/20261214T173505Z/contact-scope-races.tap`.
- PostgreSQL 16 sintético em stack local de QA; containers desse projeto foram parados, volumes preservados. Nenhum servidor/serviço de produção foi usado.
- CI oficial das duas correções combinadas ainda pendente.

## Limites

Valida os interleavings concorrentes cobertos; não substitui a revisão semântica global dos 247 handlers (`semantic_authorization_reviewed:false`).
