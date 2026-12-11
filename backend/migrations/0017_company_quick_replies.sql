-- CONV-24: respostas da empresa são compartilhadas dentro da fila.
CREATE TABLE public.company_quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  queue_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (queue_id, organization_id) REFERENCES public.queues(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (created_by, organization_id) REFERENCES public.users(id, organization_id) ON DELETE SET NULL (created_by)
);
CREATE UNIQUE INDEX company_quick_replies_queue_name_ci ON public.company_quick_replies(organization_id, queue_id, lower(name));
CREATE INDEX company_quick_replies_queue_active ON public.company_quick_replies(organization_id, queue_id, active, name);
ALTER TABLE public.company_quick_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.company_quick_replies FOR ALL
  USING (organization_id = public.app_current_org()) WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_quick_replies TO doctorsale_app;
COMMENT ON TABLE public.company_quick_replies IS 'CONV-24: company replies are scoped to one queue; access is also enforced by conversation visibility.';
