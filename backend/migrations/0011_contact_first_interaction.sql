-- CTT-15: first-contact marker and durable interaction history.
ALTER TABLE public.contacts
  ADD COLUMN first_contact_at timestamptz,
  ADD COLUMN first_contact_active boolean NOT NULL DEFAULT false,
  ADD COLUMN first_contact_removed_at timestamptz;

CREATE INDEX contacts_first_contact_idx
  ON public.contacts (organization_id, first_contact_active, first_contact_at DESC);

CREATE TABLE public.contact_interactions (
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  conversation_id uuid NOT NULL,
  interaction_no integer NOT NULL CHECK (interaction_no > 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, contact_id, conversation_id),
  UNIQUE (organization_id, contact_id, interaction_no),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES public.conversations(id, organization_id)
);

CREATE TABLE public.contact_first_contact_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('registered', 'second_interaction_removed', 'manually_removed')),
  conversation_id uuid,
  actor_user_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES public.conversations(id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users(id, organization_id)
);

CREATE INDEX contact_first_contact_history_idx
  ON public.contact_first_contact_history (organization_id, contact_id, occurred_at DESC, id DESC);

ALTER TABLE public.contact_interactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_interactions FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
ALTER TABLE public.contact_first_contact_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_first_contact_history FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

GRANT SELECT, INSERT ON public.contact_interactions TO doctorsale_app;
GRANT SELECT, INSERT ON public.contact_first_contact_history TO doctorsale_app;
GRANT USAGE ON SEQUENCE public.contact_first_contact_history_id_seq TO doctorsale_app;
