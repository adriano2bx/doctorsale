-- Permite configurar motivos de encerramento por organização.
-- A API restringe escrita a access.manage e mantém inativação no lugar de exclusão.
GRANT INSERT (organization_id, name), UPDATE (name, active) ON public.close_reasons TO doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.close_reasons FROM doctorsale_app;

-- Defense in depth: historical labels cannot be rewritten even by a direct UPDATE.
CREATE OR REPLACE FUNCTION public.close_reason_name_immutable() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name AND EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.organization_id = OLD.organization_id AND c.close_reason_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'motivos utilizados não podem ser renomeados'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'close_reason_name_immutable';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER close_reason_name_immutable
  BEFORE UPDATE OF name ON public.close_reasons
  FOR EACH ROW EXECUTE FUNCTION public.close_reason_name_immutable();
