-- MVP local DoctorSale · Configurações › Sobre a Empresa (REC §9 item 1; PROP §2 item 1 ✔: nome, unidades de negócio e departamentos).
-- Aditiva: cria permissões, tabelas novas e grants. Não altera organizations.org_type (ORG-TIPO: definido na ativação, não editável).
--
-- Fora desta migração (proposta/sugestão, sem decisão aprovada): CNPJ, logotipo, fuso horário, idioma, calendário de feriados,
-- vínculo de usuário/fila/agenda com unidade ou departamento (escopo por unidade) e exclusão de unidade ou departamento.
--
-- Decisão C-07 (inativar se em uso; excluir só se nunca usado): não há exclusão no runtime. Inativar é a única remoção.
-- Unidade de negócio: REC §1 e a decisão de 2026-11-26 dizem "fora da primeira versão"; a PROP marca como ✔. Aqui segue a PROP.

-- ---------- Permissões de Sobre a Empresa (somente leitura e edição; Master por padrão, PRM-R6) ----------
ALTER TABLE public.access_profile_permissions DROP CONSTRAINT access_profile_permissions_permission_check;
ALTER TABLE public.access_profile_permissions ADD CONSTRAINT access_profile_permissions_permission_check CHECK (permission IN (
  'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer',
  'contact.read', 'contact.write', 'contact.sensitive.read',
  'requisition.read', 'requisition.write',
  'queues.view_all', 'channels.view_all',
  'access.view', 'access.manage',
  'org.view', 'org.manage'));

-- Perfil Master (fixo) recebe as duas permissões. Os demais perfis não recebem: nenhuma matriz aprovada os inclui.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT p.organization_id, p.id, perm
  FROM public.access_profiles p CROSS JOIN unnest(ARRAY['org.view', 'org.manage']::text[]) AS perm
  WHERE p.is_master
  ON CONFLICT DO NOTHING;

-- Novas organizações (seed) recebem o mesmo Master. Demais perfis padrão permanecem como na 0004.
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

  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_master, perm FROM unnest(ARRAY[
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate',
      'contact.read', 'contact.write', 'contact.sensitive.read', 'requisition.read', 'requisition.write',
      'queues.view_all', 'access.view', 'access.manage', 'org.view', 'org.manage']::text[]) AS perm;
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_agente, perm FROM unnest(ARRAY[
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate',
      'contact.read', 'contact.write', 'contact.sensitive.read', 'requisition.read', 'requisition.write']::text[]) AS perm;
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_consulta, perm FROM unnest(ARRAY['conv.view', 'contact.read', 'requisition.read']::text[]) AS perm;
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_sup, perm FROM unnest(ARRAY['conv.view', 'contact.read', 'requisition.read', 'queues.view_all']::text[]) AS perm;
END $$;
REVOKE ALL ON FUNCTION public.access_create_default_profiles(uuid) FROM PUBLIC;

-- ---------- Unidades de negócio e departamentos ----------
-- Nome único por organização, sem distinguir maiúsculas. Inativo ainda aparece na lista (histórico preservado).
CREATE TABLE public.org_business_units (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);
CREATE UNIQUE INDEX org_business_units_name_uq ON public.org_business_units (organization_id, lower(name));

CREATE TABLE public.org_departments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);
CREATE UNIQUE INDEX org_departments_name_uq ON public.org_departments (organization_id, lower(name));

-- ---------- RLS por tenant ----------
ALTER TABLE public.org_business_units ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.org_business_units FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
ALTER TABLE public.org_departments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.org_departments FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

-- ---------- Grants mínimos do runtime (doctorsale_app) ----------
-- Sem DELETE: a única remoção é a inativação (C-07).
GRANT SELECT, INSERT, UPDATE ON public.org_business_units, public.org_departments TO doctorsale_app;
-- Nome da organização é o único campo editável pelo runtime. org_type fica fora do GRANT (ORG-TIPO).
GRANT UPDATE (name) ON public.organizations TO doctorsale_app;
