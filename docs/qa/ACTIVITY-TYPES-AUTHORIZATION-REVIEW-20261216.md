# Revisão focal de autorização · catálogo de tipos de atividade C-08 · 2026-12-16

## Escopo

Leitura estática de `GET /api/settings/activity-types`, `POST /api/settings/activity-types`, `PUT /api/settings/activity-types/:id` e `DELETE /api/settings/activity-types/:id`, do catálogo de permissões, migrations 0024/0031 e das referências C-08/MK-127/CTT-21. Nenhum dado real, servidor ou serviço externo foi usado.

## Controles observados

- Todas as rotas exigem sessão. A leitura exige `access.view`; criação/edição/exclusão exigem `access.manage` antes de acessar o banco.
- A tabela de tipos tem RLS por `app_current_org()` e a API usa `withTenant`. Escritas incluem `organization_id` e UUID em seus predicados. O alias legado também tem RLS de tenant e grant de runtime somente para SELECT/INSERT.
- Nome e comportamento são validados em runtime e no banco. Índices únicos por organização/`lower(name)` e aliases convertem colisões em 409, sem substituir outro tipo.
- A exclusão bloqueia a linha com `FOR UPDATE`, verifica `ever_used` e só permite apagar quando falso; aliases são removidos pela FK. A resolução de tipo na gravação de atividades também bloqueia a linha e marca `ever_used`, serializando com a exclusão.
- Não encontrei bypass de tenant nem caminho que ignore os gates de leitura/escrita nesta família.

## Limites e decisão preservada

C-08 aprova o catálogo de tipos e comportamentos. A proposta não decidiu uma permissão própria para Configurações › Atividades; o produto local mantém `access.manage` para mutações e `access.view` para leitura. Não criei permissão nem converti sugestão em requisito. Automação de envio por canal segue GATED por BL-08/BL-10. Esta análise focal não encerra a revisão semântica global (`semantic_authorization_reviewed:false`). Nenhum teste foi executado nesta revisão; cobertura de CI já registrada em `ACTIVITY-TYPES-QA.md` é evidência histórica do catálogo/UI, não prova desta leitura estática.
