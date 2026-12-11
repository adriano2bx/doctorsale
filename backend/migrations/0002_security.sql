-- MVP local DoctorSale · segurança de dados: RLS, grants mínimos do papel de runtime e funções de autenticação.
-- Papéis (criados e com senha definida pelo bootstrap em migrate.ts, antes desta migração):
--   doctorsale_migrator: dono dos objetos; é usado só para migrar e para o seed local.
--   doctorsale_app: papel de runtime; NOBYPASSRLS, não é dono de tabela, usa contexto por transação.
--
-- Esta camada NÃO substitui a autorização no serviço (perfil, escopo, permissão sensível). É defesa em profundidade:
-- o serviço decide o que o usuário pode fazer; o banco impede que uma conexão sem contexto, ou com contexto
-- de outra organização, leia ou grave dados de tenant.

REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Contexto de organização por transação (app.org_id). Sem contexto, devolve NULL e nenhuma linha passa no RLS.
CREATE OR REPLACE FUNCTION public.app_current_org() RETURNS uuid
  LANGUAGE sql STABLE SET search_path = pg_catalog, public, pg_temp AS $$
    SELECT nullif(current_setting('app.org_id', true), '')::uuid
  $$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'channels', 'queues', 'user_channels', 'user_queues', 'contacts',
    'contact_sensitive', 'close_reasons', 'conversations', 'messages',
    'conversation_events', 'requisitions', 'requisition_items', 'sessions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I FOR ALL
         USING (organization_id = public.app_current_org())
         WITH CHECK (organization_id = public.app_current_org())', t);
  END LOOP;
END $$;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.organizations FOR ALL
  USING (id = public.app_current_org())
  WITH CHECK (id = public.app_current_org());

-- Grants mínimos por tabela. O runtime não administra usuários, canais, filas nem motivos neste MVP.
GRANT USAGE ON SCHEMA public TO doctorsale_app;

-- Leitura de configuração e de identidade (somente leitura no runtime).
GRANT SELECT ON public.organizations, public.users, public.channels, public.queues,
  public.user_channels, public.user_queues, public.close_reasons TO doctorsale_app;

-- Cadastro de contato: inserção e atualização; sem exclusão no MVP (inativação futura, CTT).
GRANT SELECT, INSERT, UPDATE ON public.contacts, public.contact_sensitive TO doctorsale_app;

-- Conversas: criadas por entrada, atualizadas por aceite e encerramento; nunca apagadas.
GRANT SELECT, INSERT, UPDATE ON public.conversations TO doctorsale_app;

-- Mensagens e linha do tempo: somente anexar (append-only).
GRANT SELECT, INSERT ON public.messages, public.conversation_events TO doctorsale_app;

-- Requisição: cabeçalho com versão (UPDATE) e itens substituídos por DELETE + INSERT, sem UPDATE de item.
GRANT SELECT, INSERT, UPDATE ON public.requisitions TO doctorsale_app;
GRANT SELECT, INSERT, DELETE ON public.requisition_items TO doctorsale_app;

-- Sessões: criadas no login e revogadas pela função; sem exclusão.
GRANT SELECT, INSERT, UPDATE ON public.sessions TO doctorsale_app;

-- Auditoria: runtime só insere. Sem SELECT, UPDATE ou DELETE.
REVOKE ALL ON public.audit_events FROM doctorsale_app;
GRANT INSERT ON public.audit_events TO doctorsale_app;
GRANT USAGE ON SEQUENCE public.audit_events_id_seq TO doctorsale_app;

-- Controle de migração: runtime só lê (readiness).
GRANT SELECT ON public.schema_migrations TO doctorsale_app;

-- Funções de autenticação com privilégio do dono, para uso antes de existir contexto de organização.
-- Nomes qualificados, search_path fixo e pg_temp por último, para evitar sequestro por objeto temporário.
CREATE OR REPLACE FUNCTION public.auth_find_user(p_slug text, p_email text)
  RETURNS TABLE (
    org_id uuid, org_name text, org_type text,
    user_id uuid, user_name text, user_role text, user_status text, password_hash text
  )
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
    SELECT o.id, o.name, o.org_type, u.id, u.full_name, u.role, u.status, u.password_hash
    FROM public.organizations o
    JOIN public.users u ON u.organization_id = o.id
    WHERE o.slug = p_slug AND u.email_norm = lower(p_email)
  $$;

CREATE OR REPLACE FUNCTION public.session_resolve(p_token_hash text)
  RETURNS TABLE (session_id uuid, org_id uuid, user_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
    SELECT s.id, s.organization_id, s.user_id
    FROM public.sessions s
    JOIN public.users u ON u.id = s.user_id AND u.organization_id = s.organization_id
    WHERE s.token_hash = p_token_hash
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
      AND u.status = 'ativo'
  $$;

CREATE OR REPLACE FUNCTION public.session_revoke(p_token_hash text)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
    UPDATE public.sessions SET revoked_at = now()
    WHERE token_hash = p_token_hash AND revoked_at IS NULL
  $$;

REVOKE ALL ON FUNCTION public.auth_find_user(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.session_resolve(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.session_revoke(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_current_org() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_find_user(text, text) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.session_resolve(text) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.session_revoke(text) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.app_current_org() TO doctorsale_app;
