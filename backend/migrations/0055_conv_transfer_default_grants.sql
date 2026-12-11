-- DoctorSale · conv.transfer nos perfis padrão (decisão local delegada, 2026-12-08; aplicada em 2026-12-10).
-- Aditiva e reversível apenas por nova migração: não edita migrações anteriores.
-- Decisão: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md, linha "conv.transfer · perfis padrão".
-- QA: docs/qa/CONV-12-PENDENTES-QA.md e artifacts/qa/conv-transfer-default-grants-20261210/.
--
-- Efeitos:
--  - concede conv.transfer aos perfis canônicos Master, Agente e Supervisão já existentes;
--  - recria access_create_default_profiles (corpo vigente de 0040) para novas organizações, com a mesma concessão;
--  - não concede a Agente (consulta), não altera perfis customizados, não remove grants, não altera visão de conversas
--    (conversation_view), canais, filas, grupos nem demais permissões.
--
-- Grants somente por nome canônico. Master é identificado por is_master e nome 'Master' (fixo, não editável).
-- GAP (não inferido): access_profiles.name é editável para perfis que não são Master. Um perfil canônico renomeado
-- não recebe a concessão (fecha por padrão). Um perfil customizado com nome canônico criado depois de uma renomeação
-- não é distinguível com segurança deste; fica fora desta migração e deve ser revisado manualmente.
-- As permissões concedidas aqui não são reconcedidas por esta migração a perfis customizados em nenhum caso.

-- 1. Perfis canônicos já existentes - somente Master por is_master (seguro).
-- Agente e Supervisão ficarão NULL e receberão identificador em 0056.
-- Customizados com nome canônico não são afetados (fail-closed).
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT ap.organization_id, ap.id, 'conv.transfer'
  FROM public.access_profiles ap
  WHERE ap.is_master = true
  ON CONFLICT (profile_id, permission) DO NOTHING;

-- 2. Função de perfis padrão para organizações criadas daqui em diante.
-- Corpo idêntico ao de 0040, acrescido apenas de 'conv.transfer' nas listas de Master, Agente e Supervisão.
CREATE OR REPLACE FUNCTION public.access_create_default_profiles(p_org uuid) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_master uuid;
  v_agente uuid;
  v_consulta uuid;
  v_sup uuid;
BEGIN
  INSERT INTO public.access_profiles (organization_id, name, is_master, conversation_view)
    VALUES (p_org, 'Master', true, 'all') RETURNING id INTO v_master;
  INSERT INTO public.access_profiles (organization_id, name, conversation_view)
    VALUES (p_org, 'Agente', 'scope') RETURNING id INTO v_agente;
  INSERT INTO public.access_profiles (organization_id, name, conversation_view)
    VALUES (p_org, 'Agente (consulta)', 'scope') RETURNING id INTO v_consulta;
  INSERT INTO public.access_profiles (organization_id, name, conversation_view)
    VALUES (p_org, 'Supervisão', 'all') RETURNING id INTO v_sup;

  -- Master: controle integral - matriz completa de todas as permissões
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_master, perm FROM unnest(ARRAY[
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.chat', 'conv.transfer',
      'contact.read', 'contact.write', 'contact.sensitive.read',
      'requisition.read', 'requisition.write',
      'queues.view_all', 'access.view', 'access.manage',
      'org.view', 'org.manage',
      -- channels.manage e queues.manage são concedidas pelo trigger de 0006 ao inserir Master.
      'products.view', 'products.create', 'products.edit', 'products.inactivate',
      'products.stock.view', 'products.stock.adjust', 'products.categories.manage',
      'products.files.manage', 'products.cost.view', 'products.payment.manage',
      'products.discount.manage', 'products.discount.approve', 'products.export',
      'lst.view', 'lst.manage', 'lst.publish',
      'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
      'dsp.approve_volume', 'dsp.recipients.view']::text[]) AS perm;

  -- Master (0040): permissões de Flows.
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

  -- Consulta: leitura (sem conv.transfer por decisão de 2026-12-08)
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_consulta, perm FROM unnest(ARRAY[
      'conv.view', 'contact.read', 'requisition.read']::text[]) AS perm;

  -- Supervisão: leitura e visão completa
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_sup, perm FROM unnest(ARRAY[
      'conv.view', 'conv.transfer', 'contact.read', 'requisition.read', 'queues.view_all']::text[]) AS perm;
END $$;

REVOKE ALL ON FUNCTION public.access_create_default_profiles(uuid) FROM PUBLIC;
