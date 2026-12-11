-- EML-05 / CTT-06: individual e-mails are unique per contact; shared mailboxes may repeat.
ALTER TABLE public.contacts
  ADD COLUMN email_type text NOT NULL DEFAULT 'Individual'
  CHECK (email_type IN ('Individual', 'Coletivo'));

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM public.contacts
    WHERE email_norm IS NOT NULL
    GROUP BY organization_id, email_norm
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'CTT-06/EML-05: classifique e-mails duplicados como Coletivo antes da migration 0012';
  END IF;
END $$;

CREATE UNIQUE INDEX contacts_individual_email_unique
  ON public.contacts (organization_id, email_norm)
  WHERE email_type = 'Individual' AND email_norm IS NOT NULL;
