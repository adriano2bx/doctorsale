-- CTT-14: registro mínimo e auditável de consentimento promocional.
-- Ausência de evento significa sem consentimento (opt-in).
CREATE TABLE public.contact_marketing_consent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  event_type text NOT NULL CHECK (event_type IN ('granted','revoked')),
  collection_channel text CHECK (collection_channel IS NULL OR collection_channel IN ('whatsapp','chatbot','manual')),
  actor_user_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((event_type = 'granted' AND collection_channel IS NOT NULL) OR
         (event_type = 'revoked' AND collection_channel = 'manual')),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, contact_id, revision)
);

CREATE INDEX contact_marketing_consent_latest_idx
  ON public.contact_marketing_consent_events (organization_id, contact_id, revision DESC);

ALTER TABLE public.contact_marketing_consent_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_marketing_consent_events FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

GRANT SELECT, INSERT ON public.contact_marketing_consent_events TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.contact_marketing_consent_events FROM doctorsale_app;

COMMENT ON TABLE public.contact_marketing_consent_events IS
  'CTT-14: append-only consent events; event absence means no promotional consent.';
