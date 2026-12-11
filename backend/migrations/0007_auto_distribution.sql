-- Disponibilidade do agente e grupo habilitado para distribuição automática (CONV-02/08).
-- A ausência de provedor/canal real permanece fora desta migração.
ALTER TABLE public.access_groups
  ADD COLUMN distribution_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE public.conversation_events ADD CONSTRAINT conversation_events_kind_check
  CHECK (kind IN ('aberta', 'aceita', 'distribuida', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada', 'transferida'));

CREATE TABLE public.agent_presence (
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  user_id uuid NOT NULL,
  availability text NOT NULL DEFAULT 'offline'
    CHECK (availability IN ('available', 'paused', 'offline')),
  pause_reason text CHECK (pause_reason IS NULL OR char_length(pause_reason) BETWEEN 3 AND 80),
  pause_started_at timestamptz,
  last_received_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id),
  FOREIGN KEY (user_id, organization_id) REFERENCES public.users(id, organization_id) ON DELETE CASCADE,
  CHECK ((availability = 'paused') = (pause_reason IS NOT NULL)),
  CHECK ((availability = 'paused') = (pause_started_at IS NOT NULL))
);
ALTER TABLE public.agent_presence ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.agent_presence FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
CREATE INDEX agent_presence_distribution_idx
  ON public.agent_presence (organization_id, availability, last_received_at);
GRANT SELECT, INSERT, UPDATE ON public.agent_presence TO doctorsale_app;
