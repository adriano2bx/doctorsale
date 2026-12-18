-- PRM-R10 / REC §11.4: store product/service acquisition cost; API disclosure is permission-gated.
ALTER TABLE public.products
  ADD COLUMN cost_cents integer CHECK (cost_cents IS NULL OR cost_cents >= 0);
