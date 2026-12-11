-- PRD: Produtos e Serviços (PRD-01 a PRD-12)
-- Categorias, famílias, itens (produtos/serviços), estoque, capacidade, pagamento, descontos, cross-selling e arquivos.
-- Escopo local: dados sintéticos, volume privado, sem integração real, determinístico.
-- Integridade cross-tenant: toda FK entre tabelas de tenant é composta por (organization_id, id).

CREATE TABLE public.product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  slug text NOT NULL CHECK (char_length(slug) BETWEEN 2 AND 100),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  active boolean NOT NULL DEFAULT true,
  ever_used boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug),
  UNIQUE (organization_id, id)
);
CREATE INDEX product_categories_org_idx ON public.product_categories (organization_id, active, sort_order);
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.product_categories FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_categories TO doctorsale_app;

CREATE TABLE public.product_families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  slug text NOT NULL CHECK (char_length(slug) BETWEEN 2 AND 100),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  active boolean NOT NULL DEFAULT true,
  ever_used boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, category_id) REFERENCES public.product_categories (organization_id, id) ON DELETE RESTRICT,
  UNIQUE (category_id, slug),
  UNIQUE (organization_id, id)
);
CREATE INDEX product_families_category_idx ON public.product_families (category_id, active, sort_order);
ALTER TABLE public.product_families ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.product_families FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_families TO doctorsale_app;

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  category_id uuid NOT NULL,
  family_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('product', 'service')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 200),
  sku text CHECK (sku IS NULL OR (char_length(sku) BETWEEN 1 AND 50 AND sku ~ '^[A-Z0-9_.-]+$')),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  default_value_cents integer NOT NULL CHECK (default_value_cents >= 0),
  stock_units integer,
  stock_low_threshold integer CHECK (stock_low_threshold IS NULL OR stock_low_threshold >= 0),
  capacity_units integer,
  active boolean NOT NULL DEFAULT true,
  ever_used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, category_id) REFERENCES public.product_categories (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, family_id) REFERENCES public.product_families (organization_id, id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id),
  CONSTRAINT products_type_stock_capacity CHECK (
    (type = 'product' AND stock_units IS NOT NULL AND stock_units >= 0 AND capacity_units IS NULL)
    OR
    (type = 'service' AND stock_units IS NULL AND stock_low_threshold IS NULL AND (capacity_units IS NULL OR capacity_units >= 0))
  )
);
CREATE UNIQUE INDEX products_sku_org_idx ON public.products (organization_id, sku) WHERE sku IS NOT NULL;
CREATE INDEX products_org_active_idx ON public.products (organization_id, active);
CREATE INDEX products_category_idx ON public.products (organization_id, category_id, active);
CREATE INDEX products_family_idx ON public.products (organization_id, family_id, active);
CREATE INDEX products_name_idx ON public.products (organization_id, name);
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.products FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO doctorsale_app;

CREATE TABLE public.product_stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  quantity_change integer NOT NULL CHECK (quantity_change <> 0),
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
  actor_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, product_id) REFERENCES public.products (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX stock_movements_product_idx ON public.product_stock_movements (organization_id, product_id, created_at);
ALTER TABLE public.product_stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.product_stock_movements FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT ON public.product_stock_movements TO doctorsale_app;

CREATE TABLE public.product_cross_selling (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source_product_id uuid NOT NULL,
  target_product_id uuid NOT NULL,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, source_product_id) REFERENCES public.products (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, target_product_id) REFERENCES public.products (organization_id, id) ON DELETE RESTRICT,
  UNIQUE (organization_id, source_product_id, target_product_id),
  CONSTRAINT cross_selling_no_self_ref CHECK (source_product_id <> target_product_id)
);
CREATE INDEX cross_selling_source_idx ON public.product_cross_selling (organization_id, source_product_id);
CREATE INDEX cross_selling_target_idx ON public.product_cross_selling (organization_id, target_product_id);
ALTER TABLE public.product_cross_selling ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.product_cross_selling FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_cross_selling TO doctorsale_app;

CREATE TABLE public.payment_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  category_id uuid,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  method text NOT NULL CHECK (method IN ('credit_card', 'debit', 'pix', 'boleto', 'bank_transfer', 'cash')),
  min_value_cents integer NOT NULL CHECK (min_value_cents >= 0),
  max_value_cents integer NOT NULL,
  parcels_min integer NOT NULL CHECK (parcels_min >= 1),
  parcels_max integer NOT NULL,
  parcel_min_value_cents integer NOT NULL CHECK (parcel_min_value_cents >= 100),
  rate_percent numeric(5, 2) NOT NULL CHECK (rate_percent >= 0 AND rate_percent <= 100),
  monthly_interest_percent numeric(5, 2) NOT NULL CHECK (monthly_interest_percent >= 0 AND monthly_interest_percent <= 100),
  is_default boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, category_id) REFERENCES public.product_categories (organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT payment_rules_value_range CHECK (max_value_cents > min_value_cents),
  CONSTRAINT payment_rules_parcels_range CHECK (parcels_max >= parcels_min)
);
CREATE INDEX payment_rules_org_idx ON public.payment_rules (organization_id, active);
CREATE INDEX payment_rules_category_idx ON public.payment_rules (organization_id, category_id);
ALTER TABLE public.payment_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.payment_rules FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.payment_rules TO doctorsale_app;

CREATE TABLE public.discount_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  priority integer NOT NULL DEFAULT 0,
  criteria text NOT NULL CHECK (criteria IN ('value_range', 'category', 'family')),
  min_order_value_cents integer CHECK (min_order_value_cents IS NULL OR min_order_value_cents >= 0),
  max_order_value_cents integer,
  category_id uuid,
  family_id uuid,
  discount_type text NOT NULL CHECK (discount_type IN ('fixed_cents', 'percent')),
  discount_amount numeric(10, 2) NOT NULL CHECK (discount_amount > 0),
  apply_rule text NOT NULL DEFAULT 'max_only' CHECK (apply_rule IN ('max_only', 'sum')),
  limit_per_profile_percent numeric(5, 2) CHECK (limit_per_profile_percent IS NULL OR (limit_per_profile_percent >= 0 AND limit_per_profile_percent <= 100)),
  require_approval_above_percent numeric(5, 2) CHECK (require_approval_above_percent IS NULL OR (require_approval_above_percent >= 0 AND require_approval_above_percent <= 100)),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, category_id) REFERENCES public.product_categories (organization_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, family_id) REFERENCES public.product_families (organization_id, id) ON DELETE RESTRICT,
  UNIQUE (organization_id, id),
  CONSTRAINT discount_percent_max CHECK (discount_type <> 'percent' OR discount_amount <= 100),
  CONSTRAINT discount_value_range CHECK (max_order_value_cents IS NULL OR min_order_value_cents IS NULL OR max_order_value_cents > min_order_value_cents)
);
CREATE INDEX discount_policies_org_idx ON public.discount_policies (organization_id, active, priority);
ALTER TABLE public.discount_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.discount_policies FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.discount_policies TO doctorsale_app;

CREATE TABLE public.product_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  original_name text NOT NULL CHECK (char_length(original_name) BETWEEN 1 AND 255),
  stored_name text NOT NULL CHECK (char_length(stored_name) BETWEEN 32 AND 64),
  mime_type text NOT NULL CHECK (char_length(mime_type) BETWEEN 3 AND 100),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 20971520),
  file_type text NOT NULL CHECK (file_type IN ('photo', 'video', 'manual', 'presentation', 'other')),
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id, product_id) REFERENCES public.products (organization_id, id) ON DELETE RESTRICT
);
CREATE INDEX product_files_product_idx ON public.product_files (organization_id, product_id, sort_order);
ALTER TABLE public.product_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.product_files FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_files TO doctorsale_app;
