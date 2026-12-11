-- CTT-21 (fatia): registro append-only de atividades já realizadas no contato.
-- Agendamento, lembretes, automações e atividades de Flows permanecem em fatias separadas.
CREATE TABLE public.contact_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL,
  activity_type text NOT NULL CHECK (activity_type IN (
    'E-mail','WhatsApp','Telegram','Direct','Ligação','Reunião','Almoço','Evento','Envio de proposta','Atividade de prospecção'
  )),
  description text NOT NULL CHECK (char_length(description) BETWEEN 3 AND 2000),
  occurred_at timestamptz NOT NULL,
  responsible_user_id uuid NOT NULL,
  recorded_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (responsible_user_id, organization_id) REFERENCES public.users(id, organization_id),
  FOREIGN KEY (recorded_by_user_id, organization_id) REFERENCES public.users(id, organization_id)
);
CREATE INDEX contact_activities_timeline
  ON public.contact_activities (organization_id, contact_id, occurred_at DESC, created_at DESC, id DESC);

ALTER TABLE public.contact_activities ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_activities FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
-- Linha do tempo append-only: leitura e criação, sem atualização ou exclusão pelo runtime.
GRANT SELECT, INSERT ON public.contact_activities TO doctorsale_app;
