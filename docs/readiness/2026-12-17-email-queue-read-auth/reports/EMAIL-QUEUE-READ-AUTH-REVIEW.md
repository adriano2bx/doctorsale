# Revisão focal: autorização de leitura da caixa de e-mail

## Achado

Quatro leituras autenticadas verificavam `conv.view` antes de abrir a transação. Uma revogação concorrente podia tornar obsoleto o perfil carregado: catálogos de motivos/etiquetas, fila e detalhe (incluindo corpo e endereço) ainda podiam ser consultados usando o principal anterior. A busca da fila também calculava acesso e visibilidade de contatos com as permissões anteriores.

## Correção

`GET /api/email/close-reasons`, `/api/email/tags`, `/api/email/queue` e `/api/email/items/:id` agora recarregam perfil, grants e visibilidade atuais sob o lock compartilhado de administração dentro da transação tenant-scoped. As consultas seguintes usam organização e usuário atuais; fila e contagens decidem a busca de contatos com grants/visibilidade atuais.

Foi adicionada regressão focal ao teste de rotas: a retirada simulada de `conv.view` entre autenticação e lock deve produzir 403 e impedir consultas ao catálogo, fila ou conteúdo.

## Evidência e limite

- Commit de código enviado ao branch do PR #1: `aca49dcd`.
- `git diff --check` passou antes do commit.
- A regressão foi adicionada, mas não executada localmente. O teste usa pool mockado e não demonstra a interleaving com PostgreSQL real.
- A conclusão é focal. Não substitui a revisão semântica de todos os handlers HTTP, nem valida ambiente publicado.
- Nenhuma alteração em servidor, EasyPanel, DNS, banco ou volumes; nenhum deploy.
