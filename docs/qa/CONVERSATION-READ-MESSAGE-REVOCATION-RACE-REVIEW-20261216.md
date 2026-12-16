# Conversas, mensagens e requisição · revalidação contra revogação concorrente · 2026-12-16

## Escopo

Rotas em `backend/src/app.ts`: listagem/detalhe/timeline de conversas; aceite; envio simulado de mensagem, resposta e inbound; atualização simulada de entrega e retry; leitura/escrita da requisição.

## Alteração

As rotas recarregam usuário ativo, perfil, grants, visão de conversa, permissões auxiliares e escopos de canais/filas sob lock compartilhado dentro da transação. Filtros `visibility()` passaram a usar essa autorização atual. Envio/resposta/inbound/retry simulados recebem e revalidam os grants específicos; leitura de requisição decide `contact.sensitive.read` depois da recarga e antes de selecionar dados de saúde; escrita exige grants atuais de requisição e dado sensível.

O modo de canal continua simulado e não envia mensagens externas. Nenhum grant, estado REC/PROP ou classificação funcional foi alterado.

## Evidência e limites

Revisão estática do diff e `git diff --check`; nenhum teste local foi adicionado ou executado. CI push `49764806494` e PR `49764818301` passaram 5/5 jobs cada, incluindo backend Node 22/PostgreSQL 16, frontend, secret scan, OCI/SBOM/vulnerability scans e Compose guards. As suites existentes não provam especificamente a interleaving de revogação. O parecer é focal, não conclui a auditoria semântica dos 262 handlers.

Sem alteração de produção, merge ou deploy. `semantic_authorization_reviewed:false`; GATE-03/04 e aceites externos permanecem abertos; primeiro cliente NÃO LIBERADO.
