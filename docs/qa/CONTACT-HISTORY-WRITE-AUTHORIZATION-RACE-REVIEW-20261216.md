# Revisão focal de concorrência em gravações do histórico do contato · 2026-12-16

## Escopo

Leitura estática e correção de `PUT /api/contacts/:id/marketing-consent` (CTT-14) e `POST /api/contacts/:id/first-contact/remove` (CTT-15), em `backend/src/app.ts`. As rotas já exigiam `contact.write`, aplicavam tenant/RLS, `contactVisibilitySql` e bloqueio da linha do contato. A permissão e `contact_view`, porém, vinham do principal carregado antes da transação da mutação.

## Achado e correção

Uma revogação concorrente de permissão/visão por administração de usuário, perfil ou grupo podia ser serializada depois de `requireAuth`, mas antes da gravação. As duas rotas agora tomam `lockUserAccessForWrite` compartilhado dentro da transação, recarregam o acesso efetivo com `loadUserAccess`, exigem usuário e perfil ativos e `contact.write`, e usam o `contactView` recarregado para selecionar/lockar o contato. A trava permanece até o commit e usa o mesmo protocolo das gravações administrativas exclusivas.

Revisão de lock order: a trava global de autorização vem antes do `FOR UPDATE` do contato, igual às outras gravações de Contatos examinadas; administração de acesso não espera por essa linha de contato. Não houve alteração de grants, permissões do catálogo, payload, canal, idempotência ou histórico append-only.

## Evidência e limites

- A revisão foi estática; nenhum teste foi adicionado ou executado localmente nesta rodada.
- A regressão de CI já existente deve passar para o novo commit antes que a correção seja considerada validada.
- A correção cobre somente estas duas gravações e o interleaving com as alterações de acesso que usam o lock compartilhado/exclusivo. Não prova a auditoria global de autorização nem todos os caminhos concorrentes do produto.
- `semantic_authorization_reviewed:false` permanece correto. CTT-14/15 e o primeiro cliente permanecem PARCIAIS/NÃO LIBERADOS; os estados REC/PROP não foram promovidos.
- Sem uso de dados reais, acesso/escrita no servidor, EasyPanel, DNS, banco ou volumes; sem deploy ou merge.
