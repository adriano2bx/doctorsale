-- CTT-21 + C-08: atividades passam a referenciar o catálogo de tipos ativo da organização.
-- O nome do tipo continua gravado em activity_type como snapshot, para o histórico permanecer legível
-- mesmo após inativação. Registros anteriores recebem activity_type_id apenas por correspondência de nome (backfill abaixo);
-- sem correspondência ficam com activity_type_id NULL.
-- Sem execução, envio ou integração externa: metadado apenas.

-- Remove a lista fixa de 10 nomes da migration 0025 e exige um nome curto, não vazio.
ALTER TABLE public.contact_activities
  DROP CONSTRAINT contact_activities_activity_type_check,
  ADD CONSTRAINT contact_activities_activity_type_length CHECK (char_length(activity_type) BETWEEN 3 AND 80);

ALTER TABLE public.contact_activities
  ADD COLUMN activity_type_id uuid;

-- Vínculo composto com o tenant: um tipo de outra organização nunca pode ser referenciado.
-- Sem ON DELETE: exclusão de tipo já usado é bloqueada pela API (ever_used) e, como reforço, pelo banco.
ALTER TABLE public.contact_activities
  ADD CONSTRAINT contact_activities_activity_type_tenant_fk
    FOREIGN KEY (activity_type_id, organization_id) REFERENCES public.activity_types(id, organization_id);

CREATE INDEX contact_activities_activity_type_idx
  ON public.contact_activities (organization_id, activity_type_id)
  WHERE activity_type_id IS NOT NULL;

-- Backfill: atividades anteriores cujo nome corresponde, sem diferenciar maiúsculas, a um tipo da mesma organização.
-- A unicidade (organization_id, lower(name)) garante no máximo um tipo por nome. O snapshot activity_type não muda.
UPDATE public.contact_activities a
   SET activity_type_id = t.id
  FROM public.activity_types t
 WHERE a.activity_type_id IS NULL
   AND t.organization_id = a.organization_id
   AND lower(t.name) = lower(a.activity_type);

-- Tipos com histórico anterior ficam marcados como usados, inclusive se estiverem inativos: a exclusão é bloqueada.
UPDATE public.activity_types t
   SET ever_used = true
 WHERE t.ever_used = false
   AND EXISTS (
     SELECT 1 FROM public.contact_activities a
      WHERE a.organization_id = t.organization_id AND a.activity_type_id = t.id);

-- Aliases persistidos: nomes legados de CTT-21 vinculados ao id do tipo, por organização.
-- Só a grafia canônica dos dez nomes legados. Unicidade sem diferenciar maiúsculas. Excluir um tipo nunca usado
-- remove seus aliases em cascata; tipo com histórico é protegido pela API (ever_used) e pela FK de contact_activities.
CREATE TABLE public.activity_type_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  activity_type_id uuid NOT NULL,
  alias_name text NOT NULL CHECK (alias_name IN (
    'E-mail','WhatsApp','Telegram','Direct','Ligação','Reunião','Almoço','Evento','Envio de proposta','Atividade de prospecção'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (activity_type_id, organization_id) REFERENCES public.activity_types(id, organization_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX activity_type_aliases_name_ci ON public.activity_type_aliases (organization_id, lower(alias_name));
CREATE INDEX activity_type_aliases_type ON public.activity_type_aliases (organization_id, activity_type_id);

ALTER TABLE public.activity_type_aliases ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.activity_type_aliases FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
-- Runtime lê e cria aliases; não altera nem remove (a remoção em cascata é feita pela FK).
GRANT SELECT, INSERT ON public.activity_type_aliases TO doctorsale_app;

-- Semeadura: só pares cujo default C-08 é idêntico ao nome legado, sem diferenciar maiúsculas/minúsculas.
-- Não há equivalência semântica: E-mail, Reunião, Atividade de prospecção, Envio de proposta e Direct/Almoço
-- permanecem sem vínculo (snapshot textual preservado) até existir tipo homônimo ativo ou alias cadastrado.
CREATE FUNCTION public.activity_type_aliases_insert_defaults(p_org uuid) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  INSERT INTO public.activity_type_aliases (organization_id, activity_type_id, alias_name)
  SELECT t.organization_id, t.id, v.alias
    FROM (VALUES
      ('Whatsapp','WhatsApp'),
      ('Telegram','Telegram'),
      ('Ligação','Ligação'),
      ('Evento','Evento')
    ) AS v(default_name, alias)
    JOIN public.activity_types t ON t.organization_id = p_org AND t.name = v.default_name
  ON CONFLICT DO NOTHING;
$$;
REVOKE ALL ON FUNCTION public.activity_type_aliases_insert_defaults(uuid) FROM PUBLIC;

CREATE FUNCTION public.activity_type_aliases_seed_defaults() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.activity_type_aliases_insert_defaults(NEW.id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.activity_type_aliases_seed_defaults() FROM PUBLIC;
-- Nome do trigger ordena depois de organizations_activity_types_defaults (0024): os tipos já existem quando os aliases são semeados.
CREATE TRIGGER organizations_activity_types_zz_aliases
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.activity_type_aliases_seed_defaults();

DO $$ DECLARE o record; BEGIN
  FOR o IN SELECT id FROM public.organizations LOOP
    PERFORM public.activity_type_aliases_insert_defaults(o.id);
  END LOOP;
END $$;

-- Tipos cujo alias legado aparece em atividades sem vínculo: marcados como usados. As linhas não são alteradas.
UPDATE public.activity_types t
   SET ever_used = true
 WHERE t.ever_used = false
   AND EXISTS (
     SELECT 1 FROM public.contact_activities a
       JOIN public.activity_type_aliases al
         ON al.organization_id = a.organization_id AND lower(al.alias_name) = lower(a.activity_type)
      WHERE a.activity_type_id IS NULL
        AND al.activity_type_id = t.id AND al.organization_id = t.organization_id);
