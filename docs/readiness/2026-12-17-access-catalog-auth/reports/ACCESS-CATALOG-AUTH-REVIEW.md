# Revisão focal · autorização do catálogo de permissões

## Achado

`GET /api/access/catalog` verificava `access.view` no principal carregado antes do handler, mas devolvia o catálogo estático sem revalidar o grant no momento da resposta. Em uma revogação concorrente, a rota podia responder depois da retirada de `access.view`. O conteúdo exposto é metadado de permissões e níveis de visão, sem dados de tenant ou segredos; o impacto é limitado, mas a rota destoava das demais leituras de administração.

## Correção

A rota agora abre uma transação tenant-scoped e chama `lockAndLoadCurrentAccess` com `access.view` antes de retornar. A resposta e os marcadores de disponibilidade/grantabilidade permanecem idênticos. Não houve mudança em permissões, requisitos ou rótulos REC/PROP.

## Verificação e limites

- Regressão sintética em `backend/test/access-routes.test.ts`: o perfil Gestor possui inicialmente `access.view`; o mock revoga o grant após o lock e a rota deve responder 403.
- Código `f8d55a2`; CI do push/PR está em andamento. `git diff --check` passou antes do commit; o teste não foi executado localmente.
- O pool mockado confirma o fluxo do handler, não a interleaving entre transações PostgreSQL reais.
- Esta correção fecha apenas a rota do catálogo. `semantic_authorization_reviewed:false`, a revisão dos 262 handlers e os gates de primeiro cliente permanecem corretos.
- Nenhuma mudança em servidor, EasyPanel, banco, volumes, DNS, grants ou mockup.
