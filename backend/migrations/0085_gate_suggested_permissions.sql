-- BL-01 / PERM-02: preserve legacy grant rows, but do not expose suggested actions as active permissions.
-- lst.manage remains the approved permission to create drafts. Editing and duplication use lst.edit.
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
    'lst.view', 'lst.manage', 'lst.edit', 'lst.publish', 'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end',
    'dsp.report', 'dsp.approve_volume', 'dsp.recipients.view', 'flow.view', 'flow.view_group', 'flow.view_global',
    'flow.create', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage',
    'flow.task.assign', 'flow.value.view', 'dashboard.view', 'conv.personal_quick_replies.manage',
    'dashboard.quick.view', 'dashboard.attendance.view', 'dashboard.sales.view'
  ));
