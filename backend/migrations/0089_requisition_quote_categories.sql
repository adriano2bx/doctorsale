-- CPB-27 / ORC-02: organization-scoped requisition categories and quote designs.
CREATE TABLE public.quote_design_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80 AND name = btrim(name)),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120 AND title = btrim(title)),
  presentation_message text NOT NULL DEFAULT '' CHECK (char_length(presentation_message) <= 1000),
  title_style text NOT NULL DEFAULT 'solid' CHECK (title_style IN ('solid', 'gradient')),
  title_background_start text NOT NULL DEFAULT '#17324D' CHECK (title_background_start ~ '^#[0-9A-Fa-f]{6}$'),
  title_background_end text NOT NULL DEFAULT '#2B5876' CHECK (title_background_end ~ '^#[0-9A-Fa-f]{6}$'),
  title_color text NOT NULL DEFAULT '#FFFFFF' CHECK (title_color ~ '^#[0-9A-Fa-f]{6}$'),
  total_band_color text NOT NULL DEFAULT '#17324D' CHECK (total_band_color ~ '^#[0-9A-Fa-f]{6}$'),
  action_color text NOT NULL DEFAULT '#176B5B' CHECK (action_color ~ '^#[0-9A-Fa-f]{6}$'),
  validity_days integer NOT NULL DEFAULT 7 CHECK (validity_days BETWEEN 1 AND 365),
  is_default boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, name)
);

CREATE UNIQUE INDEX quote_design_one_default_per_org
  ON public.quote_design_categories (organization_id) WHERE is_default;
ALTER TABLE public.quote_design_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.quote_design_categories FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT ON public.quote_design_categories TO doctorsale_app;
GRANT UPDATE (name, title, presentation_message, title_style, title_background_start,
  title_background_end, title_color, total_band_color, action_color, validity_days,
  active, updated_at) ON public.quote_design_categories TO doctorsale_app;

CREATE TABLE public.requisition_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 80 AND name = btrim(name)),
  flow_definition_id uuid,
  flow_kind text NOT NULL DEFAULT 'opportunity' CHECK (flow_kind = 'opportunity'),
  quote_design_category_id uuid NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, name),
  FOREIGN KEY (flow_definition_id, organization_id, flow_kind)
    REFERENCES public.flow_definitions(id, organization_id, kind),
  FOREIGN KEY (quote_design_category_id, organization_id)
    REFERENCES public.quote_design_categories(id, organization_id)
);

CREATE UNIQUE INDEX requisition_categories_one_default_per_org
  ON public.requisition_categories (organization_id) WHERE is_default;
CREATE INDEX requisition_categories_active_by_org
  ON public.requisition_categories (organization_id, active, name);
ALTER TABLE public.requisition_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.requisition_categories FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT ON public.requisition_categories TO doctorsale_app;
GRANT UPDATE (name, flow_definition_id, quote_design_category_id, active, updated_at)
  ON public.requisition_categories TO doctorsale_app;
