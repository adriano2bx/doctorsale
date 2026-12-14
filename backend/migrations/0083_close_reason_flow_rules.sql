-- CONV-32: configurar criação de Flow no encerramento de conversa.
-- Regra independente das automações entre cards (0045); tenant-scoped e versionada.
CREATE TABLE public.close_reason_flow_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  close_reason_id uuid NOT NULL,
  definition_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  responsible_user_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT false,
  allow_skip boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (close_reason_id, organization_id) REFERENCES public.close_reasons(id, organization_id),
  FOREIGN KEY (definition_id, organization_id) REFERENCES public.flow_definitions(id, organization_id),
  FOREIGN KEY (stage_id, definition_id, organization_id) REFERENCES public.flow_stages(id, definition_id, organization_id),
  FOREIGN KEY (responsible_user_id, organization_id) REFERENCES public.users(id, organization_id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (organization_id, close_reason_id),
  UNIQUE (id, organization_id)
);

CREATE FUNCTION public.close_reason_flow_rule_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_kind text; v_stage_role text; v_definition_active boolean; v_stage_active boolean; v_user_active boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.close_reason_id,NEW.definition_id,NEW.stage_id,NEW.responsible_user_id,NEW.allow_skip,NEW.active)
       IS DISTINCT FROM ROW(OLD.close_reason_id,OLD.definition_id,OLD.stage_id,OLD.responsible_user_id,OLD.allow_skip,OLD.active) THEN
      NEW.revision := OLD.revision + 1;
    ELSE NEW.revision := OLD.revision;
    END IF;
  END IF;
  IF NEW.active THEN
    SELECT d.kind,d.active,s.role,s.active,(u.status='ativo')
      INTO v_kind,v_definition_active,v_stage_role,v_stage_active,v_user_active
      FROM public.flow_definitions d
      JOIN public.flow_stages s ON s.definition_id=d.id AND s.organization_id=d.organization_id
      JOIN public.users u ON u.id=NEW.responsible_user_id AND u.organization_id=NEW.organization_id
     WHERE d.id=NEW.definition_id AND d.organization_id=NEW.organization_id
       AND s.id=NEW.stage_id AND s.organization_id=NEW.organization_id;
    IF v_definition_active IS DISTINCT FROM true OR v_stage_active IS DISTINCT FROM true
       OR v_stage_role IS DISTINCT FROM 'open' OR v_user_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'regra de Flow exige modelo e etapa abertos e responsável ativo' USING ERRCODE='check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER close_reason_flow_rule_guard BEFORE INSERT OR UPDATE ON public.close_reason_flow_rules
  FOR EACH ROW EXECUTE FUNCTION public.close_reason_flow_rule_guard();

ALTER TABLE public.close_reason_flow_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.close_reason_flow_rules FOR ALL
  USING (organization_id=public.app_current_org()) WITH CHECK (organization_id=public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.close_reason_flow_rules TO doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.close_reason_flow_rules FROM doctorsale_app;

-- Permite que eventos de criação automatizada referenciem esta regra sem alterar a FK das automações 0045.
ALTER TABLE public.flow_timeline_events ADD COLUMN close_reason_flow_rule_id uuid;
ALTER TABLE public.flow_timeline_events DROP CONSTRAINT flow_timeline_events_automation_v2;
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_automation_v3 CHECK (
  (origin='manual' AND automation_rule_id IS NULL AND close_reason_flow_rule_id IS NULL)
  OR (origin='automation' AND ((automation_rule_id IS NOT NULL AND close_reason_flow_rule_id IS NULL)
                            OR (automation_rule_id IS NULL AND close_reason_flow_rule_id IS NOT NULL)))
);
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_close_reason_rule_fk
  FOREIGN KEY (close_reason_flow_rule_id,organization_id) REFERENCES public.close_reason_flow_rules(id,organization_id);
