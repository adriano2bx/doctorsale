-- EML-14: procura candidatos semelhantes antes da criação de um contato.
-- pg_trgm é uma extensão confiável disponível no PostgreSQL distribuído; confirmar suporte
-- no alvo de produção quando a arquitetura/banco forem aprovados.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE FUNCTION public.contact_similarity_normalize(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog, public, pg_temp AS $$
    SELECT translate(lower(value),
      'áàâãäéèêëíìîïóòôõöúùûüç',
      'aaaaaeeeeiiiiooooouuuuc')
  $$;
REVOKE ALL ON FUNCTION public.contact_similarity_normalize(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contact_similarity_normalize(text) TO doctorsale_app;

CREATE INDEX contacts_name_trgm_idx
  ON public.contacts USING gin (public.contact_similarity_normalize(full_name) public.gin_trgm_ops);
CREATE INDEX contacts_email_trgm_idx
  ON public.contacts USING gin (email_norm public.gin_trgm_ops) WHERE email_norm IS NOT NULL;
CREATE INDEX contacts_phone_trgm_idx
  ON public.contacts USING gin (phone_digits public.gin_trgm_ops);
CREATE INDEX contact_sensitive_cpf_trgm_idx
  ON public.contact_sensitive USING gin (cpf_digits public.gin_trgm_ops) WHERE cpf_digits IS NOT NULL;

GRANT EXECUTE ON FUNCTION public.similarity(text,text) TO doctorsale_app;
