# Arquivos privados de produtos sem cache · 2026-12-16

## Achado e correção

Os GET `GET /api/products/:productId/files` e `GET /api/products/files/:fileId/content` dependiam do `Cache-Control: no-store` configurado no Nginx do frontend. O handler da API não declarava essa política por conta própria. Isso deixava o contrato frágil para chamadas internas ou para outro proxy.

Agora ambos os handlers enviam `Cache-Control: no-store`. A resposta de conteúdo continua como attachment e mantém `X-Content-Type-Options: nosniff`. O contrato HTTP, o E2E via proxy e um teste direto de handler foram atualizados.

## Validação

- Fastify `inject` direto, sem Nginx, checou metadados e bytes: **1/1** passou.
- `npm run typecheck` passou localmente.
- `git diff --check` passou.
- A máquina local executa Node **20.19.2**, abaixo do mínimo do pacote (Node 22); esses resultados locais são smoke checks e não substituem validação na versão suportada. A regressão E2E via proxy foi adicionada e aguarda a CI Node 22.

## Limites

Não foram usados dados reais nem storage/antimalware comercial. Esta correção reduz cache acidental da resposta; não homologa fornecedor, retenção, base legal ou ambiente público. Primeiro cliente continua **NÃO LIBERADO**; servidor/EasyPanel intocados.
