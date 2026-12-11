-- PRD-09–12: Pricing rules enhancements
-- Discount policy validity dates, approval trail, and profile-based ceilings
-- Escopo local: simulação, sem cobrança; determinístico em centavos; cálculo Price para juros.

-- Adicionar campos de validade às políticas de desconto
ALTER TABLE public.discount_policies ADD COLUMN IF NOT EXISTS valid_from timestamptz;
ALTER TABLE public.discount_policies ADD COLUMN IF NOT EXISTS valid_until timestamptz;
-- Adicionar check de validação de datas
ALTER TABLE public.discount_policies ADD CONSTRAINT discount_policies_valid_dates
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until > valid_from);

-- Tabela de aprovações de desconto: registra exceções acima do teto por perfil
-- Composição de FK com organization_id garante isolamento de tenant
CREATE TABLE IF NOT EXISTS public.discount_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  order_id uuid,
  discount_policy_id uuid NOT NULL REFERENCES public.discount_policies(id) ON DELETE RESTRICT,
  approval_actor_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  discount_percent numeric(5, 2) NOT NULL CHECK (discount_percent >= 0 AND discount_percent <= 100),
  limit_percent numeric(5, 2) NOT NULL CHECK (limit_percent >= 0 AND limit_percent <= 100),
  override_reason text CHECK (override_reason IS NULL OR char_length(override_reason) <= 500),
  approval_status text NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('approved', 'rejected', 'pending')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, order_id, discount_policy_id)
);
CREATE INDEX discount_approvals_org_idx ON public.discount_approvals (organization_id, approval_status);
CREATE INDEX discount_approvals_policy_idx ON public.discount_approvals (discount_policy_id);
ALTER TABLE public.discount_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.discount_approvals FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.discount_approvals TO doctorsale_app;

-- Tabela de tetos de desconto por perfil: limite máximo de desconto que cada perfil pode receber
-- profile_identifier pode ser um nome de perfil/grupo real da organização ou um rótulo configurável
-- Este modelo permite configurar exceções de teto desconto por unidade de negócio/departamento
CREATE TABLE IF NOT EXISTS public.discount_profile_ceilings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile_identifier text NOT NULL CHECK (char_length(profile_identifier) BETWEEN 1 AND 100),
  max_discount_percent numeric(5, 2) NOT NULL CHECK (max_discount_percent >= 0 AND max_discount_percent <= 100),
  description text CHECK (description IS NULL OR char_length(description) <= 300),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, profile_identifier)
);
CREATE INDEX discount_profile_ceilings_org_idx ON public.discount_profile_ceilings (organization_id, active);
ALTER TABLE public.discount_profile_ceilings ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.discount_profile_ceilings FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.discount_profile_ceilings TO doctorsale_app;

-- Índice para busca rápida de regras aplicáveis por valor e método
CREATE INDEX IF NOT EXISTS payment_rules_lookup_idx ON public.payment_rules (
  organization_id,
  method,
  active
) WHERE active = true;

-- Índice para políticas ativas dentro do período de validade
-- Nota: índice sem funções voláteis como now() para garantir que a migration seja idempotente
CREATE INDEX IF NOT EXISTS discount_policies_lookup_idx ON public.discount_policies (
  organization_id,
  criteria,
  active
) WHERE active = true;
