-- PRM-R8: revogação administrativa sem conceder UPDATE direto em public.sessions ao runtime.
-- A função opera apenas no tenant do contexto transacional e não lê nem devolve token_hash.
CREATE FUNCTION public.session_revoke_user_sessions(p_org_id uuid, p_user_id uuid)
  RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  revoked_count integer;
BEGIN
  IF p_org_id IS NULL OR p_user_id IS NULL OR public.app_current_org() IS DISTINCT FROM p_org_id THEN
    RAISE EXCEPTION 'session revoke scope mismatch' USING ERRCODE = '42501';
  END IF;

  UPDATE public.sessions
     SET revoked_at = now()
   WHERE organization_id = p_org_id
     AND user_id = p_user_id
     AND revoked_at IS NULL
     AND expires_at > now();
  GET DIAGNOSTICS revoked_count = ROW_COUNT;
  RETURN revoked_count;
END
$$;

REVOKE ALL ON FUNCTION public.session_revoke_user_sessions(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.session_revoke_user_sessions(uuid, uuid) TO doctorsale_app;

COMMENT ON FUNCTION public.session_revoke_user_sessions(uuid, uuid) IS
  'PRM-R8: revoga sessões ativas do usuário no tenant transacional atual sem expor token_hash ou conceder UPDATE direto ao runtime.';
