-- CTT-10: sexo textual no conjunto de dados sensíveis do contato.
-- Peso e altura não entram: seguem pendentes em P-12.
ALTER TABLE public.contact_sensitive
  ADD COLUMN sex text CHECK (sex IS NULL OR char_length(sex) <= 80);
