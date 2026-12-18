# Revisão focal · operações em lote e CSV de contatos · 2026-12-14

## Escopo e método

Leitura estática de `backend/src/contact-operations.ts`, `contactVisibilitySql` em `backend/src/access-scope.ts`, classificação CTT-27 no mapa de lacunas e matriz REC/PROP. Nenhum teste foi executado nesta revisão.

## Controles observados

- Importação CSV exige `contact.write` e `contact.import`, e recusa `contact_view` diferente de `all` antes de analisar os dados. Isso evita usar duplicidade tenant-wide como oráculo para contatos fora do escopo. Limites de 1 MiB/500 linhas, validação de cabeçalho e campos, checagem transacional de duplicidade e auditoria por contagem foram observados.
- Exportação exige `contact.read` e `contact.export`, usa `contactVisibilitySql` junto do tenant, limita a 50.000 registros, só seleciona campos comuns e aplica escape CSV com neutralização de fórmulas. O campo/filtro `convenio` exige `contact.sensitive.read` e organização Saúde; não é incluído no arquivo.
- Operações em lote exigem `contact.read` e `contact.bulk.manage`, limitam seleção a 100 UUIDs únicos e bloqueiam as linhas visíveis antes de mutar. Atribuição de gerente exige `contact.manager.edit` e gerente ativo no tenant/escopo do ator; aplicação de tag exige `contact.write` e `contact.sensitive.read`, com tipo Contato e tag ativa no tenant. Associação/remoção em lista exige `lst.edit`, lista do tenant e estado rascunho; a revisão é incrementada e a ação é auditada.
- Consultas e escritas estão dentro de `withTenant`; a revisão foi estática e não substitui verificação do isolamento RLS ou concorrência em runtime.

## Pendências e conclusão

Não identifiquei bypass de tenant ou `contact_view` nas rotas revisadas. CTT-27 continua PRONTO somente como implementação local com QA previamente registrado, não como aceite/go-live. Permissão específica por tipo de tag e grants de lista continuam pendentes na matriz; `lst.edit` indisponível permanece fail-closed. Não criei grants nem promovi proposta. A auditoria global de autorização continua incompleta (`semantic_authorization_reviewed:false`); este relatório cobre apenas as três rotas de `contact-operations.ts`.
