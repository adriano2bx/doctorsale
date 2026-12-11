# Revisão coordenada · Produtos e Serviços · 2026-12-09

## Decisão

Aceite focal da entrega `task_69d03832d39c` / `ctx_fc0629f692a3` para correção do contrato de escrita/validação de SKU, regressões de UI e alinhamento do drawer no estado capturado. Este parecer libera a sequência PRD-05, sem declarar o módulo Produtos completo.

## Evidência conferida

- Orca reportou `worker_done`, outcome `succeeded`.
- `artifacts/qa/products-module-prd-fix-20261209/MANIFEST.md` registra build/typechecks, validação pura backend 16/16 e E2Es de browser 12/12 em Node 22; integração de rotas com banco não foi executada.
- `SHA256SUMS-r3.txt`: 86 entradas verificadas, abrangendo as 79 imagens e auxiliares. A referência preservada continua no SHA-256 esperado `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
- Inspeção de `backend/src/products.ts`: produto exige SKU; serviço aceita omissão; formato é validado e índice único por organização produz `409 duplicate_sku`; PUT persiste os campos de cadastro. A validação de rota/backend em PostgreSQL segue sem evidência deste ciclo.
- Inspeção de `frontend/src/Products.tsx` e contrato atualizado: SKU de produto bloqueado no cliente, conflito recuperável e proteção contra gravação acidental de estoque/capacidade sem permissão.
- Capturas corrigidas `screenshots/visual-review-r2/app-products-edit-desktop.png` e `...mobile.png` mostram drawer estável e opaco após a animação. As capturas iniciais foram preservadas e explicitamente identificadas como feitas durante a transição CSS.

## Limites que continuam abertos

- `products-services.test.mjs` e `backend/test/products.test.ts` não foram executados contra banco descartável isolado. Não inferir sucesso de rota apenas de validação pura ou browser fixture.
- PRD-05 ainda não tem upload, leitura/download, storage privado nem UI; a implementação agora segue na Task dependente `task_bcc7222f3d21`.
- A seção de Cross-selling do drawer mostrada no HTML v2.6.1 ainda aparece como modal fora do drawer na tela local. Task sequencial `task_9efc0462fca2`, dependente de PRD-05, foi criada para alinhar sem concorrência.
- Produção real permanece condicionada aos gates anotados de antimalware, retenção, backup, storage, identidade, hosting e integração; nenhum foi aprovado ou contornado.

## Escopo do aceite

O aceite comprova somente os artefatos/validações listados nesta revisão. Não equivale a pixel-perfect global, suíte integrada de banco, aprovação do conjunto PRD-01–12, segurança operacional de produção nem prontidão de deploy.
