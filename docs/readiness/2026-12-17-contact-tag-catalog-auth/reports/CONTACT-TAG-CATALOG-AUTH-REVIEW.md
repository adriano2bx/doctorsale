# Parecer focal · listagem de catálogos de tags

## Escopo e achado

Revisei `GET /api/contact-tags` e `GET /api/professional-tags` em `backend/src/contact-tags.ts`. Ambos exigiam `contact.sensitive.read` durante autenticação, mas consultavam `public.tags` sem recarregar usuário, perfil e grants dentro da transação. Uma revogação concorrente podia deixar o catálogo de tags disponível com autorização obsoleta.

As rotas de gravação já tinham lock e revalidação; não alterei seu comportamento.

## Correção

O helper focal agora aceita a lista de permissões a revalidar. Os dois GETs usam o lock compartilhado e recarregam o acesso atual dentro de `withTenant`, exigindo apenas `contact.sensitive.read`. O requisito `contact.write` segue obrigatório somente nas mutações.

## Evidência

O teste Fastify em `backend/test/access-routes.test.ts` modela um grant sensível presente no principal inicial e removido após o lock. Para ambos os endpoints, espera 403, verifica a aquisição do lock e garante que `public.tags` não é consultada.

Commit `c1d761b1cfaaba19ed9f94b49f4484e0cdd4a6aa`. CI push `50113500656` e PR `50113516172` passaram 5/5 jobs cada, incluindo backend com PostgreSQL, frontend, guards Compose, secret scan e build/scan OCI com SBOM e smoke do proxy.

## Limites

O caso de revogação usa pool mockado e não prova interleaving entre transações PostgreSQL reais. A revisão é limitada a esses dois endpoints e não altera `semantic_authorization_reviewed:false`. Nenhuma mudança em produção, servidor, banco, volumes ou deploy.
