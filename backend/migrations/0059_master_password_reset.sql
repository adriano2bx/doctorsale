-- Recuperação break-glass do Master: trocar credencial, invalidar sessões e impedir logins concorrentes antigos.
ALTER TABLE public.users
  ADD COLUMN credential_version integer NOT NULL DEFAULT 1 CHECK (credential_version > 0);

-- A forma retornada muda para incluir a versão lida junto ao hash usado na verificação.
DROP FUNCTION public.auth_find_user(text, text);
CREATE FUNCTION public.auth_find_user(p_slug text, p_email text)
  RETURNS TABLE (
    org_id uuid, org_name text, org_type text,
    user_id uuid, user_name text, user_role text, user_status text,
    password_hash text, credential_version integer
  )
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
    SELECT o.id, o.name, o.org_type, u.id, u.full_name, u.role, u.status, u.password_hash, u.credential_version
    FROM public.organizations o
    JOIN public.users u ON u.organization_id = o.id
    WHERE o.slug = p_slug AND u.email_norm = lower(p_email)
  $$;

REVOKE ALL ON FUNCTION public.auth_find_user(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_find_user(text, text) TO doctorsale_app;

-- A versão é conferida sob lock da linha do usuário. Se reset e login concorrerem, um login
-- verificado com a senha antiga não pode criar uma sessão depois que o reset for confirmado.
CREATE FUNCTION public.session_create_if_current(
  p_org_id uuid,
  p_user_id uuid,
  p_credential_version integer,
  p_token_hash text,
  p_ttl_seconds integer,
  p_replacement_password_hash text
) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  current_version integer;
  current_status text;
BEGIN
  IF p_token_hash !~ '^[0-9a-f]{64}$' OR p_ttl_seconds < 1 OR p_ttl_seconds > 86400 OR
     (p_replacement_password_hash IS NOT NULL AND p_replacement_password_hash !~ '^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$') THEN
    RAISE EXCEPTION 'invalid session arguments' USING ERRCODE = '22023';
  END IF;

  SELECT u.credential_version, u.status
    INTO current_version, current_status
    FROM public.users u
   WHERE u.id = p_user_id AND u.organization_id = p_org_id
   FOR UPDATE;

  IF NOT FOUND OR current_status <> 'ativo' OR current_version <> p_credential_version THEN
    RETURN false;
  END IF;

  -- Migração transparente dos hashes scrypt legados, sem revogar sessões nem alterar a versão.
  -- O reset explícito incrementa a versão e vence qualquer login que ainda verificava senha antiga.
  IF p_replacement_password_hash IS NOT NULL THEN
    UPDATE public.users SET password_hash = p_replacement_password_hash
     WHERE id = p_user_id AND organization_id = p_org_id;
  END IF;

  INSERT INTO public.sessions (organization_id, user_id, token_hash, expires_at)
  VALUES (p_org_id, p_user_id, p_token_hash, now() + make_interval(secs => p_ttl_seconds));
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION public.session_create_if_current(uuid, uuid, integer, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.session_create_if_current(uuid, uuid, integer, text, integer, text) TO doctorsale_app;
REVOKE INSERT ON public.sessions FROM doctorsale_app;

COMMENT ON COLUMN public.users.credential_version IS
  'Incrementada al redefinir a senha; login cria sessão somente se a versão lida antes da verificação ainda for atual.';
COMMENT ON FUNCTION public.session_create_if_current(uuid, uuid, integer, text, integer, text) IS
  'Cria sessão após verificar que a credencial continua ativa e na mesma versão; migra hashes scrypt legados para Argon2id; evita login concorrente com senha redefinida.';
