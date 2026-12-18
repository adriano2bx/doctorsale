# Tags e encerramento · revalidação contra revogação concorrente · 2026-12-16

## Escopo

Revisão estática das rotas de tags de conversa, motivos de encerramento, regras de Flow vinculadas aos motivos/tags, prévia e encerramento individual, em lote e na Entrada em `backend/src/app.ts`.

## Alteração

Foi adicionado um helper que adquire o lock compartilhado de acesso, recarrega usuário ativo, perfil, grants, visões e escopos dentro da transação e valida as permissões requeridas. As rotas de leitura de catálogos e configuração, mutações de tags/regras e operações de encerramento usam esse estado atual antes de consultar ou gravar. Os filtros `visibility()` das rotas operacionais passaram a ser construídos a partir do escopo recarregado.

Os gates de produto e de permissão não foram alterados. Associação de motivo por canal, resposta rápida e pesquisa continuam com os rótulos REC/PROP existentes; este hardening não constitui aceite de produto nem habilita envio externo.

## Evidência e limites

`git diff --check` passou. Nenhum teste local foi adicionado ou executado. CI push `49762870633` e PR `49762879403` passaram 5/5 jobs cada, incluindo backend Node 22/PostgreSQL 16, frontend, secret scan, OCI/SBOM/vulnerability scans e guards Compose. As suítes existentes não demonstram especificamente o interleaving de revogação concorrente. A revisão cobre apenas as rotas listadas, não a auditoria semântica dos 262 handlers.

Sem alteração de produção, grants, permissões, deploy ou merge. `semantic_authorization_reviewed:false`; GATE-03/04 e gates externos permanecem abertos; primeiro cliente NÃO LIBERADO.
