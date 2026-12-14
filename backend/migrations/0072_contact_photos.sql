-- CTT-13: uma foto privada enviada manualmente por contato; sem importação de canais.
CREATE TABLE public.contact_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL,
  stored_name text NOT NULL CHECK (stored_name ~ '^[a-f0-9]{32}$'),
  mime_type text NOT NULL CHECK (mime_type IN ('image/png','image/jpeg','image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  storage_backend text NOT NULL CHECK (storage_backend IN ('local','s3')),
  storage_status text NOT NULL CHECK (storage_status IN ('pending','ready')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  UNIQUE (organization_id, stored_name),
  FOREIGN KEY (contact_id, organization_id)
    REFERENCES public.contacts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (created_by, organization_id)
    REFERENCES public.users(id, organization_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX contact_photos_one_ready_per_contact
  ON public.contact_photos (organization_id, contact_id) WHERE storage_status='ready';
CREATE INDEX contact_photos_pending_sweep
  ON public.contact_photos (created_at) WHERE storage_backend='s3' AND storage_status='pending';
ALTER TABLE public.contact_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_photos FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_photos TO doctorsale_app;

-- Preserve the existing durable deletion path for photos and documents.
CREATE OR REPLACE FUNCTION public.sweep_stale_private_file_uploads()
RETURNS integer LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  WITH stale AS MATERIALIZED (
    SELECT f.id, f.organization_id, f.stored_name FROM public.product_files f
     WHERE f.storage_backend='s3' AND f.storage_status='pending' AND f.created_at < now()-interval '10 minutes'
     FOR UPDATE SKIP LOCKED
  ), stale_docs AS MATERIALIZED (
    SELECT d.id,d.organization_id,d.stored_name FROM public.crm_documents d
     WHERE d.storage_backend='s3' AND d.storage_status='pending' AND d.created_at < now()-interval '10 minutes'
     FOR UPDATE SKIP LOCKED
  ), stale_photos AS MATERIALIZED (
    SELECT p.id,p.organization_id,p.stored_name FROM public.contact_photos p
     WHERE p.storage_backend='s3' AND p.storage_status='pending' AND p.created_at < now()-interval '10 minutes'
     FOR UPDATE SKIP LOCKED
  ), queued AS (
    INSERT INTO public.private_object_deletion_queue (organization_id,object_key)
    SELECT organization_id,stored_name FROM stale
    UNION SELECT organization_id,stored_name FROM stale_docs
    UNION SELECT organization_id,stored_name FROM stale_photos
    ON CONFLICT (organization_id,object_key) DO NOTHING RETURNING id
  ), removed_products AS (
    DELETE FROM public.product_files f USING stale s WHERE f.id=s.id RETURNING f.id
  ), removed_docs AS (
    DELETE FROM public.crm_documents d USING stale_docs s WHERE d.id=s.id RETURNING d.id
  ), removed_photos AS (
    DELETE FROM public.contact_photos p USING stale_photos s WHERE p.id=s.id RETURNING p.id
  ) SELECT ((SELECT count(*) FROM removed_products)+(SELECT count(*) FROM removed_docs)+(SELECT count(*) FROM removed_photos))::integer;
$$;
REVOKE ALL ON FUNCTION public.sweep_stale_private_file_uploads() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sweep_stale_private_file_uploads() TO doctorsale_app;
