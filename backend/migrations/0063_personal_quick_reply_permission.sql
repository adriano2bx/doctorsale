-- CONV-25 · separar a gestão de respostas rápidas pessoais do envio de mensagens.
-- Fonte aprovada: docs/product/proposta-configuracoes-e-permissoes.md §3.5 (✔).
-- A concessão é negada por padrão; somente o Master recebe o controle para poder concedê-lo explicitamente.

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
    'products.discount.manage', 'products.discount.approve', 'products.export', 'products.delete',
    'lst.view', 'lst.manage', 'lst.publish',
    'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
    'dsp.approve_volume', 'dsp.recipients.view',
    'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
    'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view',
    'dashboard.view',
    'conv.close_in_queue',
    'conv.personal_quick_replies.manage'));

INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT ap.organization_id, ap.id, 'conv.personal_quick_replies.manage'
  FROM public.access_profiles ap
 WHERE ap.is_master = true
ON CONFLICT (profile_id, permission) DO NOTHING;

CREATE FUNCTION public.access_master_personal_quick_replies_permission() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
      VALUES (NEW.organization_id, NEW.id, 'conv.personal_quick_replies.manage')
      ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.access_master_personal_quick_replies_permission() FROM PUBLIC;
CREATE TRIGGER access_master_personal_quick_replies_permission
  AFTER INSERT ON public.access_profiles
  FOR EACH ROW EXECUTE FUNCTION public.access_master_personal_quick_replies_permission();
