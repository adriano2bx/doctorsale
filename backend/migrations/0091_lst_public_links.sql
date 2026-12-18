-- Links públicos de leitura para snapshots LST; o token bruto nunca é persistido.
CREATE TABLE public.lst_list_public_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  list_id uuid NOT NULL,
  snapshot_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, list_id) REFERENCES public.lst_lists(organization_id, id),
  FOREIGN KEY (organization_id, snapshot_id) REFERENCES public.lst_list_snapshots(organization_id, id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users(id, organization_id)
);
CREATE UNIQUE INDEX lst_list_public_links_one_active
  ON public.lst_list_public_links (organization_id, list_id) WHERE revoked_at IS NULL;
CREATE INDEX lst_list_public_links_snapshot
  ON public.lst_list_public_links (organization_id, snapshot_id);

ALTER TABLE public.lst_list_public_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.lst_list_public_links FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());
GRANT SELECT, INSERT, UPDATE ON public.lst_list_public_links TO doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.lst_list_public_links FROM doctorsale_app;

-- A única consulta anônima é feita pelo backend com um hash de token completo.
-- O retorno é intencionalmente limitado ao snapshot público, sem IDs ou dados do tenant.
CREATE OR REPLACE FUNCTION public.lst_public_offer_lookup(p_token_hash text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT s.payload
    FROM public.lst_list_public_links l
    JOIN public.lst_lists x
      ON x.organization_id = l.organization_id AND x.id = l.list_id
    JOIN public.lst_list_snapshots s
      ON s.organization_id = l.organization_id AND s.id = l.snapshot_id
   WHERE l.token_hash = p_token_hash
     AND l.revoked_at IS NULL
     AND x.status = 'published'
     AND x.valid_until >= CURRENT_DATE
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.lst_public_offer_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lst_public_offer_lookup(text) TO doctorsale_app;
