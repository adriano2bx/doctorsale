-- CONV-10 / CTT-18: changing an account manager is a separate action permission.
-- Existing default Master and Administrator profiles receive it; every other
-- profile stays unchanged. The wrapper also covers future tenant provisioning.
ALTER TABLE public.access_profile_permissions
  DROP CONSTRAINT access_profile_permissions_permission_check,
  ADD CONSTRAINT access_profile_permissions_permission_check CHECK (permission IN (
    'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.close.bulk', 'conv.tag.apply', 'conv.close_in_queue', 'conv.simulate', 'conv.transfer', 'conv.chat',
    'contact.read', 'contact.write', 'contact.manager.edit', 'contact.sensitive.read', 'contact.import', 'contact.export', 'contact.bulk.manage',
    'requisition.read', 'requisition.write', 'queues.view_all', 'channels.view_all', 'access.view', 'access.manage',
    'org.view', 'org.manage', 'channels.manage', 'queues.manage',
    'products.view', 'products.create', 'products.edit', 'products.inactivate', 'products.stock.view', 'products.stock.adjust',
    'products.categories.manage', 'products.files.manage', 'products.cost.view', 'products.payment.manage',
    'products.discount.manage', 'products.discount.approve', 'products.import', 'products.export', 'products.delete',
    'lst.view', 'lst.manage', 'lst.edit', 'lst.publish', 'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end',
    'dsp.report', 'dsp.approve_volume', 'dsp.recipients.view', 'flow.view', 'flow.view_group', 'flow.view_global',
    'flow.create', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage',
    'flow.task.assign', 'flow.value.view', 'dashboard.view', 'conv.personal_quick_replies.manage',
    'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'
  ));

INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT p.organization_id, p.id, 'contact.manager.edit'
  FROM public.access_profiles p
 WHERE p.is_master OR p.canonical_profile_kind = 'administrator'
ON CONFLICT DO NOTHING;

ALTER FUNCTION public.access_create_default_profiles(uuid)
  RENAME TO access_create_default_profiles_0085;
GRANT EXECUTE ON FUNCTION public.access_create_default_profiles_0085(uuid) TO doctorsale_migrator;

CREATE FUNCTION public.access_create_default_profiles(p_org uuid) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.access_create_default_profiles_0085(p_org);
  INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT p.organization_id, p.id, 'contact.manager.edit'
    FROM public.access_profiles p
   WHERE p.organization_id = p_org
     AND (p.is_master OR p.canonical_profile_kind = 'administrator')
  ON CONFLICT DO NOTHING;
END $$;

REVOKE ALL ON FUNCTION public.access_create_default_profiles(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.access_create_default_profiles(uuid) TO doctorsale_migrator;
