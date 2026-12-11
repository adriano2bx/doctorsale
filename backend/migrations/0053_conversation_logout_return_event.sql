-- CONV-01 follow-up · devolução à fila no logout visível na linha do tempo · 2026-12-10.
-- Aditiva e append-only: depende de 0007 e 0052 (lista atual de kinds de conversation_events).
-- Não edita migrações anteriores. Reversão apenas por política normal (nova migração corretiva, sem down).
-- Fonte: docs/product/recursos-e-configuracoes.md (CONV-01); decisão 2 de artifacts/qa/conv01-logout-disposition-20261210/REPORT.md.
--
-- Efeito: amplia a restrição de kind com 'logout_returned_to_queue'. A rota POST /api/auth/logout grava um evento
-- por conversa devolvida, na mesma transação da mudança em_atendimento → fila. O evento não guarda texto de mensagem,
-- nome de contato, endereço nem dado de saúde: apenas o kind, o rótulo genérico e o ator (actor_user_id).
-- Nenhuma permissão, grant ou dado existente é alterado.

ALTER TABLE public.conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE public.conversation_events ADD CONSTRAINT conversation_events_kind_check
  CHECK (kind IN ('aberta', 'aceita', 'distribuida', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada', 'transferida', 'iniciada_flow', 'logout_returned_to_queue'));
