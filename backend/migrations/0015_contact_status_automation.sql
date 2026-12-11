-- CTT-16: inactivity threshold is explicit per organization; NULL means not configured.
CREATE TABLE public.contact_status_automation_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  inactivity_days integer CHECK (inactivity_days IS NULL OR inactivity_days > 0),
  updated_by_user_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (updated_by_user_id, organization_id) REFERENCES public.users(id, organization_id)
);

ALTER TABLE public.contact_status_automation_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_status_automation_settings FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.contact_status_automation_settings TO doctorsale_app;

-- Automatic status changes are system events and therefore have no user actor.
ALTER TABLE public.contact_status_history ALTER COLUMN actor_user_id DROP NOT NULL;

CREATE INDEX messages_org_conversation_created_idx
  ON public.messages (organization_id, conversation_id, created_at DESC);
CREATE INDEX conversations_contact_activity_idx
  ON public.conversations (organization_id, contact_id, opened_at DESC);

COMMENT ON TABLE public.contact_status_automation_settings IS 'CTT-16: null inactivity_days keeps automatic status changes disabled until configured.';
