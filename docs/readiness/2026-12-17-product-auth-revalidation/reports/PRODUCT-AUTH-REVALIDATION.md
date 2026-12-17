# Produtos e Serviços · revogação concorrente de autorização · 2026-12-17

## Escopo

Revisão estática de todas as rotas transacionais em `backend/src/products.ts`, comparando a validação de grants antes da transação com o lock compartilhado usado pela administração de perfis, usuários e grupos. Escopo de código: rotas de catálogo, estoque, categorias/famílias, importação/exportação, pagamento, descontos, cross-selling e simuladores. As rotas de arquivos mantêm seu helper específico `lockAndReloadFileAccess`.

## Achado e correção

Antes, várias rotas verificavam o principal carregado em `requireAuth` e entravam em `withTenant` sem sincronizar com a revogação administrativa. Uma revogação concorrente podia concluir antes da gravação, enquanto a rota continuava com o grant antigo.

O commit `8a6bb39296d33981fdf7a93146f98f1872ac4950` introduz `withProductAccess`: dentro da transação tenant-scoped, adquire `lockUserAccessForWrite`, recarrega o usuário/perfil/grants/visões, recusa usuário ou perfil inativo e revalida todos os grants requeridos pelo endpoint. A operação usa o principal atualizado até o commit. As rotas de leitura que usam transação também revalidam acesso. Campos/decisões de custo, estoque e acesso a arquivos agora são derivados do principal atual dentro da transação.

O catálogo de permissões não foi alterado. A chave `products.discount.approve` continua indisponível e a rota não ganha concessão. Requisitos e estados REC/PROP não foram reclassificados.

## Evidência

- `git diff --check` passou antes do commit.
- CI de push `50099152879` concluiu com sucesso em 5/5 jobs: backend Node 22/PostgreSQL 16 com typecheck, build e regressão completa; frontend; guards Compose e inventário de permissões; secret scan; builds OCI, SBOM, scans de vulnerabilidade e smoke de headers.
- O mesmo SHA foi lido na branch do PR #1, que permanece OPEN/DRAFT.

## Limites

CI geral confirma regressões existentes, mas não há um teste dedicado de interleaving que sincronize revogação e escrita de produto. A revisão é estática e focal; `semantic_authorization_reviewed:false` permanece. PRD-09–12 ainda têm lacunas funcionais descritas em `docs/qa/PRODUCT-AUTHORIZATION-REVIEW-20261214.md`. Nenhuma execução local de testes, mudança de servidor, banco, volume, EasyPanel, DNS, mockup, merge ou deploy foi feita.

O primeiro cliente permanece **NÃO LIBERADO** até fechar os gates gerais de autorização, requisitos/aceite, privacidade/retention, provedores, GATE-03 e GATE-04.
