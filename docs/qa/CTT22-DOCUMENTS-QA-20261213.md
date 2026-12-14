# CTT-22 · documentos CRM · QA local · 2026-12-13

## Implementado

- Migration `0071_contact_company_documents.sql`: tipos configuráveis por tenant/owner, defaults distintos para Saúde e Negócios, documentos vinculados a contato ou empresa, RLS, FKs compostas, validade, estado `pending/ready` e OCR explicitamente `not_configured`.
- Rotas autenticadas para catálogo de tipos, listar/enviar por contato/empresa, metadados, download autenticado e remoção. Leitura e mutação requerem `contact.sensitive.read`; mutação exige também `contact.write`. IDs de tenant vêm apenas da sessão.
- Upload de PDF, PNG, JPEG ou WebP até 20 MiB, conferência de assinatura, scanner fail-closed quando storage de produção estiver configurado, nomes/chaves opacos e download como anexo com `nosniff` na borda web. Exclusão S3 usa a outbox existente; uploads `pending` entram no sweeper após 10 minutos.
- UI na seção Documentos do card de contato e empresa: tipos, arquivo, validade, listagem, download, exclusão e indicação visual de vencido/próximo de vencer. Sem permissão sensível, UI e API não expõem documentos.

## Verificação

- Migração `0071` aplicada no PostgreSQL 16 descartável; migrations/seed concluídos. `db-checks`: 92/92, incluindo RLS, privilégios, gatilho de defaults e outbox.
- `npm run typecheck` do backend passou; Docker build da API passou com Node 22; build TypeScript/Vite da web passou.
- E2E API `ctt22-documents.test.mjs`: 2/2 (contato e empresa, upload/download/remoção, bloqueio de perfil sem permissão e isolamento entre tenants). Arquivos apenas sintéticos.
- E2E visual `contact-drawer-ui.test.mjs`: 10/10; inclui catálogo, criação de tipo, formulário de upload e regressão de edição do contato. A execução exigiu um polyfill de WebSocket de teste por o host ter Node 20; build e runtime de aplicação foram Node 22.
- Smoke HTTP da web: `GET /` respondeu 200 e confirmou `X-Content-Type-Options: nosniff` e os demais cabeçalhos de segurança configurados.
- `git diff --check` passou.

## Limites e situação

CTT-22 passa de `AUSENTE` para `PARCIAL`. OCR/progresso percentual não foram implementados; o estado segue `not_configured` sem enviar conteúdo a terceiro. O alerta é visual no card, sem agendamento/notificação. Configuração e runtime de provedor S3/ClamAV em EasyPanel, retenção, revisão legal/base de tratamento e migração dos arquivos locais de Produtos não foram validados. Upload de documentos reais permanece bloqueado até esses gates e aceite da primeira empresa. Nenhuma alteração foi feita no servidor, em serviços existentes, GitHub ou deploy.

## Execução descartável

Compose exclusivo `ctt22docs20261213`, porta `18322`, banco/volume próprios. O script geral `verify-local.sh` chegou a DB checks e suíte API (106 pass, 0 fail), mas interrompeu no harness da UI quando Node 20 não tinha `WebSocket` global. Após fornecer polyfill no harness e corrigir um seletor CSS que conflitou com `.contact-form`, a suíte visual focal passou 10/10. O Compose exclusivo permaneceu separado dos serviços preexistentes e foi parado após a validação; seus volumes de QA foram preservados.
