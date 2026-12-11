-- LST/DSP · correções da revisão independente (2026-12-09).
-- Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md, aditivo "correções da revisão DSP/LST".
-- Revisão: artifacts/coordination/production-loop-20261209/dsp-lst-review.md (§3.2 e §3.6).
-- Contrato: docs/contracts/LOCAL-DSP-LST.md.
--
-- Não altera 0036 nem 0037: elas podem já ter sido aplicadas em algum ambiente. Esta migração só acrescenta.

-- 1. Lista publicada é imutável no banco, mesmo para o papel de runtime.
--    Única transição permitida após publicação: published -> ended. Não há volta a rascunho nem reabertura.
--    Uma instrução SQL que tente published -> draft é recusada antes que uma segunda instrução altere o conteúdo.
CREATE OR REPLACE FUNCTION public.lst_lists_guard_published() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.status = 'ended' AND NEW.status <> 'ended' THEN
    RAISE EXCEPTION 'oferta encerrada não pode ser reaberta' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'published' AND NEW.status NOT IN ('published', 'ended') THEN
    RAISE EXCEPTION 'lista publicada só pode ser encerrada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'draft' AND (
       NEW.name IS DISTINCT FROM OLD.name
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.presentation IS DISTINCT FROM OLD.presentation
    OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
    OR NEW.channel IS DISTINCT FROM OLD.channel
    OR NEW.audience_statuses IS DISTINCT FROM OLD.audience_statuses
    OR NEW.revision IS DISTINCT FROM OLD.revision
    OR NEW.published_at IS DISTINCT FROM OLD.published_at) THEN
    RAISE EXCEPTION 'lista publicada não pode ser alterada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'ended' AND NEW.ended_at IS DISTINCT FROM OLD.ended_at THEN
    RAISE EXCEPTION 'oferta encerrada não pode ser alterada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.lst_lists_guard_published() FROM PUBLIC;

-- 2. Lançamento idempotente: uma chave de requisição do cliente (UUID) por usuário e organização
--    aponta para a campanha já simulada. Só inserção; nunca UPDATE/DELETE. O payload é guardado como hash canônico.
CREATE TABLE public.dsp_launch_requests (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_user_id uuid NOT NULL,
  client_request_id uuid NOT NULL,
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  campaign_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, actor_user_id, client_request_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (organization_id, campaign_id) REFERENCES public.dsp_campaigns (organization_id, id)
);

ALTER TABLE public.dsp_launch_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.dsp_launch_requests FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

GRANT SELECT, INSERT ON public.dsp_launch_requests TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.dsp_launch_requests FROM doctorsale_app;

CREATE TRIGGER dsp_launch_requests_immutable BEFORE UPDATE OR DELETE ON public.dsp_launch_requests
  FOR EACH ROW EXECUTE FUNCTION public.lst_dsp_forbid_mutation();

COMMENT ON TABLE public.dsp_launch_requests IS
  'Idempotência do lançamento local (POST /api/dsp/launch). Chave do cliente + hash do payload canônico. Sem conteúdo de contato.';
