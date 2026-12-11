-- CTT-09: listas de qualificação são configuráveis por organização.
-- Rótulos usados por regras aprovadas têm chave estável; o nome mostrado pode ser atualizado.
CREATE TABLE public.contact_qualification_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('status','origin','relationship','category')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  system_code text,
  is_default boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  ever_used boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, kind, system_code)
);
CREATE UNIQUE INDEX contact_qualification_option_name_ci
  ON public.contact_qualification_options (organization_id, kind, lower(name));
CREATE UNIQUE INDEX contact_qualification_one_default
  ON public.contact_qualification_options (organization_id, kind) WHERE is_default;
CREATE INDEX contact_qualification_options_order
  ON public.contact_qualification_options (organization_id, kind, active, sort_order, lower(name));

ALTER TABLE public.contact_qualification_options ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_qualification_options FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_qualification_options TO doctorsale_app;

CREATE FUNCTION public.contact_qualification_insert_defaults(p_org uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  INSERT INTO public.contact_qualification_options (organization_id,kind,name,system_code,is_default,sort_order) VALUES
    (p_org,'status','Ativo','status.active',true,10),
    (p_org,'status','Inativo','status.inactive',false,20),
    (p_org,'status','Perdido','status.lost',false,30),
    (p_org,'status','Encerrado','status.closed',false,40),
    (p_org,'status','Cancelado','status.cancelled',false,50),
    (p_org,'origin','Prospecção','origin.prospecting',false,10),
    (p_org,'origin','Indicação','origin.referral',false,20),
    (p_org,'origin','Orgânico','origin.organic',false,30),
    (p_org,'origin','Campanha','origin.campaign',false,40),
    (p_org,'origin','Base de clientes','origin.customer_base',false,50),
    (p_org,'relationship','Cliente potencial','relationship.prospect',false,10),
    (p_org,'relationship','Cliente','relationship.customer',false,20),
    (p_org,'relationship','Paciente potencial','relationship.patient_prospect',false,30),
    (p_org,'relationship','Paciente','relationship.patient',true,40),
    (p_org,'relationship','Parceiro','relationship.partner',false,50),
    (p_org,'relationship','Fornecedor','relationship.supplier',false,60),
    (p_org,'relationship','Prestador','relationship.service_provider',false,70),
    (p_org,'category','Contato Frio','category.cold_contact',true,10),
    (p_org,'category','Interessado','category.interested',false,20),
    (p_org,'category','Qualificado','category.qualified',false,30),
    (p_org,'category','Oportunidade','category.opportunity',false,40),
    (p_org,'category','Cliente','category.customer',false,50),
    (p_org,'category','Parceiro/Fornecedor','category.partner_supplier',false,60);
$$;
REVOKE ALL ON FUNCTION public.contact_qualification_insert_defaults(uuid) FROM PUBLIC;

CREATE FUNCTION public.contact_qualification_seed_defaults() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.contact_qualification_insert_defaults(NEW.id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.contact_qualification_seed_defaults() FROM PUBLIC;
CREATE TRIGGER organizations_contact_qualification_defaults
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.contact_qualification_seed_defaults();

-- Organizations already present when this migration is applied.
DO $$ DECLARE o record; BEGIN
  FOR o IN SELECT id FROM public.organizations LOOP
    PERFORM public.contact_qualification_insert_defaults(o.id);
  END LOOP;
END $$;

-- Mantém a regra C-07 mesmo se um valor usado for renomeado ou deixar de estar em um contato atual.
UPDATE public.contact_qualification_options o SET ever_used = CASE o.kind
  WHEN 'status' THEN EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.status=o.name)
    OR EXISTS (SELECT 1 FROM public.contact_status_history h WHERE h.organization_id=o.organization_id AND (h.previous_status=o.name OR h.new_status=o.name))
  WHEN 'origin' THEN EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.origin=o.name)
  WHEN 'relationship' THEN EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.relationship=o.name)
  ELSE EXISTS (SELECT 1 FROM public.contacts c WHERE c.organization_id=o.organization_id AND c.category=o.name)
END;

-- New contacts must use a configured value; default values are resolved by system code in the API.
ALTER TABLE public.contacts ALTER COLUMN status DROP DEFAULT;
ALTER TABLE public.contacts ALTER COLUMN relationship DROP DEFAULT;
ALTER TABLE public.contacts ALTER COLUMN category DROP DEFAULT;

CREATE FUNCTION public.contact_validate_qualification_options() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_kind text; v_value text; v_old text; v_active boolean;
BEGIN
  FOREACH v_kind IN ARRAY ARRAY['status','origin','relationship','category'] LOOP
    v_value := CASE v_kind
      WHEN 'status' THEN NEW.status
      WHEN 'origin' THEN NEW.origin
      WHEN 'relationship' THEN NEW.relationship
      ELSE NEW.category END;
    v_old := CASE v_kind
      WHEN 'status' THEN CASE WHEN TG_OP='UPDATE' THEN OLD.status ELSE NULL END
      WHEN 'origin' THEN CASE WHEN TG_OP='UPDATE' THEN OLD.origin ELSE NULL END
      WHEN 'relationship' THEN CASE WHEN TG_OP='UPDATE' THEN OLD.relationship ELSE NULL END
      ELSE CASE WHEN TG_OP='UPDATE' THEN OLD.category ELSE NULL END END;
    IF v_kind='origin' AND v_value IS NULL THEN CONTINUE; END IF;
    SELECT active INTO v_active FROM public.contact_qualification_options
      WHERE organization_id=NEW.organization_id AND kind=v_kind AND name=v_value FOR KEY SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CTT-09: opção de qualificação inexistente' USING ERRCODE='23514'; END IF;
    IF NOT v_active AND (TG_OP='INSERT' OR v_value IS DISTINCT FROM v_old) THEN
      RAISE EXCEPTION 'CTT-09: opção de qualificação inativa' USING ERRCODE='23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.contact_validate_qualification_options() FROM PUBLIC;
CREATE TRIGGER contacts_validate_qualification_options
  BEFORE INSERT OR UPDATE OF status,origin,relationship,category ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.contact_validate_qualification_options();

CREATE FUNCTION public.contact_qualification_mark_used() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_kind text; v_value text;
BEGIN
  FOREACH v_kind IN ARRAY ARRAY['status','origin','relationship','category'] LOOP
    v_value := CASE v_kind WHEN 'status' THEN NEW.status WHEN 'origin' THEN NEW.origin
      WHEN 'relationship' THEN NEW.relationship ELSE NEW.category END;
    IF v_value IS NOT NULL THEN
      UPDATE public.contact_qualification_options SET ever_used=true
       WHERE organization_id=NEW.organization_id AND kind=v_kind AND name=v_value AND NOT ever_used;
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.contact_qualification_mark_used() FROM PUBLIC;
CREATE TRIGGER contacts_mark_qualification_used
  AFTER INSERT OR UPDATE OF status,origin,relationship,category ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.contact_qualification_mark_used();

CREATE FUNCTION public.contact_status_mark_qualification_used() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  UPDATE public.contact_qualification_options SET ever_used=true
   WHERE organization_id=NEW.organization_id AND kind='status' AND name=NEW.new_status AND NOT ever_used;
  IF NEW.previous_status IS NOT NULL THEN
    UPDATE public.contact_qualification_options SET ever_used=true
     WHERE organization_id=NEW.organization_id AND kind='status' AND name=NEW.previous_status AND NOT ever_used;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.contact_status_mark_qualification_used() FROM PUBLIC;
CREATE TRIGGER contact_status_history_mark_qualification_used
  AFTER INSERT ON public.contact_status_history
  FOR EACH ROW EXECUTE FUNCTION public.contact_status_mark_qualification_used();
