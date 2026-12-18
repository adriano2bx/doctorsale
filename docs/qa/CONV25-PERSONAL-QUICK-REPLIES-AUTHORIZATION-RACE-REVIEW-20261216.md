# CONV-25 · revalidação de permissão em mutações de respostas pessoais

Data: 2026-12-16  
Escopo: `POST`, `PUT` e `DELETE /api/personal-quick-replies` em `backend/src/personal-quick-replies.ts`.

As três gravações agora adquirem o lock compartilhado de autorização dentro da transação, recarregam usuário/perfil/grants e revalidam `conv.personal_quick_replies.manage` antes da mutação. Usuário/perfil inativo falha fechado. Ownership continua restrito a `owner_user_id` e organização; auditoria e tratamento de nomes duplicados permanecem iguais.

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado/executado localmente. CI do diff ainda não executado e, quando executar, não será evidência específica da interleaving. CONV-25 preserva seu status atual; `semantic_authorization_reviewed:false`, demais gates e primeiro cliente NÃO LIBERADO permanecem. Nenhuma alteração em servidor/EasyPanel/DNS/banco/volumes.
