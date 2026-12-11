-- CTT-21: estado programado, lembrete persistente interno e conclusão manual.
ALTER TABLE public.contact_activities
  ADD COLUMN state text NOT NULL DEFAULT 'realized'
    CHECK (state IN ('realized','scheduled','completed')),
  ADD COLUMN reminder_offset_minutes smallint
    CHECK (reminder_offset_minutes IS NULL OR reminder_offset_minutes IN (0,15,60,1440)),
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN completed_by_user_id uuid,
  ADD CONSTRAINT contact_activities_state_fields CHECK (
    (state='realized' AND reminder_offset_minutes IS NULL AND completed_at IS NULL AND completed_by_user_id IS NULL)
    OR (state='scheduled' AND reminder_offset_minutes IS NOT NULL AND completed_at IS NULL AND completed_by_user_id IS NULL)
    OR (state='completed' AND completed_at IS NOT NULL AND completed_by_user_id IS NOT NULL)
  ),
  ADD CONSTRAINT contact_activities_completed_by_tenant_fk
    FOREIGN KEY (completed_by_user_id,organization_id) REFERENCES public.users(id,organization_id);

CREATE INDEX contact_activities_scheduled_reminders
  ON public.contact_activities (organization_id,occurred_at,reminder_offset_minutes)
  WHERE state='scheduled';

CREATE TABLE public.contact_activity_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  activity_id uuid NOT NULL,
  recipient_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (activity_id),
  FOREIGN KEY (activity_id,organization_id) REFERENCES public.contact_activities(id,organization_id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_user_id,organization_id) REFERENCES public.users(id,organization_id)
);
CREATE INDEX contact_activity_notifications_inbox
  ON public.contact_activity_notifications (organization_id,recipient_user_id,created_at DESC)
  INCLUDE (read_at);

ALTER TABLE public.contact_activity_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_activity_notifications FOR ALL
  USING (organization_id=public.app_current_org())
  WITH CHECK (organization_id=public.app_current_org());

-- Runtime can mark scheduled activities complete, but cannot rewrite their description, type, date or owner.
GRANT UPDATE (state,completed_at,completed_by_user_id) ON public.contact_activities TO doctorsale_app;
GRANT SELECT,INSERT ON public.contact_activity_notifications TO doctorsale_app;
GRANT UPDATE (read_at) ON public.contact_activity_notifications TO doctorsale_app;
