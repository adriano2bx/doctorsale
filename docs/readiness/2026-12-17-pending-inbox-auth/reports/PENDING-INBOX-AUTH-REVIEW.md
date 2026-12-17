# Revisão focal: autorização da fila de conversas pendentes

## Achado

`GET /api/conversations/pendentes` verificava `conv.view` antes da transação e calculava a visibilidade com o perfil/scope da sessão. Uma revogação ou redução de canais/filas após autenticação podia deixar a consulta da fila e os dados associados do contato usando autorização obsoleta.

## Correção

A rota agora adquire o lock compartilhado de acesso e recarrega usuário, perfil, grants e escopos atuais dentro da transação tenant-scoped, antes de montar os filtros e consultar conversas. Organização/usuário atuais também são usados nos filtros e na projeção de campos próprios do ator.

Uma regressão focal simula retirada de `conv.view` após autenticação e exige 403 antes de consultar conversas/contatos.

## Evidência e limites

- Commit de código enviado ao PR #1: `85978cc`.
- `git diff --check` passou antes do commit.
- O teste é automatizado pelo CI; não foi executado localmente. Usa pool mockado e não prova interleaving PostgreSQL real.
- A correção cobre apenas a leitura de pendentes; não encerra a revisão semântica do inventário.
- Sem acesso ou alteração no servidor/EasyPanel/DNS/banco/volumes e sem deploy.
