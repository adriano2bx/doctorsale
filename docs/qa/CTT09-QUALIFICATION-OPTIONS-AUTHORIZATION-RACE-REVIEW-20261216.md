# CTT-09 · revalidação de acesso às listas de qualificação

Data: 2026-12-16  
Escopo: criação, edição e exclusão de opções de status, origem, relacionamento e categoria em `backend/src/contact-qualification-options.ts`.

As três mutações agora adquirem o lock compartilhado de acesso dentro da transação, recarregam usuário/perfil/grants e revalidam `access.manage` antes da operação. Isso serializa com revogação/inativação concorrente de acesso. Renomear opção continua atualizando os contatos e o estado de `active` dentro da mesma transação; regras de opções padrão, valores já usados, tenant e auditoria permanecem.

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado/executado localmente; CI do diff ainda pendente e não prova especificamente a interleaving. Status, requisitos, decisões e grants não foram alterados. Auditoria semântica global incompleta; primeiro cliente NÃO LIBERADO. Nenhuma mudança no servidor/EasyPanel/DNS/banco/volumes.
