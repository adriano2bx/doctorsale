-- DSP-07 · metadados locais de campanha: tipo (pontual, recorrente, permanente) e frequência da recorrência.
-- Fonte: docs/product/recursos-e-configuracoes.md, DSP-07 ("Tipo Pontual, Recorrente (semanal, quinzenal, mensal)
-- ou Permanente (só cobrança por integração)"). Aditiva: nenhuma tabela nova, nenhum worker, cron ou envio.
-- Categoria e validade de campanha NÃO são criadas aqui: a especificação aprovada não define o catálogo nem a semântica.
-- Campanhas existentes recebem 'pontual' (lançamentos locais anteriores eram execuções únicas simuladas).
-- Permanente NÃO é gravável: no ambiente local não há cobrança por integração (origem ausente). O banco recusa
-- o valor (23514) e a API recusa antes da escrita (409 schedule_type_unavailable). Quando houver origem de
-- integração aprovada, o check deve ser revisto por nova migração, não editando esta.

ALTER TABLE public.dsp_campaigns
  ADD COLUMN schedule_type text NOT NULL DEFAULT 'pontual'
    CONSTRAINT dsp_campaigns_schedule_type_check CHECK (schedule_type IN ('pontual', 'recorrente')),
  ADD COLUMN recurrence_frequency text
    CONSTRAINT dsp_campaigns_recurrence_frequency_check CHECK (recurrence_frequency IN ('semanal', 'quinzenal', 'mensal')),
  ADD CONSTRAINT dsp_campaigns_schedule_recurrence_check CHECK (
    (schedule_type = 'recorrente' AND recurrence_frequency IS NOT NULL)
    OR (schedule_type <> 'recorrente' AND recurrence_frequency IS NULL)
  );

-- Gatilho: tipo e frequência só mudam em rascunho (defesa em profundidade; a API já exige rascunho).
CREATE OR REPLACE FUNCTION public.dsp_campaigns_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF OLD.status = 'simulated' AND NEW.status <> 'simulated' THEN
    RAISE EXCEPTION 'campanha simulada é estado final' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'ended' AND NEW.status <> 'ended' THEN
    RAISE EXCEPTION 'campanha encerrada não pode ser reaberta' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status IN ('simulated', 'paused', 'ended', 'cancelled', 'failed') AND (
       NEW.name IS DISTINCT FROM OLD.name
    OR NEW.channel IS DISTINCT FROM OLD.channel
    OR NEW.list_id IS DISTINCT FROM OLD.list_id
    OR NEW.audience_size IS DISTINCT FROM OLD.audience_size
    OR NEW.source_campaign_id IS DISTINCT FROM OLD.source_campaign_id
    OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
    OR NEW.simulated_at IS DISTINCT FROM OLD.simulated_at) THEN
    RAISE EXCEPTION 'campanha fora de rascunho não pode ter conteúdo alterado' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'draft' AND (
       NEW.schedule_type IS DISTINCT FROM OLD.schedule_type
    OR NEW.recurrence_frequency IS DISTINCT FROM OLD.recurrence_frequency) THEN
    RAISE EXCEPTION 'tipo e recorrência só podem mudar em rascunho' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
