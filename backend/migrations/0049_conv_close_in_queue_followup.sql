-- Encerramento na Entrada · follow-up CONV-39 / MK-29 · 2026-12-10.
-- Aditiva e append-only: depende de 0046 (conv.close_in_queue e restrição conversations_state_close_in_queue).
-- Não edita 0046 nem migrações anteriores. Fonte: docs/product/recursos-e-configuracoes.md (CONV-39, MK-29 e §11.4);
-- docs/product/proposta-configuracoes-e-permissoes.md (§3.5, ✔ Encerrar na Fila de Entrada).
-- Especificação: artifacts/coordination/production-loop-20261209/specs/conv39-closeout-gaps-20261210.md.
--
-- Motivo: 0046 reutilizou a lista de motivos de encerramento CONV-38 (close_reason_id) e não guardou quem encerrou.
-- MK-29 exige lista própria da Entrada (Spam, Contato por engano, Mensagem duplicada, Resolvido em outro canal),
-- e a visão "Encerrados · Meus" precisa de um ator explícito. O responsável (assigned_user_id) NÃO é usado para isso.
--
-- Efeitos:
--   1. Coluna queue_close_reason: código fechado dos quatro motivos (CHECK). Nulo em encerramentos CONV-38 e legados.
--   2. Coluna queue_closed_by_user_id: ator do encerramento da Entrada, com FK composta à mesma organização.
--      Nunca altera assigned_user_id, que continua nulo nesse caminho.
--   3. Restrição: motivo de Entrada só existe em conversa encerrada, sem responsável e sem motivo CONV-38.
--      Ator e motivo andam juntos (ambos nulos ou ambos preenchidos).
--   4. Índice parcial por organização e ator, para a visão Encerrados do próprio ator.
-- Grants: conversations já tem UPDATE e SELECT de tabela inteira para doctorsale_app (0002); as colunas novas herdam
-- esse privilégio. Nenhuma concessão nova é feita aqui, e nenhuma permissão de perfil muda.

-- 1. Colunas novas (nulas; sem reescrita de dados existentes).
ALTER TABLE public.conversations
  ADD COLUMN queue_close_reason text,
  ADD COLUMN queue_closed_by_user_id uuid;

-- 2. Ator: mesma organização da conversa (FK composta, como nas demais tabelas com tenant).
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_queue_closed_by_fk
  FOREIGN KEY (queue_closed_by_user_id, organization_id) REFERENCES public.users (id, organization_id);

-- 3. Motivo: conjunto fechado (os quatro rótulos de MK-29 em UMOTE da referência). Código estável, rótulo na API.
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_queue_close_reason_check CHECK (
    queue_close_reason IS NULL
    OR queue_close_reason IN ('spam', 'contato_engano', 'mensagem_duplicada', 'resolvido_outro_canal')
  );

-- 4. Motivo e ator sempre juntos.
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_queue_close_actor_check CHECK (
    (queue_close_reason IS NULL) = (queue_closed_by_user_id IS NULL)
  );

-- 5. Estado: encerramento da Entrada é encerrada, sem responsável e sem motivo CONV-38.
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_queue_close_state_check CHECK (
    queue_close_reason IS NULL
    OR (status = 'encerrada' AND assigned_user_id IS NULL AND close_reason_id IS NULL AND closed_at IS NOT NULL)
  );

-- 6. Índice parcial para a visão Encerrados do ator.
CREATE INDEX conversations_queue_closed_by_idx
  ON public.conversations (organization_id, queue_closed_by_user_id)
  WHERE queue_closed_by_user_id IS NOT NULL;
