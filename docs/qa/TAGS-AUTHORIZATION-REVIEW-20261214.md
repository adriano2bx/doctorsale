# Revisão focal · catálogo e aplicação de tags · 2026-12-14

## Escopo e método

Leitura estática de `backend/src/tags.ts`, `contact-tags.ts`, `contact-operations.ts`, rotas de tags em `app.ts`, usos em `email-queue.ts` e `flows.ts`, migrations `0008`, `0009`, `0079`, `0082`, além de REC §9/§11 e PROP §6. Nenhum teste foi executado nesta revisão.

## Achados

- O catálogo GET requer sessão e `access.view`; criação/edição/inativação requer `access.manage`. O CRUD é limitado pela organização via `withTenant` e pela RLS de `public.tags`; não existe operação de exclusão. Tags Flow são recusadas no catálogo genérico e gerenciadas pela seção Flows. Tags Contato/Profissional têm cores fixas teal/roxa. Não identifiquei bypass de tenant nas rotas lidas.
- Aplicações de tags possuem gates diferentes: Conversa usa `conv.tag.apply`; Contato/Profissional usam `contact.sensitive.read`; e-mail usa gates do mailbox e restringe IDs ao tipo `email`; Flow usa `flow.edit` e restringe tipo `flow`. As consultas verificam tag ativa quando aplicável e combinam organização/tipo/ID.
- REC §9 item 6 e PROP §6 especificam permissão por tipo/“quem pode aplicar”. A aplicação de contato/profissional atualmente acoplada a `contact.sensitive.read` não representa uma permissão específica de aplicar tags. A autorização por tipo continua pendente na matriz e não deve ser inferida como aprovada. Tags de IA também não têm, nesta revisão, fluxo de classificação/edição auditado.

## Conclusão e limites

Não encontrei exposição cross-tenant no recorte estático, mas o permissionamento de aplicação por tipo está incompleto frente à matriz. Não alterei chaves de permissão nem comportamento por não haver decisão aprovada para resolver esse desenho. Recomenda-se manter a funcionalidade de aplicação de tags fora do escopo liberado ao primeiro cliente até decisão/implementação/testes da matriz por tipo. Isto é somente uma revisão focal: revisão semântica global permanece `false`.
