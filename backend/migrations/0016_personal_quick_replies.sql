-- CONV-25: respostas rápidas pessoais pertencem somente ao usuário criador.
CREATE TABLE public.personal_quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (owner_user_id, organization_id)
    REFERENCES public.users (id, organization_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX personal_quick_replies_owner_name_ci
  ON public.personal_quick_replies (organization_id, owner_user_id, lower(name));
CREATE INDEX personal_quick_replies_owner_updated
  ON public.personal_quick_replies (organization_id, owner_user_id, updated_at DESC, id);

ALTER TABLE public.personal_quick_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.personal_quick_replies FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_quick_replies TO doctorsale_app;

COMMENT ON TABLE public.personal_quick_replies IS
  'CONV-25: user-owned personal quick replies; API always scopes reads and writes to owner_user_id.';
