-- CONV-32: tag de conversão pode mover um Flow aberto do contato para a etapa configurada.
CREATE TABLE public.conversion_tag_flow_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL,
  tag_type text NOT NULL DEFAULT 'conversation' CHECK (tag_type='conversation'),
  definition_id uuid NOT NULL,
  target_stage_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(tag_id,organization_id,tag_type) REFERENCES public.tags(id,organization_id,tag_type),
  FOREIGN KEY(definition_id,organization_id) REFERENCES public.flow_definitions(id,organization_id),
  FOREIGN KEY(target_stage_id,definition_id,organization_id) REFERENCES public.flow_stages(id,definition_id,organization_id),
  FOREIGN KEY(created_by_user_id,organization_id) REFERENCES public.users(id,organization_id),
  UNIQUE(organization_id,tag_id), UNIQUE(id,organization_id)
);

CREATE FUNCTION public.conversion_tag_flow_rule_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_kind text; v_definition_active boolean; v_stage_role text; v_stage_active boolean;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF ROW(NEW.tag_id,NEW.definition_id,NEW.target_stage_id,NEW.active)
       IS DISTINCT FROM ROW(OLD.tag_id,OLD.definition_id,OLD.target_stage_id,OLD.active) THEN NEW.revision:=OLD.revision+1;
    ELSE NEW.revision:=OLD.revision; END IF;
  END IF;
  IF NEW.active THEN
    SELECT d.kind,d.active,s.role,s.active INTO v_kind,v_definition_active,v_stage_role,v_stage_active
      FROM public.flow_definitions d JOIN public.flow_stages s ON s.definition_id=d.id AND s.organization_id=d.organization_id
     WHERE d.id=NEW.definition_id AND d.organization_id=NEW.organization_id AND s.id=NEW.target_stage_id;
    IF v_definition_active IS DISTINCT FROM true OR v_stage_active IS DISTINCT FROM true
      OR NOT ((v_kind='opportunity' AND v_stage_role IN ('open','won'))
           OR (v_kind='process' AND v_stage_role IN ('open','finished'))) THEN
      RAISE EXCEPTION 'tag de conversão exige modelo e etapa ativos compatíveis' USING ERRCODE='check_violation';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM public.tags WHERE id=NEW.tag_id AND organization_id=NEW.organization_id AND tag_type='conversation' AND active) THEN
      RAISE EXCEPTION 'tag de conversão inativa ou inválida' USING ERRCODE='check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER conversion_tag_flow_rule_guard BEFORE INSERT OR UPDATE ON public.conversion_tag_flow_rules
  FOR EACH ROW EXECUTE FUNCTION public.conversion_tag_flow_rule_guard();

ALTER TABLE public.conversion_tag_flow_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.conversion_tag_flow_rules FOR ALL
  USING(organization_id=public.app_current_org()) WITH CHECK(organization_id=public.app_current_org());
GRANT SELECT,INSERT,UPDATE ON public.conversion_tag_flow_rules TO doctorsale_app;
REVOKE DELETE,TRUNCATE ON public.conversion_tag_flow_rules FROM doctorsale_app;

ALTER TABLE public.flow_timeline_events ADD COLUMN conversion_tag_flow_rule_id uuid;
ALTER TABLE public.flow_timeline_events DROP CONSTRAINT flow_timeline_events_automation_v3;
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_events_automation_v4 CHECK (
  (origin='manual' AND automation_rule_id IS NULL AND close_reason_flow_rule_id IS NULL AND conversion_tag_flow_rule_id IS NULL)
  OR (origin='automation' AND num_nonnulls(automation_rule_id,close_reason_flow_rule_id,conversion_tag_flow_rule_id)=1)
);
ALTER TABLE public.flow_timeline_events ADD CONSTRAINT flow_timeline_conversion_tag_rule_fk
  FOREIGN KEY(conversion_tag_flow_rule_id,organization_id) REFERENCES public.conversion_tag_flow_rules(id,organization_id);
