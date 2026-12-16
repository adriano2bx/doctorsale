# CTT-17 / CTT-28 · revisão focal de revogação concorrente

Data: 2026-12-16  
Escopo: `PUT /api/contacts/:id/tags` e `PUT /api/contacts/:id/professional-tags` em `backend/src/contact-tags.ts`.

## Resultado

As duas mutações agora adquirem o lock compartilhado de acesso na transação, recarregam usuário, perfil, grants e `contact_view` e revalidam `contact.write` e `contact.sensitive.read` antes de bloquear o contato para escrita. A condição `contactVisibilitySql` usa a visão atual. Se usuário/perfil/grant forem inativados ou revogados antes do lock, a operação falha fechada; se a escrita adquirir o lock primeiro, a alteração concorrente de acesso aguarda o commit/rollback.

Tenant, ownership do contato pela visão efetiva, tipos de tag (`contact`/`professional`), inativação e preservação de vínculos históricos permanecem como estavam. Nenhuma permissão, grant, dado ou requisito foi alterado.

## Limites da evidência

Revisão estática do handler e da implementação compartilhada do advisory lock. `git diff --check` passou. Nenhum teste foi adicionado ou executado localmente; CI existente não demonstra especificamente a interleaving. `semantic_authorization_reviewed:false` permanece; CTT-17 e CTT-28 mantêm suas classificações e decisões pendentes no gap map. Primeiro cliente continua NÃO LIBERADO. Nenhum servidor/EasyPanel/DNS/banco/volume de produção foi alterado.
