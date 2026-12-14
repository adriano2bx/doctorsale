-- CONV-12: lembrete interno opcional para uma pendência. Não envia mensagens externas.
-- O alerta pertence ao agente que criou a pendência e é gerado quando o prazo chega.
ALTER TABLE public.conversation_pendencies
  ADD COLUMN remind_at timestamptz,
  ADD COLUMN reminder_read_at timestamptz;

ALTER TABLE public.conversation_pendencies
  ADD CONSTRAINT conversation_pendencies_reminder_state_check
  CHECK (reminder_read_at IS NULL OR remind_at IS NOT NULL);

CREATE INDEX conversation_pendencies_due_reminders
  ON public.conversation_pendencies (created_by_user_id, remind_at)
  WHERE resolved_at IS NULL AND remind_at IS NOT NULL;

GRANT UPDATE (reminder_read_at) ON public.conversation_pendencies TO doctorsale_app;
