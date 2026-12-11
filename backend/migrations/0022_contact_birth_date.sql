-- CTT-08: data de nascimento no cadastro geral do contato.
-- Idade calculada pertence ao CTT-10 e não é persistida aqui.
ALTER TABLE public.contacts
  ADD COLUMN birth_date date;

COMMENT ON COLUMN public.contacts.birth_date IS
  'CTT-08: data de nascimento informada; idade derivada não persistida.';
