# Revisão focal · marcar lembrete de atividade como lido · 2026-12-16

## Escopo

Leitura estática de `POST /api/notifications/:id/read` em `backend/src/contact-activity-reminders.ts`, política efetiva via `loadUserAccess`, lock compartilhado de `lockUserAccessForWrite` e predicado `contact_view`. Nenhum dado real, servidor ou serviço externo foi usado.

## Achado e correção

O handler exigia `contact.read` e `contact.sensitive.read` e filtrava destinatário/visibilidade, mas usava o `Principal` obtido antes da transação. Uma revogação concorrente podia permitir que a escrita `read_at` usasse grants e `contact_view` obsoletos.

A mutação agora adquire o advisory lock compartilhado dentro de `withTenant`, recarrega usuário, perfil, permissões e visão, falha fechado para usuário/perfil/grant inativo e aplica a visão atual no `SELECT ... FOR UPDATE` do contato/notificação. O lock fica retido até o commit. A trava de linha continua serializando com mudança concorrente de gerente. Ownership por organização/destinatário e 404 para notificação fora de escopo permanecem.

## Limites

- Leitura estática; nenhum teste foi adicionado ou executado nesta revisão. O CI existente, quando rodar no candidato, não prova especificamente essa corrida.
- Nenhuma permissão, grant, regra de produto ou formato de resposta foi alterado.
- Lembretes seguem internos; não enviam mensagens por canal. CTT-21/C-08 permanecem PARCIAIS e `semantic_authorization_reviewed:false` continua.
- Sem merge/deploy ou alteração em servidor/EasyPanel/DNS/banco/volumes.
