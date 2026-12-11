-- C-08 / MK-127: catálogo local de tipos de atividade por organização.
-- A execução, agenda e automações de atividades permanecem fora desta entrega.
CREATE TABLE public.activity_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  behavior text NOT NULL CHECK (behavior IN (
    'Mensagem por canal','Ligação','Reunião online','Reunião presencial','Reunião interna','Tarefa simples'
  )),
  active boolean NOT NULL DEFAULT true,
  ever_used boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);
CREATE UNIQUE INDEX activity_types_name_ci ON public.activity_types (organization_id, lower(name));
CREATE INDEX activity_types_order ON public.activity_types (organization_id, active, sort_order, lower(name));

ALTER TABLE public.activity_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.activity_types FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_types TO doctorsale_app;

CREATE FUNCTION public.activity_types_insert_defaults(p_org uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  INSERT INTO public.activity_types (organization_id,name,behavior,sort_order) VALUES
    (p_org,'Whatsapp','Mensagem por canal',10),
    (p_org,'Telegram','Mensagem por canal',20),
    (p_org,'Ligação','Ligação',30),
    (p_org,'Email','Mensagem por canal',40),
    (p_org,'Conference Call','Reunião online',50),
    (p_org,'Video Conference','Reunião online',60),
    (p_org,'Reunião Presencial','Reunião presencial',70),
    (p_org,'Reunião Interna','Reunião interna',80),
    (p_org,'Evento','Reunião presencial',90),
    (p_org,'Treinamento','Reunião online',100),
    (p_org,'Entrevista','Reunião online',110),
    (p_org,'Prospecção','Ligação',120),
    (p_org,'Proposta/Orçamento','Tarefa simples',130),
    (p_org,'Renovação de Contrato','Tarefa simples',140),
    (p_org,'Cobrança','Mensagem por canal',150);
$$;
REVOKE ALL ON FUNCTION public.activity_types_insert_defaults(uuid) FROM PUBLIC;

CREATE FUNCTION public.activity_types_seed_defaults() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.activity_types_insert_defaults(NEW.id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.activity_types_seed_defaults() FROM PUBLIC;
CREATE TRIGGER organizations_activity_types_defaults
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.activity_types_seed_defaults();

DO $$ DECLARE o record; BEGIN
  FOR o IN SELECT id FROM public.organizations LOOP
    PERFORM public.activity_types_insert_defaults(o.id);
  END LOOP;
END $$;
