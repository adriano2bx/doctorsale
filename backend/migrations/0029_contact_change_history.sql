-- CTT-26: history of contact-record edits. Store field names only; never store old/new values.
CREATE TABLE public.contact_change_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  contact_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  changed_fields text[] NOT NULL CHECK (cardinality(changed_fields) > 0 AND changed_fields <@ ARRAY[
    'fullName','phone','email','emailType','birthDate','status','origin','relationship','category',
    'cpf','convenio','plano','sex','observations','professionalActivity','companyId','jobTitle',
    'workMobile','workPhone','workEmail'
  ]::text[]),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (id, organization_id)
);

CREATE INDEX contact_change_history_latest_idx
  ON public.contact_change_history (organization_id, contact_id, created_at DESC, id DESC);

ALTER TABLE public.contact_change_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_change_history FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

GRANT SELECT, INSERT ON public.contact_change_history TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.contact_change_history FROM doctorsale_app;

COMMENT ON TABLE public.contact_change_history IS
  'CTT-26: append-only record of changed contact field names and actor; never stores previous or new values.';
