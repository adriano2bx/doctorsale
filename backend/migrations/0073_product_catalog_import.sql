-- REC §11.4 / D-34: importação inicial de catálogo, somente criação.
ALTER TABLE public.access_profile_permissions
  DROP CONSTRAINT access_profile_permissions_permission_check,
  ADD CONSTRAINT access_profile_permissions_permission_check
  CHECK (permission IN (
    'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer', 'conv.chat',
    'contact.read', 'contact.write', 'contact.sensitive.read',
    'requisition.read', 'requisition.write',
    'queues.view_all', 'channels.view_all',
    'access.view', 'access.manage',
    'org.view', 'org.manage', 'channels.manage', 'queues.manage',
    'products.view', 'products.create', 'products.edit', 'products.inactivate',
    'products.stock.view', 'products.stock.adjust', 'products.categories.manage',
    'products.files.manage', 'products.cost.view', 'products.payment.manage',
    'products.discount.manage', 'products.discount.approve', 'products.import', 'products.export', 'products.delete',
    'lst.view', 'lst.manage', 'lst.publish',
    'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
    'dsp.approve_volume', 'dsp.recipients.view',
    'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
    'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view',
    'dashboard.view', 'conv.close_in_queue', 'conv.personal_quick_replies.manage',
    'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'
  ));

-- Existing Masters retain their authority; no non-Master profile receives the new grant.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT organization_id, id, 'products.import'
  FROM public.access_profiles
 WHERE is_master = true
ON CONFLICT (profile_id, permission) DO NOTHING;

CREATE OR REPLACE FUNCTION public.access_master_products_import() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
      VALUES (NEW.organization_id, NEW.id, 'products.import')
      ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.access_master_products_import() FROM PUBLIC;
CREATE TRIGGER access_master_products_import AFTER INSERT ON public.access_profiles
  FOR EACH ROW EXECUTE FUNCTION public.access_master_products_import();
