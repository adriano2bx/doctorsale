-- DoctorSale · perfil de acesso padrão por organização (REC §11.2).
-- Adiciona os nove nomes padrão. Novos perfis sem matriz explícita são criados sem grants
-- e com conversation_view=none: a nomenclatura do perfil não concede capacidades.
-- Perfis existentes com identificador canônico são preservados; nomes customizados ambíguos não são renomeados.

ALTER TABLE public.access_profiles
  DROP CONSTRAINT access_profiles_canonical_profile_kind_check;
ALTER TABLE public.access_profiles
  ADD CONSTRAINT access_profiles_canonical_profile_kind_check
  CHECK (canonical_profile_kind IN (
    'master', 'agent', 'supervision', 'administrator', 'manager',
    'scheduling_professional', 'analyst', 'finance'
  ));

CREATE FUNCTION public.access_seed_named_default_profiles(p_org uuid) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  -- 0056 identifica Supervisão sem depender do nome editável. Renomear só esse perfil é seguro;
  -- se outro perfil já usa "Supervisor", preservamos ambos sem substituir registros.
  UPDATE public.access_profiles canonical
     SET name = 'Supervisor'
   WHERE canonical.organization_id = p_org
     AND canonical.canonical_profile_kind = 'supervision'
     AND canonical.name <> 'Supervisor'
     AND NOT EXISTS (
       SELECT 1 FROM public.access_profiles collision
        WHERE collision.organization_id = p_org
          AND collision.name = 'Supervisor'
          AND collision.id <> canonical.id
     );

  INSERT INTO public.access_profiles (organization_id, name, conversation_view, canonical_profile_kind)
  VALUES
    (p_org, 'Administrador', 'none', 'administrator'),
    (p_org, 'Gerente', 'none', 'manager'),
    (p_org, 'Supervisor', 'none', 'supervision'),
    (p_org, 'Profissional de agenda', 'none', 'scheduling_professional'),
    (p_org, 'Analista', 'none', 'analyst'),
    (p_org, 'Financeiro', 'none', 'finance')
  ON CONFLICT (organization_id, name) DO NOTHING;
END $$;

REVOKE ALL ON FUNCTION public.access_seed_named_default_profiles(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.access_seed_named_default_profiles(uuid) TO doctorsale_migrator;

-- Migrações existentes criaram "Supervisão". Atualizamos apenas perfis marcados de forma estável;
-- customizados homônimos ou renomeados ficam intactos e qualquer colisão é preservada.
DO $$
DECLARE v_org uuid;
BEGIN
  FOR v_org IN SELECT id FROM public.organizations LOOP
    PERFORM public.access_seed_named_default_profiles(v_org);
  END LOOP;
END $$;

-- Mantém o seed histórico de grants já aprovado e acrescenta o catálogo de nomes para futuros tenants.
ALTER FUNCTION public.access_create_default_profiles(uuid) RENAME TO access_create_default_profiles_0059;
GRANT EXECUTE ON FUNCTION public.access_create_default_profiles_0059(uuid) TO doctorsale_migrator;

CREATE FUNCTION public.access_create_default_profiles(p_org uuid) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.access_create_default_profiles_0059(p_org);
  PERFORM public.access_seed_named_default_profiles(p_org);
  -- Dados sensíveis são opt-in explícito por organização (D-04/REC PRM-R10), nunca grant padrão ao Agente.
  DELETE FROM public.access_profile_permissions pp
   USING public.access_profiles profile
   WHERE profile.id = pp.profile_id
     AND profile.organization_id = p_org
     AND profile.canonical_profile_kind = 'agent'
     AND pp.permission = 'contact.sensitive.read';
END $$;

REVOKE ALL ON FUNCTION public.access_create_default_profiles(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.access_create_default_profiles(uuid) TO doctorsale_migrator;
