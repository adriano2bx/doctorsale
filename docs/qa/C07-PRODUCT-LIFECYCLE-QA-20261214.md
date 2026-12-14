# C-07 / PRD-08 · ciclo de vida de Produtos · 2026-12-14

## Resultado

O teste original `backend/test/products-lifecycle.test.ts` passou em Node 22 com PostgreSQL 16 e migrations 0001–0085: **13/13**, sem falhas ou skips.

A cobertura inclui autenticação e escopo entre tenants, perfil sem `products.delete`, item usado que não pode ser excluído mas pode ser descontinuado/reativado, item nunca usado excluído e auditado, proteção de arquivos e referências de cross-selling, e uma corrida em que o movimento de estoque concorrente é confirmado e faz a exclusão responder 409.

TAP: `artifacts/qa/c07-products-20261214/products-lifecycle.tap`
SHA-256: `0c4248cf1c6c7b85d5a17eef15898ef38f9fa539b668f08e431cf63108630f21`

## Limites e decisão de classificação

O endpoint `DELETE /api/products/:id` checa `ever_used` e referências existentes sob lock; somente o Master executa a exclusão. `PATCH /status` mantém descontinuação/reativação. A suíte usa `DATABASE_URL` privilegiada para fixtures e conexão do app de teste; não prova execução com o role de runtime PostgreSQL `doctorsale_app`.

O C-07 segue **PARCIAL**. Tipos de atividade também registram uso e recusam exclusão; tags não têm exclusão definitiva. Configuração de Flows não permite excluir definições/etapas, inclusive não usadas, e a política de ciclo de vida ainda não foi auditada em todos os catálogos.

## Isolamento

Projeto Compose QA exclusivo `doctorsale-c07-product-qa-20261214`, dados sintéticos, volumes e sub-redes próprios. Containers e redes removidos por nome de projeto; volumes sintéticos preservados. Nenhum container preexistente, servidor, EasyPanel ou serviço de produção foi alterado.
