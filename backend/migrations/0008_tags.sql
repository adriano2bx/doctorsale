-- Catálogo local de tags (REC §9 item 6; permissões por tipo continuam pendentes).
CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  tag_type text NOT NULL CHECK (tag_type IN ('conversation','contact','professional','email','flow','ai')),
  color text NOT NULL CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, tag_type, name)
);
CREATE UNIQUE INDEX tags_name_ci_unique ON public.tags (organization_id, tag_type, lower(name));
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.tags FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.tags TO doctorsale_app;
