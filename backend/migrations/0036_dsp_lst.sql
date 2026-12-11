-- LST/DSP · Listas Inteligentes e Central de Disparos (fatia local, sem provedor).
-- Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md, seção "Listas Inteligentes e Disparos".
-- Contrato: docs/contracts/LOCAL-DSP-LST.md.
--
-- Integridade por tenant: todas as relações usam chaves compostas (..., organization_id).
-- Append-only: snapshots de publicação e eventos de simulação não aceitam UPDATE/DELETE/TRUNCATE
-- (grants do papel de runtime + gatilho de defesa em profundidade).
-- Nenhuma tabela guarda telefone, e-mail ou nome de contato: o público é calculado por consulta.

-- 1. Permissões delegadas (lst.* e dsp.*). Mantém todas as permissões de 0004-0035.
ALTER TABLE public.access_profile_permissions
  DROP CONSTRAINT access_profile_permissions_permission_check,
  ADD CONSTRAINT access_profile_permissions_permission_check
  CHECK (permission IN (
    'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer',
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

-- Master recebe as permissões novas explicitamente (negação por padrão para os demais perfis).
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT ap.organization_id, ap.id, perm
  FROM public.access_profiles ap
  CROSS JOIN unnest(ARRAY[
    'lst.view', 'lst.manage', 'lst.publish',
    'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
    'dsp.approve_volume', 'dsp.recipients.view']::text[]) AS perm
  WHERE ap.is_master = true
  ON CONFLICT (profile_id, permission) DO NOTHING;

-- Perfis padrão de novas organizações: a matriz de 0035 com as permissões LST/DSP acrescentadas ao Master.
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
      'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate',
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

-- 2. Listas (rascunho editável; publicação gera snapshot imutável).
CREATE TABLE public.lst_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  title text CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 120),
  presentation text CHECK (presentation IS NULL OR char_length(presentation) <= 500),
  valid_until date,
  channel text CHECK (channel IS NULL OR channel IN ('whatsapp', 'telegram', 'email')),
  -- Filtros de público: somente valores de status de contato aceitos pela API. Sem PII.
  audience_statuses text[] NOT NULL DEFAULT '{}' CHECK (cardinality(audience_statuses) <= 10),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'published', 'paused', 'ended', 'cancelled')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  ended_at timestamptz,
  UNIQUE (organization_id, id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users(id, organization_id),
  CONSTRAINT lst_lists_published_has_content CHECK (
    status = 'draft' OR (title IS NOT NULL AND valid_until IS NOT NULL AND channel IS NOT NULL AND published_at IS NOT NULL)
  )
);
CREATE INDEX lst_lists_org_status_idx ON public.lst_lists (organization_id, status, updated_at DESC);

CREATE TABLE public.lst_list_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  list_id uuid NOT NULL,
  product_id uuid NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  discount_percent integer NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 90),
  special_condition text CHECK (special_condition IS NULL OR char_length(special_condition) <= 200),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, list_id, product_id),
  UNIQUE (organization_id, list_id, position) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (organization_id, list_id) REFERENCES public.lst_lists (organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, product_id) REFERENCES public.products (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX lst_list_items_product_idx ON public.lst_list_items (organization_id, product_id);

-- Snapshot publicado: imutável. O token público é guardado só como hash SHA-256.
CREATE TABLE public.lst_list_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  list_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  public_token_hash text NOT NULL CHECK (public_token_hash ~ '^[0-9a-f]{64}$'),
  published_by_user_id uuid,
  published_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, list_id, revision),
  UNIQUE (public_token_hash),
  FOREIGN KEY (organization_id, list_id) REFERENCES public.lst_lists (organization_id, id),
  FOREIGN KEY (published_by_user_id, organization_id) REFERENCES public.users(id, organization_id)
);

-- 3. Campanhas (somente criadas por lançamento) e eventos append-only.
CREATE TABLE public.dsp_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  list_id uuid,
  snapshot_id uuid,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'telegram', 'email')),
  kind text NOT NULL DEFAULT 'promotion' CHECK (kind IN ('promotion')),
  source text NOT NULL DEFAULT 'lista_inteligente' CHECK (source IN ('lista_inteligente')),
  status text NOT NULL CHECK (status IN ('draft', 'scheduled', 'simulated', 'paused', 'ended', 'cancelled', 'failed')),
  audience_size integer NOT NULL DEFAULT 0 CHECK (audience_size >= 0),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  simulated_at timestamptz,
  ended_at timestamptz,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, list_id) REFERENCES public.lst_lists (organization_id, id),
  FOREIGN KEY (organization_id, snapshot_id) REFERENCES public.lst_list_snapshots (organization_id, id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users(id, organization_id),
  CONSTRAINT dsp_campaigns_simulated_fact CHECK (status <> 'simulated' OR simulated_at IS NOT NULL)
);
CREATE INDEX dsp_campaigns_org_status_idx ON public.dsp_campaigns (organization_id, status, created_at DESC);

-- Único fato de execução local: 'simulated'. Não há tipos de entrega, leitura, clique, resposta ou custo.
CREATE TABLE public.dsp_campaign_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('simulated')),
  actor_user_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, campaign_id, event_type),
  FOREIGN KEY (organization_id, campaign_id) REFERENCES public.dsp_campaigns (organization_id, id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users(id, organization_id)
);

-- 4. RLS por tenant.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'lst_lists', 'lst_list_items', 'lst_list_snapshots', 'dsp_campaigns', 'dsp_campaign_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I FOR ALL
         USING (organization_id = public.app_current_org())
         WITH CHECK (organization_id = public.app_current_org())', t);
  END LOOP;
END $$;

-- 5. Grants de menor privilégio.
GRANT SELECT, INSERT, UPDATE ON public.lst_lists TO doctorsale_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lst_list_items TO doctorsale_app;
GRANT SELECT, INSERT ON public.lst_list_snapshots TO doctorsale_app;
GRANT SELECT, INSERT, UPDATE ON public.dsp_campaigns TO doctorsale_app;
GRANT SELECT, INSERT ON public.dsp_campaign_events TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.lst_list_snapshots FROM doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.dsp_campaign_events FROM doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.lst_lists FROM doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.dsp_campaigns FROM doctorsale_app;

-- 6. Imutabilidade (defesa em profundidade, além da API).
CREATE OR REPLACE FUNCTION public.lst_dsp_forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'registro append-only (%)', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER lst_list_snapshots_immutable BEFORE UPDATE OR DELETE ON public.lst_list_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.lst_dsp_forbid_mutation();
CREATE TRIGGER dsp_campaign_events_immutable BEFORE UPDATE OR DELETE ON public.dsp_campaign_events
  FOR EACH ROW EXECUTE FUNCTION public.lst_dsp_forbid_mutation();

-- Lista publicada: conteúdo e itens não mudam. Só status/encerramento e carimbo de atualização.
CREATE OR REPLACE FUNCTION public.lst_lists_guard_published() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.status <> 'draft' AND (
       NEW.name IS DISTINCT FROM OLD.name
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.presentation IS DISTINCT FROM OLD.presentation
    OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
    OR NEW.channel IS DISTINCT FROM OLD.channel
    OR NEW.audience_statuses IS DISTINCT FROM OLD.audience_statuses
    OR NEW.revision IS DISTINCT FROM OLD.revision) THEN
    RAISE EXCEPTION 'lista publicada não pode ser alterada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'ended' AND NEW.status <> 'ended' THEN
    RAISE EXCEPTION 'oferta encerrada não pode ser reaberta' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER lst_lists_guard_published BEFORE UPDATE ON public.lst_lists
  FOR EACH ROW EXECUTE FUNCTION public.lst_lists_guard_published();

CREATE OR REPLACE FUNCTION public.lst_list_items_guard_draft() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_list_id uuid;
  v_org uuid;
  v_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_list_id := OLD.list_id; v_org := OLD.organization_id;
  ELSE
    v_list_id := NEW.list_id; v_org := NEW.organization_id;
  END IF;
  SELECT status INTO v_status FROM public.lst_lists WHERE id = v_list_id AND organization_id = v_org;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'itens só podem ser alterados em rascunho' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER lst_list_items_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON public.lst_list_items
  FOR EACH ROW EXECUTE FUNCTION public.lst_list_items_guard_draft();

REVOKE ALL ON FUNCTION public.lst_dsp_forbid_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lst_lists_guard_published() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lst_list_items_guard_draft() FROM PUBLIC;

COMMENT ON TABLE public.lst_list_snapshots IS 'LST-08: publicação imutável; duplicar cria nova lista em rascunho.';
COMMENT ON TABLE public.dsp_campaign_events IS 'DSP: fato append-only de execução local. Somente simulated; nunca entrega/leitura/clique/custo.';
