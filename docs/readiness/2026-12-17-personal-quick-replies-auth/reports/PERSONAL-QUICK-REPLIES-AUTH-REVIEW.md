# Parecer focal · respostas rápidas pessoais

## Achado

`GET /api/personal-quick-replies` exigia `conv.personal_quick_replies.manage` no principal da sessão, mas consultava os textos sem recarregar o grant dentro da transação. Uma revogação concorrente podia permitir leitura com autorização obsoleta.

## Correção

A listagem agora adquire o lock compartilhado de acesso, recarrega usuário/perfil/grants e usa a identidade atual na consulta. A cláusula continua limitando os dados à organização e ao próprio usuário. As rotas de mutação já revalidavam o mesmo grant e não foram alteradas.

## Evidência

Regressão Fastify em `backend/test/access-routes.test.ts` simula a revogação após autenticação; espera 403 e verifica que a consulta a `public.personal_quick_replies` não ocorre.

Commit `da260dd49bff57ac7fcd7af0f0c1337d76ca2a34`. CI push `50117052422` e PR `50117062838` passaram 5/5 jobs cada, incluindo regressão backend/PostgreSQL, frontend, Compose, secret scan, builds/scans OCI e smoke do proxy.

## Limites

O teste usa pool mockado e não prova concorrência entre transações PostgreSQL reais. A revisão é focal e não fecha o inventário de autorização (`semantic_authorization_reviewed:false`). Nenhuma alteração em produção, banco, volumes ou deploy.
