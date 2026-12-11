-- FLW-12 · Iniciar conversa a partir do Flow · 2026-12-10.
-- Aditiva e append-only: depende de 0040 (flows, flow_timeline_events), 0007 (kinds de conversation_events) e 0051 (última migração).
-- Não edita migrações anteriores. Contrato: docs/contracts/LOCAL-FLOWS.md, seção 17.
-- Especificação: artifacts/coordination/production-loop-20261209/specs/flw12-start-conversation-from-flow-20261210.md.
-- Nenhum envio, template, janela ou consentimento é gravado aqui: o protocolo é local e o envio fica pendente de provedor.

-- 1. Linha do tempo de Conversas: novo tipo de evento, sem corpo de mensagem.
ALTER TABLE public.conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE public.conversation_events ADD CONSTRAINT conversation_events_kind_check
  CHECK (kind IN ('aberta', 'aceita', 'distribuida', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada', 'transferida', 'iniciada_flow'));

-- 2. Origem da conversa: flow de origem (nulo para conversas comuns). Mesma organização, por FK composta.
ALTER TABLE public.conversations ADD COLUMN origin_flow_id uuid;
ALTER TABLE public.conversations ADD CONSTRAINT conversations_origin_flow_fk
  FOREIGN KEY (origin_flow_id, organization_id) REFERENCES public.flows (id, organization_id);
CREATE INDEX conversations_origin_flow_idx ON public.conversations (organization_id, origin_flow_id)
  WHERE origin_flow_id IS NOT NULL;

-- 3. Registro do início: uma linha por conversa criada a partir de flow. A chave de idempotência (por organização)
--    impede duplicar o protocolo em retry ou duplo clique. Append-only: sem UPDATE nem DELETE para o runtime.
CREATE TABLE public.flow_conversation_starts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id         uuid NOT NULL,
  conversation_id uuid NOT NULL,
  actor_user_id   uuid NOT NULL,
  channel_id      uuid NOT NULL,
  queue_id        uuid NOT NULL,
  idempotency_key uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES public.conversations (id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (channel_id, organization_id) REFERENCES public.channels (id, organization_id),
  FOREIGN KEY (queue_id, channel_id, organization_id) REFERENCES public.queues (id, channel_id, organization_id),
  UNIQUE (organization_id, idempotency_key),
  UNIQUE (organization_id, conversation_id)
);
CREATE INDEX flow_conversation_starts_flow_idx ON public.flow_conversation_starts (organization_id, flow_id, created_at DESC);

ALTER TABLE public.flow_conversation_starts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.flow_conversation_starts FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
CREATE TRIGGER flow_conversation_starts_immutable BEFORE UPDATE OR DELETE ON public.flow_conversation_starts
  FOR EACH ROW EXECUTE FUNCTION public.flow_forbid_mutation();
GRANT SELECT, INSERT ON public.flow_conversation_starts TO doctorsale_app;

-- 4. Linha do tempo do flow: tipo 'conversation_started' e vínculo com a conversa (somente nesse tipo).
--    Troca apenas a restrição de tipo de evento da 0045 (flow_timeline_events_event_type_v2), pelo nome.
--    As demais restrições da tabela (origem, automação, regra) não são tocadas.
ALTER TABLE public.flow_timeline_events DROP CONSTRAINT flow_timeline_events_event_type_v2;
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_event_type_v3 CHECK (event_type IN (
  'created', 'edited', 'assigned', 'stage_changed', 'checklist_completed', 'checklist_reopened',
  'checklist_bypassed', 'closed', 'tag_changed', 'task_created', 'task_completed', 'task_reopened',
  'automation_run', 'conversation_started'));
ALTER TABLE public.flow_timeline_events ADD COLUMN conversation_id uuid;
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_conversation_fk
  FOREIGN KEY (conversation_id, organization_id) REFERENCES public.conversations (id, organization_id);
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_conversation_type_check CHECK (
  conversation_id IS NULL OR event_type = 'conversation_started');
