# Revisão focal · autorização do catálogo de permissões

## Achado

`GET /api/access/catalog` verificava `access.view` no principal carregado antes do handler, mas devolvia o catálogo estático sem revalidar o grant no momento da resposta. Em uma revogação concorrente, a rota podia responder depois da retirada de `access.view`. O conteúdo exposto é metadado de permissões e níveis de visão, sem dados de tenant ou segredos; o impacto é limitado, mas a rota destoava das demais leituras de administração.

## Correção

A rota agora abre uma transação tenant-scoped e chama `lockAndLoadCurrentAccess` com `access.view` antes de retornar. A resposta e os marcadores de disponibilidade/grantabilidade permanecem idênticos. Não houve mudança em permissões, requisitos ou rótulos REC/PROP.

## Verificação e limites

- Regressão sintética em `backend/test/access-routes.test.ts`: o perfil Gestor possui inicialmente `access.view`; o mock revoga o grant após o lock e a rota deve responder 403.
- Código `f8d55a2`. O primeiro CI de `f1a3385` falhou somente porque a regressão comparava o objeto `error` com a string `forbidden`; o log mostrou status 403 e `error.code: forbidden`. Commit `1517a19` corrigiu a asserção. CI push/PR `50130346339`/`50130357691` passou 5/5 jobs cada; backend/PostgreSQL 1012/1012 e teste focal `ok 53`. `git diff --check` passou; nenhum teste foi executado localmente.
- O pool mockado confirma o fluxo do handler, não a interleaving entre transações PostgreSQL reais.
- Esta correção fecha apenas a rota do catálogo. `semantic_authorization_reviewed:false`, a revisão dos 262 handlers e os gates de primeiro cliente permanecem corretos.
- Nenhuma mudança em servidor, EasyPanel, banco, volumes, DNS, grants ou mockup.
