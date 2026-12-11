-- CONV-12 · Enviar conversa para pendentes (estado local, sem envio externo) · 2026-12-10.
-- Aditiva e append-only: depende de 0001 (conversations, messages), 0004 (conversation_hidden), 0007/0052/0053 (kinds de
-- conversation_events), 0046/0049 (regra de estado da Entrada). Não edita migrações anteriores; reversão só por nova migração.
-- Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (aditivo CONV-12, 2026-12-09).
-- Contrato: docs/contracts/LOCAL-CONV-PENDING.md.
--
-- Efeitos:
--  - novo status 'pendente' (protocolo continua aberto para o contato; não conta em DSB-01, que lê só 'fila');
--  - responsável (assigned_user_id) permanece quem enviou; pending_visibility diz 'agente' (só o remetente vê/retoma)
--    ou 'publica' (quem vê a fila retoma). Fora de 'pendente', pending_visibility é NULL;
--  - tabela conversation_pendencies: histórico de pendências com observação opcional (até 300 caracteres). A observação
--    é apagada na retomada. Nunca vai para conversation_events nem para audit_events.
-- Nenhuma permissão nova: usa conv.transfer. Nenhuma mensagem ou template é criado aqui.

-- 1. Estado 'pendente' e visibilidade da pendência.
ALTER TABLE public.conversations DROP CONSTRAINT conversations_status_check;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_status_check
  CHECK (status IN ('fila', 'em_atendimento', 'pendente', 'encerrada'));

ALTER TABLE public.conversations ADD COLUMN pending_visibility text;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_pending_visibility_check
  CHECK (pending_visibility IS NULL OR pending_visibility IN ('agente', 'publica'));
ALTER TABLE public.conversations ADD CONSTRAINT conversations_pending_state_check
  CHECK ((status = 'pendente') = (pending_visibility IS NOT NULL));

-- 2. Regra de estado: pendente tem responsável e aceite (quem enviou), sem encerramento.
ALTER TABLE public.conversations DROP CONSTRAINT conversations_state_close_in_queue;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_state_close_in_queue CHECK (
  (status = 'fila' AND assigned_user_id IS NULL)
  OR (status = 'em_atendimento' AND assigned_user_id IS NOT NULL AND accepted_at IS NOT NULL AND closed_at IS NULL)
  OR (status = 'pendente' AND assigned_user_id IS NOT NULL AND accepted_at IS NOT NULL AND closed_at IS NULL)
  OR (status = 'encerrada' AND closed_at IS NOT NULL
      AND ((assigned_user_id IS NOT NULL AND accepted_at IS NOT NULL) OR assigned_user_id IS NULL))
);

-- 3. CONV-05: pendente também é protocolo aberto do contato; sem isso, um novo contato criaria segundo protocolo.
DROP INDEX public.conversations_one_open_per_contact;
CREATE UNIQUE INDEX conversations_one_open_per_contact ON public.conversations (organization_id, contact_id)
  WHERE status IN ('fila', 'em_atendimento', 'pendente');

-- 4. Histórico das pendências. Uma pendência ativa por conversa (resolved_at IS NULL).
CREATE TABLE public.conversation_pendencies (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id    uuid NOT NULL,
  visibility         text NOT NULL CHECK (visibility IN ('agente', 'publica')),
  note               text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 300),
  created_by_user_id uuid NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  resolved_at        timestamptz,
  resolved_by_user_id uuid,
  CHECK ((resolved_at IS NULL) = (resolved_by_user_id IS NULL)),
  CHECK (resolved_at IS NULL OR note IS NULL),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES public.conversations (id, organization_id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (resolved_by_user_id, organization_id) REFERENCES public.users (id, organization_id)
);
CREATE UNIQUE INDEX conversation_pendencies_one_active ON public.conversation_pendencies (conversation_id)
  WHERE resolved_at IS NULL;

ALTER TABLE public.conversation_pendencies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.conversation_pendencies FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
-- Mínimo privilégio: sem DELETE; UPDATE só nas colunas de resolução (retomada apaga a observação).
GRANT SELECT, INSERT ON public.conversation_pendencies TO doctorsale_app;
GRANT UPDATE (resolved_at, resolved_by_user_id, note) ON public.conversation_pendencies TO doctorsale_app;

-- 5. Linha do tempo: dois tipos novos, sem conteúdo (rótulos fixos na API).
ALTER TABLE public.conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE public.conversation_events ADD CONSTRAINT conversation_events_kind_check
  CHECK (kind IN ('aberta', 'aceita', 'distribuida', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada', 'transferida', 'iniciada_flow', 'logout_returned_to_queue', 'pendente', 'retomada'));
