# CONV-12 e EML · revisão focal de revogação concorrente

Data: 2026-12-16  
Escopo: gravações de estado em `backend/src/conv-pending.ts` e `backend/src/email-queue.ts`.

## Resultado

As cinco operações abaixo agora serializam com mudanças concorrentes de acesso usando o lock compartilhado de autorização dentro da transação. Após adquirir o lock, recarregam usuário, perfil, grants e escopos atuais antes de autorizar a escrita:

- `POST /api/conversations/:id/pending`: revalida `conv.transfer`; aplica a visão/escopos atuais na leitura bloqueante da conversa.
- `POST /api/conversations/:id/resume`: revalida `conv.transfer`; aplica visão/escopos atuais na consulta de autorização e no fallback de corrida.
- `POST /api/conversations/pending-reminders/:id/read`: revalida `conv.view`; mantém a baixa limitada ao criador, tenant e pendência elegível.
- `PATCH /api/email/items/:id/read`: revalida `conv.view`; mantém ownership da caixa, tenant e estado elegível.
- `POST /api/email/items/:id/close`: revalida `conv.close` e a visão de conversa atual; mantém ownership, tenant, validação de estado/versão/motivo/tag e auditoria minimizada.

Usuário inativo retorna 401 e perfil inativo ou grant removido falha fechado. Nenhuma permissão, grant, requisito de produto, integração ou dado de negócio foi alterado. O lock permanece até commit/rollback da transação.

## Limites da evidência

Revisão estática do fluxo e do SQL, incluindo comparação com `lockUserAccessForWrite` e os escritores de acesso. `git diff --check` passou. Nenhum teste foi adicionado ou executado localmente; a suíte existente no CI não prova especificamente a interleaving entre revogação e gravação. O parecer não homologa envio real de mensagens/e-mails nem fecha a revisão semântica global, marcada `semantic_authorization_reviewed:false`.

CONV-12 mantém sua classificação atual e gates de canal/provedor/aceite. EML continua GATED por integração real e operação. Primeiro cliente continua NÃO LIBERADO. Nenhum servidor, EasyPanel, DNS, banco ou volume de produção foi alterado.
