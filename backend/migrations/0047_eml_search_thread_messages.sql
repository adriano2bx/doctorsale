-- Migração 0047 · EML-15 / MK-83 "Busca em Meus E-mails" · respostas de thread para a busca textual.
-- Fonte: docs/product/recursos-e-configuracoes.md (EML-15; MK-83 lista assunto, remetente, texto, respostas, tags e contato).
-- Contrato: docs/contracts/LOCAL-EMAIL-QUEUE.md (§2 e §4.1). Append-only: não altera migrações anteriores.
-- Posterior a 0046 (CONV-39).
--
-- Não há envio, recebimento nem provedor nesta migração. Nenhuma rota grava respostas. A tabela só recebe linhas
-- de fixture de teste (papel de migração) até o gate EML-09 (envio e recebimento reais de respostas) ser implementado.
-- Sem EML-09, a busca de respostas não encontra nada em produção: é ausência de dado, não negação de busca.
--
-- Efeitos:
--   1. Tabela email_thread_messages: respostas de um item de e-mail, com organization_id (tenant-scoped).
--   2. Append-only: UPDATE e DELETE bloqueados por gatilho (reutiliza email_forbid_mutation) e revogados ao runtime.
--   3. RLS tenant_isolation, como nas demais tabelas de e-mail.
--   4. Runtime (doctorsale_app): somente SELECT. Sem INSERT, UPDATE, DELETE ou TRUNCATE.

CREATE TABLE public.email_thread_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  -- 'recebida': mensagem do remetente externo (sem autor interno). 'enviada': resposta do usuário da caixa.
  direction text NOT NULL CHECK (direction IN ('recebida', 'enviada')),
  author_user_id uuid,
  body_text text NOT NULL CHECK (char_length(body_text) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  CHECK ((direction = 'enviada') = (author_user_id IS NOT NULL)),
  FOREIGN KEY (item_id, organization_id) REFERENCES public.email_items (id, organization_id),
  FOREIGN KEY (author_user_id, organization_id) REFERENCES public.users (id, organization_id)
);
CREATE INDEX email_thread_messages_item_idx
  ON public.email_thread_messages (organization_id, item_id, created_at, id);

-- Histórico de thread nunca é alterado ou apagado, mesmo com privilégio de tabela.
CREATE TRIGGER email_thread_messages_immutable BEFORE UPDATE OR DELETE ON public.email_thread_messages
  FOR EACH ROW EXECUTE FUNCTION public.email_forbid_mutation();

ALTER TABLE public.email_thread_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.email_thread_messages FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

REVOKE ALL ON public.email_thread_messages FROM PUBLIC;
GRANT SELECT ON public.email_thread_messages TO doctorsale_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.email_thread_messages FROM doctorsale_app;

COMMENT ON TABLE public.email_thread_messages IS
  'Respostas de thread de e-mail (EML-15/MK-83): somente leitura para o runtime; populada só por fixture até EML-09.';
