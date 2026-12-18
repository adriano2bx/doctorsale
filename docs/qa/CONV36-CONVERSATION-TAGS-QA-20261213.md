# CONV-36 — tags manuais de conversa — QA local — 2026-12-13

## Escopo entregue

A migration `0082_conversation_tags.sql` cria a associação tenant-scoped com RLS e privilégios mínimos. `conv.tag.apply` é concedida ao Master por padrão; somente Master pode concedê-la. A API exige também `conv.view` e visibilidade do protocolo. Tags só podem ser aplicadas quando ativas, do tipo `conversation` e da mesma organização.

A substituição do conjunto é atômica, usa `expectedVersion`, incrementa a versão quando há mudança e registra evento/auditoria com quantidades, sem nomes de tags nos logs. Só permite conversas abertas (`fila`, `em_atendimento`, `pendente`); conversas encerradas preservam histórico. O cabeçalho lista/edita tags para usuários autorizados e a fila oferece filtro por tag. Classificação automática e tags `ai` continuam fora do escopo e GATED por BL-09.

## Evidência

Ambiente: Compose descartável `doctorsale-conv36-qa-20261213`, dados exclusivamente sintéticos. Migration aplicada em PostgreSQL 16; API e web ficaram saudáveis durante os testes.

- API/PostgreSQL: 1/1 passou. Master concedeu `conv.tag.apply` ao perfil do agente via `PUT /api/access/profiles/:id`; o teste leu a permissão pela sessão autenticada e aplicou/removeu tag como agente. Também cobriu negação de concessão por não Master, isolamento entre tenants, tipo inválido, filtro, conflito de versão, conversa fechada e eventos/auditoria.
- UI Chrome sintética: 2/2 passaram. Cobriu visualização/edição/salvamento com versão, filtro da fila e ocultação da ação sem permissão.
- Verificações defensivas de banco: 102/102; RLS tenant-scoped e privilégios mínimos de `conversation_tags` confirmados.
- `node --check` dos dois testes E2E e `sh -n scripts/verify-local.sh` passaram.

Saídas brutas com hashes em `artifacts/qa/20261213T222956Z-conv36/`. Após o teste, o perfil seed do agente voltou ao estado original e a consulta de limpeza encontrou zero conversas de fixture; evidência em `cleanup-check.txt`. O Compose foi parado por nome exato; containers estão parados e volumes QA foram preservados. Nenhum servidor, EasyPanel, serviço existente, GitHub remoto ou dado real foi acessado/alterado.

## Estado

CONV-36 permanece **PARCIAL** até aceite funcional e validação operacional para o primeiro cliente. Tags automáticas permanecem **GATED**. Isto não certifica prontidão integral de produção nem libera go-live.
