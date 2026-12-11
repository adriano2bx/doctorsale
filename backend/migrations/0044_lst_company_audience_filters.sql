-- LST-05 · filtros de empresas no público (fatia local, sem provedor). Append-only: 0036–0043 não são editadas.
-- Contrato: docs/contracts/LOCAL-DSP-LST.md (§3.1 e §5). Campanhas miram contatos: um filtro de empresa seleciona
-- contatos vinculados (contact_professional.company_id) a empresas que atendem aos critérios; não cria destinatário de empresa.
-- Valores espelham o schema de public.companies (0021): relationship, company_size e account_manager_id.
--
-- Freeze: os filtros ficam no rascunho e a guarda de publicação (lst_lists_guard_published) passa a cobri-los.
-- Gerentes: validados contra a organização; o trigger abaixo é defesa em profundidade para a API.
-- Privilégios: nenhuma tabela nova e nenhum grant novo. As colunas herdam o grant de tabela de 0036 (SELECT/INSERT/UPDATE
-- para doctorsale_app); RLS de lst_lists continua valendo.

-- 1. Colunas de filtro de empresa. Padrão vazio = sem filtro (compatibilidade com payloads antigos).
ALTER TABLE public.lst_lists
  ADD COLUMN audience_company_relationships text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(audience_company_relationships) <= 5
      AND audience_company_relationships <@ ARRAY['Cliente potencial', 'Cliente', 'Parceiro', 'Prestador', 'Fornecedor']::text[]),
  ADD COLUMN audience_company_sizes text[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(audience_company_sizes) <= 7
      AND audience_company_sizes <@ ARRAY[
        '0 a 10 funcionários', '10 a 20 funcionários', '20 a 50 funcionários', '50 a 100 funcionários',
        '100 a 200 funcionários', 'Acima de 200 funcionários', 'Acima de 1000 funcionários']::text[]),
  ADD COLUMN audience_company_manager_ids uuid[] NOT NULL DEFAULT '{}'
    CHECK (cardinality(audience_company_manager_ids) <= 50);

-- 2. Guarda de publicação: substitui a função de 0039 e acrescenta os três filtros de empresa à lista de campos congelados.
--    Única transição após publicação continua sendo published -> ended; encerrada não reabre.
CREATE OR REPLACE FUNCTION public.lst_lists_guard_published() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.status = 'ended' AND NEW.status <> 'ended' THEN
    RAISE EXCEPTION 'oferta encerrada não pode ser reaberta' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'published' AND NEW.status NOT IN ('published', 'ended') THEN
    RAISE EXCEPTION 'lista publicada só pode ser encerrada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'draft' AND (
       NEW.name IS DISTINCT FROM OLD.name
    OR NEW.title IS DISTINCT FROM OLD.title
    OR NEW.presentation IS DISTINCT FROM OLD.presentation
    OR NEW.valid_until IS DISTINCT FROM OLD.valid_until
    OR NEW.channel IS DISTINCT FROM OLD.channel
    OR NEW.audience_statuses IS DISTINCT FROM OLD.audience_statuses
    OR NEW.audience_company_relationships IS DISTINCT FROM OLD.audience_company_relationships
    OR NEW.audience_company_sizes IS DISTINCT FROM OLD.audience_company_sizes
    OR NEW.audience_company_manager_ids IS DISTINCT FROM OLD.audience_company_manager_ids
    OR NEW.revision IS DISTINCT FROM OLD.revision
    OR NEW.published_at IS DISTINCT FROM OLD.published_at) THEN
    RAISE EXCEPTION 'lista publicada não pode ser alterada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'ended' AND NEW.ended_at IS DISTINCT FROM OLD.ended_at THEN
    RAISE EXCEPTION 'oferta encerrada não pode ser alterada' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.lst_lists_guard_published() FROM PUBLIC;

-- 3. Gerentes de conta do filtro pertencem à mesma organização e estão ativos. Não revela existência em outro tenant:
--    a violação é a mesma para ID inexistente e ID de outra organização.
CREATE OR REPLACE FUNCTION public.lst_lists_guard_audience_managers() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF cardinality(NEW.audience_company_manager_ids) > 0 AND EXISTS (
       SELECT 1 FROM unnest(NEW.audience_company_manager_ids) AS m(manager_id)
        WHERE NOT EXISTS (
          SELECT 1 FROM public.users u
           WHERE u.id = m.manager_id AND u.organization_id = NEW.organization_id AND u.status = 'ativo'))
  THEN
    RAISE EXCEPTION 'gerente de contas do filtro indisponível para a organização' USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.lst_lists_guard_audience_managers() FROM PUBLIC;

CREATE TRIGGER lst_lists_guard_audience_managers BEFORE INSERT OR UPDATE OF audience_company_manager_ids ON public.lst_lists
  FOR EACH ROW EXECUTE FUNCTION public.lst_lists_guard_audience_managers();

COMMENT ON COLUMN public.lst_lists.audience_company_relationships IS
  'LST-05: filtro de relacionamento da empresa (OR entre valores). Vazio = sem filtro. Congelado na publicação.';
COMMENT ON COLUMN public.lst_lists.audience_company_sizes IS
  'LST-05: filtro de porte da empresa (OR entre valores). Vazio = sem filtro. Congelado na publicação.';
COMMENT ON COLUMN public.lst_lists.audience_company_manager_ids IS
  'LST-05: gerentes de conta da empresa (OR entre IDs da organização). Vazio = sem filtro. Congelado na publicação.';
