-- CTT-27: contatos adicionados manualmente como público adicional de listas em rascunho.
-- A associação é privada; nenhuma informação de contato entra no snapshot público da oferta.
CREATE TABLE public.lst_list_contacts (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  list_id uuid NOT NULL,
  contact_id uuid NOT NULL,
  added_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,list_id,contact_id),
  FOREIGN KEY (organization_id,list_id) REFERENCES public.lst_lists(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (contact_id,organization_id) REFERENCES public.contacts(id,organization_id) ON DELETE CASCADE,
  FOREIGN KEY (added_by_user_id,organization_id) REFERENCES public.users(id,organization_id) ON DELETE RESTRICT
);
CREATE INDEX lst_list_contacts_contact_idx ON public.lst_list_contacts(organization_id,contact_id);
ALTER TABLE public.lst_list_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON public.lst_list_contacts FOR ALL
  USING (organization_id=public.app_current_org())
  WITH CHECK (organization_id=public.app_current_org());
GRANT SELECT,INSERT,DELETE ON public.lst_list_contacts TO doctorsale_app;
CREATE TRIGGER lst_list_contacts_guard_draft BEFORE INSERT OR UPDATE OR DELETE ON public.lst_list_contacts
  FOR EACH ROW EXECUTE FUNCTION public.lst_list_items_guard_draft();
