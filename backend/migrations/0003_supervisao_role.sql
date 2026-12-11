-- Perfil Supervisão (contrato seção 3): leitura de conversas de todas as filas dentro dos canais,
-- sem permissão sensível e sem escrita. Necessário para exercitar a ocultação de dados clínicos
-- em um perfil que enxerga o atendimento.
ALTER TABLE public.users DROP CONSTRAINT users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('master', 'agente', 'consulta', 'supervisao'));
