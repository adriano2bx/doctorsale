-- CONV-31: preserve the manual Flow ↔ conversation relationship in both timelines.
ALTER TABLE public.conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE public.conversation_events ADD CONSTRAINT conversation_events_kind_check CHECK (kind IN (
  'aberta', 'aceita', 'distribuida', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada',
  'transferida', 'iniciada_flow', 'logout_returned_to_queue', 'pendente', 'retomada', 'tags_atualizadas'));
ALTER TABLE public.conversation_events ADD COLUMN flow_id uuid;
ALTER TABLE public.conversation_events
  ADD CONSTRAINT conversation_events_flow_fk
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id);
ALTER TABLE public.conversation_events
  ADD CONSTRAINT conversation_events_flow_kind_check
  CHECK (flow_id IS NULL OR kind = 'iniciada_flow');

ALTER TABLE public.flow_timeline_events DROP CONSTRAINT flow_timeline_events_event_type_v3;
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_event_type_v4 CHECK (event_type IN (
  'created', 'edited', 'assigned', 'stage_changed', 'checklist_completed', 'checklist_reopened',
  'checklist_bypassed', 'closed', 'tag_changed', 'task_created', 'task_completed', 'task_reopened',
  'automation_run', 'conversation_started', 'created_from_conversation'));
ALTER TABLE public.flow_timeline_events DROP CONSTRAINT flow_timeline_events_conversation_type_check;
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_conversation_type_check CHECK (
  conversation_id IS NULL OR event_type IN ('conversation_started', 'created_from_conversation'));
