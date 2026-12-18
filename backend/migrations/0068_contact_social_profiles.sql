-- CTT-12 local: links sociais informados manualmente; não atestam atividade de canal.
CREATE TABLE public.contact_social_profiles (
  contact_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  whatsapp text CHECK (whatsapp IS NULL OR (char_length(whatsapp) <= 254 AND whatsapp ~ '^https://(wa\.me|api\.whatsapp\.com)/[^[:space:]?#]+$')),
  linkedin text CHECK (linkedin IS NULL OR (char_length(linkedin) <= 254 AND linkedin ~ '^https://(www\.)?linkedin\.com/[^[:space:]?#]+$')),
  facebook text CHECK (facebook IS NULL OR (char_length(facebook) <= 254 AND facebook ~ '^https://(www\.)?facebook\.com/[^[:space:]?#]+$|^https://fb\.me/[^[:space:]?#]+$')),
  instagram text CHECK (instagram IS NULL OR (char_length(instagram) <= 254 AND instagram ~ '^https://(www\.)?instagram\.com/[^[:space:]?#]+$')),
  telegram text CHECK (telegram IS NULL OR (char_length(telegram) <= 254 AND telegram ~ '^https://(t\.me|telegram\.me)/[^[:space:]?#]+$')),
  tiktok text CHECK (tiktok IS NULL OR (char_length(tiktok) <= 254 AND tiktok ~ '^https://(www\.)?tiktok\.com/[^[:space:]?#]+$')),
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (updated_by, organization_id) REFERENCES public.users(id, organization_id),
  UNIQUE (contact_id, organization_id)
);

ALTER TABLE public.contact_social_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_social_profiles FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

ALTER TABLE public.contact_change_history
  DROP CONSTRAINT contact_change_history_changed_fields_check,
  ADD CONSTRAINT contact_change_history_changed_fields_check CHECK (
    cardinality(changed_fields) > 0 AND changed_fields <@ ARRAY[
      'fullName','phone','email','emailType','birthDate','status','origin','relationship','category',
      'cpf','convenio','plano','sex','observations','professionalActivity','companyId','jobTitle',
      'workMobile','workPhone','workEmail','social.whatsapp','social.linkedin','social.facebook',
      'social.instagram','social.telegram','social.tiktok'
    ]::text[]
  );

GRANT SELECT ON public.contact_social_profiles TO doctorsale_app;
GRANT INSERT (contact_id, organization_id, whatsapp, linkedin, facebook, instagram, telegram, tiktok, updated_by)
  ON public.contact_social_profiles TO doctorsale_app;
GRANT UPDATE (whatsapp, linkedin, facebook, instagram, telegram, tiktok, updated_by, updated_at)
  ON public.contact_social_profiles TO doctorsale_app;
REVOKE DELETE, TRUNCATE ON public.contact_social_profiles FROM doctorsale_app;
