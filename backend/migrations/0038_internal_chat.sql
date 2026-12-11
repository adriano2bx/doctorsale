-- Chat interno local (CHT-01) · conversa direta 1:1 em texto, persistente, sem edição nem exclusão.
-- Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md, seção "Aditivo local · Chat Interno · 2026-12-09".
-- Desenho: artifacts/coordination/production-loop-20261209/specs/chat-internal-design.md (§4 a §6).
-- Contrato: docs/contracts/LOCAL-INTERNAL-CHAT.md.
--
-- Integridade por tenant: chaves compostas com organization_id; participantes e autor da mensagem
-- são reforçados por chave composta e por gatilho. RLS por app.org_id nas duas tabelas novas.
-- Append-only: mensagens não aceitam UPDATE/DELETE/TRUNCATE; threads também não recebem UPDATE/DELETE.
-- Nenhuma tabela guarda e-mail, telefone ou nome de participante; o nome é lido de users no momento da consulta.

-- 1. Permissão conv.chat (negada por padrão). O CHECK é substituído pela lista vigente de 0036 acrescida de conv.chat.
ALTER TABLE public.access_profile_permissions
  DROP CONSTRAINT access_profile_permissions_permission_check,
  ADD CONSTRAINT access_profile_permissions_permission_check
  CHECK (permission IN (
    'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer', 'conv.chat',
    'contact.read', 'contact.write', 'contact.sensitive.read',
    'requisition.read', 'requisition.write',
    'queues.view_all', 'channels.view_all',
    'access.view', 'access.manage',
    'org.view', 'org.manage',
    'channels.manage', 'queues.manage',
    'products.view', 'products.create', 'products.edit', 'products.inactivate',
    'products.stock.view', 'products.stock.adjust', 'products.categories.manage',
    'products.files.manage', 'products.cost.view', 'products.payment.manage',
    'products.discount.manage', 'products.discount.approve', 'products.export',
    'lst.view', 'lst.manage', 'lst.publish',
    'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
    'dsp.approve_volume', 'dsp.recipients.view'));

-- Master (is_master) recebe conv.chat nas organizações existentes. Apenas inserção aditiva;
-- nenhum outro perfil, customização ou permissão existente é alterado.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT ap.organization_id, ap.id, 'conv.chat'
  FROM public.access_profiles ap
  WHERE ap.is_master = true
  ON CONFLICT (profile_id, permission) DO NOTHING;

-- Perfis padrão de novas organizações: a matriz de 0036 com conv.chat acrescentada ao Master.
-- Os demais perfis continuam sem conv.chat (negação por padrão).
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
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.chat',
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

  -- Agente: conversas, contatos, requisições
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_agente, perm FROM unnest(ARRAY[
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate',
      'contact.read', 'contact.write', 'contact.sensitive.read',
      'requisition.read', 'requisition.write']::text[]) AS perm;

  -- Consulta: leitura
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_consulta, perm FROM unnest(ARRAY[
      'conv.view', 'contact.read', 'requisition.read']::text[]) AS perm;

  -- Supervisão: leitura e visão completa
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_sup, perm FROM unnest(ARRAY[
      'conv.view', 'contact.read', 'requisition.read', 'queues.view_all']::text[]) AS perm;
END $$;

REVOKE ALL ON FUNCTION public.access_create_default_profiles(uuid) FROM PUBLIC;

-- 2. Threads: uma por par de usuários da organização. user_low_id < user_high_id garante unicidade canônica.
CREATE TABLE public.internal_chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_low_id uuid NOT NULL,
  user_high_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_low_id < user_high_id),
  UNIQUE (organization_id, user_low_id, user_high_id),
  UNIQUE (organization_id, id),
  FOREIGN KEY (user_low_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (user_high_id, organization_id) REFERENCES public.users (id, organization_id)
);

-- 3. Mensagens: texto puro, 1 a 2000 caracteres após trim, sem edição nem exclusão.
CREATE TABLE public.internal_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  thread_id uuid NOT NULL,
  author_user_id uuid NOT NULL,
  client_message_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000 AND body = btrim(body)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, author_user_id, client_message_id),
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, thread_id) REFERENCES public.internal_chat_threads (organization_id, id),
  FOREIGN KEY (author_user_id, organization_id) REFERENCES public.users (id, organization_id)
);
CREATE INDEX internal_chat_messages_thread_idx
  ON public.internal_chat_messages (organization_id, thread_id, created_at DESC, id DESC);

-- 4. Autor precisa ser um dos dois participantes da thread (defesa além da aplicação).
CREATE OR REPLACE FUNCTION public.internal_chat_check_author() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.internal_chat_threads t
    WHERE t.organization_id = NEW.organization_id
      AND t.id = NEW.thread_id
      AND NEW.author_user_id IN (t.user_low_id, t.user_high_id)
  ) THEN
    RAISE EXCEPTION 'autor não participa da conversa' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER internal_chat_messages_check_author BEFORE INSERT ON public.internal_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.internal_chat_check_author();

-- 5. Append-only: nenhuma alteração ou exclusão de mensagem ou thread, mesmo com privilégio de tabela.
CREATE OR REPLACE FUNCTION public.internal_chat_forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'registro de chat interno é imutável' USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER internal_chat_messages_immutable BEFORE UPDATE OR DELETE ON public.internal_chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.internal_chat_forbid_mutation();
CREATE TRIGGER internal_chat_threads_immutable BEFORE UPDATE OR DELETE ON public.internal_chat_threads
  FOR EACH ROW EXECUTE FUNCTION public.internal_chat_forbid_mutation();

-- 6. RLS por tenant nas duas tabelas.
ALTER TABLE public.internal_chat_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.internal_chat_threads FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

ALTER TABLE public.internal_chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.internal_chat_messages FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

-- 7. Grants do runtime: leitura e inserção apenas.
GRANT SELECT, INSERT ON public.internal_chat_threads, public.internal_chat_messages TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.internal_chat_threads, public.internal_chat_messages FROM doctorsale_app;

REVOKE ALL ON FUNCTION public.internal_chat_check_author() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.internal_chat_forbid_mutation() FROM PUBLIC;

COMMENT ON TABLE public.internal_chat_messages IS
  'Chat interno local (CHT-01): texto persistente entre dois usuários. Sem edição, exclusão ou leitura de terceiros.';
