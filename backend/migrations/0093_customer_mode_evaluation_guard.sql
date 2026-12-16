-- Não permite que a API customer exponha por engano a organização reservada de avaliação.
-- Retorna somente um booleano; não revela identificadores ou conteúdo do tenant.
CREATE OR REPLACE FUNCTION public.doctorsale_has_evaluation_org()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations
    WHERE slug = 'doctorsale-avaliacao'
  )
$$;

REVOKE ALL ON FUNCTION public.doctorsale_has_evaluation_org() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.doctorsale_has_evaluation_org() TO doctorsale_app;
