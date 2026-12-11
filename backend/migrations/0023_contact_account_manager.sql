-- CTT-06/08/18: gerente de contas inicial do contato, limitado ao mesmo tenant.
-- Alterar um gerente existente depende de permissão específica ainda pendente.
ALTER TABLE public.contacts
  ADD COLUMN account_manager_id uuid;

ALTER TABLE public.contacts
  ADD CONSTRAINT contacts_account_manager_fk
  FOREIGN KEY (account_manager_id, organization_id)
  REFERENCES public.users (id, organization_id);

CREATE INDEX contacts_account_manager_idx
  ON public.contacts (organization_id, account_manager_id, full_name);

COMMENT ON COLUMN public.contacts.account_manager_id IS
  'CTT-06/08/18: gerente associado ao contato; edição protegida aguarda definição de permissão.';
