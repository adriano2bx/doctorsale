# Contrato HTTP local · CTT-22 documentos

**Status:** contrato técnico local para implementação de requisitos já rotulados `Validado`; não é API pública nem aprovação de produção. Base `/api`; autenticação por sessão DoctorSale. Tenant vem da sessão, nunca do corpo/URL. O escopo integra `contact.read` + `contact.sensitive.read` para leitura e acrescenta `contact.write` para alteração. A resposta 404 não distingue objeto inexistente de objeto fora do tenant.

## Metadados e tipos

- `GET /api/document-types?ownerType=contact|company`: tipos ativos do tenant e proprietário solicitado. Exige `contact.read` e `contact.sensitive.read`; resposta inclui `Cache-Control: no-store`.
- `POST /api/document-types`: JSON `{ ownerType, name }`; exige `contact.write` e `contact.sensitive.read`; retorna `201 { id, ownerType, name, active }`.
- `PATCH /api/document-types/:id`: JSON `{ name?, active? }`; os dois campos são opcionais, mas ao menos um é obrigatório. Inativar não exclui nem oculta documentos já registrados.
- Defaults por Saúde/Negócios são materializados quando o tenant é criado. Tipos são configuráveis por proprietário (`contact`/`company`). Nomes de tipos não são gravados em auditoria.
- `GET /api/contacts/:id/documents` e `GET /api/companies/:id/documents`: `{ items: [{ id, ownerType, ownerId, documentTypeId, documentTypeName, name, mimeType, sizeBytes, expiresOn, createdAt, ocrStatus, ocrProgress }] }`; só metadados `ready`; respostas incluem `Cache-Control: no-store`.

## Arquivos

- `POST /api/contacts/:id/documents` e `POST /api/companies/:id/documents`: corpo binário `application/octet-stream`, cabeçalhos `X-File-Name` (nome codificado com `encodeURIComponent`), `X-Document-Type-Id` (UUID), opcional `X-Expires-On` (`YYYY-MM-DD`). Aceita PDF, PNG, JPEG e WebP até 20 MiB, confere assinatura do conteúdo e exige varredura antes de gravar.
- Resposta `201` é o item de metadados acima. A gravação remota reserva uma linha `pending` antes do PUT e a torna `ready` só após o PUT e a transação de finalização. Falha mantém reserva até o sweeper a enfileirar após 10 min.
- `GET /api/documents/:id`: metadados de um documento pronto; mesmo escopo de leitura e `Cache-Control: no-store`. `GET /api/documents/:id/content`: bytes autenticados com `Content-Disposition: attachment`, `Cache-Control: no-store` e `X-Content-Type-Options: nosniff`; nunca retorna URL de objeto e não pode ser armazenado por browser/proxy/cache intermediário. Tipos, listas, detalhe e conteúdo privado não podem ser armazenados por browser/proxy/cache intermediário.
- `DELETE /api/documents/:id`: exige `contact.write` e `contact.sensitive.read`; apaga metadados e, para S3, persiste a chave opaca na outbox na mesma transação. O worker remove bytes em segundo plano.
- `ocrStatus` é `not_configured`, `ocrProgress` é `null`. Nenhum conteúdo é submetido a OCR enquanto não houver decisão de privacidade, mecanismo e autorização.

## Erros relevantes

`400 validation_error`, `404 not_found`, `413 payload_too_large`, `415 unsupported_file_type|file_content_mismatch`, `422 malware_detected`, `503 private_storage_unavailable|malware_scan_unavailable`. Erros de storage não incluem resposta do provedor, chave, nome do objeto ou conteúdo. Sem scanner ou storage configurado, o fluxo de produção falha fechado antes de aceitar bytes.

## Limites deste contrato

Escopo inicial: documentos adicionados no card de contato/empresa. Histórico de anexos enviados/recebidos em Conversas, processamento OCR, notificações por vencimento e migração dos arquivos locais de Produtos são fases separadas. CTT-22 permanece parcial até interface e todos os fluxos da REC estarem completos; não usar dados reais sem provider/contrato, retenção/base legal e aceite da empresa.
