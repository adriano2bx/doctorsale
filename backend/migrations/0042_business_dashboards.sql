-- Migration 0042: Dashboard Business permission and core gate (G0)
--
-- Local decision DSB (2026-12-09): New permission 'dashboard.view' denied by default,
-- granted to Master profile only. Covers access to Atendimento (DSB-01/03/04) and
-- Conversão (DSB-02) blocks. Vendas (DSB-05–08) blocked until Flows accepted (F8).
-- Saúde Dashboards gated (G5 decision pending).

-- 1. Update CHECK constraint on access_profile_permissions to include dashboard.view
-- (preserve existing list from 0040 and add dashboard.view)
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
    'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view',
    'dashboard.view'));

-- 2. Note: permission catalog is managed in application code (permissions.ts), not in database

-- 3. Grant dashboard.view to Master profile only (default: denied)
-- Master profile has is_master=true: each Master in each tenant gets the grant.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT ap.organization_id, ap.id, 'dashboard.view'
FROM public.access_profiles ap
WHERE ap.is_master = true
AND NOT EXISTS (
  SELECT 1 FROM public.access_profile_permissions app2
  WHERE app2.profile_id = ap.id AND app2.permission = 'dashboard.view'
)
ON CONFLICT (profile_id, permission) DO NOTHING;

-- Organizations and default profiles are created after this migration in the local MVP.
-- Keep the default grant limited to Master profiles created in the future as well.
CREATE OR REPLACE FUNCTION public.access_grant_dashboard_to_master() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    VALUES (NEW.organization_id, NEW.id, 'dashboard.view')
    ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER access_profile_dashboard_master_grant
  AFTER INSERT ON public.access_profiles
  FOR EACH ROW EXECUTE FUNCTION public.access_grant_dashboard_to_master();
