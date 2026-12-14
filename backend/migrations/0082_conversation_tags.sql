-- CONV-36 / D-38: tags manuais para protocolos ativos, com permissão própria.
ALTER TABLE public.access_profile_permissions
  DROP CONSTRAINT access_profile_permissions_permission_check,
  ADD CONSTRAINT access_profile_permissions_permission_check CHECK (permission IN (
    'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.close.bulk', 'conv.tag.apply', 'conv.close_in_queue', 'conv.simulate', 'conv.transfer', 'conv.chat',
    'contact.read', 'contact.write', 'contact.sensitive.read', 'contact.import', 'contact.export', 'contact.bulk.manage',
    'requisition.read', 'requisition.write', 'queues.view_all', 'channels.view_all', 'access.view', 'access.manage',
    'org.view', 'org.manage', 'channels.manage', 'queues.manage',
    'products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust',
    'products.categories.manage', 'products.files.manage', 'products.cost.view', 'products.payment.manage',
    'products.discount.manage', 'products.discount.approve', 'products.import', 'products.export', 'products.delete',
    'lst.view', 'lst.manage', 'lst.publish', 'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end',
    'dsp.report', 'dsp.approve_volume', 'dsp.recipients.view', 'flow.view', 'flow.view_group', 'flow.view_global',
    'flow.create', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage',
    'flow.task.assign', 'flow.value.view', 'dashboard.view', 'conv.personal_quick_replies.manage',
    'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'
  ));

CREATE TABLE public.conversation_tags (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  tag_id uuid NOT NULL REFERENCES public.tags(id),
  applied_by_user_id uuid NOT NULL REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, tag_id),
  FOREIGN KEY (conversation_id, organization_id)
    REFERENCES public.conversations(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (applied_by_user_id, organization_id)
    REFERENCES public.users(id, organization_id)
);

CREATE INDEX conversation_tags_by_tenant_tag ON public.conversation_tags(organization_id, tag_id, conversation_id);
ALTER TABLE public.conversation_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.conversation_tags FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, DELETE ON public.conversation_tags TO doctorsale_app;

ALTER TABLE public.conversation_events DROP CONSTRAINT conversation_events_kind_check;
ALTER TABLE public.conversation_events ADD CONSTRAINT conversation_events_kind_check
  CHECK (kind IN ('aberta', 'aceita', 'distribuida', 'mensagem_entrada', 'mensagem_saida', 'requisicao_salva', 'encerrada', 'transferida', 'iniciada_flow', 'logout_returned_to_queue', 'pendente', 'retomada', 'tags_atualizadas'));

CREATE FUNCTION public.conversation_tags_validate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE v_status text;
BEGIN
  SELECT status INTO v_status FROM public.conversations
   WHERE id = NEW.conversation_id AND organization_id = NEW.organization_id FOR SHARE;
  IF v_status IS NULL OR v_status NOT IN ('fila', 'em_atendimento', 'pendente') THEN
    RAISE EXCEPTION 'conversation_tags_active_required'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'conversation_tags_active_required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tags t
     WHERE t.id = NEW.tag_id AND t.organization_id = NEW.organization_id
       AND t.tag_type = 'conversation' AND t.active
  ) THEN
    RAISE EXCEPTION 'conversation_tags_valid_tag_required'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'conversation_tags_valid_tag_required';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.conversation_tags_validate() FROM PUBLIC;
CREATE TRIGGER conversation_tags_validate
  BEFORE INSERT OR UPDATE ON public.conversation_tags
  FOR EACH ROW EXECUTE FUNCTION public.conversation_tags_validate();

CREATE FUNCTION public.access_master_conversation_tag_apply() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions(organization_id, profile_id, permission)
    VALUES (NEW.organization_id, NEW.id, 'conv.tag.apply')
    ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.access_master_conversation_tag_apply() FROM PUBLIC;
CREATE TRIGGER access_master_conversation_tag_apply AFTER INSERT ON public.access_profiles
FOR EACH ROW EXECUTE FUNCTION public.access_master_conversation_tag_apply();

INSERT INTO public.access_profile_permissions(organization_id, profile_id, permission)
SELECT organization_id, id, 'conv.tag.apply' FROM public.access_profiles WHERE is_master = true
ON CONFLICT (profile_id, permission) DO NOTHING;
