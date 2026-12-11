-- Automações entre flows (FLW-18) · oportunidade ganha -> processo · 2026-12-10.
-- Decisão: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md, linha FLW-18 (automação local idempotente/auditada).
-- Contrato: docs/contracts/LOCAL-FLOWS.md, seção 16.
--
-- Aditiva: depende de 0044 (ordem de migrações) e não edita 0001–0044. Escopo desta fatia: somente a origem
-- "oportunidade ganha" e destino "processo". Sem envio, IA, agenda, cobrança ou serviço externo.
--
-- Integridade: RLS por app.org_id; FKs compostas com organization_id; tipos fixados por CHECK e chave composta;
-- regra ativa não troca origem/destino e só ativa com as duas definições ativas (gatilhos); execuções
-- são append-only e só criam processo com origem, destino, primeira etapa, contato, empresa e responsável
-- exatamente conforme a regra (gatilho). Grants mínimos: sem DELETE nem TRUNCATE para o runtime.

-- 1. Regras de automação. Nascem inativas. Uma combinação origem/destino é única por tenant.
CREATE TABLE public.flow_automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  trigger text NOT NULL DEFAULT 'opportunity_won' CHECK (trigger = 'opportunity_won'),
  source_definition_id uuid NOT NULL,
  source_kind text NOT NULL DEFAULT 'opportunity' CHECK (source_kind = 'opportunity'),
  target_definition_id uuid NOT NULL,
  target_kind text NOT NULL DEFAULT 'process' CHECK (target_kind = 'process'),
  active boolean NOT NULL DEFAULT false,
  config_revision integer NOT NULL DEFAULT 1 CHECK (config_revision >= 1),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (source_definition_id, organization_id, source_kind)
    REFERENCES public.flow_definitions (id, organization_id, kind),
  FOREIGN KEY (target_definition_id, organization_id, target_kind)
    REFERENCES public.flow_definitions (id, organization_id, kind),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users (id, organization_id),
  UNIQUE (organization_id, source_definition_id, target_definition_id),
  UNIQUE (id, organization_id)
);

-- 2. Execuções: resultado por par regra/oportunidade. Uma linha por par; processo criado no máximo uma vez.
CREATE TABLE public.flow_automation_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL,
  source_flow_id uuid NOT NULL,
  source_kind text NOT NULL DEFAULT 'opportunity' CHECK (source_kind = 'opportunity'),
  status text NOT NULL CHECK (status IN ('created', 'skipped')),
  reason_code text CHECK (reason_code IN ('no_contact', 'target_inactive', 'no_open_stage')),
  created_flow_id uuid,
  actor_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'created') = (created_flow_id IS NOT NULL)),
  CHECK ((status = 'skipped') = (reason_code IS NOT NULL)),
  FOREIGN KEY (rule_id, organization_id) REFERENCES public.flow_automation_rules (id, organization_id),
  FOREIGN KEY (source_flow_id, organization_id, source_kind) REFERENCES public.flows (id, organization_id, kind),
  FOREIGN KEY (created_flow_id, organization_id) REFERENCES public.flows (id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users (id, organization_id),
  UNIQUE (organization_id, rule_id, source_flow_id),
  UNIQUE (organization_id, created_flow_id),
  UNIQUE (id, organization_id)
);
CREATE INDEX flow_automation_executions_rule_idx ON public.flow_automation_executions (organization_id, rule_id, created_at DESC, id DESC);

-- 3. Linha do tempo: origem "automação" com identificadores internos de regra e código de resultado.
-- Reescreve as restrições de tipo e de origem (a origem passa a aceitar 'automation' com regra vinculada).
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'public.flow_timeline_events'::regclass AND contype = 'c'
             AND (pg_get_constraintdef(oid) ILIKE '%event_type%' OR pg_get_constraintdef(oid) ILIKE '%origin%')
  LOOP
    EXECUTE format('ALTER TABLE public.flow_timeline_events DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.flow_timeline_events
  ADD COLUMN automation_rule_id uuid,
  ADD COLUMN automation_outcome text CHECK (automation_outcome IN ('created', 'skipped')),
  ADD COLUMN automation_reason text CHECK (automation_reason IN ('no_contact', 'target_inactive', 'no_open_stage')),
  ADD CONSTRAINT flow_timeline_events_event_type_v2 CHECK (event_type IN (
    'created', 'edited', 'assigned', 'stage_changed', 'checklist_completed', 'checklist_reopened',
    'checklist_bypassed', 'closed', 'tag_changed', 'task_created', 'task_completed', 'task_reopened',
    'automation_run')),
  ADD CONSTRAINT flow_timeline_events_origin_v2 CHECK (origin IN ('manual', 'automation')),
  ADD CONSTRAINT flow_timeline_events_automation_v2 CHECK (
    (origin = 'automation') = (automation_rule_id IS NOT NULL)
    AND (automation_outcome IS NULL OR event_type = 'automation_run')
    AND (event_type <> 'automation_run' OR automation_rule_id IS NOT NULL)),
  ADD CONSTRAINT flow_timeline_events_rule_fk FOREIGN KEY (automation_rule_id, organization_id)
    REFERENCES public.flow_automation_rules (id, organization_id);

-- 4. Gatilhos de integridade.
-- 4a. Regra: ativação exige origem e destino ativos; regra ativa não troca de origem ou destino;
-- qualquer troca de configuração incrementa a revisão (a prévia fica desatualizada).
CREATE OR REPLACE FUNCTION public.flow_automation_rules_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_active_defs integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.active AND (NEW.source_definition_id IS DISTINCT FROM OLD.source_definition_id
        OR NEW.target_definition_id IS DISTINCT FROM OLD.target_definition_id) THEN
      RAISE EXCEPTION 'regra ativa não muda de origem ou destino' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.source_definition_id IS DISTINCT FROM OLD.source_definition_id
        OR NEW.target_definition_id IS DISTINCT FROM OLD.target_definition_id THEN
      NEW.config_revision := OLD.config_revision + 1;
    END IF;
    NEW.updated_at := now();
  END IF;
  IF NEW.active AND (TG_OP = 'INSERT' OR NOT OLD.active) THEN
    SELECT count(*) INTO v_active_defs FROM public.flow_definitions d
     WHERE d.organization_id = NEW.organization_id AND d.active
       AND d.id IN (NEW.source_definition_id, NEW.target_definition_id);
    IF v_active_defs <> 2 THEN
      RAISE EXCEPTION 'ativação exige origem e destino ativos' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER flow_automation_rules_guard BEFORE INSERT OR UPDATE ON public.flow_automation_rules
  FOR EACH ROW EXECUTE FUNCTION public.flow_automation_rules_guard();

-- 4b. Execução: a origem precisa estar ganha e no modelo da regra. Processo criado precisa ser do destino,
-- aberto, na primeira etapa aberta ativa, com o mesmo contato, empresa e responsável, sem valor financeiro.
CREATE OR REPLACE FUNCTION public.flow_automation_executions_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  r record;
  s record;
  p record;
  v_first uuid;
BEGIN
  SELECT r0.source_definition_id, r0.target_definition_id INTO r
    FROM public.flow_automation_rules r0
   WHERE r0.id = NEW.rule_id AND r0.organization_id = NEW.organization_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'regra de automação inexistente' USING ERRCODE = 'check_violation';
  END IF;
  SELECT f.status, f.definition_id, f.contact_id, f.company_id, f.responsible_user_id INTO s
    FROM public.flows f
   WHERE f.id = NEW.source_flow_id AND f.organization_id = NEW.organization_id;
  IF NOT FOUND OR s.status <> 'won' OR s.definition_id <> r.source_definition_id THEN
    RAISE EXCEPTION 'origem da automação inválida' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'created' THEN
    IF s.contact_id IS NULL THEN
      RAISE EXCEPTION 'automação sem contato não cria processo' USING ERRCODE = 'check_violation';
    END IF;
    SELECT f.kind, f.definition_id, f.status, f.stage_id, f.contact_id, f.company_id, f.responsible_user_id, f.value_cents
      INTO p
      FROM public.flows f
     WHERE f.id = NEW.created_flow_id AND f.organization_id = NEW.organization_id;
    SELECT st.id INTO v_first FROM public.flow_stages st
     WHERE st.organization_id = NEW.organization_id AND st.definition_id = r.target_definition_id
       AND st.active AND st.role = 'open'
     ORDER BY st.position, st.id LIMIT 1;
    IF NOT FOUND OR p.kind <> 'process' OR p.definition_id <> r.target_definition_id OR p.status <> 'open'
       OR p.stage_id IS DISTINCT FROM v_first
       OR p.contact_id IS DISTINCT FROM s.contact_id
       OR p.company_id IS DISTINCT FROM s.company_id
       OR p.responsible_user_id IS DISTINCT FROM s.responsible_user_id
       OR p.value_cents IS NOT NULL THEN
      RAISE EXCEPTION 'processo da automação não corresponde à regra' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER flow_automation_executions_guard BEFORE INSERT ON public.flow_automation_executions
  FOR EACH ROW EXECUTE FUNCTION public.flow_automation_executions_guard();

-- 4c. Execuções são append-only, mesmo para o papel de runtime (reuso do gatilho de 0040).
CREATE TRIGGER flow_automation_executions_immutable BEFORE UPDATE OR DELETE ON public.flow_automation_executions
  FOR EACH ROW EXECUTE FUNCTION public.flow_forbid_mutation();

-- 5. RLS por tenant nas tabelas novas.
ALTER TABLE public.flow_automation_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.flow_automation_rules FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
ALTER TABLE public.flow_automation_executions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.flow_automation_executions FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

-- 6. Grants mínimos para o runtime (doctorsale_app): regra sem exclusão; execução somente leitura e inserção.
GRANT SELECT, INSERT, UPDATE ON public.flow_automation_rules TO doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.flow_automation_rules FROM doctorsale_app;
GRANT SELECT, INSERT ON public.flow_automation_executions TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.flow_automation_executions FROM doctorsale_app;

REVOKE ALL ON FUNCTION public.flow_automation_rules_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.flow_automation_executions_guard() FROM PUBLIC;

COMMENT ON TABLE public.flow_automation_rules IS
  'Flows (FLW-18): regra oportunidade ganha -> processo. Nasce inativa; configuração protegida por gatilho.';
COMMENT ON TABLE public.flow_automation_executions IS
  'Flows (FLW-18): resultado por par regra/oportunidade (criado ou ignorado com código). Append-only, sem dados de contato.';
