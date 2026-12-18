# CHT-01 · revalidação de acesso no chat interno legado

Data: 2026-12-16  
Escopo: leitura de participantes/histórico e envio de mensagem em `backend/src/internal-chat.ts`.

As rotas autenticadas agora tomam o lock compartilhado de autorização na transação, recarregam usuário/perfil/grants e revalidam `conv.chat` antes de consultar participantes/mensagens ou gravar. Usuário/perfil inativo falha fechado. Elegibilidade do par, tenant, idempotência e auditoria minimizada permanecem.

Limite funcional essencial: CHT-01 continua GATED, pois `conv.chat` permanece indisponível e a proposta de uso não foi aprovada. Esta mudança não habilita o chat, não altera grants nem transforma a implementação local em funcionalidade liberada. Revisão estática; `git diff --check` passou; nenhum teste foi adicionado/executado localmente e CI não prova a interleaving específica. Primeiro cliente continua NÃO LIBERADO; servidor/EasyPanel/DNS/banco/volumes intocados.
