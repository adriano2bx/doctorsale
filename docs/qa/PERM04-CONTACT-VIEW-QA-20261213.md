# PERM-04 · visão de Contatos e Empresas · 2026-12-13

## Implementação local

- Migration `0076_contact_module_view.sql` acrescenta `access_profiles.contact_view` com `none`, `mine`, `group` e `all`. Perfis existentes com `contact.read` e Master recebem `all` para preservar o alcance anterior; perfis novos começam sem visão.
- Catálogo de permissões e editor de perfis mostram a visão separada da visão de Conversas. Não Master só pode conceder nível igual ou inferior ao próprio.
- A API aplica o predicado tenant-scoped em lista, busca, cursor, similaridade, exportação, lote, endpoints por ID de Contato/Empresa, contatos e timeline de empresa, prévia, lembretes, conversão, destinatários locais de campanhas e nomes ligados a Flows.
- Contatos importados ou criados sem gerente passam a ser atribuídos ao usuário em perfis `mine`/`group`; atribuição explícita fora do nível permitido é recusada.

## Verificação executada

- Frontend: `npm run build` compilou TypeScript, mas Vite não conseguiu escrever em `node_modules/.vite-temp` por permissões do cache compartilhado. Repetição com `vite build --configLoader runner --outDir /tmp/doctorsale-contact-view-web-build-20261213` passou.
- Backend: o `npm run typecheck` deste checkout não está disponível porque `backend/node_modules/.bin/tsc` falta. Typecheck suplementar de todo `backend/src` passou com TypeScript, Fastify e tipos PostgreSQL já presentes em outro worktree e uma declaração temporária de tipos para Argon2; não equivale ao typecheck oficial usando o conjunto instalado deste checkout.
- Testes sintéticos sem banco: `access-policy.test.ts` 19/19 e `company-contacts-permissions.test.ts` 3/3 passaram. Para exercitar `access-routes.test.ts` e `contact-search.test.ts` sem instalar dependências, os testes foram empacotados temporariamente e executados no runtime Node 22 da imagem local da API, sem rede: 54/54 passaram. Um falso banco foi ajustado para reconhecer tanto a consulta nova de escopo quanto a consulta de existência do histórico. Esses testes não substituem PostgreSQL real.
- Build Docker da API e web, com Node 22: passou. A suíte integrada não iniciou: Docker recusou a segunda rede por esgotamento do pool IPv4 (`could not find an available, non-overlapping IPv4 address pool`). O único recurso criado por essa tentativa foi a rede vazia `doctorsale-firstclient-cv-20261213_backend`; conferi zero containers e removi somente essa rede pelo nome exato. Nenhuma rede com container ou outro projeto foi alterada.
- Migration 0076, endpoints com PostgreSQL e regressão E2E não foram exercitados nesta rodada. O teste integrado existente não declara cenários de escopo de Contatos para mine/group/all.

## Estado e limites

PERM-04 continua PARCIAL. Código local ainda precisa de execução em PostgreSQL descartável com migrações 0001–0076 e testes de API/E2E que provem isolamento entre dois responsáveis, membros/não membros de Equipe e todos os caminhos indiretos. Também falta confirmar composição final dos perfis com a empresa. Esta implementação não significa autorização para dados reais ou go-live.

Sem alterações no servidor, EasyPanel, serviços existentes, GitHub remoto, credenciais, commits, push ou deploy. A execução não usou dados reais.

## Aditivo de integração · 2026-12-13

A suíte integrada foi repetida em PostgreSQL 16 descartável, com migrations `0001`–`0076`, imagens construídas do worktree e projeto/volumes/porta exclusivos. Antes da rodada válida, duas redes de QA compartilhadas resolveram o alias `db` de forma ambígua; parei o projeto QA anterior sem apagar volumes, confirmei as organizações sintéticas no banco correto e rodei novamente com apenas um projeto conectado.

- Migration 0076 aplicada e seed idempotente; `db-checks` **96/96**.
- E2E serial **110 aprovados, 0 falhas, 2 skips declarados**, incluindo o novo cenário `contact-module-view.test.mjs` para `none/mine/group/all`, equipes ativas/inativas, empresas e isolamento entre tenants.
- PRM-R10/D-31 **1/1**; CONV-39 UI **7/7**; BL-01 UI **5/5**; importação de Produtos **1/1**; CONV-12 UI/API **1/1**; logout **10 cenários**.
- Persistência após restart **1/1**; readiness **503→200**; scanner de logs **0 ocorrências**.
- Corrigido erro de runtime não tratado em `Historico` quando a API de timeline/histórico retorna erro; o componente agora trata falhas e descarta respostas após desmontagem.

Evidência completa: `artifacts/qa/20261213T131533Z/`. O teste confirma comportamento em infraestrutura local sintética; não representa aceite do cliente, validação com dados reais ou verificação de EasyPanel/provedores. PERM-04 permanece parcial até aceite de perfis e revisão abrangente do produto. O projeto Compose QA foi parado pelo nome exato, sem remover volumes; nenhum servidor, serviço preexistente, rede com containers, GitHub ou ambiente externo foi alterado.

## Addendum: controle de escopo na timeline · 2026-12-13

Uma revisão de segurança após o fechamento CTT-19 identificou que `GET /api/contacts/:id/timeline` verificava apenas o tenant. Corrigi a rota para aplicar `contactVisibilitySql` antes de ler eventos. Contatos fora do escopo retornam 404 (mesmo comportamento de `GET /api/contacts/:id`), inclusive para `contact_view=none`; para `mine/group/all`, a autorização usa a política correspondente antes de consultar fontes do histórico.

O teste PERM-04 agora verifica timeline own=200, peer fora de `mine`=404 e `none`=404, além de proteger o filtro CTT-19 por empresa contra ID fora do escopo. A suíte `scripts/verify-local.sh` passou limpa em PostgreSQL 16 e migrations 0001–0076: db-checks 96/96, E2E 111/113 pass, 0 fail, 2 skips declarados, CTT-19 6/6, focais, persistência, readiness 503→200 e log scan 0. Artefatos `artifacts/qa/20261213T142011Z/`. Isso fecha esse controle local, mas PERM-04 permanece parcial até a matriz de perfis/escopos dos módulos restantes e aceite empresarial.

### Aditivo · autorização de vínculos · 2026-12-13
- A revisão ampliada encontrou possibilidade de associar contatos/empresas que o perfil não podia visualizar. `saveProfessional` agora verifica `contactVisibilitySql` e retorna 404 para empresa invisível. Criação e edição de Flow validam a visibilidade de contato e empresa, também com 404 uniforme.
- Testes E2E adicionais cobrem cadastro de contato vinculado a empresa oculta, criação de Flow com empresa oculta e edição de Flow para essa empresa. Teste cross-tenant existente atualizado para o mesmo 404 sem oráculo.
- Integração limpa após correção: DB checks 96/96; E2E 111/113 pass, 0 falhas, 2 skips declarados; CTT-19 6/6; readiness 503→200; log scan 0. Evidência `artifacts/qa/20261213T142847Z/`. PERM-04 continua parcial até aceite funcional e revisão dos escopos dos demais módulos.

### Aditivo · exportação e ações em lote · 2026-12-13
- A regressão de `contact_view=mine` agora verifica que CSV de exportação inclui o próprio contato e exclui o contato de outro gerente; operação em lote que tenta alterar esse contato retorna 404.
- Para evitar colisão entre CPFs sintéticos inválidos em uma suíte integrada crescente, o gerador E2E passou de 4 para 8 dígitos aleatórios preservando 11 dígitos e invalidade deliberada. O primeiro replay revelou a colisão antiga; após ampliar o espaço, a execução limpa passou.
- Verificação final: DB 96/96; E2E 111 pass/0 fail/2 skips declarados; CTT-19 6/6; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10, persistência 1/1, readiness 503→200 e log scan 0. Evidência `artifacts/qa/20261213T143730Z/`. Stack parada; volumes descartáveis preservados.
