-- Automações entre flows (FLW-18) · endurecimento de grants do runtime · 2026-12-10.
-- Aditiva e append-only: depende de 0045 (tabelas e grants de tabela inteira) e vem depois de 0046 e 0047.
-- Não edita 0045 nem migrações anteriores.
--
-- Motivo: 0045 concedeu a doctorsale_app UPDATE e INSERT de tabela inteira em flow_automation_rules e INSERT de
-- tabela inteira em flow_automation_executions. Isso permitia escrever colunas que a API nunca atualiza
-- (identidade, modelo de origem/destino de regra existente, revisão, datas, papel de execução).
-- Correção: privilégios por coluna, exatamente as colunas que a API escreve (backend/src/flows.ts):
--   regras:    INSERT (organization_id, source_definition_id, target_definition_id, created_by_user_id)
--              UPDATE (target_definition_id, active)
--   execuções: INSERT (organization_id, rule_id, source_flow_id, source_kind, status, reason_code,
--                      created_flow_id, actor_user_id)
-- SELECT de tabela permanece (0045). Sem DELETE, TRUNCATE nem UPDATE de execuções. Gatilhos de 0045 não mudam:
-- configuração protegida, revisão incrementada, ativação exige origem e destino ativos, execução append-only
-- e conferência do processo criado. Gatilhos rodam com o privilégio do dono da tabela, por isso não exigem
-- concessão extra: alteram apenas NEW (config_revision, updated_at) e consultam tabelas já com SELECT.

-- 1. Regras: remove a concessão de tabela inteira e concede somente as colunas usadas pela API.
REVOKE INSERT, UPDATE ON public.flow_automation_rules FROM doctorsale_app;
GRANT INSERT (organization_id, source_definition_id, target_definition_id, created_by_user_id)
  ON public.flow_automation_rules TO doctorsale_app;
GRANT UPDATE (target_definition_id, active) ON public.flow_automation_rules TO doctorsale_app;
-- Sem DELETE nem TRUNCATE (já revogados em 0045; reafirmados aqui para o estado final ficar explícito).
REVOKE DELETE, TRUNCATE ON public.flow_automation_rules FROM doctorsale_app;

-- 2. Execuções: somente leitura e inserção por coluna; nenhuma alteração ou exclusão pelo runtime.
REVOKE INSERT ON public.flow_automation_executions FROM doctorsale_app;
GRANT INSERT (organization_id, rule_id, source_flow_id, source_kind, status, reason_code, created_flow_id, actor_user_id)
  ON public.flow_automation_executions TO doctorsale_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.flow_automation_executions FROM doctorsale_app;
