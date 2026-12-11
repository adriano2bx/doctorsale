# Contrato técnico local · Produtos e Serviços · ciclo de vida (PRD-08)

Status deste documento: **contrato técnico local**. Não altera o status de nenhum requisito do produto.
Requisito de origem: PRD-08 · Descontinuar, reativar e excluir item (`Validado`, `docs/product/recursos-e-configuracoes.md` §8.8), com C-07 (§9) e a decisão de ciclo de vida em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`.
Evidências: `artifacts/qa/products-lifecycle-prd08-20261210/REPORT.md`.
Produtos e Serviços **continua parcial**. Esta fatia não declara o módulo completo nem a produção global pronta.

## 1. O que esta fatia entrega

| Requisito | Entregue | Limite |
|---|---|---|
| PRD-08 · Descontinuar | `PATCH /api/products/:id/status` com `active=false` (permissão existente `products.inactivate`). O item continua listado, com status "✕ Inativo" e com histórico preservado. A UI ainda não aplica o esmaecimento nem o filtro "Descontinuados" da REC §8.8. | Sem efeito em ofertas, orçamentos ou pedidos, porque essas entidades não existem no runtime. |
| PRD-08 · Reativar | Mesma rota com `active=true`. | Idem. |
| PRD-08 · Excluir | `DELETE /api/products/:id`, com permissão `products.delete` (deny-by-default), somente se o item nunca foi usado. Confirmação no navegador. | Só bloqueia referências que existem hoje (ver §3). |
| C-07 | Item usado não é apagado; a API responde 409 `product_in_use` e o banco impede o `DELETE` direto (FK `RESTRICT`). | Ver §3 sobre orçamentos e pedidos. |

Não entregue: ofertas e orçamentos, ORC-07, FLW-12, integração com ERP, pedidos reais, exclusão de categoria ou família.

## 2. Modelo de dados (migration 0050, append-only)

- `products.ever_used` (existente desde 0032) passa a ser mantido pelo banco:
  - trigger `AFTER INSERT` em `product_stock_movements` (`product_id`), `product_cross_selling` (`source_product_id` e `target_product_id`) e `lst_list_items` (`product_id`) marca `ever_used = true`;
  - backfill marca os itens já referenciados.
- `access_profile_permissions`: CHECK expandido com `products.delete`. Concessão inicial somente a perfis `is_master = true` existentes. Trigger `access_master_products_delete` concede a permissão a Master criado depois (mesmo padrão de `channels.manage`, 0006). Nenhum outro perfil recebe a permissão.
- Nenhuma tabela nova, nenhum grant novo, nenhuma alteração de migration anterior.

## 3. Quem pode consumir o item (rastreado no código e nas migrations)

| Tabela | Como referencia `products` | Gatilho de uso | Bloqueio na exclusão |
|---|---|---|---|
| `product_stock_movements` | `product_id`, FK `RESTRICT` | Saldo inicial no cadastro (com estoque > 0) e ajuste de estoque | Sim (EXISTS + `ever_used` + FK) |
| `product_cross_selling` | `source_product_id` e `target_product_id`, FK `RESTRICT` | Criação de vínculo (origem ou destino) | Sim |
| `lst_list_items` (DSP-LST) | `product_id`, FK `RESTRICT` | Inclusão do item em lista | Sim |
| `product_files` | `product_id`, FK `RESTRICT` | Upload de arquivo do item | Bloqueio separado: 409 `product_has_files` (não apaga arquivo em disco) |

Não existem no runtime tabelas de orçamento, pedido, proposta ou oferta que referenciem `products`. A verificação de "nunca usado" cobre apenas as referências acima. **Quando orçamentos ou pedidos forem implementados, a checagem precisa ser estendida no mesmo commit**, senão a exclusão ficaria liberada indevidamente. Essa condição é gate, não está resolvida aqui.

## 4. Regra de exclusão (`backend/src/products.ts`)

1. `need(products.delete)`: sem a permissão, 403, sem tocar no banco.
2. `SELECT ... FOR UPDATE` do item no tenant: inexistente ou de outra organização, 404.
3. Se `ever_used = true` ou existir referência em `product_stock_movements`, `product_cross_selling` ou `lst_list_items`, 409 `product_in_use`.
4. Se existir `product_files`, 409 `product_has_files`.
5. `DELETE` do item e auditoria `product_deleted`, na mesma transação. 204.

Concorrência: o `FOR UPDATE` na linha do item e o lock de FK da inserção de referência se bloqueiam mutuamente. Uma referência que chega durante a exclusão espera o commit e falha pela FK, ou já está visível e a exclusão responde 409. Não há item órfão. Verificado por teste com transação concorrente não confirmada.

## 5. Campo na API

`GET /api/products` e as respostas de criação, edição e status trazem `everUsed`. Valor ausente é tratado como `true` (fail-closed). A UI só mostra "Excluir" com `everUsed === false` e `products.delete`; o backend reconfirma.

## 6. Decisões tomadas nesta fatia (para revisão do coordenador)

1. **Saldo inicial conta como uso.** Item cadastrado com estoque > 0 gera movimento e fica não excluível. Motivo: o movimento é histórico do item. Item cadastrado com estoque 0 pode ser excluído enquanto não for usado. Se o produto quiser outro critério, muda-se a regra com nova decisão.
2. **Arquivo bloqueia exclusão** (409) em vez de apagar arquivos em cascata. Evita arquivo órfão ou apagamento sem trilha.
3. **`ever_used` é pegajoso.** Remover um vínculo de venda cruzada não limpa o flag.
4. **Permissão `products.delete` só para Master.** Nenhum perfil ou usuário do runtime principal recebe a permissão nesta fatia.

## 7. Fontes e testes

- Migration: `backend/migrations/0050_products_lifecycle_delete.sql`.
- API e permissões: `backend/src/products.ts`, `backend/src/permissions.ts`.
- Testes com `app.inject` e PostgreSQL descartável: `backend/test/products-lifecycle.test.ts` (13 casos) e verificação de migration `artifacts/qa/products-lifecycle-prd08-20261210/scripts/migrate-verify.mjs` (12 verificações).
- Fixture de navegador com API mockada (CDP): `tests/e2e/products-lifecycle-ui.test.mjs` (6 casos). **Não é prova de backend.**
- UI: `frontend/src/Products.tsx`. Botões "Descontinuar", "Reativar", "Excluir" e confirmação com `window.confirm`.
