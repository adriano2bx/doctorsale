-- Onboarding local: convites individuais de uso único sem envio externo de e-mail.
CREATE TABLE public.user_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email_norm text NOT NULL CHECK (email_norm = lower(email_norm) AND char_length(email_norm) BETWEEN 3 AND 254),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 3 AND 120 AND full_name = btrim(full_name)),
  profile_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  redeem_attempts smallint NOT NULL DEFAULT 0 CHECK (redeem_attempts BETWEEN 0 AND 5),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  accepted_user_id uuid,
  CHECK (expires_at > created_at),
  CHECK ((accepted_at IS NULL) = (accepted_user_id IS NULL)),
  FOREIGN KEY (profile_id, organization_id) REFERENCES public.access_profiles(id, organization_id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users(id, organization_id),
  FOREIGN KEY (accepted_user_id, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (id, organization_id)
);
CREATE UNIQUE INDEX user_invitations_pending_email_uq
  ON public.user_invitations (organization_id, email_norm)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX user_invitations_org_created_idx
  ON public.user_invitations (organization_id, created_at DESC, id DESC);

ALTER TABLE public.user_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.user_invitations FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

REVOKE ALL ON public.user_invitations FROM PUBLIC, doctorsale_app;
GRANT SELECT (id, organization_id, email_norm, full_name, profile_id, created_by_user_id,
              created_at, expires_at, accepted_at, revoked_at, accepted_user_id)
  ON public.user_invitations TO doctorsale_app;
GRANT INSERT (organization_id, email_norm, full_name, profile_id, token_hash, created_by_user_id, expires_at)
  ON public.user_invitations TO doctorsale_app;
GRANT UPDATE (revoked_at) ON public.user_invitations TO doctorsale_app;

CREATE FUNCTION public.user_invitation_token_valid(p_token_hash text)
  RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.user_invitations i
      JOIN public.access_profiles p ON p.id = i.profile_id AND p.organization_id = i.organization_id
      WHERE i.token_hash = p_token_hash AND i.revoked_at IS NULL AND i.accepted_at IS NULL
        AND i.expires_at > now() AND p.active AND NOT p.is_master
    )
  $$;

CREATE FUNCTION public.user_invitation_reserve_redeem(p_token_hash text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_token_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  UPDATE public.user_invitations
     SET redeem_attempts = redeem_attempts + 1
   WHERE token_hash = p_token_hash AND revoked_at IS NULL AND accepted_at IS NULL
     AND expires_at > now() AND redeem_attempts < 5;
  RETURN FOUND;
END
$$;

CREATE FUNCTION public.user_invitation_redeem(p_token_hash text, p_password_hash text)
  RETURNS TABLE(state text, org_id uuid, user_id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  invitation public.user_invitations%ROWTYPE;
  profile_active boolean;
  profile_master boolean;
  created_user uuid;
BEGIN
  IF p_token_hash !~ '^[0-9a-f]{64}$' OR
     p_password_hash !~ '^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$' THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::uuid;
    RETURN;
  END IF;

  SELECT * INTO invitation FROM public.user_invitations i
   WHERE i.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR invitation.revoked_at IS NOT NULL OR invitation.accepted_at IS NOT NULL
     OR invitation.expires_at <= now() THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::uuid;
    RETURN;
  END IF;

  SELECT p.active, p.is_master INTO profile_active, profile_master
    FROM public.access_profiles p
   WHERE p.id = invitation.profile_id AND p.organization_id = invitation.organization_id FOR SHARE;
  IF NOT FOUND OR NOT profile_active OR profile_master OR EXISTS (
    SELECT 1 FROM public.users u
     WHERE u.organization_id = invitation.organization_id AND u.email_norm = invitation.email_norm
  ) THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::uuid, NULL::uuid;
    RETURN;
  END IF;

  INSERT INTO public.users (organization_id, email_norm, full_name, role, password_hash, profile_id, status)
  VALUES (invitation.organization_id, invitation.email_norm, invitation.full_name, 'agente', p_password_hash, invitation.profile_id, 'ativo')
  RETURNING id INTO created_user;
  UPDATE public.user_invitations SET accepted_at = now(), accepted_user_id = created_user WHERE id = invitation.id;
  RETURN QUERY SELECT 'accepted'::text, invitation.organization_id, created_user;
END
$$;

REVOKE ALL ON FUNCTION public.user_invitation_token_valid(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_invitation_reserve_redeem(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_invitation_redeem(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_invitation_token_valid(text) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.user_invitation_reserve_redeem(text) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.user_invitation_redeem(text, text) TO doctorsale_app;

COMMENT ON TABLE public.user_invitations IS
  'Convites individuais, tenant-scoped e de uso único. O link não é enviado pelo sistema; somente SHA-256 do token é persistido.';
