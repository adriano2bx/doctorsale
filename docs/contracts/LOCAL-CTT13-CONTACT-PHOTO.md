# Contrato local · CTT-13 foto do contato

Status: implementação local para requisito Validado. Não ativa canais externos nem promove CTT-12/CTT-13 a concluídos.

## Escopo

Upload manual de uma foto por contato. Não importar foto de WhatsApp/Instagram nem solicitar permissão ou credencial desses provedores. Sem nome de arquivo, metadado EXIF, OCR ou URL pública persistidos.

## Endpoints

- `GET /api/contacts/{contactId}/photo`: retorna o raster como `image/jpeg`, `image/png` ou `image/webp`, com `Cache-Control: no-store` e conteúdo inline. `404` sem foto ou contato visível; `401/403` por sessão/permissão.
- `PUT /api/contacts/{contactId}/photo`: corpo binário, `Content-Type` correspondente ao conteúdo real. Limite 5 MiB. Verifica assinatura do arquivo, MIME e ClamAV em ambiente configurado. `204` após persistência; `400` conteúdo incompatível; `413` excedeu limite; `415` formato não aceito; `422` malware; `503` storage/scanner indisponível.
- `DELETE /api/contacts/{contactId}/photo`: remove a referência autenticada e agenda remoção S3 pela outbox. `204` idempotente; `404` para contato inexistente/fora do tenant.

## Autorização e persistência

- GET exige `contact.read`; PUT e DELETE exigem `contact.write`. Tenant sempre deriva da sessão.
- Tabela tenant-scoped com RLS; nenhum objeto é público. Chave opaca aleatória, sem UUID do contato/organização no object key.
- Em `production`, falhar fechado sem S3 compatível e scanner; storage local só em `development`/QA sintético.
- Uma foto `ready` por contato; upload substitui a anterior atomicamente e encaminha objeto antigo S3 à outbox. Pending upload abandonado entra no sweeper após 10 min.
- Auditar somente ação e ID do registro; não gravar bytes, nome de arquivo, EXIF ou conteúdo da foto.

## Compatibilidade de transporte

- Fastify aceita corpo octet-stream apenas para PUT da rota de foto.
- Nginx precisa permitir 5 MiB nessa rota e 20 MiB nas rotas CTT-22 de documentos, mantendo `no-store`, `nosniff`, CSP e os demais cabeçalhos atuais.

## Verificação de aceite

Teste sintético de PNG/JPEG/WebP, rejeição de assinatura/MIME inválidos, limite, falha de scanner/storage, leitura autenticada, substituição, exclusão/outbox, permissão e isolamento de tenant; smoke pela porta web deve atravessar o limite do Nginx. Sem dados reais ou chamadas a provedores.
