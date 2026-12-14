-- REC §11.4 aprova acesso a dashboards por página. O snapshot atual tem Visão rápida,
-- Atendimento e Vendas; páginas não implementadas ainda não recebem chaves.
-- Mantém dashboard.view como gate geral e conserva o acesso dos perfis que já o possuíam.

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
    'dashboard.view', 'conv.close_in_queue', 'conv.personal_quick_replies.manage',
    'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'));

-- Migração sem quebra: perfis já autorizados continuam vendo as três páginas atuais.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT ap.organization_id, ap.profile_id, page.permission
  FROM public.access_profile_permissions ap
 CROSS JOIN (VALUES ('dashboard.quick.view'), ('dashboard.attendance.view'), ('dashboard.sales.view')) AS page(permission)
 WHERE ap.permission = 'dashboard.view'
ON CONFLICT (profile_id, permission) DO NOTHING;

INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT ap.organization_id, ap.id, page.permission
  FROM public.access_profiles ap
 CROSS JOIN (VALUES ('dashboard.quick.view'), ('dashboard.attendance.view'), ('dashboard.sales.view')) AS page(permission)
 WHERE ap.is_master = true
ON CONFLICT (profile_id, permission) DO NOTHING;

CREATE OR REPLACE FUNCTION public.access_grant_dashboard_to_master() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    VALUES
      (NEW.organization_id, NEW.id, 'dashboard.view'),
      (NEW.organization_id, NEW.id, 'dashboard.quick.view'),
      (NEW.organization_id, NEW.id, 'dashboard.attendance.view'),
      (NEW.organization_id, NEW.id, 'dashboard.sales.view')
    ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
