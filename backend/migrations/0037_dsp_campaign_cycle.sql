-- LST/DSP · ciclo de campanha local sem envio (aditivo 2026-12-09, docs/architecture/DECISIONS-DELEGATED-2026-12-08.md).
-- Rascunho, edição, duplicação e agendamento como metadado; "Simular disparo — não enviado" grava uma
-- fotografia de candidatos locais (referências, sem PII) e o fato `simulated`. Nenhuma chamada externa.
--
-- Integridade por tenant: chaves compostas com organization_id; candidatos usam (campaign, channel) composto
-- para impedir canal divergente da campanha.
-- Append-only: candidatos e eventos não aceitam UPDATE/DELETE/TRUNCATE; campanhas simuladas são congeladas por gatilho.

-- 1. Metadados de campanha: agendamento (não executa), origem de duplicação e chaves compostas.
ALTER TABLE public.dsp_campaigns
  ADD COLUMN scheduled_at timestamptz,
  ADD COLUMN source_campaign_id uuid,
  ADD CONSTRAINT dsp_campaigns_scheduled_has_time CHECK (status <> 'scheduled' OR scheduled_at IS NOT NULL),
  ADD CONSTRAINT dsp_campaigns_org_id_channel_key UNIQUE (organization_id, id, channel),
  ADD CONSTRAINT dsp_campaigns_source_fk FOREIGN KEY (organization_id, source_campaign_id)
    REFERENCES public.dsp_campaigns (organization_id, id);

CREATE INDEX dsp_campaigns_org_list_idx ON public.dsp_campaigns (organization_id, list_id);

-- 2. Candidatos da simulação: somente referências a contatos, sem telefone/e-mail/nome.
CREATE TABLE public.dsp_campaign_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'telegram', 'email')),
  state text NOT NULL CHECK (state IN ('simulated_not_sent')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, campaign_id, contact_id),
  FOREIGN KEY (organization_id, campaign_id, channel)
    REFERENCES public.dsp_campaigns (organization_id, id, channel),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts (id, organization_id)
);

-- Janela local de 7 dias: busca por contato e canal nas simulações recentes.
CREATE INDEX dsp_campaign_candidates_cooldown_idx
  ON public.dsp_campaign_candidates (organization_id, channel, contact_id, created_at DESC);
CREATE INDEX dsp_campaign_candidates_campaign_state_idx
  ON public.dsp_campaign_candidates (organization_id, campaign_id, state);

ALTER TABLE public.dsp_campaign_candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.dsp_campaign_candidates FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

GRANT SELECT, INSERT ON public.dsp_campaign_candidates TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.dsp_campaign_candidates FROM doctorsale_app;

CREATE TRIGGER dsp_campaign_candidates_immutable BEFORE UPDATE OR DELETE ON public.dsp_campaign_candidates
  FOR EACH ROW EXECUTE FUNCTION public.lst_dsp_forbid_mutation();

COMMENT ON TABLE public.dsp_campaign_candidates IS
  'Fotografia local de candidatos de simulação (state simulated_not_sent). Não é destinatário de envio nem prova de alcance.';

-- 3. Gatilho de campanha: simulada é estado final; campos de conteúdo não mudam após sair do rascunho/agendada.
CREATE OR REPLACE FUNCTION public.dsp_campaigns_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.status = 'simulated' AND NEW.status <> 'simulated' THEN
    RAISE EXCEPTION 'campanha simulada é estado final' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'ended' AND NEW.status <> 'ended' THEN
    RAISE EXCEPTION 'campanha encerrada não pode ser reaberta' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status IN ('simulated', 'paused', 'ended', 'cancelled', 'failed') AND (
       NEW.name IS DISTINCT FROM OLD.name
    OR NEW.channel IS DISTINCT FROM OLD.channel
    OR NEW.list_id IS DISTINCT FROM OLD.list_id
    OR NEW.audience_size IS DISTINCT FROM OLD.audience_size
    OR NEW.source_campaign_id IS DISTINCT FROM OLD.source_campaign_id
    OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
    OR NEW.simulated_at IS DISTINCT FROM OLD.simulated_at) THEN
    RAISE EXCEPTION 'campanha fora de rascunho não pode ter conteúdo alterado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER dsp_campaigns_guard BEFORE UPDATE ON public.dsp_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.dsp_campaigns_guard();

REVOKE ALL ON FUNCTION public.dsp_campaigns_guard() FROM PUBLIC;
