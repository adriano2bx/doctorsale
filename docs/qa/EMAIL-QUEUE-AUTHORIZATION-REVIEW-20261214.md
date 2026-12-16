# Revisão focal · autorização da fila Meus E-mails · 2026-12-14

## Escopo e método

Leitura estática de `backend/src/email-queue.ts`, migration `0043_email_queue.sql`, contrato `docs/contracts/LOCAL-EMAIL-QUEUE.md`, testes E2E existentes de fila/busca, requisitos EML-01–15 em REC §8 e decisões de integração. Nenhum teste foi executado nesta revisão.

## Resultado

- Todas as rotas lidas chamam `requireAuth` antes da consulta. Listagem, detalhe, motivos, tags e leitura exigem `conv.view` e recusam `conversationView=none`. Encerramento exige `conv.close`, recusa visão `none` e opera somente na caixa ativa do próprio usuário.
- Todas as consultas de item combinam `organization_id`, `owner_user_id` autenticado e conta ativa; itens de outra pessoa/organização retornam 404 genérico. A RLS reforça tenant. Chaves e FKs compostas protegem relacionamentos. A busca por nome do contato só compõe a consulta quando `contact.read` existe; endereços ambíguos não revelam nome por correspondência.
- O encerramento valida item recebido/aberto, versão opcional, motivo ativo e tag ativa do tipo `email` no tenant; histórico é append-only e a migration concede UPDATE apenas nas colunas necessárias. Auditoria não copia assunto/endereço/corpo.
- Não encontrei bypass de owner ou tenant no recorte estático. O comentário de módulo confirma que é caixa individual local, sem provedor real, credenciais ou rota pública de ingestão.

## Limites e gates

Isto não homologa envio/recebimento real, OAuth/IMAP/SMTP, caixas coletivas/Entrada/distribuição, anexos, integração do e-mail à conversa/protocolo ou retenção/purga de corpos e endereços. A migration registra retenção como não decidida e nenhum job de purga. Esses gates impedem tratar EML como pronto para primeiro cliente que dependa de e-mail. A revisão não avalia autorização semântica dos demais módulos; `semantic_authorization_reviewed:false` permanece.

## Revalidação contra revogação concorrente · 2026-12-16

`PATCH /api/email/items/:id/read` e `POST /api/email/items/:id/close` agora tomam o advisory lock compartilhado dentro da transação e recarregam usuário/perfil/grants antes de revalidar `conv.view` ou `conv.close`; encerramento mantém a validação de `conversationView` atual. Owner, tenant, estado do item e colunas alteradas permanecem limitados como antes. Nenhum grant/requisito foi alterado. Revisão estática; nenhum teste específico adicionado/executado localmente; CI da suíte existente não prova essa corrida.
