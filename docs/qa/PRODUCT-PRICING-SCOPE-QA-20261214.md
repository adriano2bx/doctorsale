# Produtos · escopo do simulador de preços · 2026-12-14

## Correção

- A simulação sem categoria/família inclui somente políticas `value_range`.
- A simulação por categoria inclui políticas globais e daquela categoria; a simulação por família herda as políticas da categoria e inclui somente a família escolhida.
- Regras de pagamento específicas seguem o mesmo escopo: sem categoria/família entram somente regras globais; ao simular família, são herdadas as regras da categoria correspondente.
- IDs inválidos, inexistentes no tenant e combinações categoria/família incompatíveis são rejeitados antes da simulação.
- `discount_amount` é `numeric` no PostgreSQL e chega ao Node como texto decimal. A soma agora converte explicitamente para número antes de calcular o desconto, evitando concatenação textual e resultado `NaN`.
- Regras de pagamento também usam a categoria resolvida a partir da família.
- Contrato de criação: desconto fixo usa centavos inteiros; desconto percentual fica entre 0 e 100 com até duas casas decimais; valor mínimo/máximo do pedido usa centavos inteiros coerentes; limite por perfil e limiar de aprovação ficam entre 0 e 100; datas inválidas são rejeitadas. Entradas inválidas respondem 400.

## Evidência

- `backend/test/products-rules.test.ts`: 28/28, zero falhas, cancelamentos ou skips; inclui isolamento sem escopo, escopo por categoria, família com e sem categoria explícita, combinação incompatível e rejeição de valores monetários/datas inválidos.
- Node 22: `npm run typecheck` e `npm run build` passaram; `git diff --check` passou.
- Banco PostgreSQL 16 da stack QA local, com dados sintéticos. API e DB permaneceram saudáveis. O runner descartável foi removido.
- SHA-256 do código validado: `backend/src/products.ts` `eadb7d3384de0cadfc9686e372fc7977689157c4e3c4248ac20fdc251de2577a`; teste `backend/test/products-rules.test.ts` `32994dda7f29fecd5c35b81bdf306bc63b41aea0bf1dfe96005fd7630814447b`.

## Limites

- A suíte usa credencial administrativa no setup de tenants sintéticos; esta execução comprova a lógica HTTP/SQL, mas não substitui prova de isolamento com o papel runtime da aplicação.
- Os testes existentes deixam tenants de fixture com slug `test-prd-rules-*` no banco QA; são dados sintéticos. Não alterei nem limpei outros dados da stack.
- Não houve acesso de escrita ao servidor de produção, EasyPanel, aplicações existentes, GitHub remoto, commit, push ou deploy. A correção permanece apenas no worktree local.
- Não é aceite do cliente nem liberação para primeiro cliente. Revisão semântica global, CI oficial e os gates registrados no mapa continuam pendentes.
