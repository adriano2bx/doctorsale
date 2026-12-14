# Upload de arquivos de produto antes do parse — QA focal — 2026-12-14

## Escopo

Revisão do `POST /api/products/:productId/files`: o parser Fastify aceita `application/octet-stream` até 20 MiB. Antes da correção, autenticação e grant eram conferidos somente no handler, após o parse; a chamada ao scanner antecedia a verificação de existência do produto no tenant.

## Correção

- `preParsing` exige sessão e `products.files.manage`, valida o UUID e confirma o produto em consulta tenant-scoped antes de o parser materializar o corpo.
- O handler repete autenticação/grant e revalida a existência do produto após o parse, antes do scanner. Isso cobre revogação/removal concorrente durante a recepção.
- A inserção e a finalização existentes mantêm suas próprias verificações tenant-scoped antes de persistir metadados/bytes.
- O teste focal `backend/test/products-upload-preparse-auth.test.ts` verifica sessão ausente (401), grant ausente (403) e produto inexistente/outro tenant (404): zero parsings, chamadas ao scanner e chamadas ao storage. Também verifica desaparecimento entre a pré-validação e a revalidação: o corpo é parseado, mas scanner/storage não são chamados e a API responde 404.

## Evidência local

- Node 22: teste focal novo 4/4; junto com `products-files.test.ts`, TAP agregado 9/9.
- `npm run typecheck` no backend passou.
- CI push `49369977562` e PR `49369992760` passaram todos os cinco jobs: backend Node 22/PostgreSQL 16 (regressão completa), frontend, secret scan, guardas EasyPanel Compose e build OCI/SBOM.
- Sem dados de cliente ou paciente; IDs/arquivo do teste são sintéticos.

## Limites

Validação focal e CI oficial concluídas para este commit. Isso não prova stress concorrente, comportamento do proxy real, scanner comercial nem armazenamento S3. PR permanece sem merge e não houve acesso ou alteração no servidor/EasyPanel/serviços de produção. PRD-05 e a liberação do primeiro cliente continuam condicionados à homologação do scanner/storage e aos gates globais de produção.
