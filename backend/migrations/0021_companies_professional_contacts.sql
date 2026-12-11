-- CTT-07/11/23/24: cadastro base de empresas e dados profissionais dos contatos.
-- Escopo de acesso reutiliza contact.read/contact.write, que representam o módulo Contatos e Empresas.
-- Não inclui documentos, flows, atividades, redes coletadas automaticamente nem integração externa.

CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 3 AND 120),
  legal_name text NOT NULL CHECK (char_length(legal_name) BETWEEN 3 AND 180),
  cnpj_digits text NOT NULL CHECK (cnpj_digits ~ '^[0-9]{14}$'),
  state_registration text CHECK (state_registration IS NULL OR char_length(state_registration) BETWEEN 1 AND 40),
  municipal_registration text CHECK (municipal_registration IS NULL OR char_length(municipal_registration) BETWEEN 1 AND 40),
  company_size text CHECK (company_size IS NULL OR company_size IN (
    '0 a 10 funcionários','10 a 20 funcionários','20 a 50 funcionários','50 a 100 funcionários',
    '100 a 200 funcionários','Acima de 200 funcionários','Acima de 1000 funcionários')),
  phone_digits text CHECK (phone_digits IS NULL OR phone_digits ~ '^[0-9]{10,13}$'),
  email_norm text CHECK (email_norm IS NULL OR email_norm = lower(email_norm)),
  email_type text NOT NULL DEFAULT 'Individual' CHECK (email_type IN ('Individual','Coletivo')),
  address text CHECK (address IS NULL OR char_length(address) <= 240),
  website text CHECK (website IS NULL OR char_length(website) <= 254),
  linkedin text CHECK (linkedin IS NULL OR char_length(linkedin) <= 254),
  instagram text CHECK (instagram IS NULL OR char_length(instagram) <= 254),
  facebook text CHECK (facebook IS NULL OR char_length(facebook) <= 254),
  status text NOT NULL DEFAULT 'Ativa' CHECK (status IN ('Ativa','Inativa')),
  relationship text NOT NULL DEFAULT 'Cliente potencial'
    CHECK (relationship IN ('Cliente potencial','Cliente','Parceiro','Prestador','Fornecedor')),
  account_manager_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, cnpj_digits),
  FOREIGN KEY (account_manager_id, organization_id) REFERENCES public.users(id, organization_id)
);

CREATE INDEX companies_search_idx ON public.companies (organization_id, lower(name), lower(legal_name));
CREATE INDEX companies_assignment_idx ON public.companies (organization_id, account_manager_id, status, relationship);

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.companies FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

CREATE TABLE public.contact_professional (
  contact_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  activity text CHECK (activity IS NULL OR activity IN (
    'Empregado','Autônomo','Empreendedor','MEI','Estagiário','Estudante','Aposentado','Desempregado')),
  company_id uuid,
  job_title text CHECK (job_title IS NULL OR char_length(job_title) <= 120),
  work_mobile_digits text CHECK (work_mobile_digits IS NULL OR work_mobile_digits ~ '^[0-9]{10,13}$'),
  work_phone_digits text CHECK (work_phone_digits IS NULL OR work_phone_digits ~ '^[0-9]{10,13}$'),
  work_email_norm text CHECK (work_email_norm IS NULL OR work_email_norm = lower(work_email_norm)),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  UNIQUE (contact_id, organization_id),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts(id, organization_id),
  FOREIGN KEY (company_id, organization_id) REFERENCES public.companies(id, organization_id),
  FOREIGN KEY (updated_by, organization_id) REFERENCES public.users(id, organization_id)
);

CREATE INDEX contact_professional_company_idx ON public.contact_professional (organization_id, company_id, contact_id);
ALTER TABLE public.contact_professional ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.contact_professional FOR ALL
  USING (organization_id = public.app_current_org())
  WITH CHECK (organization_id = public.app_current_org());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO doctorsale_app;
GRANT SELECT, INSERT, UPDATE ON public.contact_professional TO doctorsale_app;
