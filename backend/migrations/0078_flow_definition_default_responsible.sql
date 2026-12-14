-- FLW-19: responsável padrão configurável em modelos de processo.
-- FK composta mantém o usuário dentro do mesmo tenant; usuário inativo é
-- validado no serviço antes de configurar ou criar um novo flow.
ALTER TABLE public.flow_definitions
  ADD COLUMN default_responsible_user_id uuid;

ALTER TABLE public.flow_definitions
  ADD CONSTRAINT flow_definitions_default_responsible_tenant_fk
  FOREIGN KEY (default_responsible_user_id, organization_id)
  REFERENCES public.users (id, organization_id);

ALTER TABLE public.flow_definitions
  ADD CONSTRAINT flow_definitions_default_responsible_process_only
  CHECK (kind = 'process' OR default_responsible_user_id IS NULL);

COMMENT ON COLUMN public.flow_definitions.default_responsible_user_id IS
  'FLW-19: usuário padrão para novos flows de processo; NULL preserva o responsável que cria o flow.';
