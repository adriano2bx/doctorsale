-- CONV-27 local: persistent delivery/read outcomes for outbound messages.
ALTER TABLE public.messages
  ADD COLUMN delivery_status text,
  ADD COLUMN sent_at timestamptz,
  ADD COLUMN delivered_at timestamptz,
  ADD COLUMN read_at timestamptz,
  ADD COLUMN failed_at timestamptz;

UPDATE public.messages
SET delivery_status = 'sent', sent_at = created_at
WHERE direction = 'saida';

ALTER TABLE public.messages
  ADD CONSTRAINT messages_delivery_status_check
    CHECK (delivery_status IS NULL OR delivery_status IN ('sent','delivered','read','failed')),
  ADD CONSTRAINT messages_delivery_direction_check
    CHECK (
      (direction = 'entrada' AND delivery_status IS NULL AND sent_at IS NULL AND delivered_at IS NULL AND read_at IS NULL AND failed_at IS NULL)
      OR
      (direction = 'saida' AND delivery_status = 'sent' AND sent_at IS NOT NULL AND delivered_at IS NULL AND read_at IS NULL AND failed_at IS NULL)
      OR
      (direction = 'saida' AND delivery_status = 'delivered' AND sent_at IS NOT NULL AND delivered_at IS NOT NULL AND read_at IS NULL AND failed_at IS NULL)
      OR
      (direction = 'saida' AND delivery_status = 'read' AND sent_at IS NOT NULL AND delivered_at IS NOT NULL AND read_at IS NOT NULL AND failed_at IS NULL)
      OR
      (direction = 'saida' AND delivery_status = 'failed' AND sent_at IS NOT NULL AND failed_at IS NOT NULL AND read_at IS NULL)
    );

CREATE INDEX messages_delivery_status_idx ON public.messages (conversation_id, delivery_status)
  WHERE direction = 'saida';

-- Preserve append-only message content; runtime may update only delivery metadata.
GRANT UPDATE (delivery_status, sent_at, delivered_at, read_at, failed_at)
  ON public.messages TO doctorsale_app;
