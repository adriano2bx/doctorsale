-- Migração 0046 · CONV-39 "Encerrar conversa na fila de entrada" (local, sem efeitos externos).
-- Fonte: docs/product/recursos-e-configuracoes.md (CONV-39, §11.4); docs/product/proposta-configuracoes-e-permissoes.md (§3.5, ✔).
-- Especificação: artifacts/coordination/production-loop-20261209/specs/conv39-close-conversation-from-entry-queue-20261210.md.
-- Append-only: não altera migrações anteriores. Posterior a 0045 (FLW-18) e à entrega EML-15, nesta ordem.
--
-- Efeitos:
--   1. Permissão conv.close_in_queue no CHECK da tabela de permissões de perfil (lista vigente de 0042 + nova chave).
--   2. Concessão inicial somente ao perfil Master de cada organização existente, e a Masters criados depois (trigger).
--      Nenhum outro perfil, usuário ou concessão existente é alterado; negação por padrão.
--   3. Conversa encerrada sem responsável: a restrição de estado passa a aceitar status='encerrada' com assigned_user_id NULL
--      (encerramento direto da fila de entrada). 'em_atendimento' continua exigindo responsável e aceite.
--      O índice de conversa aberta (conversations_one_open_per_contact) não muda.

-- 1. Permissão conv.close_in_queue (negada por padrão).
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
    'dashboard.view',
    'conv.close_in_queue'));

-- 2. Concessão inicial: somente Masters existentes.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT ap.organization_id, ap.id, 'conv.close_in_queue'
FROM public.access_profiles ap
WHERE ap.is_master = true
ON CONFLICT (profile_id, permission) DO NOTHING;

-- Masters criados depois desta migração recebem a mesma concessão (padrão de 0042).
CREATE OR REPLACE FUNCTION public.access_grant_close_in_queue_to_master() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
    VALUES (NEW.organization_id, NEW.id, 'conv.close_in_queue')
    ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.access_grant_close_in_queue_to_master() FROM PUBLIC;

CREATE TRIGGER access_profile_close_in_queue_master_grant
  AFTER INSERT ON public.access_profiles
  FOR EACH ROW EXECUTE FUNCTION public.access_grant_close_in_queue_to_master();

-- 3. Estado da conversa. Remove as restrições que amarravam fila↔responsável e aceite (nomes não fixados em 0001):
--    localiza por conteúdo, sem tocar nas restrições de status↔closed_at nem nas demais.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'public.conversations'::regclass AND contype = 'c'
             AND (pg_get_constraintdef(oid) ILIKE '%assigned_user_id%' OR pg_get_constraintdef(oid) ILIKE '%accepted_at%')
  LOOP
    EXECUTE format('ALTER TABLE public.conversations DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

-- Nova regra (inclui todos os estados válidos anteriores; encerrada sem responsável é o caso novo):
--   fila: sem responsável;
--   em_atendimento: responsável e aceite, ainda não encerrada;
--   encerrada: com data de encerramento e, se houver responsável, com aceite; sem responsável é permitido
--   (encerrada direto da fila de entrada, que nunca foi atribuída a quem encerrou).
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_state_close_in_queue CHECK (
    (status = 'fila' AND assigned_user_id IS NULL)
    OR (status = 'em_atendimento' AND assigned_user_id IS NOT NULL AND accepted_at IS NOT NULL AND closed_at IS NULL)
    OR (status = 'encerrada' AND closed_at IS NOT NULL
        AND ((assigned_user_id IS NOT NULL AND accepted_at IS NOT NULL) OR assigned_user_id IS NULL))
  );
