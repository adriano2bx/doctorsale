# Catálogo de tags · revogação concorrente de `access.manage`

Data: 2026-12-16  
Escopo: criação e edição em `backend/src/tags.ts`.

As mutações agora adquirem o lock compartilhado de acesso dentro da transação, recarregam usuário/perfil/grants e revalidam `access.manage` antes de criar/editar tags. Perfis/usuários inativos falham fechado. Tenant, valores fixos de cor por tipo, ownership do catálogo Flow, validação de nome/tipo/cor e auditoria permanecem.

Revisão estática; `git diff --check` passou. Nenhum teste local adicionado/executado; CI deste diff ainda pendente e não prova especificamente a interleaving. Nenhum grant ou requisito foi alterado. Revisão global incompleta, primeiro cliente NÃO LIBERADO e servidor/EasyPanel/DNS/banco/volumes intocados.
