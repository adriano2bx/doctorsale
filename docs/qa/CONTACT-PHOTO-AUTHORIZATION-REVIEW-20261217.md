# CTT-13 · revisão focal de autorização de fotos · 2026-12-17

## Escopo

Leitura estática de `backend/src/contact-photos.ts`, `backend/src/private-object-deletion-worker.ts`, callsites em `backend/src/app.ts`, migration `0072_contact_photos.sql` e checks correspondentes em `backend/src/db-checks.ts`. Nenhum teste foi adicionado/executado; não houve acesso à produção, provedor S3, bucket ou dados reais.

## Evidências observadas

- `GET /api/contacts/:contactId/photo` exige `contact.read`, recarrega grants/visão sob lock de autorização, bloqueia o contato conforme `contact_view` e só seleciona metadados prontos no tenant atual. Os bytes são servidos com `Cache-Control: no-store`.
- `PUT` e `DELETE` exigem `contact.write`. O upload rejeita sessão/escopo fora do alvo no `preParsing` antes do buffer do corpo, valida PNG/JPEG/WebP por assinatura, tamanho e dimensões, e retorna indisponibilidade quando faltam object storage ou scanner antimalware no modo de produção.
- A conclusão do upload revalida usuário/grant/visibilidade e bloqueia a linha do contato; a troca de foto registra objetos S3 antigos na fila durável. A remoção segue a mesma fila.
- Migration 0072 restringe acesso por RLS/organização, limita uma foto pronta por contato e expande `sweep_stale_private_file_uploads()` para remover metadados `pending` S3 com mais de 10 minutos e enfileirar suas chaves. `PrivateObjectDeletionWorker` executa a limpeza no início e a cada 5 segundos, processando até 10 chaves por ciclo.
- Não identifiquei bypass de tenant, permissão ou `contact_view` neste recorte. Nenhuma permissão foi criada ou alterada; os rótulos REC/PROP permanecem inalterados.

## Limites e pendências

A revisão não prova concorrência em PostgreSQL real nem homologação de S3/ClamAV. CTT-13 continua PARCIAL por integração EasyPanel/provedor, consentimento/base legal/retenção e aceite; sincronização das fotos de canais segue não implementada, conforme o gap map. Isso não encerra `semantic_authorization_reviewed:false` nem a auditoria dos demais handlers.
