-- CONV-11: keep transfer observations in the conversation history and notify a directly assigned recipient.
ALTER TABLE public.conversation_events
  ADD COLUMN observation text,
  ADD CONSTRAINT conversation_events_observation_check
    CHECK (observation IS NULL OR char_length(observation) BETWEEN 1 AND 500),
  ADD CONSTRAINT conversation_events_id_org_conversation_unique
    UNIQUE (id, organization_id, conversation_id);

CREATE TABLE public.conversation_transfer_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  event_id uuid NOT NULL,
  recipient_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  FOREIGN KEY (conversation_id, organization_id)
    REFERENCES public.conversations(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (event_id, organization_id, conversation_id)
    REFERENCES public.conversation_events(id, organization_id, conversation_id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_user_id, organization_id)
    REFERENCES public.users(id, organization_id),
  UNIQUE (event_id, recipient_user_id)
);

CREATE INDEX conversation_transfer_notifications_inbox
  ON public.conversation_transfer_notifications (organization_id, recipient_user_id, created_at DESC)
  INCLUDE (read_at);
ALTER TABLE public.conversation_transfer_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.conversation_transfer_notifications FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT ON public.conversation_transfer_notifications TO doctorsale_app;
GRANT UPDATE (read_at) ON public.conversation_transfer_notifications TO doctorsale_app;
