# CONV-24 · revalidação de permissão e escopo das respostas compartilhadas

Data: 2026-12-16  
Escopo: leitura por conversa, listagem administrativa, criação e edição em `backend/src/company-quick-replies.ts`.

As quatro rotas agora adquirem o lock compartilhado de acesso na transação e recarregam usuário/perfil/grants/canais/filas antes da consulta ou gravação. Revalidam `conv.message` ou `access.manage`; filtros e escrita usam `queueIds`, `queues.view_all` e `visibility()` atuais. A validação inicial de fila continua, com nova verificação efetiva sob lock na criação. Tenant, filas elegíveis, propriedade e auditoria permanecem.

Revisão estática; `git diff --check` passou. Nenhum teste local específico adicionado/executado; CI do diff pendente e sem prova da interleaving. CONV-24 mantém seu estado atual e qualquer decisão de interpolação segue pendente conforme REC/PROP. Auditoria semântica global incompleta e primeiro cliente NÃO LIBERADO. Servidor/EasyPanel/DNS/banco/volumes intocados.
