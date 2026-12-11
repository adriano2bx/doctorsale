-- MVP local DoctorSale · Configurações › Usuários e Acesso (REC §9 item 2; PROP C-01, C-02, C-12, C-14, C-15).
-- Aditiva: cria tabelas e colunas novas, faz o backfill dos usuários existentes e não remove dados.
--
-- Três camadas (REC §11.1):
--   GAP: perfil de acesso com permissões (access_profile_permissions) e nível de visão de conversas.
--   Escopo: canais e filas por usuário (user_channels, user_queues) ou por grupo (group_channels, group_queues).
--   Visão: nível de visão de conversas no perfil (Sem acesso, Só os meus, Do meu grupo, Das minhas filas/canais, Todos).
-- Grupo marcado como Equipe (C-14) define o "Do meu grupo".
-- Transferência (C-12, decisão A): o remetente perde a visão do protocolo; fica o registro "Transferida por…".
--
-- Perfis sem matriz aprovada (Administrador, Gerente, Profissional de agenda, Analista, Financeiro) NÃO são criados aqui.
-- Papel legado users.role continua gravado, mas deixa de ser usado para autorização.

-- ---------- Perfis de acesso (GAP) ----------
CREATE TABLE access_profiles (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   uuid NOT NULL REFERENCES organizations(id),
  name              text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  -- Master: fixo. Não editável, não removível e só ele administra o próprio perfil (REC §9 item 0).
  is_master         boolean NOT NULL DEFAULT false,
  active            boolean NOT NULL DEFAULT true,
  -- Visão de conversas (REC §11.1). 'all' = Todos; 'scope' = Das minhas filas/canais; 'group' = Do meu grupo.
  conversation_view text NOT NULL DEFAULT 'none' CHECK (conversation_view IN ('none', 'mine', 'group', 'scope', 'all')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id)
);
CREATE UNIQUE INDEX access_profiles_one_master ON access_profiles (organization_id) WHERE is_master;

CREATE TABLE access_profile_permissions (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  profile_id      uuid NOT NULL,
  permission      text NOT NULL CHECK (permission IN (
    'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer',
    'contact.read', 'contact.write', 'contact.sensitive.read',
    'requisition.read', 'requisition.write',
    'queues.view_all', 'channels.view_all',
    'access.view', 'access.manage')),
  PRIMARY KEY (profile_id, permission),
  FOREIGN KEY (profile_id, organization_id) REFERENCES access_profiles (id, organization_id) ON DELETE CASCADE
);

-- ---------- Grupos e escopo ----------
CREATE TABLE access_groups (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80),
  -- C-14: o grupo marcado como Equipe define a visão "Do meu grupo".
  is_equipe       boolean NOT NULL DEFAULT false,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id)
);

CREATE TABLE group_members (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  group_id        uuid NOT NULL,
  user_id         uuid NOT NULL,
  PRIMARY KEY (group_id, user_id),
  FOREIGN KEY (group_id, organization_id) REFERENCES access_groups (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, organization_id) REFERENCES users (id, organization_id) ON DELETE CASCADE
);

CREATE TABLE group_channels (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  group_id        uuid NOT NULL,
  channel_id      uuid NOT NULL,
  PRIMARY KEY (group_id, channel_id),
  FOREIGN KEY (group_id, organization_id) REFERENCES access_groups (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (channel_id, organization_id) REFERENCES channels (id, organization_id) ON DELETE CASCADE
);

CREATE TABLE group_queues (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  group_id        uuid NOT NULL,
  queue_id        uuid NOT NULL,
  PRIMARY KEY (group_id, queue_id),
  FOREIGN KEY (group_id, organization_id) REFERENCES access_groups (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (queue_id, organization_id) REFERENCES queues (id, organization_id) ON DELETE CASCADE
);

-- ---------- Usuário -> perfil ----------
ALTER TABLE users ADD COLUMN profile_id uuid;

-- ---------- Transferência (C-12, decisão A) ----------
-- Remetente que transferiu perde a visão do protocolo; o registro "Transferida por…" fica na linha do tempo do contato.
CREATE TABLE conversation_hidden (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  conversation_id uuid NOT NULL,
  user_id         uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id),
  FOREIGN KEY (conversation_id, organization_id) REFERENCES conversations (id, organization_id),
  FOREIGN KEY (user_id, organization_id) REFERENCES users (id, organization_id) ON DELETE CASCADE
);

ALTER TABLE conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE conversation_events ADD CONSTRAINT conversation_events_kind_check
  CHECK (kind IN ('aberta', 'aceita', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada', 'transferida'));

-- ---------- Perfis padrão (somente os que têm matriz aprovada) ----------
-- Preserva as permissões efetivas do mapa de papéis anterior (ROLE_PERMISSIONS, removido nesta fatia):
--   master     = AGENTE + queues.view_all + access.view/access.manage (sem channels.view_all, como antes)
--   agente     = AGENTE, visão das minhas filas/canais
--   consulta   = leitura, visão das minhas filas/canais ("Agente (consulta)")
--   supervisao = leitura + queues.view_all, visão Todos dentro dos canais
-- Master recebe access.view e access.manage para administrar Usuários e Acesso (REC §9 item 0; REC §11.4).
-- conv.transfer NÃO é concedido por padrão: a concessão por perfil é decisão do cliente (C-12 aprova a regra, não quem transfere).
CREATE FUNCTION public.access_create_default_profiles(p_org uuid) RETURNS void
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
      'queues.view_all', 'access.view', 'access.manage']::text[]) AS perm;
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

DO $$
DECLARE o uuid;
BEGIN
  FOR o IN SELECT id FROM public.organizations LOOP
    PERFORM public.access_create_default_profiles(o);
  END LOOP;
END $$;

-- Backfill: cada usuário recebe o perfil equivalente ao papel atual. Nenhum dado é apagado.
UPDATE public.users u SET profile_id = p.id
  FROM public.access_profiles p
  WHERE p.organization_id = u.organization_id
    AND p.name = CASE u.role
      WHEN 'master' THEN 'Master'
      WHEN 'agente' THEN 'Agente'
      WHEN 'consulta' THEN 'Agente (consulta)'
      WHEN 'supervisao' THEN 'Supervisão'
    END;

ALTER TABLE users ALTER COLUMN profile_id SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_profile_fk FOREIGN KEY (profile_id, organization_id)
  REFERENCES access_profiles (id, organization_id);

-- ---------- RLS por tenant nas tabelas novas ----------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'access_profiles', 'access_profile_permissions', 'access_groups', 'group_members',
    'group_channels', 'group_queues', 'conversation_hidden'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I FOR ALL
         USING (organization_id = public.app_current_org())
         WITH CHECK (organization_id = public.app_current_org())', t);
  END LOOP;
END $$;

-- ---------- Grants mínimos do runtime (doctorsale_app) ----------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.access_profiles TO doctorsale_app;
GRANT SELECT, INSERT, DELETE ON public.access_profile_permissions TO doctorsale_app;
GRANT SELECT, INSERT, UPDATE ON public.access_groups TO doctorsale_app;
GRANT SELECT, INSERT, DELETE ON public.group_members, public.group_channels, public.group_queues TO doctorsale_app;
-- DELETE: ao transferir para um agente, a ocultação dele para essa conversa é removida (app.ts, transferência).
GRANT SELECT, INSERT, DELETE ON public.conversation_hidden TO doctorsale_app;
GRANT INSERT, DELETE ON public.user_channels, public.user_queues TO doctorsale_app;
-- Edição de usuário pelo administrador: só estas colunas (sem senha, sem papel, sem organização).
GRANT UPDATE (full_name, status, profile_id) ON public.users TO doctorsale_app;
