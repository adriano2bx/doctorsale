# Parecer focal · autorização de presença do agente

## Achado

`GET/PUT /api/me/presence` validavam `conv.message` no principal carregado durante a autenticação, mas não recarregavam usuário, perfil e grants dentro da transação. Uma revogação entre autenticação e operação podia deixar a presença acessível ou mutável com autorização obsoleta.

## Correção

As duas rotas agora chamam `lockAndLoadCurrentAccess` dentro de `withTenant`, exigindo `conv.message` atual sob o lock compartilhado de acesso. A leitura limita explicitamente organização e usuário atuais; a gravação e o registro de auditoria usam a identidade recarregada.

## Evidência

Foi acrescentado teste Fastify em `backend/test/access-routes.test.ts`: o principal começa com `conv.message`, o pool mockado remove o grant após o lock e as rotas devem responder 403 sem SELECT/INSERT em `agent_presence`.

Commit: `847b6c334daf26283f76e9cbde7d63813872fc48` (branch `codex/prod-readiness-local`, PR #1).

CI push `50111094479` e PR `50111108567` passaram, 5/5 jobs cada; incluem testes backend/PostgreSQL, frontend, guards Compose, secret scan, build e scans OCI/SBOM, e smoke do proxy.

## Limites

O teste modela o ponto de revalidação com pool mockado. Não é prova de bloqueio ou ordenação real entre transações PostgreSQL concorrentes, nem uma auditoria semântica de todas as rotas e campos. Não altera `semantic_authorization_reviewed:false`. Sem acesso ou mudança no servidor, banco, volumes, DNS ou deploy.
