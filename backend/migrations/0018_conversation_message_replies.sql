-- CONV-26 local: vínculo de resposta à mensagem citada na mesma conversa.
ALTER TABLE public.messages ADD COLUMN reply_to_message_id uuid;
ALTER TABLE public.messages ADD CONSTRAINT messages_id_conversation_unique UNIQUE (id, conversation_id);
ALTER TABLE public.messages ADD CONSTRAINT messages_reply_same_conversation_fk
  FOREIGN KEY (reply_to_message_id, conversation_id)
  REFERENCES public.messages (id, conversation_id);
CREATE INDEX messages_reply_to_idx ON public.messages (reply_to_message_id) WHERE reply_to_message_id IS NOT NULL;
COMMENT ON COLUMN public.messages.reply_to_message_id IS
  'CONV-26: quoted message in this same conversation; null means the message is not a reply.';
