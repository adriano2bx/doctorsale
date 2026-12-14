# CTT-19 · Flows vinculados ao contato e à empresa · 2026-12-13

## Alteração

`GET /api/flows` agora aceita `companyId` como filtro junto a `contactId` e aos demais filtros (composição AND). Informar `contactId` ou `companyId` exige `contact.read`; `flow.view` e o escopo `mine/group/global` continuam obrigatórios e efetivos. A consulta permanece restrita ao tenant e IDs inválidos retornam 400. Antes de listar Flows, o endpoint valida que o usuário pode ver o contato/empresa filtrado pelo `contact_view`; ID existente fora do escopo retorna 404, sem funcionar como oracle de existência. A ficha da empresa passa a mostrar Flows vinculados, respeitando as permissões existentes e exibindo estados sem acesso, vazio, erro e carregamento.

Contrato atualizado em `docs/contracts/LOCAL-FLOWS.md`.

## Verificações

- TypeScript do frontend: passou.
- Build Docker API e web: passou na execução integrada.
- UI sintética em Chrome na listagem de Empresas/ficha: 6/6, incluindo `companyId` e `scope=mine` na consulta.
- FLW-18/CTT-19 em ambiente local PostgreSQL: 6/6. A cobertura CTT-19 cria empresa e Flow sintéticos, confirma retorno filtrado, recusa UUID inválido e verifica isolamento entre organizações.
- Verificador limpo (`scripts/verify-local.sh`), PostgreSQL 16, migrations 0001–0076: DB 96/96; E2E 111/113 pass, 0 fail, 2 skips declarados; focais D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CONV-12 1/1, logout 10; persistência 1/1; readiness 503→200; varredura de logs 0 ocorrências.
- Artefatos sanitizados: `artifacts/qa/20261213T142011Z/`.

A compilação focal do frontend foi direcionada a `/tmp` porque `frontend/node_modules/.vite-temp` e parte de `frontend/dist` eram propriedade de root no ambiente local; não foram alterados arquivos de terceiros nem usados privilégios elevados. Na execução integrada, o Compose de QA reutilizou somente as redes externas QA vazias previamente designadas, pois os pools IPv4 padrão estavam esgotados. Os containers do projeto desta execução foram parados sem remover seus volumes. Nenhum container/rede ativo compartilhado foi removido.

## Classificação e limites

CTT-19: **PRONTO local** segundo API/PostgreSQL e UI sintéticos. Isto não é aceite do cliente, teste EasyPanel/provedor ou autorização de produção. CTT-23 permanece parcial por OCR, alertas e dependências de storage/provedor, além dos demais gates indicados no mapa. O release do primeiro cliente continua bloqueado pelos gaps aprovados e gates de produto, privacidade, cliente, operação, provedor e go-live.

Sem dados reais; sem alteração de servidor/EasyPanel/serviços existentes ou GitHub; sem commit, push ou deploy.
