-- CONV-38/37: optional conversion tag selected at conversation closure, scoped to the tenant.
ALTER TABLE public.tags
  ADD CONSTRAINT tags_id_organization_unique UNIQUE (id, organization_id);

ALTER TABLE public.conversations
  ADD COLUMN conversion_tag_id uuid,
  ADD CONSTRAINT conversations_conversion_tag_fk
    FOREIGN KEY (conversion_tag_id, organization_id)
    REFERENCES public.tags (id, organization_id);

CREATE OR REPLACE FUNCTION public.conversations_conversion_tag_check() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'encerrada'
     AND NEW.conversion_tag_id IS DISTINCT FROM OLD.conversion_tag_id THEN
    RAISE EXCEPTION 'tag de conversão não pode ser alterada após o encerramento'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'conversations_conversion_tag_immutable';
  END IF;
  IF NEW.conversion_tag_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tags t
    WHERE t.id = NEW.conversion_tag_id
      AND t.organization_id = NEW.organization_id
      AND t.tag_type = 'conversation'
      AND t.active
  ) THEN
    RAISE EXCEPTION 'tag de conversão inválida ou inativa'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'conversations_conversion_tag_check';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER conversations_conversion_tag_check
  BEFORE INSERT OR UPDATE OF conversion_tag_id ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.conversations_conversion_tag_check();
