-- Durable cleanup for private S3 objects. The API may enqueue a key, but it cannot enumerate
-- or mutate the queue; narrow SECURITY DEFINER functions claim/complete/retry jobs.
ALTER TABLE public.product_files
  ADD COLUMN storage_backend text NOT NULL DEFAULT 'local'
  CHECK (storage_backend IN ('local', 's3'));
ALTER TABLE public.product_files
  ADD COLUMN storage_status text NOT NULL DEFAULT 'ready'
  CHECK (storage_status IN ('pending', 'ready'));

CREATE TABLE public.private_object_deletion_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  object_key text NOT NULL CHECK (object_key ~ '^[a-f0-9]{32}$'),
  queued_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  claimed_until timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error_code text CHECK (last_error_code IS NULL OR last_error_code IN ('storage_unavailable', 'unknown')),
  UNIQUE (organization_id, object_key)
);

ALTER TABLE public.private_object_deletion_queue ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.private_object_deletion_queue FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT INSERT ON public.private_object_deletion_queue TO doctorsale_app;

CREATE OR REPLACE FUNCTION public.claim_private_object_deletion()
RETURNS TABLE(job_id uuid, object_key text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH candidate AS (
    SELECT q.id
    FROM public.private_object_deletion_queue q
    WHERE q.next_attempt_at <= now()
      AND (q.claimed_until IS NULL OR q.claimed_until < now())
    ORDER BY q.queued_at, q.id
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  UPDATE public.private_object_deletion_queue q
     SET claimed_until = now() + interval '2 minutes'
    FROM candidate c
   WHERE q.id = c.id
  RETURNING q.id, q.object_key;
$$;

CREATE OR REPLACE FUNCTION public.complete_private_object_deletion(p_job_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH removed AS (
    DELETE FROM public.private_object_deletion_queue WHERE id = p_job_id RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM removed);
$$;

CREATE OR REPLACE FUNCTION public.retry_private_object_deletion(p_job_id uuid, p_error_code text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH updated AS (
    UPDATE public.private_object_deletion_queue
       SET attempts = attempts + 1,
           claimed_until = NULL,
           next_attempt_at = now() + make_interval(secs => LEAST(3600, 5 * power(2, LEAST(attempts, 10)))::double precision),
           last_error_code = CASE WHEN p_error_code = 'storage_unavailable' THEN p_error_code ELSE 'unknown' END
     WHERE id = p_job_id
     RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM updated);
$$;

REVOKE ALL ON FUNCTION public.claim_private_object_deletion() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_private_object_deletion(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.retry_private_object_deletion(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_private_object_deletion() TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.complete_private_object_deletion(uuid) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.retry_private_object_deletion(uuid, text) TO doctorsale_app;

CREATE OR REPLACE FUNCTION public.sweep_stale_private_file_uploads()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  WITH stale AS MATERIALIZED (
    SELECT f.id, f.organization_id, f.stored_name
      FROM public.product_files f
     WHERE f.storage_backend = 's3'
       AND f.storage_status = 'pending'
       AND f.created_at < now() - interval '10 minutes'
     FOR UPDATE SKIP LOCKED
  ), queued AS (
    INSERT INTO public.private_object_deletion_queue (organization_id, object_key)
    SELECT s.organization_id, s.stored_name FROM stale s
    ON CONFLICT (organization_id, object_key) DO NOTHING
    RETURNING id
  ), removed AS (
    DELETE FROM public.product_files f USING stale s WHERE f.id = s.id
    RETURNING f.id
  )
  SELECT count(*)::integer FROM removed;
$$;
REVOKE ALL ON FUNCTION public.sweep_stale_private_file_uploads() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sweep_stale_private_file_uploads() TO doctorsale_app;
