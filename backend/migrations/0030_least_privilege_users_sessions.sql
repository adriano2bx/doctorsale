-- A-05 e A-07.1: mínimo privilégio do papel de runtime (doctorsale_app) sobre users e sessions.
-- Idempotente: REVOKE/GRANT podem ser reaplicados sem efeito adicional.
--
-- Inventário do runtime (backend/src), que motivou esta migração:
--   users:    leituras diretas em id, organization_id, full_name, status, profile_id (app.ts, access-scope.ts,
--             distribution.ts, channels.ts, contact-activities.ts, contact-companies.ts, contact-timeline.ts).
--             Escrita já limitada por 0004: UPDATE (full_name, status, profile_id).
--             password_hash, email_norm, role e created_at não são lidos pelo runtime.
--             A verificação de senha usa auth_find_user (SECURITY DEFINER).
--   sessions: INSERT no login (app.ts, criação de sessão); contador de sessões ativas no logout
--             (user_id, revoked_at, expires_at). Revogação usa session_revoke e resolução usa session_resolve
--             (ambas SECURITY DEFINER). token_hash nunca é lido pelo runtime.
--
-- Efeito: o runtime deixa de ler password_hash e token_hash e deixa de fazer UPDATE direto em sessions.
-- Não altera RLS, políticas de perfil, funções de autenticação ou os grants de users em UPDATE.

-- users: revoga o SELECT de tabela inteira e concede somente as colunas lidas pelo runtime.
REVOKE SELECT ON public.users FROM doctorsale_app;
GRANT SELECT (id, organization_id, full_name, status, profile_id) ON public.users TO doctorsale_app;

-- sessions: remove SELECT e UPDATE de tabela; mantém INSERT e leitura das três colunas do contador.
REVOKE ALL ON public.sessions FROM doctorsale_app;
GRANT INSERT ON public.sessions TO doctorsale_app;
GRANT SELECT (user_id, revoked_at, expires_at) ON public.sessions TO doctorsale_app;

COMMENT ON COLUMN public.users.password_hash IS
  'A-05: sem SELECT para doctorsale_app; a verificação de senha usa auth_find_user (SECURITY DEFINER).';
COMMENT ON COLUMN public.sessions.token_hash IS
  'A-07.1: sem SELECT nem UPDATE para doctorsale_app; resolução e revogação usam session_resolve e session_revoke (SECURITY DEFINER).';
