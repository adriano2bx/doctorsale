-- D-02: atribuição automática de checklist às pessoas da etapa e ao responsável do flow.
-- Assignment rows are materialized per flow/item/user so My Tasks and notifications share recipients.
CREATE TABLE public.flow_checklist_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  item_id uuid NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (stage_id, organization_id) REFERENCES public.flow_stages(id, organization_id),
  FOREIGN KEY (item_id, organization_id, stage_id) REFERENCES public.flow_stage_checklist_items(id, organization_id, stage_id),
  FOREIGN KEY (user_id, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (flow_id, item_id, user_id)
);
CREATE INDEX flow_checklist_assignments_inbox
  ON public.flow_checklist_assignments (organization_id, user_id, flow_id, item_id);
ALTER TABLE public.flow_checklist_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.flow_checklist_assignments FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, DELETE ON public.flow_checklist_assignments TO doctorsale_app;

CREATE TABLE public.flow_checklist_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  item_id uuid NOT NULL,
  recipient_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  FOREIGN KEY (flow_id, organization_id) REFERENCES public.flows(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (stage_id, organization_id) REFERENCES public.flow_stages(id, organization_id),
  FOREIGN KEY (item_id, organization_id) REFERENCES public.flow_stage_checklist_items(id, organization_id),
  FOREIGN KEY (recipient_user_id, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (flow_id, item_id, stage_id, recipient_user_id)
);
CREATE INDEX flow_checklist_notifications_inbox
  ON public.flow_checklist_notifications (organization_id, recipient_user_id, created_at DESC) INCLUDE (read_at);
ALTER TABLE public.flow_checklist_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.flow_checklist_notifications FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT ON public.flow_checklist_notifications TO doctorsale_app;
GRANT UPDATE (read_at) ON public.flow_checklist_notifications TO doctorsale_app;

-- Backfill open flows so an upgrade also makes current stage checklists visible in My Tasks.
WITH recipients AS (
  SELECT i.organization_id, f.id AS flow_id, f.stage_id, i.id AS item_id, f.responsible_user_id AS user_id
    FROM public.flows f
    JOIN public.flow_stage_checklist_items i ON i.organization_id = f.organization_id AND i.stage_id = f.stage_id AND i.active
    JOIN public.users u ON u.id = f.responsible_user_id AND u.organization_id = f.organization_id AND u.status = 'ativo'
    JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id AND ap.active
   WHERE f.status = 'open'
  UNION
  SELECT i.organization_id, f.id, f.stage_id, i.id, sa.user_id
    FROM public.flows f
    JOIN public.flow_stage_checklist_items i ON i.organization_id = f.organization_id AND i.stage_id = f.stage_id AND i.active
    JOIN public.flow_stage_assignments sa ON sa.organization_id = f.organization_id AND sa.stage_id = f.stage_id AND sa.user_id IS NOT NULL
    JOIN public.users u ON u.id = sa.user_id AND u.organization_id = f.organization_id AND u.status = 'ativo'
    JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id AND ap.active
   WHERE f.status = 'open'
  UNION
  SELECT i.organization_id, f.id, f.stage_id, i.id, gm.user_id
    FROM public.flows f
    JOIN public.flow_stage_checklist_items i ON i.organization_id = f.organization_id AND i.stage_id = f.stage_id AND i.active
    JOIN public.flow_stage_assignments sa ON sa.organization_id = f.organization_id AND sa.stage_id = f.stage_id AND sa.group_id IS NOT NULL
    JOIN public.access_groups g ON g.id = sa.group_id AND g.organization_id = f.organization_id AND g.active
    JOIN public.group_members gm ON gm.group_id = g.id AND gm.organization_id = f.organization_id
    JOIN public.users u ON u.id = gm.user_id AND u.organization_id = f.organization_id AND u.status = 'ativo'
    JOIN public.access_profiles ap ON ap.id = u.profile_id AND ap.organization_id = u.organization_id AND ap.active
   WHERE f.status = 'open'
), assigned AS (
  INSERT INTO public.flow_checklist_assignments (organization_id, flow_id, stage_id, item_id, user_id)
  SELECT organization_id, flow_id, stage_id, item_id, user_id FROM recipients
  ON CONFLICT (flow_id, item_id, user_id) DO NOTHING
  RETURNING organization_id, flow_id, stage_id, item_id, user_id
)
INSERT INTO public.flow_checklist_notifications (organization_id, flow_id, stage_id, item_id, recipient_user_id)
SELECT organization_id, flow_id, stage_id, item_id, user_id FROM assigned
ON CONFLICT (flow_id, item_id, stage_id, recipient_user_id) DO NOTHING;
