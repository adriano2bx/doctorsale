-- Configurações locais provider-neutral de Canais e Atendimento (REC §9 itens 3–4).
-- Nenhuma credencial nem conexão externa é coletada ou criada nesta fatia.
ALTER TABLE public.access_profile_permissions DROP CONSTRAINT access_profile_permissions_permission_check;
ALTER TABLE public.access_profile_permissions ADD CONSTRAINT access_profile_permissions_permission_check CHECK (permission IN (
  'conv.view', 'conv.accept', 'conv.message', 'conv.close', 'conv.simulate', 'conv.transfer',
  'contact.read', 'contact.write', 'contact.sensitive.read',
  'requisition.read', 'requisition.write', 'queues.view_all', 'channels.view_all',
  'access.view', 'access.manage', 'org.view', 'org.manage', 'channels.manage', 'queues.manage'));

INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
  SELECT organization_id, id, perm FROM public.access_profiles
  CROSS JOIN unnest(ARRAY['channels.manage','queues.manage']::text[]) perm WHERE is_master
  ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.access_master_channel_permissions() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF NEW.is_master THEN
    INSERT INTO public.access_profile_permissions (organization_id, profile_id, permission)
      VALUES (NEW.organization_id, NEW.id, 'channels.manage'), (NEW.organization_id, NEW.id, 'queues.manage')
      ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER access_master_channel_permissions AFTER INSERT ON public.access_profiles
  FOR EACH ROW EXECUTE FUNCTION public.access_master_channel_permissions();
REVOKE ALL ON FUNCTION public.access_master_channel_permissions() FROM PUBLIC;

ALTER TABLE public.channels ADD COLUMN distribution_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.channels ADD COLUMN default_queue_id uuid;
ALTER TABLE public.channels ADD COLUMN hours_override jsonb;
ALTER TABLE public.channels ADD COLUMN connection_state text NOT NULL DEFAULT 'simulated'
  CHECK (connection_state IN ('simulated','not_configured','credentials_missing','disconnected'));
ALTER TABLE public.channels ADD COLUMN provider text NOT NULL DEFAULT 'local_simulated'
  CHECK (provider IN ('local_simulated','meta_cloud','gupshup','z_api','zernio','sip','webchat'));
ALTER TABLE public.channels ADD CONSTRAINT channels_default_queue_fk
  FOREIGN KEY (default_queue_id, id, organization_id) REFERENCES public.queues(id, channel_id, organization_id)
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE public.queues ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE public.queues ADD COLUMN distribution_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.queues ADD COLUMN hours_override jsonb;

ALTER TABLE public.organizations ADD COLUMN hours_config jsonb;
ALTER TABLE public.organizations ADD COLUMN distribution_capacity integer CHECK (distribution_capacity IS NULL OR distribution_capacity BETWEEN 1 AND 500);

CREATE TABLE public.user_conversation_capacities (
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  user_id uuid NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,user_id),
  FOREIGN KEY (user_id,organization_id) REFERENCES public.users(id,organization_id) ON DELETE CASCADE
);
ALTER TABLE public.user_conversation_capacities ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.user_conversation_capacities FOR ALL
  USING (organization_id = public.app_current_org()) WITH CHECK (organization_id = public.app_current_org());

-- Somente o canal/fila do ambiente simulado preexistentes ficam prontos para uso local.
UPDATE public.channels SET default_queue_id = q.id
  FROM public.queues q WHERE q.channel_id = channels.id AND q.kind = 'entrada';
UPDATE public.channels SET connection_state = 'simulated' WHERE provider = 'local_simulated';

CREATE INDEX queues_channel_active_idx ON public.queues(organization_id, channel_id, active);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['channels','queues'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- As tabelas base já possuem políticas tenant_isolation; não duplicar política.
  END LOOP;
END $$;

GRANT SELECT, UPDATE ON public.channels, public.queues TO doctorsale_app;
GRANT INSERT ON public.queues TO doctorsale_app;
GRANT UPDATE (hours_config) ON public.organizations TO doctorsale_app;
GRANT INSERT, DELETE ON public.user_channels, public.group_channels, public.user_queues, public.group_queues TO doctorsale_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_conversation_capacities TO doctorsale_app;
GRANT UPDATE (distribution_capacity) ON public.organizations TO doctorsale_app;
