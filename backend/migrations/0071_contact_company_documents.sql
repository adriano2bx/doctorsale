-- CTT-22: documentos privados anexados a contatos e empresas.
-- Sem OCR externo; metadados e objetos permanecem no tenant.
CREATE TABLE public.document_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  owner_type text NOT NULL CHECK (owner_type IN ('contact','company')),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, owner_type)
);
CREATE UNIQUE INDEX document_types_name_unique ON public.document_types (organization_id, owner_type, lower(name));
ALTER TABLE public.document_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.document_types FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.document_types TO doctorsale_app;

CREATE TABLE public.crm_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  owner_type text NOT NULL CHECK (owner_type IN ('contact','company')),
  contact_id uuid,
  company_id uuid,
  document_type_id uuid NOT NULL,
  original_name text NOT NULL CHECK (char_length(original_name) BETWEEN 1 AND 255),
  stored_name text NOT NULL CHECK (stored_name ~ '^[a-f0-9]{32}$'),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/png','image/jpeg','image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 20971520),
  expires_on date,
  storage_backend text NOT NULL CHECK (storage_backend IN ('local','s3')),
  storage_status text NOT NULL CHECK (storage_status IN ('pending','ready')),
  ocr_status text NOT NULL DEFAULT 'not_configured' CHECK (ocr_status = 'not_configured'),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  CHECK ((owner_type='contact' AND contact_id IS NOT NULL AND company_id IS NULL)
      OR (owner_type='company' AND company_id IS NOT NULL AND contact_id IS NULL)),
  UNIQUE (organization_id, stored_name),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, organization_id) REFERENCES public.companies(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (document_type_id, organization_id, owner_type) REFERENCES public.document_types(id, organization_id, owner_type),
  FOREIGN KEY (created_by, organization_id) REFERENCES public.users(id, organization_id)
);
CREATE INDEX crm_documents_contact_idx ON public.crm_documents (organization_id, contact_id, created_at DESC) WHERE storage_status='ready';
CREATE INDEX crm_documents_company_idx ON public.crm_documents (organization_id, company_id, created_at DESC) WHERE storage_status='ready';
ALTER TABLE public.crm_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.crm_documents FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_documents TO doctorsale_app;

-- Default document-type labels are suggestions, editable per tenant and owner type.
INSERT INTO public.document_types (organization_id,owner_type,name)
SELECT o.id,x.owner_type,x.name FROM public.organizations o CROSS JOIN LATERAL (
  SELECT * FROM (VALUES
    ('saude','contact','Pedido médico'),('saude','contact','Carteirinha do convênio'),('saude','contact','Laudo'),('saude','contact','Autorização do convênio'),('saude','contact','Termo LGPD'),('saude','contact','Contrato'),
    ('saude','company','Proposta'),('saude','company','Contrato'),('saude','company','Pedido de compra'),('saude','company','Nota fiscal'),('saude','company','Cartão CNPJ'),('saude','company','Contrato social'),('saude','company','Termo LGPD'),
    ('negocios','contact','Proposta'),('negocios','contact','Contrato'),('negocios','contact','Pedido de compra'),('negocios','contact','Nota fiscal'),('negocios','contact','Termo LGPD'),
    ('negocios','company','Proposta'),('negocios','company','Contrato'),('negocios','company','Pedido de compra'),('negocios','company','Nota fiscal'),('negocios','company','Cartão CNPJ'),('negocios','company','Contrato social'),('negocios','company','Termo LGPD')
  ) AS all_types(org_type,owner_type,name) WHERE all_types.org_type=o.org_type
) x;

CREATE OR REPLACE FUNCTION public.seed_document_types_for_organization()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.org_type = 'saude' THEN
    INSERT INTO public.document_types (organization_id,owner_type,name) VALUES
      (NEW.id,'contact','Pedido médico'),(NEW.id,'contact','Carteirinha do convênio'),(NEW.id,'contact','Laudo'),(NEW.id,'contact','Autorização do convênio'),(NEW.id,'contact','Termo LGPD'),(NEW.id,'contact','Contrato'),
      (NEW.id,'company','Proposta'),(NEW.id,'company','Contrato'),(NEW.id,'company','Pedido de compra'),(NEW.id,'company','Nota fiscal'),(NEW.id,'company','Cartão CNPJ'),(NEW.id,'company','Contrato social'),(NEW.id,'company','Termo LGPD');
  ELSE
    INSERT INTO public.document_types (organization_id,owner_type,name) VALUES
      (NEW.id,'contact','Proposta'),(NEW.id,'contact','Contrato'),(NEW.id,'contact','Pedido de compra'),(NEW.id,'contact','Nota fiscal'),(NEW.id,'contact','Termo LGPD'),
      (NEW.id,'company','Proposta'),(NEW.id,'company','Contrato'),(NEW.id,'company','Pedido de compra'),(NEW.id,'company','Nota fiscal'),(NEW.id,'company','Cartão CNPJ'),(NEW.id,'company','Contrato social'),(NEW.id,'company','Termo LGPD');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.seed_document_types_for_organization() FROM PUBLIC;
CREATE TRIGGER seed_document_types_after_org_insert AFTER INSERT ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.seed_document_types_for_organization();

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
  ), queued AS (
    INSERT INTO public.private_object_deletion_queue (organization_id,object_key)
    SELECT organization_id,stored_name FROM stale UNION SELECT organization_id,stored_name FROM stale_docs
    ON CONFLICT (organization_id,object_key) DO NOTHING RETURNING id
  ), removed_products AS (
    DELETE FROM public.product_files f USING stale s WHERE f.id=s.id RETURNING f.id
  ), removed_docs AS (
    DELETE FROM public.crm_documents d USING stale_docs s WHERE d.id=s.id RETURNING d.id
  ) SELECT ((SELECT count(*) FROM removed_products)+(SELECT count(*) FROM removed_docs))::integer;
$$;
REVOKE ALL ON FUNCTION public.sweep_stale_private_file_uploads() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sweep_stale_private_file_uploads() TO doctorsale_app;
