-- Tags permanentes associadas a contatos (CTT-17/29). Tag inativa mantém vínculos existentes,
-- mas não pode ser vinculada novamente enquanto estiver inativa.
ALTER TABLE public.tags ADD CONSTRAINT tags_id_org_unique UNIQUE (id, organization_id);
ALTER TABLE public.tags ADD CONSTRAINT tags_id_org_type_unique UNIQUE (id, organization_id, tag_type);

CREATE TABLE public.contact_tags (
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  tag_type text NOT NULL DEFAULT 'contact' CHECK (tag_type = 'contact'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, contact_id, tag_id),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id, organization_id, tag_type) REFERENCES public.tags(id, organization_id, tag_type) ON DELETE RESTRICT
);
CREATE INDEX contact_tags_by_tag_idx ON public.contact_tags(organization_id, tag_id, contact_id);
ALTER TABLE public.contact_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_tags FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, DELETE ON public.contact_tags TO doctorsale_app;
