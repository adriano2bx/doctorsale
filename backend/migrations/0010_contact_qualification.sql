-- CTT-04/09: dados de qualificação estruturados para filtros e cadastro de contato.
-- Texto permanece configurável no modelo; a API aceita somente os valores aprovados no REC.
ALTER TABLE public.contacts
  ADD COLUMN status text NOT NULL DEFAULT 'Ativo',
  ADD COLUMN origin text,
  ADD COLUMN relationship text NOT NULL DEFAULT 'Paciente',
  ADD COLUMN category text NOT NULL DEFAULT 'Contato Frio';

CREATE INDEX contacts_qualification_idx
  ON public.contacts (organization_id, status, origin, relationship, category, full_name);

CREATE TABLE public.contact_status_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  previous_status text,
  new_status text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 240),
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users(id, organization_id)
);
ALTER TABLE public.contact_status_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_status_history FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT ON public.contact_status_history TO doctorsale_app;
GRANT USAGE ON SEQUENCE public.contact_status_history_id_seq TO doctorsale_app;

COMMENT ON COLUMN public.contacts.status IS 'CTT-09: Ativo, Inativo, Perdido, Encerrado ou Cancelado';
COMMENT ON COLUMN public.contacts.origin IS 'CTT-09: origem configurável; valores iniciais aprovados pelo REC';
COMMENT ON COLUMN public.contacts.relationship IS 'CTT-09: relacionamento do contato';
COMMENT ON COLUMN public.contacts.category IS 'CTT-09: categoria do contato';
