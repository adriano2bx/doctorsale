-- DoctorSale · identificação estável de perfis canônicos (follow-up 0055, 2026-12-10).
-- Aditiva: adiciona coluna de identificação e corrige grants em cenários ambíguos.
--
-- Problema em 0055: access_profiles.name é editável. Um perfil canônico renomeado não recebe conv.transfer (correto),
-- mas um perfil customizado criado com o nome canônico antigo também não seria distinguível com segurança.
-- Esta migração implementa identificação estável baseada em tipo canônico, não só no nome.
--
-- Efeitos:
--  - adiciona coluna canonical_profile_kind (enum: 'master', 'agent', 'supervision', null para customizados);
--  - backfill para perfis canônicos identificáveis com segurança (is_master=true sempre; temporal NÃO é aplicado a existentes);
--  - atualiza access_create_default_profiles para marcar novos perfis canônicos no momento de criação (prospectivo);
--  - reexecuta grants usando o identificador estável em lugar de nome, fail-closed para ambíguos.
--
-- Estratégia segura:
--  - Master: sempre identificado por is_master (seguro, imutável).
--  - Agente/Supervisão em organizações EXISTENTES: deixar NULL (fail-closed).
--    Heurística temporal é insegura contra colisão com custom que tem mesmo nome + posição <=5.
--    Admin deve revisar e conceder manualmente se necessário.
--  - Agente/Supervisão em organizações NOVAS: marcados no INSERT pela função atualizada (prospectivo, seguro).
--
-- Risco residual (documentado; exige revisão manual se necessário):
--  - Organizações antigas com perfis renomeados: canonical_profile_kind fica NULL (fail-closed).
--    Se um admin renomeou um perfil canonical ANTES desta migração, fica ambíguo.
--    Solução: revisar organizações manualmente e conceder via API/admin.
--  - Perfis customizados criados antes de 0056 com nome de canonical: nunca são marcados como canonical (esperado).
--    Se admin criou custom chamado 'Agente', não recebe grant automaticamente (correto, fail-closed).
-- Recomendação: auditar organizações e conceder conv.transfer manualmente onde necessário.

-- 1. Adiciona coluna de tipo canônico (null = customizado ou ambíguo).
ALTER TABLE public.access_profiles
  ADD COLUMN canonical_profile_kind text DEFAULT NULL
    CHECK (canonical_profile_kind IN ('master', 'agent', 'supervision'));

-- 2. Backfill: Master identificado por is_master (seguro, imutável).
UPDATE public.access_profiles SET canonical_profile_kind = 'master' WHERE is_master = true;

-- 3. Agente e Supervisão em organizações existentes: NÃO fazer backfill temporal (inseguro contra colisão com custom).
-- Deixar NULL (fail-closed). Admin revisa manualmente se necessário.
-- Novas organizações receberão identificadores no INSERT via função atualizada (prospectivo, seguro).

-- 4. Reexecuta grants usando identificador estável.
-- Para organizações existentes: só reexecuta para perfis já marcados (Master do backfill).
-- Agente/Supervisão com canonical_profile_kind=NULL não recebem grant automático (exigem revisão manual).
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT ap.organization_id, ap.id, 'conv.transfer'
  FROM public.access_profiles ap
  WHERE ap.canonical_profile_kind IS NOT NULL
  ON CONFLICT (profile_id, permission) DO NOTHING;

-- 5. Atualiza função de perfis padrão para marcar novos perfis canônicos.
CREATE OR REPLACE FUNCTION public.access_create_default_profiles(p_org uuid) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_master uuid;
  v_agente uuid;
  v_consulta uuid;
  v_sup uuid;
BEGIN
  INSERT INTO public.access_profiles (organization_id, name, is_master, conversation_view, canonical_profile_kind)
    VALUES (p_org, 'Master', true, 'all', 'master') RETURNING id INTO v_master;
  INSERT INTO public.access_profiles (organization_id, name, conversation_view, canonical_profile_kind)
    VALUES (p_org, 'Agente', 'scope', 'agent') RETURNING id INTO v_agente;
  INSERT INTO public.access_profiles (organization_id, name, conversation_view)
    VALUES (p_org, 'Agente (consulta)', 'scope') RETURNING id INTO v_consulta;
  INSERT INTO public.access_profiles (organization_id, name, conversation_view, canonical_profile_kind)
    VALUES (p_org, 'Supervisão', 'all', 'supervision') RETURNING id INTO v_sup;

  -- Master: controle integral
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_master, perm FROM unnest(ARRAY[
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.chat', 'conv.transfer',
      'contact.read', 'contact.write', 'contact.sensitive.read',
      'requisition.read', 'requisition.write',
      'queues.view_all', 'access.view', 'access.manage',
      'org.view', 'org.manage',
      'products.view', 'products.create', 'products.edit', 'products.inactivate',
      'products.stock.view', 'products.stock.adjust', 'products.categories.manage',
      'products.files.manage', 'products.cost.view', 'products.payment.manage',
      'products.discount.manage', 'products.discount.approve', 'products.export',
      'lst.view', 'lst.manage', 'lst.publish',
      'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
      'dsp.approve_volume', 'dsp.recipients.view']::text[]) AS perm;

  -- Master (0040): permissões de Flows
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_master, perm FROM unnest(ARRAY[
      'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
      'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view']::text[]) AS perm;

  -- Agente: conversas, contatos, requisições
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_agente, perm FROM unnest(ARRAY[
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer',
      'contact.read', 'contact.write', 'contact.sensitive.read',
      'requisition.read', 'requisition.write']::text[]) AS perm;

  -- Consulta: leitura
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_consulta, perm FROM unnest(ARRAY[
      'conv.view', 'contact.read', 'requisition.read']::text[]) AS perm;

  -- Supervisão: leitura e visão completa
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_sup, perm FROM unnest(ARRAY[
      'conv.view', 'conv.transfer', 'contact.read', 'requisition.read', 'queues.view_all']::text[]) AS perm;
END $$;

REVOKE ALL ON FUNCTION public.access_create_default_profiles(uuid) FROM PUBLIC;
