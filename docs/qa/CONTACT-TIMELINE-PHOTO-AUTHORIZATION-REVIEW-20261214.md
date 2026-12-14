# Revisão focal · linha do tempo e foto privada de contatos · 2026-12-14

## Escopo e método

Leitura estática de `contact-timeline.ts`, `contact-photos.ts`, `contactVisibilitySql`, helpers de visibilidade de conversa, `PrivateObjectStore`/worker e migrations 0070–0072. Nenhum teste foi executado nesta revisão.

## Controles observados

- Linha do tempo requer `contact.read` e valida `contact_view` antes de consultar fontes de histórico. Atividades (que podem conter descrição livre) só são consultadas com `contact.sensitive.read`; razões do histórico são mascaradas sem essa permissão. Trechos de conversa só são consultados para `conv.view` e conversas dentro de `visibility()`; fontes não implementadas são indicadas sem consultar integrações.
- Foto exige `contact.read` para download e `contact.write` para substituição/remoção; cada caminho valida o contato no tenant e em `contact_view`. Entrada limitada a 5 MiB, PNG/JPEG/WebP validado por assinatura/dimensões; chaves são UUIDs opacos. Storage remoto requer object store e scanner antimalware; a promoção de upload revalida/serializa o escopo do contato antes de marcar o objeto como pronto.
- A tabela de fotos tem RLS tenant-scoped. Substituições e exclusões enfileiram remoção S3 transacionalmente; arquivos locais usam diretório restrito e remoção após confirmação. Upload S3 pendente que falhe na promoção permanece inacessível e é removido pela varredura/worker durável de objetos pendentes.

## Conclusão e limites

Não encontrei bypass de tenant, `contact_view` ou permissão nas rotas revisadas. A E2E existente cobre leitura/escrita/remoção mine/peer, mas esta revisão estática não adiciona prova de interleavings em foto nem valida o storage ou scanner comerciais. Integração, observabilidade e recuperação do storage final continuam gates de hosting; esta revisão não altera a classificação local nem conclui auditoria semântica global (`semantic_authorization_reviewed:false`).
