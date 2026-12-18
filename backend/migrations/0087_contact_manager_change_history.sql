-- CTT-18 / CONV-10: the manager assignment is a separately authorized contact change.
ALTER TABLE public.contact_change_history
  DROP CONSTRAINT contact_change_history_changed_fields_check,
  ADD CONSTRAINT contact_change_history_changed_fields_check CHECK (
    cardinality(changed_fields) > 0 AND changed_fields <@ ARRAY[
      'fullName','phone','email','emailType','birthDate','status','origin','relationship','category',
      'accountManager','cpf','convenio','plano','sex','observations','professionalActivity','companyId','jobTitle',
      'workMobile','workPhone','workEmail','social.whatsapp','social.linkedin','social.facebook',
      'social.instagram','social.telegram','social.tiktok','preferredQueue'
    ]::text[]
  );
