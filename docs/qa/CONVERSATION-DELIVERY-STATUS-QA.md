# QA local — CONV-27 · Status de leitura e entrega

**Data:** 2026-12-07  
**Alvo:** API local e PostgreSQL 16 descartável em `tmpfs`; canal simulado; contas e contatos sintéticos.  
**Estado:** fatia local validada; estado de provedor real não testado.

## Implementação revisada

- Migration `0019_simulated_message_delivery_status.sql` persiste `sent`, `delivered`, `read` ou `failed` para mensagens de saída, com horários. Mensagens inbound não recebem status de entrega.
- O servidor impede regressão (`read` não volta a `delivered`), permite repetição idempotente do mesmo evento e só aceita retry a partir de `failed`.
- O simulador pode atualizar os status e o agente vê ✓ enviada, ✓✓ entregue, ✓✓ azul lida, ⚠ falha e **Reenviar**. Horários ficam no `title` do indicador, acessíveis ao passar o mouse. Cada escolha do simulador fica identificada na interface.
- O runtime continua sem UPDATE geral na tabela append-only `messages`: a migration concede UPDATE apenas a `delivery_status`, `sent_at`, `delivered_at`, `read_at` e `failed_at`; corpo, direção, autor, conversa, tenant e citação permanecem sem UPDATE.
- O painel de Conversas recebeu o mesmo ajuste visual do fluxo CONV-26: o ícone de responder aparece como ↩ em viewport compacto.

## Evidências

- PostgreSQL 16 descartável: migrations `0001`–`0019` e seed sintético aplicados.
- E2E `conversation-delivery-status` + `conversation-message-replies`: **2/2 passaram**. Cobrem timestamps, progressão e idempotência, regressão inválida, retry após falha, mensagens inbound, permissão negada, isolamento de tenant/conversa e citações.
- `db-checks`: **16/16 passaram**, incluindo RLS/tenant, privilégios do runtime, tabela messages sem UPDATE geral e permissão limitada às colunas de status.
- Unitários backend: **17/17**; builds backend e frontend aprovados.
- Chrome headless: falha com **Reenviar**, leitura confirmada, retry à vista da UI e viewport compacto de **760×900** sem overflow horizontal. Capturas e SHA-256 em `artifacts/qa/2026-12-07-conv27-visual/manifest.md`.
- O Compose principal não foi usado nem migrado. O mockup original permaneceu inalterado.

## Limite de integração

Os eventos de entrega e leitura são inseridos pelo canal simulado local. Isso valida persistência, autorização e interface; não comprova aceitação, leitura ou retry por WhatsApp, e-mail ou qualquer outro provedor.
