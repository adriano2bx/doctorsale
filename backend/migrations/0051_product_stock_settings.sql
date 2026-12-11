-- PRD-07 · Configuração organizacional de estoque e vagas · 2026-12-10.
-- Aditiva e append-only: depende da cadeia 0001–0050. Não edita migrações anteriores.
-- Fonte: REC §8.7 (PRD-07), mockup v2.6.1 (PS.useEst, CFS.pr.lim=10), emenda local 2026-12-09 em docs/architecture/DECISIONS-DELEGATED-2026-12-08.md.
-- Especificação: artifacts/coordination/production-loop-20261209/specs/prd07-configurable-stock-20261210.md.
--
-- Efeitos:
--   1. Tabela product_stock_settings: uma linha por organização com use_product_stock, use_service_capacity
--      (independentes, default true) e default_low_threshold (default 10). Ausência de linha = defaults.
--   2. products.stock_initialized: false quando o item foi cadastrado com a posição desligada e ainda não tem
--      saldo (produto) ou capacidade (serviço) informados. Itens existentes ficam true (0032 exigia valor).
--   3. CHECK products_type_stock_capacity revisado: aceita saldo nulo somente quando não inicializado, e
--      permite stock_low_threshold em serviço (limite de alerta por item, mockup e REC §8.7).
--   4. Nenhuma linha de estoque, capacidade ou limite é alterada. Nenhuma permissão nova.

-- 1. Configuração por organização (tenant-scoped, RLS como as demais tabelas de Produtos).
CREATE TABLE public.product_stock_settings (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  use_product_stock boolean NOT NULL DEFAULT true,
  use_service_capacity boolean NOT NULL DEFAULT true,
  default_low_threshold integer NOT NULL DEFAULT 10 CHECK (default_low_threshold >= 0 AND default_low_threshold <= 100000),
  updated_by_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.product_stock_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.product_stock_settings FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.product_stock_settings TO doctorsale_app;

-- Linhas explícitas com os defaults para as organizações existentes; novas organizações usam os defaults na leitura.
INSERT INTO public.product_stock_settings (organization_id)
SELECT id FROM public.organizations
ON CONFLICT (organization_id) DO NOTHING;

-- 2. Saldo/capacidade inicializados. Existentes são inicializados pelo DEFAULT true.
ALTER TABLE public.products ADD COLUMN stock_initialized boolean NOT NULL DEFAULT true;

-- 3. Revisão do CHECK de saldo/capacidade.
ALTER TABLE public.products DROP CONSTRAINT products_type_stock_capacity;
ALTER TABLE public.products ADD CONSTRAINT products_type_stock_capacity CHECK (
  (type = 'product' AND capacity_units IS NULL AND (
    (stock_initialized AND stock_units IS NOT NULL AND stock_units >= 0)
    OR (NOT stock_initialized AND stock_units IS NULL)))
  OR
  (type = 'service' AND stock_units IS NULL AND (
    (stock_initialized AND (capacity_units IS NULL OR capacity_units >= 0))
    OR (NOT stock_initialized AND capacity_units IS NULL)))
);
