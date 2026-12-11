-- DSP-07 · barreira posterior: 'permanente' não é gravável no local.
-- Aditiva e sem alterar a 0057 (já aplicada em bancos existentes; seu conteúdo é imutável).
-- Efeito: após esta migração, INSERT e UPDATE com schedule_type='permanente' são recusados pelo banco (23514),
-- inclusive SQL direto. A API continua recusando antes da escrita (409 schedule_type_unavailable).
-- Fail-closed: se já existir campanha com schedule_type='permanente', esta migração é recusada com erro explícito,
-- a transação é revertida e nenhuma linha é apagada, convertida ou reclassificada automaticamente.
-- Resolver a origem dessa linha é decisão fora desta migração; depois disso a migração pode ser reaplicada.
-- Permanente só deve voltar a ser aceito com origem de cobrança por integração aprovada, por nova migração.

DO $$
DECLARE
  permanent_rows bigint;
BEGIN
  SELECT count(*) INTO permanent_rows
    FROM public.dsp_campaigns
   WHERE schedule_type = 'permanente';
  IF permanent_rows > 0 THEN
    RAISE EXCEPTION 'migração 0058 recusada: % campanha(s) com schedule_type=permanente já existem; nenhuma linha foi alterada. Revisar a origem fora desta migração antes de reaplicar.', permanent_rows
      USING ERRCODE = 'check_violation';
  END IF;
END $$;

ALTER TABLE public.dsp_campaigns
  ADD CONSTRAINT dsp_campaigns_schedule_type_no_permanente_check
    CHECK (schedule_type <> 'permanente');
