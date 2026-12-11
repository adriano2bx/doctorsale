# QA focal — Produtos, Serviços, Pagamentos e Descontos

**Atualizado em:** 2026-12-09  
**Resultado local:** aprovado no escopo desta fatia  
**Prontidão global para produção:** não declarada

## Evidências atuais

- Backend: `npm run typecheck` e `npm run build` passaram após as correções.
- Suíte backend completa: 125 testes aprovados, 0 falhas e 0 cancelamentos. Execução registrada em `artifacts/qa/prd-products-20261209T130341Z-master/backend-full-test.log`.
- Integração de produtos: 20/20 em `backend-products-test.log`; regras de pagamento, descontos e simulador: 24/24 em `backend-products-rules-test.log`.
- E2E Produtos e Serviços: 1/1 em `e2e-products-services.log`, incluindo isolamento entre organizações, validações, CRUD, estoque, pagamentos, descontos, simuladores e exclusão sem corpo.
- PostgreSQL QA em volume dedicado `doctorsale-prd-qa-20261209-pgdata`; rede interna sem egress durante os testes. As credenciais de seed são sintéticas.
- Não houve deploy, publicação, commit ou push.

## Correções exercitadas

- Concessão explícita das permissões `products.*` ao perfil Master padrão, sem ampliar os demais perfis (`0035_master_product_permissions`).
- Busca de produtos usa uma posição de parâmetro por ocorrência SQL.
- Campos opcionais de desconto da forma de pagamento assumem zero quando omitidos.
- Valores `numeric` de regras, políticas e simulador são serializados como números JSON.
- O hook HTTP aceita `DELETE` sem corpo, mantendo JSON obrigatório para mutações com corpo.
- Fixtures de produtos e regras acompanham a assinatura atual de `buildApp`, a seleção de perfil e as restrições de schema; IDs compartilhados entre cenários foram separados.

## Reconciliação de migration e fixture

Task `task_b2267a7263c0` / `ctx_ea56f0ae054e` alterou a migration 0035 e `backend/test/products.test.ts`, mas o worker não executou testes. A cópia da migration presente em `artifacts/qa/prd-products-20261209T130341Z-master/api-overlay-context/migrations/0035_master_product_permissions.sql` tem SHA-256 `a4bb074f47955007ef2c15376f4c31e3c7fe8d712b70b6a919115114bec6f566`, igual ao arquivo fonte atual. O arquivo de teste foi atualizado às 10:26:47 -03:00; o log focal de 20/20 foi gravado às 10:27:01 e o log completo de 125/125 às 10:34:52. Isso reconcilia a ordem temporal com o QA independente registrado acima, sem atribuir a execução ao worker nem usar o volume principal.

## Limites

Esta validação cobre localmente os fluxos aprovados de Produtos e Serviços. Não prova operação de produção, hosting, backups/RPO/RTO, escala, observabilidade em produção, integração real de pagamento ou outros módulos marcados como proposta, pendência ou Em construção. Esses estados permanecem conforme os documentos de produto.

Não usar o resultado como autorização para implantar. Uma chamada Compose sem `qa.env` chegou a associar o container de banco ao volume padrão `doctorsale-mvp-pgdata`; o serviço `migrate` iniciou e falhou antes de a API subir. O container de banco foi parado. Não verificamos nem alteramos diretamente o conteúdo do volume; não sabemos se alguma migration foi aplicada antes da falha. O estado do schema/dados do volume principal permanece incerto e requer reconciliação controlada antes de qualquer uso. Esta rodada posterior usou somente o volume QA dedicado, confirmado por `docker inspect`. Os relatórios anteriores invalidados continuam disponíveis em `artifacts/qa/prd-products-20261209T121243Z/AUDIT-REVIEW.md` e `artifacts/qa/prd-products-20261209T20261209T123107Z-safe/AUDIT-REVIEW.md`.
