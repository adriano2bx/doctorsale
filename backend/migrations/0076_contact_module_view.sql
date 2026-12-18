-- PERM-01/04: visão de Contatos e Empresas separada do GAP e do escopo de Conversas.
-- Perfis existentes que já liam contatos preservam o alcance anterior; perfis novos começam sem visão.
ALTER TABLE public.access_profiles
  ADD COLUMN contact_view text NOT NULL DEFAULT 'none'
    CHECK (contact_view IN ('none','mine','group','all'));

UPDATE public.access_profiles p
   SET contact_view = 'all'
 WHERE p.is_master
    OR EXISTS (
      SELECT 1 FROM public.access_profile_permissions pp
       WHERE pp.profile_id = p.id AND pp.permission = 'contact.read'
    );
