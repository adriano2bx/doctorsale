-- PRD-08 · Descontinuar, reativar e excluir com segurança · 2026-12-10.
-- Aditiva e append-only: depende da cadeia 0001–0049. Não edita migrações anteriores.
-- Fonte: docs/product/recursos-e-configuracoes.md (PRD-08, C-07 em §9); docs/architecture/DECISIONS-DELEGATED-2026-12-08.md (ciclo de vida).
-- Especificação: artifacts/coordination/production-loop-20261209/specs/prd08-product-lifecycle-20261210.md.
--
-- Efeitos:
--   1. Permissão products.delete (exclusão definitiva), deny-by-default. Concedida somente ao Master existente
--      e a todo perfil Master criado depois, por trigger (mesmo padrão de channels.manage em 0006).
--      Nenhum outro perfil ou usuário recebe a permissão.
--   2. products.ever_used passa a ser mantido pelo banco: triggers de INSERT em product_stock_movements,
--      product_cross_selling (origem e destino) e lst_list_items marcam o item como já usado.
--      Nenhum código de rota escreve essa coluna hoje; sem o trigger ela ficaria sempre false.
--   3. Backfill: itens já referenciados por essas tabelas recebem ever_used = true.
--   4. Não há DELETE em cascata nem remoção de histórico. A exclusão é decidida pela API (transação com lock do item).
--
-- Grants: products já tem SELECT/INSERT/UPDATE/DELETE para doctorsale_app (0032). Nenhuma concessão nova é feita aqui.

-- 1. Expandir CHECK de permissões: lista completa de 0046 mais products.delete.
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
    'products.discount.manage', 'products.discount.approve', 'products.export', 'products.delete',
    'lst.view', 'lst.manage', 'lst.publish',
    'dsp.view', 'dsp.manage', 'dsp.launch', 'dsp.pause', 'dsp.end', 'dsp.report',
    'dsp.approve_volume', 'dsp.recipients.view',
    'flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign',
    'flow.move', 'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view',
    'dashboard.view',
    'conv.close_in_queue'));

-- 2. Concessão inicial: somente Masters existentes.
INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
SELECT ap.organization_id, ap.id, 'products.delete'
  FROM public.access_profiles ap
 WHERE ap.is_master = true
ON CONFLICT (profile_id, permission) DO NOTHING;

-- 3. Master criado depois (inclusive pela função de perfis padrão) recebe products.delete. Nenhum outro perfil.
CREATE OR REPLACE FUNCTION public.access_master_products_delete() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
      VALUES (NEW.organization_id, NEW.id, 'products.delete')
      ON CONFLICT (profile_id, permission) DO NOTHING;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.access_master_products_delete() FROM PUBLIC;
CREATE TRIGGER access_master_products_delete AFTER INSERT ON public.access_profiles
  FOR EACH ROW EXECUTE FUNCTION public.access_master_products_delete();

-- 4. Marcação de uso no banco. Cada argumento do trigger é uma coluna com product_id.
CREATE OR REPLACE FUNCTION public.products_mark_ever_used() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  v_col text;
  v_product uuid;
BEGIN
  FOREACH v_col IN ARRAY TG_ARGV LOOP
    v_product := (to_jsonb(NEW) ->> v_col)::uuid;
    IF v_product IS NOT NULL THEN
      UPDATE public.products SET ever_used = true
       WHERE id = v_product AND organization_id = NEW.organization_id AND ever_used = false;
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.products_mark_ever_used() FROM PUBLIC;

CREATE TRIGGER product_stock_movements_mark_ever_used AFTER INSERT ON public.product_stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.products_mark_ever_used('product_id');
CREATE TRIGGER product_cross_selling_mark_ever_used AFTER INSERT ON public.product_cross_selling
  FOR EACH ROW EXECUTE FUNCTION public.products_mark_ever_used('source_product_id', 'target_product_id');
CREATE TRIGGER lst_list_items_mark_product_ever_used AFTER INSERT ON public.lst_list_items
  FOR EACH ROW EXECUTE FUNCTION public.products_mark_ever_used('product_id');

-- 5. Backfill: itens já referenciados por histórico de estoque, venda cruzada ou lista.
UPDATE public.products p SET ever_used = true
 WHERE p.ever_used = false
   AND (
     EXISTS (SELECT 1 FROM public.product_stock_movements m WHERE m.organization_id = p.organization_id AND m.product_id = p.id)
     OR EXISTS (SELECT 1 FROM public.product_cross_selling cs WHERE cs.organization_id = p.organization_id
                AND (cs.source_product_id = p.id OR cs.target_product_id = p.id))
     OR EXISTS (SELECT 1 FROM public.lst_list_items li WHERE li.organization_id = p.organization_id AND li.product_id = p.id)
   );
