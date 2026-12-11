-- CTT-08: observações livres do contato são armazenadas separadamente do cadastro básico.
CREATE TABLE public.contact_observations (
  contact_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  observation text NOT NULL CHECK (char_length(observation) BETWEEN 1 AND 2000),
  updated_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (updated_by, organization_id) REFERENCES public.users(id, organization_id)
);

ALTER TABLE public.contact_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_observations FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_observations TO doctorsale_app;
