# QA local — CONV-26 · Responder um item marcado

**Data:** 2026-12-07  
**Alvo:** API local e PostgreSQL 16 descartável em `tmpfs`; canal simulado; somente cadastros sintéticos.  
**Estado:** fatia local validada. Isto não comprova compatibilidade com WhatsApp ou outro provedor.

## Implementação revisada

- Migration `0018_conversation_message_replies.sql` adiciona o vínculo `reply_to_message_id` e uma FK composta com `conversation_id`; mensagem citada precisa pertencer à própria conversa.
- O detalhe retorna `replyTo` com mensagem e autor. As rotas de mensagem do agente e resposta inbound simulada validam o vínculo e persistem a citação.
- Na tela, o agente escolhe **Responder** na mensagem e revisa a referência acima do compositor. O canal local permite marcar uma mensagem para simular a resposta do contato. A citação aparece dentro do balão.
- A captura visual revelou que o detalhe permanecia stale após aceitar a conversa. A carga do detalhe agora acompanha a atualização da lista; o estado muda para **Em atendimento** e o compositor é habilitado.

## Evidências

- Migrations `0001`–`0018` e seed sintético aplicados em banco PostgreSQL 16 descartável sobre `tmpfs`.
- `tests/e2e/conversation-message-replies.test.mjs`: **1/1 passou**. Exercitou resposta citada do agente e do contato, retorno de `replyTo`, persistência ao reler, UUID ausente/malformado e tentativa de citar mensagem de outra conversa (404).
- Unitários backend: **17/17**; build backend aprovado; build/typecheck frontend aprovado.
- Chrome headless: fluxo de aceite, detalhe atualizado, citação do agente e balão citado do contato revisados em **1600×1000** e **760×900**. Sem rolagem horizontal no viewport compacto. Capturas e SHA-256 em `artifacts/qa/2026-12-07-conv26-visual/manifest.md`.
- O Compose principal não foi usado nem migrado. O mockup de referência permaneceu intacto.

## Limites

O seletor de citação do contato é um controle do simulador local. Adaptadores de canais reais precisam traduzir a resposta citada no formato aceito pelo provedor e tratar recusas/falhas; essa compatibilidade não foi exercitada.
