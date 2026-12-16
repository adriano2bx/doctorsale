# Revisão de autorização · Produtos e Serviços · 2026-12-14

## Escopo

Leitura estática das 40 rotas registradas em `backend/src/products.ts`, catálogo em `backend/src/permissions.ts`, cobertura de testes e itens PRD-01–12 da REC. Esta revisão não altera permissões nem estados da matriz e não é pentest ou aceite de cliente.

## Controles observados

- Rotas de catálogo usam `requireAuth`, permissões específicas por operação e consultas limitadas por `organization_id`. Leitura, criação, edição, inativação e exclusão usam grants separados; `products.delete` é Master-only. Cadastro e edição validam categoria/família no mesmo tenant.
- `products.cost.view` controla projeção e gravação de custo/margem; ausência da permissão omite os campos da resposta/exportação e recusa escrita explícita. `products.stock.view` controla a apresentação de estoque/capacidade; `products.stock.adjust` controla ajustes e configurações.
- Exportação exige `products.view` e `products.export`, é limitada a 50 mil registros, usa `no-store` e auditoria de contagem/filtros; colunas financeiras e de estoque são condicionais às permissões próprias.
- Importação exige `products.create` e `products.import`, é create-only, valida arquivo/categorias/famílias/SKUs antes do commit e não importa custo ou estoque. Auditoria não registra linhas ou valores.
- Políticas e regras de pagamento usam `products.discount.manage` e `products.payment.manage`; simuladores leem somente configurações ativas do tenant. A simulação combinada seleciona regras globais e do escopo categoria/família informado, sem cruzar escopos, e deriva o teto de desconto do perfil autenticado, nunca de um perfil informado no corpo.
- O endpoint `/api/products/discount-approvals` chama `need(p, 'products.discount.approve')` antes de validar ou gravar. A chave permanece `grantable: false`; a suíte `tests/e2e/proposal-permissions.test.mjs` verifica negação inclusive para grant legado. A rota ainda criaria aprovação imediata pelo próprio ator se a permissão fosse habilitada, sem pedido vinculado ou segundo aprovador. Portanto mantê-la indisponível é controle de segurança necessário; não habilitar a sugestão.

## Evidência existente e limites

- `scripts/check-permission-references.mjs`: 71 permissões declaradas, 55 grantáveis, 15 indisponíveis e uma Master-only; sem referência backend inesperada ausente. É um checker heurístico, não revisão semântica.
- `products-integration.test.ts`, `products-rules.test.ts`, `products-lifecycle.test.ts`, `products-cost-access.test.mjs`, `products-import-browser.test.mjs`, `products-payment-settings-ui.test.mjs` e `proposal-permissions.test.mjs` cobrem fatias de produto. A revalidação integrada em `artifacts/qa/20261214T112453Z/` incluiu suíte backend e E2E sintéticos; nesta revisão não executei testes novos.
- PRD-09–12 continuam PARCIAIS no mapa: condições de pagamento e simulação não estão conectadas a pedido persistido/cobrança; aprovação por supervisor não tem workflow seguro e vinculado; o simulador não substitui orçamento/pedido real. PRD-10 ainda conflita com a permissão sugerida e indisponível `products.discount.approve`.
- A leitura estática não prova a matriz completa de perfis/ações, concorrência em todos os endpoints, comportamento visual de cada permissão ou aplicação em organizações clientes. PRM-R10 continua parcial para documentos e a revisão global de autorização permanece aberta.

## Resultado

Não encontrei bypass de tenant ou de custo/estoque nesta família. Não alterei grants, propostas nem classificações. Aprovação de desconto e uso financeiro persistido permanecem bloqueadores funcionais de produção; não habilitar `products.discount.approve` até existir fluxo que exija pedido vinculado e aprovação independente.

## Adendo · cache de anexos privados · 2026-12-16

Os handlers da lista de arquivos de produto e do download agora definem `Cache-Control: no-store` diretamente, além do cabeçalho no proxy. O teste direto de Fastify `products-upload-preparse-auth.test.ts` verificou metadados e bytes (1/1 em Node 20.19.2); typecheck local passou. CI Node 22/PostgreSQL 16 do commit `c515c3d` passou 5/5 jobs em push `49695115861` e PR `49695123334`, incluindo backend completo e build/scan OCI/SBOM. Relatório: `docs/qa/PRODUCT-FILES-PRIVATE-CACHE-QA-20261216.md`. Isso não fecha a homologação de storage, retenção nem a revisão semântica global.
