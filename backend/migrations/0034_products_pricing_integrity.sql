-- PRD-09–12: Pricing integrity enhancements
-- Fixes: composite FKs for org+policy/actor, profile_id-based ceilings from RBAC,
-- payment method discounts, interest-free parcels, and consistency checks.
-- Columns created BEFORE indexes to avoid chain failures.

-- ========== STEP 1: Create columns first (before any indexes) ==========

-- Add is_default and approval_required columns to discount_policies
ALTER TABLE public.discount_policies
ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT false;
ALTER TABLE public.discount_policies
ADD COLUMN IF NOT EXISTS approval_required boolean NOT NULL DEFAULT false;

-- Add method_discount_percent column to payment_rules
-- Discount applied after commercial discount, before fee/interest
ALTER TABLE public.payment_rules
ADD COLUMN IF NOT EXISTS method_discount_percent numeric(5, 2) DEFAULT 0
CHECK (method_discount_percent >= 0 AND method_discount_percent <= 100);

-- Add interest_free_parcels_max column to payment_rules
-- Maximum parcels without interest (0 = no interest-free parcels available)
ALTER TABLE public.payment_rules
ADD COLUMN IF NOT EXISTS interest_free_parcels_max integer DEFAULT 0
CHECK (interest_free_parcels_max >= 0);

-- Add profile_id column to discount_profile_ceilings (nullable during backfill)
ALTER TABLE public.discount_profile_ceilings
ADD COLUMN IF NOT EXISTS profile_id uuid;

-- ========== STEP 2: Backfill profile_id by mapping profile_identifier to access_profiles.name ==========

-- Map profile_identifier (text name) to actual profile_id by matching names within same tenant
-- Only match within the same organization
UPDATE public.discount_profile_ceilings dpc
SET profile_id = ap.id
FROM public.access_profiles ap
WHERE dpc.organization_id = ap.organization_id
  AND dpc.profile_id IS NULL
  AND ap.name = dpc.profile_identifier;

-- For unmatched profile_identifiers, explicitly fail without altering records
-- Check for unmatched records and abort with explicit error message
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.discount_profile_ceilings WHERE profile_id IS NULL) THEN
    RAISE EXCEPTION 'Migration 0034 failed: discount_profile_ceilings contain profile_identifier values that do not match any access_profiles.name in the same organization. These records must be fixed manually before migration can proceed. Unmatched records were NOT deleted to preserve data integrity.';
  END IF;
END $$;

-- Make profile_id NOT NULL after backfill
ALTER TABLE public.discount_profile_ceilings
ALTER COLUMN profile_id SET NOT NULL;

-- ========== STEP 3: Add FK from discount_profile_ceilings to access_profiles ==========

-- Composite FK ensures tenant isolation: both (profile_id, organization_id) reference access_profiles
ALTER TABLE public.discount_profile_ceilings
ADD CONSTRAINT fk_ceiling_profile FOREIGN KEY (profile_id, organization_id)
  REFERENCES public.access_profiles (id, organization_id) ON DELETE CASCADE;

-- Drop old unique constraint on profile_identifier and add new one on profile_id
ALTER TABLE public.discount_profile_ceilings
DROP CONSTRAINT IF EXISTS discount_profile_ceilings_organization_id_profile_identifier_key;
ALTER TABLE public.discount_profile_ceilings
ADD CONSTRAINT unique_ceiling_per_profile UNIQUE (organization_id, profile_id);

-- ========== STEP 4: Fix FK composition for discount_approvals ==========

-- Add composite FK for policy (organization_id + discount_policy_id)
ALTER TABLE public.discount_approvals
ADD CONSTRAINT fk_approvals_policy FOREIGN KEY (organization_id, discount_policy_id)
  REFERENCES public.discount_policies (organization_id, id) ON DELETE RESTRICT;

-- Add composite FK for approval actor (organization_id + approval_actor_id)
ALTER TABLE public.discount_approvals
ADD CONSTRAINT fk_approvals_actor FOREIGN KEY (organization_id, approval_actor_id)
  REFERENCES public.users (organization_id, id) ON DELETE RESTRICT;

-- Remove dangling old FK if exists (non-composite)
ALTER TABLE public.discount_approvals
DROP CONSTRAINT IF EXISTS discount_approvals_discount_policy_id_fkey;
ALTER TABLE public.discount_approvals
DROP CONSTRAINT IF EXISTS discount_approvals_approval_actor_id_fkey;

-- ========== STEP 5: Add consistency checks to discount_policies ==========

ALTER TABLE public.discount_policies
ADD CONSTRAINT discount_policy_criteria_consistency CHECK (
  (criteria = 'value_range' AND category_id IS NULL AND family_id IS NULL)
  OR
  (criteria = 'category' AND category_id IS NOT NULL AND family_id IS NULL)
  OR
  (criteria = 'family' AND family_id IS NOT NULL)
);

-- ========== STEP 6: Ensure is_default has proper uniqueness constraints ==========

-- For discount policies: Only ONE default per criteria/category/family when is_default=true
CREATE UNIQUE INDEX IF NOT EXISTS discount_policies_one_default_global
ON public.discount_policies (organization_id, criteria)
WHERE category_id IS NULL AND family_id IS NULL AND is_default = true;

CREATE UNIQUE INDEX IF NOT EXISTS discount_policies_one_default_category
ON public.discount_policies (organization_id, category_id)
WHERE family_id IS NULL AND category_id IS NOT NULL AND is_default = true;

-- For payment rules: Only ONE default per method+category when is_default=true
-- Global default: one per method (category_id IS NULL)
CREATE UNIQUE INDEX IF NOT EXISTS payment_rules_one_default_global
ON public.payment_rules (organization_id, method)
WHERE category_id IS NULL AND is_default = true AND active = true;

-- Category-scoped default: one per method+category
CREATE UNIQUE INDEX IF NOT EXISTS payment_rules_one_default_category
ON public.payment_rules (organization_id, method, category_id)
WHERE category_id IS NOT NULL AND is_default = true AND active = true;

-- ========== STEP 7: Add partial indexes for payment defaults and category-scoped lookups ==========

-- Partial index for default payment rules by org
CREATE INDEX IF NOT EXISTS payment_rules_default_by_org ON public.payment_rules (
  organization_id
) WHERE is_default = true AND active = true;

-- Partial index for default payment rules by category
CREATE INDEX IF NOT EXISTS payment_rules_default_by_category ON public.payment_rules (
  organization_id,
  category_id
) WHERE is_default = true AND active = true;

-- ========== STEP 8: Create composite indexes for performance ==========

-- Index for fast lookup of applicable discount policies
CREATE INDEX IF NOT EXISTS discount_policies_active_lookup ON public.discount_policies (
  organization_id,
  active
) WHERE active = true;

-- Index for fast lookup of profile ceilings
CREATE INDEX IF NOT EXISTS discount_ceilings_profile_lookup ON public.discount_profile_ceilings (
  organization_id,
  profile_id,
  active
) WHERE active = true;

-- Index for fast lookup of payment rules by method
CREATE INDEX IF NOT EXISTS payment_rules_method_lookup ON public.payment_rules (
  organization_id,
  method,
  active
) WHERE active = true;

-- ========== NOTE: `apply_rule` column already exists in discount_policies ========
-- Do NOT add a separate `sum` column; use the existing `apply_rule IN ('max_only', 'sum')`.
-- This prevents duplication and ensures consistency between UI and API.
-- Existing values: 'max_only' or 'sum' determine how multiple discounts are combined.
