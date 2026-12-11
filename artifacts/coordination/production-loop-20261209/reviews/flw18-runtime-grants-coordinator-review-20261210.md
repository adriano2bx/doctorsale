# Revisão do coordenador · FLW-18 runtime grants 0048

**Data:** 2026-12-09 22:30 -03  
**Run:** `run_8c06d8510992`  
**Task / Dispatch:** `task_ff259eeace41` / `ctx_0bec3bbeba5c`

## Disposição

Aceite focal da migration 0048 e das provas de grants de runtime. A aceitação cobre somente a redução dos grants nas tabelas `flow_automation_rules` e `flow_automation_executions`; não conclui FLW-18, Flows ou a prontidão global.

## Revisões realizadas

- Relatório `artifacts/qa/flows-runtime-grants-20261210/REPORT.md` lido e confrontado com a migration, teste de banco, código da API e contrato local.
- Manifesto raiz validado a partir da raiz: todas as entradas, inclusive 0048, testes, contrato, relatório e hash do mockup, retornaram `OK`.
- Manifesto local validado dentro do pacote: todas as evidências, logs, scripts e manifesto retornaram `OK`.
- Migration 0048 remove os grants de tabela inteira de INSERT/UPDATE das regras e INSERT das execuções, concedendo somente as colunas gravadas por `backend/src/flows.ts`. Execuções permanecem append-only; regras não recebem DELETE/TRUNCATE; SELECT/RLS não são alterados.
- O teste usa o papel `doctorsale_app`, compara grants por coluna e tabela, exercita permissões permitidas com `WHERE false` e espera SQLSTATE `42501` para colunas/operações proibidas. Os logs focais demonstram 38/38 em fresh e upgrade.
- Fresh 0001–0048 e upgrade 0047→0048 com fixtures sintéticas passaram. Typechecks/builds e limpeza reportados com código 0. O papel de runtime não é superuser nem bypass-RLS.
- O mockup preservou o SHA-256 normativo `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.

## Ressalvas preservadas

- A suíte backend completa do pacote terminou em **576/578**, com duas falhas em `backend/test/dashboards-opportunity-series.test.ts`: intervalo >2000 buckets respondeu 200 em vez de 400; a comparação mensal deslocou o limite para 31/10. São achados da frente DSB-03, não alterados pelo worker FLW. O coordenador enviou ambos ao worker DSB (`msg_48fb435e8c90`), que informou que já corrigiu a causa e que seu focal passou 21/21; a suíte completa continua sem prova verde até o resultado final/reexecução do DSB-03.
- Nenhum E2E foi executado neste escopo. O resultado não fecha o módulo Flows nem outros requisitos.
- Sem uso de Compose/volume principal, serviços externos, dados reais, deploy, commit ou push.

## Continuidade

Com a cadeia 0048 concluída, o follow-up CONV-39 `task_707c8beb2459` foi iniciado no Dispatch `ctx_6e9f3b22d764`. DSB-03 `task_8644c8f6b318` permanece ativo e corrigindo/revalidando os dois casos.
