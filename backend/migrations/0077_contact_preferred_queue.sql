ALTER TABLE public.contacts ADD COLUMN preferred_queue_id uuid;
ALTER TABLE public.contacts
  ADD CONSTRAINT contacts_preferred_queue_tenant_fk
  FOREIGN KEY (preferred_queue_id, organization_id)
  REFERENCES public.queues(id, organization_id);

CREATE INDEX contacts_preferred_queue_idx
  ON public.contacts (organization_id, preferred_queue_id)
  WHERE preferred_queue_id IS NOT NULL;

ALTER TABLE public.contact_change_history
  DROP CONSTRAINT contact_change_history_changed_fields_check,
  ADD CONSTRAINT contact_change_history_changed_fields_check CHECK (
    cardinality(changed_fields) > 0 AND changed_fields <@ ARRAY[
      'fullName','phone','email','emailType','birthDate','status','origin','relationship','category',
      'cpf','convenio','plano','sex','observations','professionalActivity','companyId','jobTitle',
      'workMobile','workPhone','workEmail','social.whatsapp','social.linkedin','social.facebook',
      'social.instagram','social.telegram','social.tiktok','preferredQueue'
    ]::text[]
  );

GRANT SELECT (preferred_queue_id) ON public.contacts TO doctorsale_app;
GRANT INSERT (preferred_queue_id) ON public.contacts TO doctorsale_app;
GRANT UPDATE (preferred_queue_id) ON public.contacts TO doctorsale_app;
