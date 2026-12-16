# Conversas, mensagens e requisição · revalidação contra revogação concorrente · 2026-12-16

## Escopo

Rotas em `backend/src/app.ts`: listagem/detalhe/timeline de conversas; aceite; envio simulado de mensagem e resposta; atualização simulada de entrega e retry; leitura/escrita da requisição.

## Alteração

As rotas recarregam usuário ativo, perfil, grants, visão de conversa, permissões auxiliares e escopos de canais/filas sob lock compartilhado dentro da transação. Filtros `visibility()` passaram a usar essa autorização atual. O envio simulado recebe e revalida o grant específico (`conv.message` ou `conv.simulate`); leitura de requisição decide `contact.sensitive.read` depois da recarga e antes de selecionar dados de saúde; escrita exige grants atuais de requisição e dado sensível.

O modo de canal continua simulado e não envia mensagens externas. Nenhum grant, estado REC/PROP ou classificação funcional foi alterado.

## Evidência e limites

Revisão estática do diff e `git diff --check`; nenhum teste local foi adicionado ou executado. CI deste diff está pendente; as suites existentes não provam especificamente a interleaving de revogação. O parecer é focal, não conclui a auditoria semântica dos 262 handlers.

Sem alteração de produção, merge ou deploy. `semantic_authorization_reviewed:false`; GATE-03/04 e aceites externos permanecem abertos; primeiro cliente NÃO LIBERADO.
