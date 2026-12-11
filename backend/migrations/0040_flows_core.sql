-- Flows e tarefas · núcleo backend local (FLW) · 2026-12-09.
-- Decisões: docs/architecture/DECISIONS-DELEGATED-2026-12-08.md, aditivo "Flows e tarefas · 2026-12-09".
-- Contrato: docs/contracts/LOCAL-FLOWS.md.
--
-- Aditiva: não edita 0036–0039. Permissões flow.* ficam negadas por padrão; só o perfil Master as recebe
-- (organizações existentes por backfill, novas pela função de perfis padrão).
--
-- Integridade por tenant: toda FK de negócio é composta com organization_id; estágio pertence ao modelo do flow,
-- e o tipo do modelo (oportunidade/processo) é reforçado por chave composta. RLS por app.org_id em todas as tabelas novas.
-- Timeline append-only (sem UPDATE/DELETE/TRUNCATE). Nenhuma tabela guarda convênio, documento ou cópia de contato.

-- 1. Permissões flow.* no CHECK da tabela de permissões de perfil (lista vigente de 0038 acrescida das novas).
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
    'dsp.approve_volume', 'dsp.recipients.view',
    'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
    'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view'));

-- Backfill: somente o perfil Master recebe as permissões flow.* nas organizações existentes.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT ap.organization_id, ap.id, perm
  FROM public.access_profiles ap
  CROSS JOIN unnest(ARRAY[
    'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
    'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view']::text[]) AS perm
  WHERE ap.is_master = true
  ON CONFLICT (profile_id, permission) DO NOTHING;

-- Perfis padrão de novas organizações: cópia da função de 0038; só o Master ganha flow.*.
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

  -- Master (0040): permissões de Flows.
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    SELECT p_org, v_master, perm FROM unnest(ARRAY[
      'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
      'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view']::text[]) AS perm;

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

-- 2. Chave composta com tipo para que tags de Flow sejam referenciadas somente como tag_type = 'flow'.
ALTER TABLE public.tags ADD CONSTRAINT tags_id_org_type_key UNIQUE (id, organization_id, tag_type);

-- 3. Configuração de modelos de Flow (funil de oportunidade ou modelo de processo).
-- Nasce inativa (rascunho). Ativação exige estados obrigatórios e percentuais válidos (validação no serviço).
-- Sem exclusão pelo runtime: a definição em uso é inativada.
CREATE TABLE public.flow_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('opportunity', 'process')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80 AND name = btrim(name)),
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, kind, name),
  UNIQUE (id, organization_id),
  UNIQUE (id, organization_id, kind)
);

-- 4. Etapas: ordem, percentual inteiro 0-100 e papel. Papel fixa o tipo de estado (aberto ou terminal).
-- Percentual não decrescente entre etapas ativas é validado no serviço (ativação e cada alteração).
CREATE TABLE public.flow_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  definition_id uuid NOT NULL,
  definition_kind text NOT NULL CHECK (definition_kind IN ('opportunity', 'process')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80 AND name = btrim(name)),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 1000),
  percent integer NOT NULL CHECK (percent BETWEEN 0 AND 100),
  role text NOT NULL CHECK (role IN ('open', 'won', 'lost', 'finished', 'cancelled')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((definition_kind = 'opportunity' AND role IN ('open', 'won', 'lost', 'cancelled'))
      OR (definition_kind = 'process' AND role IN ('open', 'finished', 'lost', 'cancelled'))),
  FOREIGN KEY (definition_id, organization_id, definition_kind)
    REFERENCES public.flow_definitions (id, organization_id, kind),
  UNIQUE (organization_id, definition_id, name),
  UNIQUE (organization_id, definition_id, position) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (id, organization_id),
  UNIQUE (id, definition_id, organization_id)
);
-- Um único estado terminal ativo de cada papel por modelo (Ganho, Perdido, Cancelado, Finalizado).
CREATE UNIQUE INDEX flow_stages_one_active_terminal ON public.flow_stages (organization_id, definition_id, role)
  WHERE role <> 'open' AND active;

-- 5. Checklist padrão da etapa: itens sem responsável e sem prazo individual (D-02 / C-05).
CREATE TABLE public.flow_stage_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  stage_id uuid NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 1000),
  label text NOT NULL CHECK (char_length(label) BETWEEN 3 AND 120 AND label = btrim(label)),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (stage_id, organization_id) REFERENCES public.flow_stages (id, organization_id),
  UNIQUE (organization_id, stage_id, position) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (id, organization_id),
  UNIQUE (id, organization_id, stage_id)
);

-- 6. Atribuição da etapa a usuários ou grupos (D-02). Exatamente um dos dois.
CREATE TABLE public.flow_stage_assignments (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  stage_id uuid NOT NULL,
  user_id uuid,
  group_id uuid,
  CHECK ((user_id IS NULL) <> (group_id IS NULL)),
  FOREIGN KEY (stage_id, organization_id) REFERENCES public.flow_stages (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (group_id, organization_id) REFERENCES public.access_groups (id, organization_id)
);
CREATE UNIQUE INDEX flow_stage_assignments_user_uq ON public.flow_stage_assignments (organization_id, stage_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX flow_stage_assignments_group_uq ON public.flow_stage_assignments (organization_id, stage_id, group_id)
  WHERE group_id IS NOT NULL;

-- 7. Motivos de perda (loss) e de cancelamento (cancel), usados por oportunidades e processos (FLW-04/06, FLW-19).
CREATE TABLE public.flow_close_reasons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('loss', 'cancel')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80 AND name = btrim(name)),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, kind, name),
  UNIQUE (id, organization_id),
  UNIQUE (id, organization_id, kind)
);

-- 8. Flows (oportunidade com valor ou processo sem valor).
-- Estado terminal é imutável no banco (trigger abaixo). Não há exclusão pelo runtime.
CREATE TABLE public.flows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('opportunity', 'process')),
  definition_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120 AND title = btrim(title)),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'won', 'lost', 'finished', 'finished_pending', 'cancelled')),
  responsible_user_id uuid NOT NULL,
  created_by_user_id uuid NOT NULL,
  contact_id uuid,
  company_id uuid,
  value_cents bigint CHECK (value_cents IS NULL OR value_cents BETWEEN 0 AND 100000000000),
  expected_close_on date,
  observations text CHECK (observations IS NULL OR char_length(observations) BETWEEN 1 AND 1000),
  close_reason_kind text CHECK (close_reason_kind IN ('loss', 'cancel')),
  close_reason_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'opportunity' OR value_cents IS NULL),
  CHECK (kind <> 'opportunity' OR status IN ('open', 'won', 'lost', 'cancelled')),
  CHECK (kind <> 'process' OR status IN ('open', 'finished', 'finished_pending', 'lost', 'cancelled')),
  CHECK ((status = 'open') = (closed_at IS NULL)),
  CHECK (status <> 'lost' OR close_reason_kind = 'loss'),
  CHECK (status <> 'cancelled' OR close_reason_kind = 'cancel'),
  CHECK ((close_reason_id IS NULL) = (close_reason_kind IS NULL)),
  CHECK (status NOT IN ('lost', 'cancelled') OR close_reason_id IS NOT NULL),
  FOREIGN KEY (definition_id, organization_id, kind) REFERENCES public.flow_definitions (id, organization_id, kind),
  FOREIGN KEY (stage_id, definition_id, organization_id) REFERENCES public.flow_stages (id, definition_id, organization_id),
  FOREIGN KEY (responsible_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts (id, organization_id),
  FOREIGN KEY (company_id, organization_id) REFERENCES public.companies (id, organization_id),
  FOREIGN KEY (close_reason_id, organization_id, close_reason_kind)
    REFERENCES public.flow_close_reasons (id, organization_id, kind),
  UNIQUE (id, organization_id),
  UNIQUE (id, organization_id, kind)
);
CREATE INDEX flows_board_idx ON public.flows (organization_id, definition_id, stage_id, status);
CREATE INDEX flows_responsible_idx ON public.flows (organization_id, responsible_user_id, status);
CREATE INDEX flows_list_idx ON public.flows (organization_id, updated_at DESC, id DESC);

-- 9. Atribuições do flow a usuários e grupos. O responsável principal fica em flows.responsible_user_id.
CREATE TABLE public.flow_assignments (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL,
  user_id uuid,
  group_id uuid,
  CHECK ((user_id IS NULL) <> (group_id IS NULL)),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (group_id, organization_id) REFERENCES public.access_groups (id, organization_id)
);
CREATE UNIQUE INDEX flow_assignments_user_uq ON public.flow_assignments (organization_id, flow_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX flow_assignments_group_uq ON public.flow_assignments (organization_id, flow_id, group_id)
  WHERE group_id IS NOT NULL;
CREATE INDEX flow_assignments_user_lookup_idx ON public.flow_assignments (organization_id, user_id, flow_id)
  WHERE user_id IS NOT NULL;

-- 10. Tags do Flow (FLW-26): somente tags do tipo 'flow' do catálogo da mesma organização.
CREATE TABLE public.flow_tags (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  tag_type text NOT NULL DEFAULT 'flow' CHECK (tag_type = 'flow'),
  PRIMARY KEY (flow_id, tag_id),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id, organization_id, tag_type) REFERENCES public.tags (id, organization_id, tag_type)
);
CREATE INDEX flow_tags_tag_idx ON public.flow_tags (organization_id, tag_id, flow_id);

-- 11. Estado do checklist por flow. Uma linha por item; reabrir limpa observação e autor (a linha do tempo guarda o evento).
CREATE TABLE public.flow_checklist_states (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  item_id uuid NOT NULL,
  done boolean NOT NULL DEFAULT false,
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
  done_at timestamptz,
  done_by_user_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (flow_id, item_id),
  CHECK (done = (done_at IS NOT NULL)),
  CHECK (done = (done_by_user_id IS NOT NULL)),
  CHECK (done OR note IS NULL),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (stage_id, organization_id) REFERENCES public.flow_stages (id, organization_id),
  FOREIGN KEY (item_id, organization_id, stage_id) REFERENCES public.flow_stage_checklist_items (id, organization_id, stage_id),
  FOREIGN KEY (done_by_user_id, organization_id) REFERENCES public.users (id, organization_id)
);
CREATE INDEX flow_checklist_states_stage_idx ON public.flow_checklist_states (organization_id, flow_id, stage_id);

-- 12. Tarefas internas (FLW-15 a 17). Sem flow: tarefa pessoal. Com flow: herda o contato do flow (não há contato na tarefa).
CREATE TABLE public.flow_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by_user_id uuid NOT NULL,
  assignee_user_id uuid NOT NULL,
  flow_id uuid,
  activity_type text NOT NULL CHECK (activity_type IN (
    'WhatsApp', 'Telegram', 'Direct', 'Facebook', 'Ligação', 'E-mail', 'Conference call',
    'Video conference', 'Reunião presencial', 'Evento', 'Envio de proposta')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120 AND title = btrim(title)),
  details text CHECK (details IS NULL OR char_length(details) BETWEEN 1 AND 1000),
  due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  completed_at timestamptz,
  completed_by_user_id uuid,
  completion_note text CHECK (completion_note IS NULL OR char_length(completion_note) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'done') = (completed_at IS NOT NULL)),
  CHECK ((status = 'done') = (completed_by_user_id IS NOT NULL)),
  CHECK (status = 'done' OR completion_note IS NULL),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (assignee_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (completed_by_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id),
  UNIQUE (id, organization_id)
);
CREATE INDEX flow_tasks_assignee_idx ON public.flow_tasks (organization_id, assignee_user_id, status, due_at);
CREATE INDEX flow_tasks_creator_idx ON public.flow_tasks (organization_id, created_by_user_id, status, due_at);
CREATE INDEX flow_tasks_flow_idx ON public.flow_tasks (organization_id, flow_id) WHERE flow_id IS NOT NULL;

-- 13. Linha do tempo do flow: append-only. Guarda identificadores, nomes de campos e estados; nunca corpo de texto.
CREATE TABLE public.flow_timeline_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'created', 'edited', 'assigned', 'stage_changed', 'checklist_completed', 'checklist_reopened',
    'checklist_bypassed', 'closed', 'tag_changed', 'task_created', 'task_completed', 'task_reopened')),
  origin text NOT NULL DEFAULT 'manual' CHECK (origin = 'manual'),
  from_stage_id uuid,
  to_stage_id uuid,
  checklist_item_id uuid,
  close_reason_id uuid,
  task_id uuid,
  status text CHECK (status IN ('open', 'won', 'lost', 'finished', 'finished_pending', 'cancelled')),
  changed_fields text[] CHECK (changed_fields IS NULL OR (cardinality(changed_fields) > 0 AND changed_fields <@ ARRAY[
    'title', 'contact', 'company', 'value', 'expectedCloseOn', 'observations', 'responsible', 'tags'
  ]::text[])),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows (id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id) REFERENCES public.users (id, organization_id),
  FOREIGN KEY (from_stage_id, organization_id) REFERENCES public.flow_stages (id, organization_id),
  FOREIGN KEY (to_stage_id, organization_id) REFERENCES public.flow_stages (id, organization_id),
  FOREIGN KEY (checklist_item_id, organization_id) REFERENCES public.flow_stage_checklist_items (id, organization_id),
  FOREIGN KEY (close_reason_id, organization_id) REFERENCES public.flow_close_reasons (id, organization_id),
  FOREIGN KEY (task_id, organization_id) REFERENCES public.flow_tasks (id, organization_id),
  UNIQUE (id, organization_id)
);
CREATE INDEX flow_timeline_latest_idx ON public.flow_timeline_events (organization_id, flow_id, created_at DESC, id DESC);

-- 14. Gatilhos.
-- 14a. Papel do estágio precisa corresponder ao estado do flow (aberto -> open; Ganho -> won; etc.).
CREATE OR REPLACE FUNCTION public.flows_check_stage_consistency() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_role text;
BEGIN
  SELECT s.role INTO v_role FROM public.flow_stages s
  WHERE s.id = NEW.stage_id AND s.organization_id = NEW.organization_id;
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'etapa inexistente para o flow' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'open' AND v_role <> 'open' THEN
    RAISE EXCEPTION 'flow aberto em etapa terminal' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IN ('won', 'lost', 'cancelled') AND v_role <> NEW.status THEN
    RAISE EXCEPTION 'estado terminal não corresponde à etapa' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IN ('finished', 'finished_pending') AND v_role <> 'finished' THEN
    RAISE EXCEPTION 'estado finalizado não corresponde à etapa' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER flows_stage_consistency BEFORE INSERT OR UPDATE ON public.flows
  FOR EACH ROW EXECUTE FUNCTION public.flows_check_stage_consistency();

-- 14b. Flow encerrado é imutável em estágio, estado e motivo (sem reabertura nesta fatia).
CREATE OR REPLACE FUNCTION public.flows_lock_closed() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.status <> 'open' AND (
       NEW.status IS DISTINCT FROM OLD.status
    OR NEW.stage_id IS DISTINCT FROM OLD.stage_id
    OR NEW.close_reason_id IS DISTINCT FROM OLD.close_reason_id) THEN
    RAISE EXCEPTION 'flow encerrado não pode mudar de estado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER flows_lock_closed BEFORE UPDATE ON public.flows
  FOR EACH ROW EXECUTE FUNCTION public.flows_lock_closed();

-- 14c. Timeline append-only, mesmo para o papel de runtime.
CREATE OR REPLACE FUNCTION public.flow_forbid_mutation() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'registro de Flows é imutável (%)', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER flow_timeline_events_immutable BEFORE UPDATE OR DELETE ON public.flow_timeline_events
  FOR EACH ROW EXECUTE FUNCTION public.flow_forbid_mutation();

-- 15. RLS por tenant em todas as tabelas novas.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'flow_definitions', 'flow_stages', 'flow_stage_checklist_items', 'flow_stage_assignments',
    'flow_close_reasons', 'flows', 'flow_assignments', 'flow_tags', 'flow_checklist_states',
    'flow_tasks', 'flow_timeline_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I FOR ALL
         USING (organization_id = public.app_current_org())
         WITH CHECK (organization_id = public.app_current_org())', t);
  END LOOP;
END $$;

-- 16. Grants de menor privilégio para o runtime (doctorsale_app).
-- Configuração e flows: sem DELETE (inativação em vez de exclusão). Timeline: somente leitura e inserção.
GRANT SELECT, INSERT, UPDATE ON public.flow_definitions, public.flow_stages, public.flow_stage_checklist_items,
  public.flow_close_reasons, public.flows, public.flow_checklist_states, public.flow_tasks TO doctorsale_app;
GRANT SELECT, INSERT ON public.flow_timeline_events TO doctorsale_app;
GRANT SELECT, INSERT, DELETE ON public.flow_stage_assignments, public.flow_assignments, public.flow_tags TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.flow_timeline_events FROM doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.flow_definitions, public.flow_stages, public.flow_stage_checklist_items,
  public.flow_close_reasons, public.flows, public.flow_checklist_states, public.flow_tasks FROM doctorsale_app;
REVOKE TRUNCATE ON public.flow_stage_assignments, public.flow_assignments, public.flow_tags FROM doctorsale_app;

REVOKE ALL ON FUNCTION public.flows_check_stage_consistency() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.flows_lock_closed() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.flow_forbid_mutation() FROM PUBLIC;

COMMENT ON TABLE public.flow_timeline_events IS
  'Flows (FLW-11): linha do tempo append-only com identificadores, nomes de campos e estados. Sem corpo de texto.';
COMMENT ON TABLE public.flows IS
  'Flows (FLW-01 a FLW-14): oportunidade com valor ou processo. Referencia contato e empresa por FK tenant; não copia dados.';
