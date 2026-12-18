# Inventário preliminar de autorização por rota · 2026-12-14

## Aditivo · presença do agente · 2026-12-17

`GET/PUT /api/me/presence` agora chamam `lockAndLoadCurrentAccess` dentro da transação de tenant, exigindo `conv.message` atual antes de ler ou gravar. O teste em `backend/test/access-routes.test.ts` simula a retirada do grant depois do `requireAuth` e verifica que a rota falha sem tocar em `agent_presence`. Ver `docs/readiness/2026-12-17-presence-auth-revalidation/`. Essa correção fecha apenas o caso focal; não altera `semantic_authorization_reviewed:false` nem a contagem/globalidade do inventário. O teste usa pool mockado e não demonstra uma corrida PostgreSQL real.

## Aditivo · catálogos de tags sensíveis · 2026-12-17

`GET /api/contact-tags` e `GET /api/professional-tags` agora recarregam `contact.sensitive.read` sob lock compartilhado dentro da transação antes de ler `public.tags`. O teste focal de `backend/test/access-routes.test.ts` simula revogação pós-auth para ambos; nega com 403 e não consulta o catálogo. Ver `docs/readiness/2026-12-17-contact-tag-catalog-auth/`. A evidência mockada não prova corrida PostgreSQL real nem encerra a revisão semântica global.

## Aditivo · catálogos de configuração e qualificação · 2026-12-17

`GET /api/settings/tags` recarrega `access.view`; `GET /api/contact-qualification-options` recarrega `contact.read`; e `GET /api/settings/contact-qualification-options` recarrega `access.view`, todos sob lock na transação antes de consultar dados. Teste focal simula revogação e ausência de SELECT após 403. Ver `docs/readiness/2026-12-17-configuration-catalog-auth/`. O caso mockado não comprova concorrência PostgreSQL real e não fecha a revisão global.

## Aditivo · respostas rápidas pessoais · 2026-12-17

`GET /api/personal-quick-replies` recarrega `conv.personal_quick_replies.manage` sob lock compartilhado dentro da transação antes de ler o conteúdo do usuário autenticado. A regressão focal simula revogação e confirma ausência de SELECT após 403. Ver `docs/readiness/2026-12-17-personal-quick-replies-auth/`. O teste mockado não prova interleaving PostgreSQL real nem conclui a revisão semântica global.

## Aditivo · catálogo de permissões de acesso · 2026-12-17

`GET /api/access/catalog` exigia `access.view` no principal inicial, mas respondia o catálogo estático sem revalidar o grant dentro de uma transação. Embora o payload não contenha dados do tenant nem segredos, uma revogação concorrente ainda permitia responder com metadados de permissão após perder `access.view`. Agora a rota usa `lockAndLoadCurrentAccess` sob lock compartilhado antes de montar a mesma resposta. O teste Fastify usa perfil sintético `access.view` e simula revogação depois da autenticação; espera 403. Não altera contrato, grants ou rótulos REC/PROP. Código `f8d55a2`; teste ajustado em `1517a19`. O primeiro CI de `f1a3385` falhou somente porque a asserção comparava o objeto `error` com uma string; `1517a19` ajustou a comparação para `error.code`. CI push/PR `50130346339`/`50130357691` passou 5/5 jobs cada; backend/PostgreSQL 1012/1012 e caso focal `ok 53`. Relatório `docs/readiness/2026-12-17-access-catalog-auth/`. A regressão com pool mockado não prova interleaving PostgreSQL real, e esta correção focal não altera `semantic_authorization_reviewed:false`.

## Método e resultado

Foi feita uma leitura estática da AST TypeScript dos 45 arquivos em `backend/src`, usando o compilador TypeScript já presente em `frontend/node_modules`; nenhuma dependência foi instalada. O inventário encontrou 247 chamadas de registro `app.get/post/put/patch/delete`.

### Reconciliação do inventário em commit de código `efff846` · 2026-12-14

Recontagem TypeScript AST em 47 arquivos `.ts` de `backend/src`: 254 registros com caminho string literal e seis argumentos template (260 chamadas de registro ao todo; quatro templates usam interpolação). A contagem anterior de 247 é o retrato do commit que criou este inventário; a superfície cresceu desde então. As cinco rotas de CPB-27/ORC-02 em `requisition-settings.ts` ainda não tinham revisão de autorização neste inventário; a leitura focal está em `docs/qa/REQUISITION-SETTINGS-AUTHORIZATION-REVIEW-20261214.md`. As rotas `GET /api/access/resources` e `GET /api/conversations/:id/transfer-targets` têm evidência focal em `PRM-R1-R2-ACCESS-RESOURCE-SCOPE-QA-20261214.md`, `CONV11-INACTIVE-QUEUE-TRANSFER-QA-20261214.md` e `CONV-12-PENDENTES-QA.md`.

Esta atualização reduz a lacuna documental para essas famílias, mas não reconcilia todos os handlers com cada requisito, campo, escopo, perfil e corrida concorrente. `semantic_authorization_reviewed:false` continua correto.

Os handlers foram examinados em busca de chamadas locais de `requireAuth`, `need`, `has`, `needMailbox`, `requireSensitive`, `needDashboardPage` e helpers de atribuição/escopo. Os casos sem chave literal não são automaticamente falhas: há permissões fornecidas por tabela dinâmica, helpers centralizados e rotas que dependem de autenticação mais ownership.

## Rotas sem gate explícito de permissão no handler

| Arquivo / rota | Leitura observada | Avaliação preliminar |
|---|---|---|
| `app.ts` · `GET /api/health/live` | Sem autenticação; retorna somente disponibilidade do processo. | Público esperado; não retorna dado do tenant. |
| `app.ts` · `GET /api/health/ready` | Sem autenticação; retorna estado de readiness básico. | Público esperado; superfície mínima. |
| `app.ts` · `POST /api/auth/login` | Sem autenticação; entrada do próprio fluxo de autenticação. | Público esperado; depende de rate-limit e controles de sessão revisados em testes separados. |
| `app.ts` · `POST /api/auth/invitations/redeem` | Sem sessão prévia; recebe token e conclui convite. | Público esperado; deve continuar protegido pelo hash/expiração/limite de tentativas do fluxo de convite. |
| `app.ts` · `GET /api/me` | Exige `requireAuth`; retorna o principal/sessão do próprio ator. | Sem permissão adicional esperada; requer regressão de sessão. |
| `app.ts` · `GET /api/close-reasons` | Agora exige `requireAuth`, `conv.view` e `conv.close` ou `conv.close.bulk`; seleciona motivos ativos dentro de `withTenant`. | Restrito aos perfis que podem usar pelo menos um modal de encerramento. Teste negativo para perfil sem fechamento e `conv.close_in_queue` isolado; positivos para individual e lote. |
| `flows.ts` · `GET /api/flow-checklist-notifications` | Exige `requireAuth`; a consulta limita `recipient_user_id` ao ator e mascara título de Flow quando fora da visão. | Ownership/escopo, não permissão nominal; requer testes mine/peer e minimização do payload. |
| `flows.ts` · `POST /api/flow-checklist-notifications/:id/read` | Exige `requireAuth`; UPDATE limita organização, ID e `recipient_user_id` ao ator. | Ownership/escopo; requer negativa para notificação de outro ator/tenant. |
| `dsp-lst.ts` · `GET /api/public/lst/offer` | Não exige sessão nem usa cookie; exige bearer de 256 bits no cabeçalho, consulta apenas o hash e retorna snapshot público mínimo vigente. Token inválido, revogado, vencido ou lista encerrada recebe 404 genérico. | Rota anônima deliberada para oferta explicitamente divulgada. Hash-only, no-store, no-referrer/noindex e ausência de dados do tenant/contatos cobertos em `backend/test/dsp-lst.test.ts` e `docs/qa/LST-09-PUBLIC-OFFER-QA-20261214.md`; LST-09 segue PARCIAL. |

Também há três padrões que o extrator literal não resolve por si só: `needMailbox` aplica `conv.view` e bloqueia `conversationView=none`; `requireSensitive` aplica `contact.read` e `contact.sensitive.read` (e escrita quando necessário); e as rotas de Dashboards recebem as permissões da página por parâmetro para `needDashboardPage`. A rota `GET /api/settings/channels` faz verificação explícita de `channels.manage` ou `queues.manage` pelo conjunto do principal. O registro de rotas em `dsp-lst.ts` usa uma tabela de permissões dinâmica. As ações de checklist de Flow verificam atribuição atual dentro da query antes de mutar.

## Limites e decisão

Esta é uma triagem de superfície, não a revisão semântica integral: não demonstra que a permissão escolhida é a correta para cada requisito, que todos os caminhos alternativos compartilham o gate, que campos/propriedades sensíveis estão minimizados, nem que o escopo está correto em concorrência. O scanner `scripts/check-permission-references.mjs` segue heurístico e `semantic_authorization_reviewed` permanece `false`.

O próximo passo de revisão é reconciliar cada família de rotas com REC/PROP aprovada, a matriz grantable/master-only, escopos tenant/owner e testes positivos/negativos por perfil. Esta correção não adicionou, removeu nem alterou chaves do catálogo; apertou e alinhou os gates de dois endpoints existentes. Nenhum serviço externo ou produção foi usado.

## Correção focal após a triagem

Em 2026-12-14, `GET /api/close-reasons` passou a exigir visão de conversas e permissão para encerramento individual ou em lote. A regressão `backend/test/access-routes.test.ts` passou em Node 22: 38/38; `npm run typecheck` do backend também passou. O teste confirma a negação antes da consulta, aceita os dois perfis autorizados e verifica que a consulta define o `app.org_id` do ator. A alteração está apenas no checkout local de implementação `prod-readiness-local`; não foi commitada, integrada nem publicada. A revisão semântica global continua incompleta e `semantic_authorization_reviewed` continua `false`.

Revisão focal de grupos em 2026-12-14/15: `POST/PUT /api/access/groups` pode alterar `is_equipe` e membros usados por `contact_view=group`. Agora, apenas Master ou ator com `contact_view=all` pode criar ou salvar o grupo como Equipe; gestor de escopo menor pode removê-lo como Equipe, reduzindo visibilidade. `access-routes.test.ts` 42/42; integração PostgreSQL 16 com `doctorsale_app` 12/12, incluindo esse caminho; typecheck e build passaram em Node 22. Evidência `artifacts/qa/20261215-prm-r6-team-postgres-case/README.md`. PRM-R6 permanece parcial/proposto; esta leitura focal não encerra a revisão semântica global.

Na mesma data, estendi `tests/e2e/flows-opportunity-won-automation.test.mjs` para provar que a caixa de notificações só lista os avisos do destinatário e que outro usuário recebe 404 ao tentar marcar como lido, sem alterar `read_at`. Incluí outro tenant: a consulta não revela Flow/notificação e a marcação retorna 404. A suíte Flows passou 7/7; TAP e SHA-256 `9292cb0f000455b1e75489b8c3e45f48212672d934549f617bc2f64490aaf3b3` em `artifacts/qa/20261214T060554Z/flow-notification-ownership.tap`. A integração anterior passou DB 102/102, E2E principal 114/0/2 skips, Flows/empresa 7/7, persistência 1/1, readiness 503→200 e scan de logs 0. O primeiro projeto QA da tentativa foi recusado pela allowlist do teste antes do teste de logout; foi parado por nome exato, volumes preservados, e a execução repetida usou um nome permitido. Todos os projetos QA usados nesta sequência foram parados; volumes sintéticos preservados. Nenhum projeto preexistente ou produção foi alterado. Esta regressão de ownership não demonstra autorização semântica global, que continua `false`.

Na verificação adicional da mesma data, encontrei que `GET /api/conversation-conversion-tags` exigia somente `conv.close`, apesar de suas opções serem consumidas também pelo modal de encerramento em lote. A rota agora exige `conv.view` e `conv.close` ou `conv.close.bulk`, como o catálogo de motivos. A suíte de rotas passou 38/38 e o typecheck passou em Node 22. O verificador integrado limpo passou depois da correção: DB 102/102; E2E principal 114/0/2 skips; CTT-19/Flows 7/7; CTT-27 UI 1/1; persistência 1/1; readiness 503→200; scan de logs 0. Evidência `artifacts/qa/20261214T055803Z/`. Uma tentativa anterior falhou uma vez no timeout do CTT-27, mas a repetição focal e o verificador limpo passaram; manter a flutuação registrada. O projeto QA foi parado por nome exato e seus volumes sintéticos foram mantidos. Revisão de autorização semântica global permanece incompleta.

## PRM-R6 · visão de Contatos na atribuição de perfil · 2026-12-14

A revisão dos handlers de acesso encontrou que atribuição de perfil a usuário e convite validavam grants nominais e visão de Conversas, mas não `contact_view`. Corrigido: ambos leem a visão do perfil alvo e a comparam à visão atual do ator antes de mutar. A UI/rotas de criação e edição de perfil já aplicavam a regra. `access-routes.test.ts` 40/40; PostgreSQL real com `doctorsale_app`, migrations 0001–0085, integração 11/11: tentativa de atribuição e convite com visão `all` pelo gestor `mine` retorna 403, mantém o profile_id e não grava convite. Relatório `docs/qa/PRM-R6-CONTACT-VIEW-ASSIGNMENT-QA-20261214.md`. PRM-R6 segue parcial/proposto e a revisão semântica global permanece `false`.

## Atualização focal CTT-14/CTT-15 · corrida de grants/visão · 2026-12-16

`PUT /api/contacts/:id/marketing-consent` e `POST /api/contacts/:id/first-contact/remove` já aplicavam `contact.write` e a visão do contato na leitura com bloqueio da linha, mas a autorização era carregada antes da transação. Ambas agora tomam a trava compartilhada de acesso, recarregam usuário/perfil/grants/visão e usam a visão atual no `FOR UPDATE`; assim, a escrita é serializada contra revogações administrativas concorrentes. Relatório `docs/qa/CONTACT-HISTORY-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`. Nenhum teste local foi executado/adicionado nesta rodada; aguarda CI. Isso não altera `semantic_authorization_reviewed:false` nem os estados de requisito.

## Atualização focal · gravações CRM de Contatos e Empresas · 2026-12-16

`POST /api/contacts`, `PATCH /api/contacts/:id`, alteração de gerente de contato, cadastro/edição/exclusão de empresa agora revalidam grants e visão sob lock compartilhado no início da transação. Grants opcionais para gerente e dados sensíveis também são relidos quando os campos são enviados. O endpoint dedicado de gerente de empresa mantém a permissão independente `contact.manager.edit` e valida grant/visão atual no `UPDATE`. Visão alterada durante a requisição falha fechado. Parecer `docs/qa/CONTACT-COMPANY-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`; nenhum teste local foi executado/adicionado nesta rodada. CI `49731410125`/`49731416034` passou 5/5 para `c6efc83`. Auditoria semântica global continua `false`.

## AST recheck of route authorization outliers · 2026-12-14

A fresh TypeScript AST pass over the historical 45-file snapshot found 247 route registrations. In the current 47-file/260-registration snapshot, five routes omit `requireAuth` by design: liveness/readiness, login, invitation redemption and public LST offer lookup. Login is guarded by shared throttling; redemption by a hashed/expiring invite token; offer lookup by a non-enumerable bearer hash and a public-minimum payload. These routes are listed above; none uses the absence of a session as tenant authorization.

Seven authenticated handlers have no literal `need()` call that the simple extractor recognizes; each uses a distinct rule that was checked against implementation and tests:

| Route family | Effective boundary | Evidence |
|---|---|---|
| `GET /api/me` | Returns the authenticated actor's freshly resolved principal only. | Auth/session regression in backend tests. |
| `GET /api/settings/channels` | Manual OR gate, then limits channel/queue rows, default-queue identifiers, and user/group names to effective resource scope; global queue settings are withheld without `queues.manage`. | `backend/test/channels.test.ts`: profiles without grant/scope, channel-only/queue-only access, minimal parent shell, hidden default queue, filtered people/groups, and full Master inventory. PostgreSQL 16/schema 0085, suite 22/22; backend/frontend typecheck/build pass. |
| Checklist `complete` / `reopen` | Tenant + Flow + active checklist item assigned to current user at current stage; row locked before mutation. | `backend/test/flows.test.ts` covers allowed assignment, wrong item/assignee 404, duplicate state and reopen transitions. |
| Checklist notification list/read | SELECT/UPDATE bind organization and `recipient_user_id`; Flow title is masked when outside view. | `tests/e2e/flows-opportunity-won-automation.test.mjs` checks foreign user and cross-tenant denial, unchanged `read_at`, and assigned user's success. |
| `GET /api/flow-tasks` | Requires `flow.view` for Flow-linked tasks; predicates restrict assignment/creator to actor and visibility scope. | `backend/test/flows.test.ts` asserts the no-Flow-permission profile receives no Flow tasks. |

No new authorization defect was found in these outliers. This closes only this focused recheck: it does not verify all 247 handlers against every approved requirement, field, scope, state transition and concurrency condition. `semantic_authorization_reviewed:false` remains required until that full reconciliation and independent review are complete.

### Cobertura focal de `GET /api/settings/channels` · 2026-12-14

Incluí teste HTTP/PostgreSQL para os três casos do gate manual: perfil sem `channels.manage`/`queues.manage` recebe 403 antes da leitura, perfil somente `channels.manage` recebe 200, e perfil somente `queues.manage` recebe 200. A resposta negada não contém os nomes sintéticos das fixtures. Suite `backend/test/channels.test.ts`: 20/20; TAP e SHA-256 em `artifacts/qa/20261214T095000Z-channels-get/`. Runner Node 22 e PostgreSQL sintético encerrados; volume mantido. Nenhum outro container foi iniciado/parado por esta execução. Isto fecha a lacuna de evidência do OR gate, não certifica que a resposta global de configurações atende todos os requisitos de minimização; a revisão semântica global continua `false`.

Na revisão seguinte, a resposta foi estendida para filtrar nomes de usuários/grupos fora do escopo, retirar settings globais de distribuição dos perfis só com `channels.manage`, exigir escopo integral para mudanças em grupos de distribuição e preservar capacidades individuais de usuários ocultos em saves parciais. A leitura mascara fila padrão fora do escopo e mantém cabeçalho mínimo de canal para queue-only. PostgreSQL 16/schema 0085 passou 22/22 e builds backend/frontend passaram; evidência final em `docs/qa/CHANNELS-QUEUES-SCOPE-READ-QA-20261214.md`, com artifacts `artifacts/qa/20261214T101800Z-settings-owner-scope-final/` e `artifacts/qa/20261214T101900Z-owner-scope-build/`. Esta é uma revisão focal da rota, não a revisão dos demais handlers: `semantic_authorization_reviewed:false` permanece.

## Checagem dos grants indisponíveis · 2026-12-14

O catálogo atual declara 15 permissões indisponíveis. Uma leitura dos callsites confirmou o bloqueio central `assertPermissionAvailable()` em `need()` para rotas comuns; os helpers específicos de Flows e Dashboards também ignoram permissões com `grantable: false`. Os callsites legados encontrados foram `conv.chat` (chat interno), `products.discount.approve` (aprovação de desconto), `lst.edit` (edição de listas), `dsp.pause/end/report/recipients.view`, `flow.view_global/edit/assign/move/close/task.assign/value.view`. `dsp.approve_volume` não possui ação executável. Os endpoints de transição/disparo recebem o `need` central como dependência; ações condicionais de Flows passam por `need` ou helper de visão antes de usarem a chave.

Não encontrei, nesta checagem estática, caminho de uso que contorne a indisponibilidade via grant legado. A lista e os motivos estão em `backend/src/permissions.ts`; o scanner reporta 71 declaradas, 55 grantable, 15 indisponíveis, 1 Master-only e zero referências inesperadas ausentes. Isto confirma apenas o mecanismo técnico de bloqueio; não decide as propostas nem substitui a matriz completa rota→requisito→campo→escopo. Revisão semântica global permanece `false`; nenhum rótulo de proposta foi promovido.


### Atualização CTT-18 / CONV-10 · 2026-12-14

A nova permissão `contact.manager.edit` foi adicionada ao catálogo com grants iniciais restritos a Master/Administrador. As rotas próprias `/api/account-manager-options`, `/api/contacts/:id/account-manager` e `/api/companies/:id/account-manager` aplicam o gate, tenant e visão; as opções legadas `/api/contact-assignment-options` mantêm `contact.read` para consumidores de responsáveis em Flows/Atividades/Distribuições. Backend focal 70/70, typecheck Node 22 e frontend build passaram. O alcance fica registrado em `docs/qa/CTT18-MANAGER-PERMISSION-QA-20261214.md`; a revisão semântica dos 247 handlers e `semantic_authorization_reviewed` continuam abertas.

## Regressão de escopo em duas mutações de Contatos · 2026-12-14

A revisão manual de `app.ts` achou ausência de `contactVisibilitySql` em `PUT /api/contacts/:id/marketing-consent` e `POST /api/contacts/:id/first-contact/remove`. Ambos aceitavam `contact.write` e protegiam o tenant por RLS, mas não verificavam se o contato estava dentro de `contact_view`. Corrigido com filtro de organização/visibilidade na linha bloqueada antes da mutação. O subteste PERM-04 agora cobre a permissão em contato próprio e a negação 404 sem efeito para colega. `scripts/verify-local.sh` foi reconstruído e repetido integralmente com sucesso: DB 102/102, E2E 115/0/2 skips, focais, persistência, readiness 503/200 e scan 0. Evidência `docs/qa/CONTACT-MUTATION-SCOPE-QA-20261214.md` e `artifacts/qa/20261214T114805Z/`. Isso demonstra a correção dos dois caminhos e também mostra por que o checker heurístico não substitui o restante da revisão de 247 handlers; `semantic_authorization_reviewed:false` permanece.

## Família Produtos e Serviços · 2026-12-14

Revisei estaticamente as 40 rotas de `backend/src/products.ts` contra PRD-01–12, os grants, escopos tenant, campos de custo/estoque e testes existentes. Não encontrei bypass de tenant ou de custo/estoque. `products.cost.view` e `products.stock.view` filtram respostas; gravação/export/import exigem permissões dedicadas. Import é create-only e não aceita custo/estoque.

O endpoint de aprovação de desconto está corretamente bloqueado por `need()` enquanto `products.discount.approve` continuar indisponível. Seu comportamento atual aprovaria imediatamente pelo próprio ator, sem pedido vinculado nem segundo aprovador; por isso não habilitei a sugestão. `tests/e2e/proposal-permissions.test.mjs` cobre a negação inclusive para grants legados. PRD-09–12 permanecem parciais por falta de aplicação em pedido/cobrança persistidos e workflow de aprovação. Relatório: `docs/qa/PRODUCT-AUTHORIZATION-REVIEW-20261214.md`. A revisão dos 247 handlers segue incompleta; `semantic_authorization_reviewed:false` permanece.

## Rotas de mensagem e entrega · 2026-12-14

Revisão focal de `POST /api/conversations/:id/messages` e rotas de simulação/entrega/retry: autorização, visibilidade, estado/atribuição, citação no mesmo atendimento e recusa fail-closed em produção foram confrontados com testes e evidência Node 22 (`artifacts/qa/20261214T112453Z/backend-node22-batch-6.tap`). Não encontrei bypass nesta família. A saída real permanece deliberadamente indisponível sem provedor, com 503 e sem efeitos; logo, uma operação que exija mensagens reais não pode ser liberada ao primeiro cliente ainda. Relatório `docs/qa/CONVERSATION-OUTBOUND-SECURITY-QA-20261214.md`. Não altera o estado global da revisão, que segue incompleta.

## Revisão focal de leitura de conversas · PRM-R1/R2/R4 · 2026-12-14

Revisei estaticamente `GET /api/conversations`, `GET /api/conversations/:id` e `GET /api/conversations/:id/timeline` contra as regras aprovadas PRM-R1/R2 (canal/fila) e PRM-R4 (histórico). Os três handlers exigem `conv.view` e usam `visibility(p, 'c', ...)`, que conjuga tenant (via `withTenant`/RLS), IDs de canal e fila com `channels.view_all`/`queues.view_all`, visão e ocultação. Detalhe valida a conversa antes de consultar mensagens/eventos; timeline também autoriza a conversa antes de ler eventos. Testes E2E registrados em `tests/e2e/journey.test.mjs` verificam que usuário sem fila não lista nem abre, usuário sem canal recebe 404 e outro tenant não lê; QA integrado recente passou o E2E principal com 114/116 (2 skips declarados) em `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-FINAL-20261214.md`.

Não encontrei falha nesta família de leitura. Este resultado não cobre busca de histórico, exportações, contadores, mutações nem os demais handlers de Conversas; `semantic_authorization_reviewed:false` permanece.

## Revisão focal de mutações de Conversas · PRM-R1/R2 · 2026-12-14

Revisei os handlers de aceitar, responder/simular entrada, transição simulada de entrega/reenvio, prévia/encerramento individual, encerramento em lote e encerramento na fila (`backend/src/app.ts`). Os handlers que leem ou mutam protocolo usam `visibility()` no SELECT/UPDATE com lock; o lote compara todos os IDs solicitados ao conjunto visível antes de qualquer mudança e confirma a fila indicada. Cada ação também exige sua permissão específica. O fluxo de saída continua fail-closed quando não há provedor; os endpoints de entrega/simulação permanecem restritos ao modo simulado e não provam envio externo.

Não encontrei bypass de canal/fila/tenant nesta família. O reenvio de mensagem é somente simulado. Esta revisão não cobre as rotas de requisição, transferência, pendências, tags, Flow de encerramento ou as demais famílias; a revisão global permanece `semantic_authorization_reviewed:false`.

## Transferência e Pendentes · C-12/PRM-R11 e CONV-12 · 2026-12-14

A transferência (`POST /api/conversations/:id/transfer`) exige `conv.transfer`, protocolo visível e atribuído ao ator. Destino-usuário precisa estar ativo, com perfil/visão e `conv.view`, além de canal e fila autorizados; destino-fila deve estar ativa no mesmo canal. A transação atualiza responsável/fila, limpa eventual ocultação do destino, oculta o protocolo do remetente e registra evento/auditoria genéricos. E2E em `tests/e2e/acesso-usuarios.test.mjs` verifica destino visível, remetente com 404, histórico sem protocolo/fila e recusa de destino inválido.

As rotas de Pendentes (`backend/src/conv-pending.ts`) aplicam `visibility()` na listagem, envio e retomada; o envio exige responsável atual e estado em atendimento, a retomada bloqueia a conversa e atualiza responsável atomicamente. `backend/test/conv12-pending.test.ts` cobre permissões, visões agente/pública, canal/fila/tenant, corrida 200/409, janelas e negação sem vazamento (suite incluida na regressão CI 22f006d). Nenhum bypass semântico foi identificado nos caminhos revisados.

Limites: não revisa rotação/revogação concorrente de escopo do usuário destino; não cobre busca/exportação, contadores, mensagens reais, destino cross-channel nem todas as rotas de Flow. CONV-11 permanece PARCIAL por outras lacunas. A revisão semântica global continua `false`.

## Card de contato · minimização do SQL sem PRM-R10 · 2026-12-14

Revisão de `GET /api/contacts/:id` encontrou que a resposta mascarava CPF, nascimento, Saúde e observações sem `contact.sensitive.read`, mas o SELECT ainda lia `birth_date` e fazia LEFT JOIN a `contact_sensitive`. Corrigido: para perfil sem o grant, o SQL usa colunas `NULL` tipadas e não junta `contact_sensitive` nem `contact_observations`; o cálculo de idade também fica restrito a perfis autorizados em organização Saúde. O formato da resposta permanece igual. `backend/test/contact-search.test.ts` passou 21/21 em Node 22 e cobre SQL/resposta com e sem o grant; backend typecheck passou. A revisão semântica global continua incompleta.

## Exportação CSV de contatos · minimização do filtro sensível · 2026-12-14

Revisão de `POST /api/contacts/export.csv` encontrou que uma exportação sem filtro de convênio ainda fazia LEFT JOIN a `contact_sensitive`, embora o grant `contact.sensitive.read` fosse exigido apenas quando o filtro era informado. Corrigido: a junção e o predicado `cs.convenio` só entram no SQL quando há filtro; sem filtro, não se consulta a tabela sensível. Sem `contact.sensitive.read`, filtro por convênio segue recusado antes da leitura. `backend/test/contact-search.test.ts` passou 24/24 em Node 22 e backend typecheck passou. A resposta CSV não mudou; a auditoria semântica global permanece incompleta.

## CTT-23 · contatos vinculados a empresa e `contact_view` · 2026-12-14

Revisão estática focal de `GET /api/companies/:id`, `/contacts` e `/timeline`: o detalhe/lista consultam `contactVisibilitySql` para os contatos, e a âncora do cursor também precisa estar vinculada à empresa e visível no escopo. Logo, visibilidade da empresa não amplia por si só o conjunto de contatos. A timeline valida a empresa e filtra cada atividade pelo `contact_view`; sem `contact.sensitive.read`, retorna vazia antes de ler atividades. E2E existente cobre empresa fora de `mine` e empresa/contato visíveis via grupo. Acrescentei caso de regressão para empresa atribuída ao ator com contato associado atribuído a outro usuário, verificando cartão e lista sem revelar esse contato. O caso novo passou no E2E isolado em 2026-12-14: empresa visível com contato associado fora do escopo; cartão e lista omitiram o contato. Incluído nos 115 E2E aprovados da execução `artifacts/qa/20261214T145949Z/`. Nenhum bypass foi observado nessa fatia; isso cobre apenas essas três rotas e não conclui a revisão global (`semantic_authorization_reviewed:false`).

### Execução tentada do caso novo · 2026-12-14

O stack QA identificado pelas labels `doctorsale-firstclient-authz2-20261214` respondeu no health check, mas o usuário Master sintético foi recusado com HTTP 403 durante login, antes de qualquer criação de registro do cenário. O stack existente usa seed de credencial diferente da cópia local de `secrets/seed_password.txt`. Parei a tentativa sem trocar senhas nem repetir login; o E2E permanece não validado. A recusa pode ter sido registrada pelo mecanismo de throttle. Não tocar nesse stack novamente até provisionar um QA isolado com seed conhecido.

A execução isolada final incluiu este caso E2E e passou; o CI sozinho não executa esse arquivo. Run 49318615809 passou cinco jobs no HEAD 576ce470, incluindo o código/teste. O caso dinâmico ficou assim validado por QA (115/0/2 skips declarados), sem alterar `semantic_authorization_reviewed:false`.

## PRM-R10 · consulta de contatos semelhantes · 2026-12-14

`findSimilarContacts` sempre juntava `contact_sensitive`, embora o CPF fosse nulo sem `contact.sensitive.read` (ou quando não informado). A consulta agora constrói o JOIN, filtro e ordenação por CPF apenas quando o ator tem o grant e forneceu CPF; sem isso, não há referência SQL a `contact_sensitive`/`cpf_digits`. A mesma revisão identificou JOIN sensível incondicional na busca paginada. `contactSearchFrom` agora inclui `contact_sensitive` somente para convenção/ordenação autorizada ou busca direta por CPF com grant; busca comum sem grant não contém referência a essa tabela nem à coluna CPF. As buscas por CPF dentro do termo usam EXISTS apenas quando o grant está efetivo. Seis testes em `backend/test/contact-search.test.ts` cobrem similaridade, conflito de unicidade e busca, sem CPF e caminhos autorizados. Suíte focal Node 22 passou **30/30**; backend typecheck passou no mesmo Node 22 em container `--network none`, com o código montado read-only. Nenhuma dependência foi instalada nem serviço iniciado. `node` do host v20.19.2 abortou com SIGSEGV ao carregar o suiteiro TS; repetição isolada no Node 22 passou. O catch de violação de unicidade em `POST /api/contacts` só junta `contact_sensitive` quando CPF foi fornecido e o grant foi validado antes do INSERT. O escopo cobre consultas de card, exportação, busca, similaridade e conflito descritas neste inventário; não fecha PRM-R10 global nem auditoria semântica dos 247 handlers.


## Errata CTT-23 e PRM-R10 · 2026-12-14

A execução isolada `artifacts/qa/20261214T145949Z/` resolveu o status antes pendente do teste CTT-23: empresa visível com contato fora de `contact_view`, omitido no cartão e lista; o E2E principal passou 115/0/2 skips declarados. Busca de Contatos sem grant não junta nem referencia dados sensíveis; busca autorizada preserva CPF via grant. Suíte focal 31/31, E2E focal 6/6, typecheck e runner integral passaram. CI run 49318615809 passou cinco jobs no HEAD 576ce470 (backend 960/960 e demais jobs). PR #1 foi aberto como draft para revisão da branch completa; sem merge/deploy. A auditoria dos 247 handlers continua incompleta.

## Tarefas de Flow · FLW-15–17 · 2026-12-14

Revisão focal dos handlers de listagem, criação, conclusão e reabertura de tarefa. `flow.task.manage` é exigido nas quatro rotas; criar para terceiro também requer `flow.task.assign` e destinatário ativo na organização. Tarefa ligada a Flow só é criada se o Flow estiver visível; listagem e mutações exigem ator criador ou destinatário e, para Flow vinculado, visibilidade atual do Flow. Testes correspondentes em `backend/test/flows.test.ts` cobrem esses limites. Não encontrei bypass no recorte. Detalhes e limites: `docs/qa/FLOW-TASK-AUTHORIZATION-REVIEW-20261214.md`. Revisão global continua incompleta; `semantic_authorization_reviewed:false` permanece.

## Chat interno · CHT-01 · 2026-12-14

Revisadas as rotas de participantes, leitura paginada e envio em `backend/src/internal-chat.ts`, com contrato e testes existentes. `conv.chat` é exigida para o ator e participante elegível; tenant, status/perfil ativo e grant do par são aplicados, e mensagens são filtradas pelo par canônico. Testes existentes cobrem isolamento/RLS, cursor de outro par, idempotência e auditoria sem conteúdo. Nenhum bypass identificado neste recorte. Alinhado comentário do cursor ao contrato: checksum público detecta alteração acidental, não é MAC nem fronteira de autorização. Relatório: `docs/qa/INTERNAL-CHAT-AUTHORIZATION-REVIEW-20261214.md`. Global `semantic_authorization_reviewed:false` permanece.

## Rotas de Empresas · CTT-07/23 · 2026-12-14

Revisadas listagem/detalhe, paginação de contatos, timeline, criação/edição/exclusão e troca de gerente em `backend/src/contact-companies.ts`. Gates usam `contact.read`, `contact.write`, `contact.manager.edit` e `contact.sensitive.read`; empresa e paginação respeitam tenant + `contact_view`; contatos vinculados recebem filtro individual; destino de gerente fica no tenant e limitado à visão. E2E CTT-23 cobre vínculo com contato fora de `contact_view`, mantendo-o oculto. Não encontrei bypass neste recorte. Relatório `docs/qa/COMPANY-AUTHORIZATION-REVIEW-20261214.md`. Não reexecutei testes; revisão global `semantic_authorization_reviewed:false` permanece.

## Leitura sensível da Requisição · CONV-35/PRM-R10 · 2026-12-14

A revisão de `GET /api/conversations/:id/requisition` encontrou que o JSON era mascarado sem `contact.sensitive.read`, mas `convenio` e `plano` ainda eram selecionados. Corrigido para selecionar `NULL::text` nesses campos sem o grant; `requisition_items` já não era consultada nesse caminho e continua assim. Regressão fake-pool Node 22 2/2 e backend typecheck passaram. Evidência `docs/qa/REQUISITION-SENSITIVE-READ-QA-20261214.md`. Isso fecha somente a minimização desta leitura; CONV-35 mantém lacunas funcionais e auditoria global continua incompleta.

## Administração de usuários e escopo de Equipe · PRM-R6 · 2026-12-14

Revisão de `PUT /api/access/users/:id` encontrou que `contact_view=group` é condicionado a memberships de Equipe ativos, mas a validação de grupos só limitava canais/filas. Um gestor `contact_view=group` podia adicionar destinatário com mesmo nível a outra Equipe e ampliar a lista de contatos que este veria. Corrigido: Master/visão all mantêm o alcance global; gestor limitado só pode efetivar associação a Equipes que já enxerga; retenção de associação externa já efetiva é permitida sem expansão; ativar usuário/perfil sobre associação latente fora do escopo é recusado. Integração PostgreSQL adicionada com caso negado e controle permitido. Typecheck Node 22 passou; resultado da integração aguarda CI. Evidência `docs/qa/ACCESS-TEAM-CONTACT-SCOPE-QA-20261214.md`. Auditoria global continua incompleta.

## LST/DSP · aplicação de `contact_view` à audiência · 2026-12-14

A revisão das rotas de prévia de público e simulação encontrou que `candidateCounts` e `snapshotCandidates` aplicavam tenant, consentimento, status e cooldown, mas não a visão de Contatos do ator. Assim, a prévia podia agregar contatos fora do escopo e a simulação persistir suas referências na fotografia de candidatos, mesmo que a rota de destinatários aplicasse `contact_view`. Corrigido com `contactVisibilitySql` em ambas as consultas. Regressão sintética cobre `mine`, `none`, ausência de identificadores e a fotografia persistida; typecheck Node 22 passou. Integração PostgreSQL aguarda CI. Relatório `docs/qa/LST-DSP-CONTACT-VIEW-SCOPE-QA-20261214.md`. Esta revisão é focal; `semantic_authorization_reviewed:false` permanece.

## Dashboards · autorização das rotas atuais · 2026-12-14

Leitura estática das oito rotas atuais: permissões de página/domínio, tenant e `visibility()` para Atendimento; `contactVisibilitySql` para Conversão; `salesBase` e escopo mine/group/global para Flows; campos monetários apenas com `flow.value.view`. Testes e QA existentes cobrem os principais limites de página e escopo, incluindo mine/grupo, tenant, canal/fila/agente e valores ocultos. Não encontrei bypass nesta família. Detalhes e limites em `docs/qa/DASHBOARD-AUTHORIZATION-REVIEW-20261214.md`. Revisão focal sem testes novos; `semantic_authorization_reviewed:false` permanece.

## Autenticação · rejeição de cookie duplicado · 2026-12-14

`requireAuth` agora recusa dois cookies `ds_session` antes da resolução de sessão, limpa o cookie do navegador e não escolhe silenciosamente uma ocorrência. Regressão adicionada em `backend/test/auth-hardening.test.ts`; CI push 49336640854 e PR 49336669677 passaram com backend 965/965. Relatório `docs/qa/AUTH-DUPLICATE-COOKIE-QA-20261214.md`. Isso fecha somente o comportamento backend para duplicatas; prefixo `__Host-` e atributos de hosting continuam dependentes de HTTPS/proxy real.

### Revisão focal do catálogo de tipos de atividade · 2026-12-14

Leitura estática de `backend/src/activity-types.ts` e das migrations `0024`/`0031`: `GET /api/settings/activity-types` exige `access.view`; criação, edição e exclusão exigem `access.manage`; todas as consultas e mutações passam por `withTenant`, e as tabelas têm RLS tenant-scoped. A exclusão bloqueia tipos marcados como usados e a FK composta protege referências existentes. Não encontrei bypass de autorização ou de tenant nesta leitura focal. A evidência existente em `docs/qa/ACTIVITY-TYPES-QA.md` declara que a permissão específica para Configurações › Atividades permanece sem decisão; a convenção atual de `access.manage` não resolve nem aprova essa decisão de produto. Nenhum teste foi executado nesta revisão estática. Isso não encerra revisão dos demais handlers nem altera `semantic_authorization_reviewed:false`.

### Revisão focal · respostas rápidas pessoais e compartilhadas · 2026-12-14

Leitura estática de company/personal quick replies e migrations 0016/0017: respostas da empresa exigem `conv.message`, conversa visível e fila corrente; administração exige `access.manage` e fila dentro do escopo, salvo `queues.view_all`. Respostas pessoais exigem o grant próprio e limitam cada operação ao owner autenticado + tenant. RLS/FKs reforçam isolamento; auditoria não copia o conteúdo. Testes E2E existentes cobrem ownership, tenant, fila e gates. Nenhum bypass identificado neste recorte; nenhum teste executado nesta revisão. Envio/provedor e inserção no editor estão fora do escopo. A revisão semântica global permanece `false`.

### Revisão focal · catálogo e aplicação de tags · 2026-12-14

Leitura estática de catálogo, aplicação em conversas/contatos/e-mail/Flows e migrations de tags: isolamento tenant via `withTenant`/RLS e validações por tipo/estado nas rotas examinadas; nenhum bypass cross-tenant identificado neste recorte. Lacuna: REC §9 e PROP §6 especificam permissão por tipo para aplicar tags, enquanto contatos/profissionais usam `contact.sensitive.read` e tags IA não tiveram fluxo completo demonstrado. A decisão de grants por tipo segue pendente; nenhuma permissão nova foi criada nem proposta promovida. Relatório `docs/qa/TAGS-AUTHORIZATION-REVIEW-20261214.md`. Revisão estática, sem testes novos; `semantic_authorization_reviewed:false` permanece.

### Revisão focal · fila local Meus E-mails · 2026-12-14

Leitura estática de `email-queue.ts`/migration 0043: rotas exigem sessão; leitura usa `conv.view` e visão não-none; fechamento usa `conv.close`, verifica visão, owner da conta, tenant, estado, motivo e tag `email`. RLS/FKs e grants por coluna reforçam isolamento; busca por nome do contato só inclui SQL com `contact.read`; auditoria não registra conteúdo. Não encontrei bypass de owner/tenant neste recorte. E-mail real, caixas coletivas, envio, anexos, protocolo e retenção/purga permanecem fora/incompletos; não homologado para primeiro cliente que precise desse canal. Relatório `docs/qa/EMAIL-QUEUE-AUTHORIZATION-REVIEW-20261214.md`. Leitura estática, sem novos testes; revisão global continua `false`.

### Revisão focal · conversas Pendentes · 2026-12-14

Leitura estática de CONV-12/`visibility()`/migration 0054: criação exige responsável, `conv.transfer`, visibilidade e estado; listagem usa `conv.view` + canal/fila/visão; pendência privada só para o remetente, pública respeita escopo; retomada valida acesso antes de mutar, usa lock/estado/janela e resolve em transação. Lembretes são owner-only. Testes existentes cobrem tenant, canal, visão, ambas as ordens de corrida, janela fechada sem efeitos e minimização da observação. Nenhum bypass aparente neste recorte. Relatório `docs/qa/PENDING-CONVERSATIONS-AUTHORIZATION-REVIEW-20261214.md`; sem testes novos. A revisão dos demais handlers e das regras transversais de dados de contato segue necessária; global permanece `false`.

## Falha concorrente em conclusão de atividade · PERM-04 · 2026-12-14

Revisão de `POST /api/contacts/:id/activities/:activityId/complete` encontrou TOCTOU: a autorização inicial aplicava `contact_view`, mas bloqueava apenas a atividade e a consulta de resposta final não reaplicava o escopo. Corrigido com lock conjunto de contato/atividade e filtro de visibilidade na leitura final; mudança concorrente de gerente serializa, e contato já fora da visão responde 404 sem concluir atividade. Regressão PostgreSQL 16 sintética passou 1/1; typecheck passou. Evidência `docs/qa/CONTACT-ACTIVITY-COMPLETION-SCOPE-QA-20261214.md`, TAP `artifacts/qa/20261214T172932Z/contact-activity-completion-scope.tap`. Esta correção não fecha auditoria global de 247 rotas; `semantic_authorization_reviewed:false` permanece. CI oficial ainda aguarda.

## TOCTOU em conclusão de atividade e leitura de lembrete · PERM-04 · 2026-12-14

Além da conclusão de atividade, a revisão encontrou `POST /api/notifications/:id/read` sem serializar o gate `contact_view` com troca concorrente de gerente. Corrigido fazendo SELECT autorizado e lock `FOR UPDATE OF ct,n` antes do UPDATE. Regressão PostgreSQL concorrente cobre os dois endpoints: após mudança de gerente, conclusão e mark-read retornam 404, atividade não conclui, notificação fica não lida; manager update é confirmado. O teste PERM-04 passou 1/1; backend typecheck passou. Evidências `docs/qa/CONTACT-ACTIVITY-COMPLETION-SCOPE-QA-20261214.md`, `docs/qa/CONTACT-ACTIVITY-REMINDER-SCOPE-QA-20261214.md` e `artifacts/qa/20261214T173505Z/contact-scope-races.tap`. CI oficial ainda aguarda. Revisão semântica global permanece `false`.

## Operações de Contatos · CSV e lote · 2026-12-14

Leitura estática das rotas `POST /api/contacts/import.csv`, `/export.csv` e `/bulk`: importação exige `contact_view=all` antes de verificar duplicidades tenant-wide; exportação aplica tenant + `contact_view`, remove dados sensíveis e limita a 50.000 linhas; lote trava contatos já validados no escopo e verifica grants, gerente/tag/lista do tenant e estado rascunho. Não encontrei bypass neste recorte. Grant de tags por tipo e `lst.edit` continuam pendentes/fail-closed, sem inferir aprovação. Relatório `docs/qa/CONTACT-OPERATIONS-AUTHORIZATION-REVIEW-20261214.md`. Leitura estática, sem novos testes; revisão global permanece `false`.

## Qualificação, redes sociais e automação de status · CTT-09/12/16 · 2026-12-14

Leitura estática das rotas de qualificação, contatos e status: catálogos são tenant-scoped, leituras/mutações exigem `contact.read`/`access.view` e `access.manage` conforme o caminho; dados de uso agregado ficam apenas em Configurações. Card/históricos respeitam `contact_view`; `reason` do histórico é mascarado sem `contact.sensitive.read`. Links sociais aceitam HTTPS apenas nos hosts previstos, e alterações passam pelo contato visível. O sweep usa lock por tenant, não altera Perdido/Cancelado e reativa apenas `status.inactive`; sem bypass identificado. Atualização CTT-16 em 2026-12-15: agora conta atividades realizadas/concluídas; as ainda agendadas não contam. Teste PostgreSQL e CI 992/992 registrados em `docs/qa/CTT16-REAL-ACTIVITY-RESET-QA-20261215.md`. Scheduler intra-processo e observabilidade final não comprovados; revisão global permanece `false`.

### CTT-16 · revalidação da configuração do scheduler · 2026-12-16

GET/PUT da configuração agora revalidam `access.view`/`access.manage` sob o lock compartilhado; PUT também serializa com o lock do sweep para impedir conclusão concorrente usando prazo antigo. Parecer `docs/qa/CTT16-CONTACT-STATUS-AUTOMATION-AUTHORIZATION-RACE-REVIEW-20261216.md`. CI `d436203` passou 5/5 no push `49744913246` e PR `49744921516`; sem prova dedicada da interleaving. CTT-16 permanece PRONTO conforme classificação existente; scheduler operacional/observabilidade e revisão global continuam pendentes.

### LST/DSP · escopo atual de audiência e simulação · 2026-12-16

Prévia LST, consulta de recipientes DSP e simulação/lançamento local agora carregam grants atuais e `contact_view` sob lock compartilhado antes da consulta ou snapshot. Parecer focal `docs/qa/DSP-AUDIENCE-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; CI `357cd23` passou 5/5 push/PR `49746083555`/`49746091424`, sem teste específico da interleaving. Cobertura não representa toda a família LST/DSP; envio continua desabilitado/não homologado e auditoria global permanece `false`.

## Linha do tempo e foto privada · CTT-13/20 · 2026-12-14

Leitura estática: a timeline checa `contact_view` primeiro; atividades e razões ficam atrás de `contact.sensitive.read`; conversas exigem `conv.view` e `visibility()`. Foto exige `contact.read`/`contact.write`, tenant e `contact_view`, valida conteúdo/tamanho/dimensões e usa storage privado; uploads só são promovidos após revalidação do contato, exclusões S3 usam fila durável. Sem bypass aparente. Cobertura mine/peer existe, mas esta revisão não executou teste nem validou storage/scanner comerciais ou corrida de foto. Relatório `docs/qa/CONTACT-TIMELINE-PHOTO-AUTHORIZATION-REVIEW-20261214.md`; global permanece `false`.

## Distribuição e inbound simulado · CONV-08/09/10 · 2026-12-14

Leitura estática de `distribution.ts` e callsite: tenant/RLS, fila no escopo para `conv.simulate`, permissões/perfil/canais/filas/grupo/presença/capacidade para candidatos e locks por fila/usuário; não vi bypass cross-tenant/fila. `loadAppConfig` recusa simulação em produção e Compose EasyPanel fixa `SIMULATED_CHANNEL=0`. Limite: evento simulado pode referenciar contato do tenant fora de `contact_view`, pois representa recebimento externo e só está disponível em ambiente não produtivo. Inbound/provedor real e aceite CONV-08/BL-03 continuam pendentes. Relatório `docs/qa/CONVERSATION-DISTRIBUTION-AUTHORIZATION-REVIEW-20261214.md`; leitura estática sem novos testes; global permanece `false`.

## Convites e sessões · 2026-12-14

Leitura estática dos endpoints e migrations `0061`/`0062`: convites exigem `access.manage`, validam grants/visões alvo, são tenant-bound, token persistido apenas como hash, expiram em 24h e limitam tentativas de redenção a cinco; redeem revalida estado/perfil e consome o convite sob lock antes de ativar usuário/sessão. Listagem não expõe token/hash; revogação de convite é tenant-scoped e auditada. Revogação de sessões exige `access.manage`, oculta outro tenant, protege Master e usa função SQL que confere tenant de contexto e só revoga sessões ativas. Testes de integração existentes cobrem uso único, revogação, limite, sessão expirirada, falta de permissão e cross-tenant; não foram executados nesta leitura. Sem bypass aparente neste recorte. Processo operacional de onboarding/entrega do convite, MFA/recuperação e revisão semântica global continuam abertos. Relatório `docs/qa/INVITATIONS-SESSIONS-AUTHORIZATION-REVIEW-20261214.md`; global permanece `false`.

Seguimento PRM-R9: a inativação fazia a sessão falhar enquanto o usuário estava inativo, mas não revogava os tokens persistidos; reativação poderia restaurar cookies antigos. O handler agora revoga sessões ativas na transação de inativação e registra a contagem. Regra `FOR UPDATE` usada na criação de sessão serializa login concorrente com a mudança de status. Regressão integrada cobre o 401 após reativação e auditoria; CI push 49360723789 e PR 49360734760 passaram cinco jobs cada. Relatório `docs/qa/USER-INACTIVATION-SESSION-REVOCATION-QA-20261214.md`. Esta correção focal não conclui a revisão global.

## Configurações da organização e bootstrap · 2026-12-14

`company.ts` exige `org.view` para leitura e `org.manage` para escrita; `withTenant`, RLS, grants por coluna e ausência de `DELETE` protegem os catálogos de unidades/departamentos. `org_type` é imutável conforme a decisão de ativação. Não encontrei bypass neste recorte. O bootstrap aceita modo `evaluation` sintético ou `customer` com slug/nome/tipo validados; tenant real ainda não provisionado, dados não presumidos. CI push 49364852151 e PR 49364866319 passaram, incluindo integração `customer` com PostgreSQL descartável. Relatório `docs/qa/ORG-CONFIG-BOOTSTRAP-AUTH-REVIEW-20261214.md`; revisão global continua `false`.

## CTT-22 · autorização de documento antes de scanner/storage · 2026-12-14

Em `contact-documents.ts`, a sessão/grants e o alvo/type eram verificados depois de Fastify materializar o corpo de até 20 MiB; scanner também podia rodar para proprietário invisível ou tipo inativo. O hook de rota `preParsing` agora valida autenticação, grants, `contact_view` do dono e tipo ativo antes do parser; handler reautentica e revalida antes de scanner/storage, e a escrita final revalida com lock. Teste focal Node 22 5/5: não há parsing, scanner ou storage para sessão ausente, dono fora da visão ou tipo inativo; falhas parciais e tipo desativado concorrente seguem cobertos. CI push 49368027161 e PR 49368044434 passaram os cinco jobs, incluindo integração PostgreSQL completa. Relatório `docs/qa/DOCUMENT-UPLOAD-AUTH-BEFORE-SCAN-QA-20261214.md`. CTT-22 permanece PARCIAL por provedor comercial, OCR/alertas, retenção e gates de privacidade; revisão semântica global segue `false`.

### CTT-22 · revogação concorrente no acesso privado · 2026-12-16

As rotas privadas e o ciclo de upload agora recarregam grant/visão sob lock, inclusive no preflight, registro pendente, finalização e leitura de bytes. Parecer estático `docs/qa/CTT22-DOCUMENT-ACCESS-REVOCATION-RACE-REVIEW-20261216.md`; status PARCIAL e limites comerciais/privacidade permanecem.

### CTT-13 · revogação concorrente no acesso a foto · 2026-12-16

As rotas de leitura, upload e exclusão em `contact-photos.ts` agora recarregam usuário/perfil/grants/`contact_view` sob lock antes da leitura ou alteração e repetem a validação do upload antes do parse, scanner, reserva e finalização. Parecer `docs/qa/CTT13-CONTACT-PHOTO-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`. CI do código `3c2cc6a` passou push `49742199710` e PR `49742206532`, 5/5 cada; testes existentes não demonstram especificamente a corrida. Status de CTT-13 mantido; revisão global continua `false`.
## PRD-05 · upload de arquivo de produto antes de parse/scanner · 2026-12-14

`POST /api/products/:productId/files` agora faz autenticação, grant `products.files.manage` e lookup do produto tenant-scoped em `preParsing`, antes de Fastify parsear o corpo. Após o parse, handler reautentica e revalida produto antes do scanner; persistência segue tenant-scoped. Regressão focal Node 22 cobre 401/403/404 sem parse/scanner/storage e remoção concorrente antes do scanner: 4/4; validação total focal 9/9; typecheck passou. CI push `49369977562` e PR `49369992760` passaram cinco jobs cada, incluindo regressão completa Node22/PostgreSQL16. Evidência `docs/qa/PRODUCT-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`. Homologação comercial pendente; revisão semântica global continua `false`.

### PRD-05 · revogação concorrente nos arquivos privados · 2026-12-16

Listagem, upload, conteúdo e exclusão agora recarregam o grant `products.files.manage` sob lock compartilhado dentro da transação; upload revalida em cada fase e leitura mantém o lock ao obter bytes. Parecer estático `docs/qa/PRD05-PRODUCT-FILES-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`. CI do código `4348618` passou 5/5 no push `49743625291` e PR `49743633961`; suíte existente não prova interleaving específica. Revisão global segue `false`; homologação de storage/provider mantém PRD-05 parcial.
## CTT-13 · upload de foto antes do parser/scanner · 2026-12-14

Seguimento da revisão de timeline/foto: `PUT /api/contacts/:contactId/photo` agora valida sessão, `contact.write` e `contact_view` com RLS/tenant no `preParsing`. Handler reautentica e revalida após o parse, antes do scanner; a persistência revalida o owner, e a finalização mantém lock. Teste sintético cobre 401/403/404 sem parsing e mudança de visibilidade antes do scanner (4/4); typecheck passou. CI push `49371687766` e PR `49371700021` passaram os cinco jobs, inclusive integração PostgreSQL completa; pushes/PRs `49372341860`/`49372357515` e `49372954830`/`49372971797` passaram após as reconciliações documentais. Relatório `docs/qa/CONTACT-PHOTO-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`. Revisão global continua `false`.

### Varredura dos parsers de corpos binários · 2026-12-14

Busca estática em `backend/src` encontrou somente três rotas de upload que usam os parsers binários customizados de `application/octet-stream`/imagem: documentos, arquivos de produto e foto de contato. Todas agora usam `preParsing` para autenticação e checagem do escopo/destino antes de parsear; as três revalidam no handler antes de usar recursos sensíveis, e produto/foto repetem o alvo antes do scanner. Evidências por rota: `DOCUMENT-UPLOAD-AUTH-BEFORE-SCAN-QA-20261214.md`, `PRODUCT-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md` e `CONTACT-PHOTO-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`. Busca não prova ausência de fluxos de upload por parsers/frameworks não reconhecidos nem encerra revisão semântica global.

## LST/DSP · rotas e autorização · 2026-12-14

Leitura estática de `backend/src/dsp-lst.ts`, catálogo de permissões e contrato local. Rotas exigem sessão e permissão; operações são tenant-scoped, e leituras de listas a partir de campanhas exigem `lst.view`. `contact_view` e mascaramento de destinatários estão cobertos pela revisão focal de escopo existente. Não identifiquei bypass nesta fatia. Permissões ➕ continuam indisponíveis; publicação/simulação local não equivalem a envio externo. Relatório `docs/qa/DSP-LST-AUTHORIZATION-REVIEW-20261214.md`. Sem teste novo; revisão semântica global permanece `false`; LST/DSP não está homologado para primeiro cliente.

## Recuperação break-glass do Master · 2026-12-14

Leitura estática de `reset-master-password.ts`, perfil Compose, guia, migration de segurança e testes existentes: não há endpoint; job é opt-in (`account-recovery`), exige confirmação literal antes de ler segredos/conectar, localiza uma conta Master ativa inequívoca e atualiza credencial, revoga sessões e audita em uma transação. Usa `doctorsale_migrator` (alto privilégio). O identificador do operador é declarativo, não autenticação; controle de acesso real do EasyPanel não foi verificado. Recuperação por UI/2FA continua proposta. Relatório `docs/qa/MASTER-PASSWORD-RESET-AUTHORIZATION-REVIEW-20261214.md`. Leitura estática; sem execução do job ou teste novo; revisão semântica global permanece `false`.

## Worker de exclusão de objetos privados · 2026-12-14

Leitura estática do worker, callsite, adapter e migrations 0070–0072: fila RLS tenant-scoped, acesso direto da API restrito a INSERT e funções estreitas SECURITY DEFINER para claim/retry/complete/sweep; claim usa SKIP LOCKED e lease. QA Garage/Postgres anterior já cobre consumo/retry/reclaim. Não identifiquei bypass ou leitura/listagem do bucket. Limites: worker no processo API, sem prova de operação multi-instância, alertas/limites e storage comercial. Relatório `docs/qa/PRIVATE-OBJECT-DELETION-WORKER-REVIEW-20261214.md`. Sem teste novo; auditoria global permanece `false`.


## Helpers de entrada e autorização · atualização 2026-12-14

Revisão focal de `contact-search-input.ts`, `login-limiter.ts`, `pending-reminder-time.ts` e `migrations.ts`, com callsites em `app.ts`, `conv-pending.ts` e `migrate.ts`, e regressão Node 22 43/43: `docs/qa/SEMANTIC-AUTH-HELPER-REVIEW-20261214.md`. Não apareceu bypass nesse recorte. `login-limiter.ts` não é importado no runtime; o servidor usa `login-throttle.ts` com PostgreSQL compartilhado. A contagem AST foi atualizada para 260 registros. Isso ainda não reconcilia cada handler contra requisito aprovado, campos, tenant/visão, estados e testes por perfil; `semantic_authorization_reviewed:false` permanece.

## Busca da caixa de e-mail e `contact_view` · 2026-12-14

Na busca textual de `backend/src/email-queue.ts`, a correspondência pelo nome do contato consultava o tenant e exigia `contact.read`, mas não aplicava a visão `contact_view`. Isso permitia que o nome de um contato fora da visão revelasse qual item da caixa própria tinha aquele endereço e alterasse as contagens da busca. A subconsulta agora inclui `contactVisibilitySql` do usuário atual tanto nos itens quanto nas contagens. Teste focal ampliado para `contact_view=mine`; ver `docs/qa/EMAIL-QUEUE-CONTACT-VIEW-AUTH-REVIEW-20261214.md`. Typecheck e asserções SQL puras passaram; a suíte de integração local abortou antes dos subtestes por `SIGSEGV` no Node 20. CI oficial do PR #1, run `49437726902`, executou backend Node 22/PostgreSQL 16: 991/991, 0 falhas e 0 skips, cinco jobs verdes. Este achado corrige uma rota focal; `semantic_authorization_reviewed:false` permanece.

### Recheck focal · presença e notificações de transferência · 2026-12-15

No HEAD documental `fc325bfa7eba21a5b94c2a5a0557a30ce4449474`, revisei estaticamente as quatro rotas `GET/PUT /api/me/presence` e `GET/POST /api/conversation-transfer-notifications*`. Presença está limitada ao ator, tenant e `conv.message`; avisos filtram tenant, destinatário e visibilidade atual da conversa, e a marcação de leitura não aceita IDs de outro usuário. Migration 0088 reforça RLS/FKs tenant-scoped. Não identifiquei bypass neste recorte; não executei testes. O parecer `docs/qa/PRESENCE-TRANSFER-NOTIFICATIONS-AUTH-REVIEW-20261215.md` documenta limites, inclusive texto livre da observação. A contagem AST continua 260 registros sem alteração de rotas desde `efff846`; a revisão semântica global permanece incompleta.

### Adendo 2026-12-15 · checklist atribuído e `flow.view`

O teste de matriz sem `flow.view` antes cobria somente ausência de atribuições. Adicionado caso sintético em CI: o usuário vê em Minhas Tarefas somente o item explicitamente atribuído, com `flowTitle` mascarado; `GET /api/flows/:id` continua 403. Alinhado a D-02/FLW-08/FLW-15. Nenhuma mudança de runtime. CI commit `1312593`, push `49681638033` e PR `49681647375` verdes. Esse recorte não altera o marcador global `semantic_authorization_reviewed:false` nem encerra a revisão das 260 rotas.

### Adendo · ação de checklist e `flow.move` indisponível · 2026-12-15

A tela desabilitava conclusão/reabertura para os usuários atribuídos sem `flow.move`, embora D-02/FLW-08 determinasse a atribuição automática e o handler aplicasse ownership/etapa atual sob lock, sem essa permissão. Corrigida somente a UI; tarefa avulsa segue sob `flow.task.manage`. Teste frontend 12/12 e regressão backend: ator sem `flow.view`/`flow.move` conclui e reabre item atribuído, mas não acessa detalhe do Flow. CI `689ea4e` push/PR `49683454377`/`49683461107`, 5/5 cada. Detalhes em `docs/qa/FLOW-CHECKLIST-COMPLETION-UI-AUTH-QA-20261215.md`. `semantic_authorization_reviewed:false` permanece.

### Cache das leituras privadas de documentos CTT-22 · 2026-12-16

As leituras autenticadas de tipos, listas, detalhe e conteúdo retornam `Cache-Control: no-store`. A regressão PostgreSQL + S3 sintético cobre as quatro respostas; CI do commit de código `666abb4`, push/PR `49687851737`/`49687856249`, passou 5/5 jobs em cada gatilho. Parecer `docs/qa/CTT22-PRIVATE-DOCUMENT-CACHE-REVIEW-20261216.md`. O resultado não encerra revisão das demais rotas ou homologação da camada externa.

## Configurações de canais, filas e distribuição · 2026-12-16

Revisados GET e seis handlers de mutação em `channels.ts` contra PROP §3.1, C-09/C-10 e REC §11.1/11.3. O GET limita canais/filas, redige configurações fora do escopo e filtra donos; mutações exigem grants correspondentes, visão do canal/fila, vínculos válidos e tenant. UUIDs de donos ocultos são omitidos, e as relações existentes são preservadas pelo backend ao salvar. Grupo exige escopo integral; capacidade preserva overrides ocultos. Teste A-01 passou no CI do commit `c2572b1` (push/PR `49690835910`/`49690843899`, backend 994/994, zero skips). Relatório `docs/qa/CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md`; a revisão dos 260 handlers continua incompleta.

## Atualização · CONV-32 criação automática de Flow no encerramento · 2026-12-15

A leitura de `GET /api/conversations/:id/close-flow-preview` e `POST /api/conversations/:id/close` encontrou um bypass que não constava nas famílias examinadas: `conv.close` permitia escolher etapa e responsável do Flow sem as permissões `flow.move`/`flow.assign`, e a prévia enumerava todos os usuários ativos e etapas abertas do modelo. Corrigido em `33a357b`: a prévia não enumera escolhas; estágio e responsável são determinados pela regra e overrides divergentes retornam 403 `flow_assignment_unavailable`. API/PostgreSQL 2/2 e Chrome sintético 3/3; CI push/PR `49678295535`/`49678301917`, ambos 5/5. Relatório `docs/qa/CONV32-FLOW-ASSIGNMENT-AUTH-REVIEW-20261215.md`.

Esta descoberta confirma que a conclusão de “nenhum bypass” de revisões focais se aplica somente ao escopo de cada uma. O inventário cobre a contagem de rotas, mas a correspondência individual entre autorização, campos sensíveis, requisito aprovado, estado, concorrência e perfis ainda não foi comprovada para todos os 260 handlers. `semantic_authorization_reviewed:false` permanece; primeiro cliente NÃO LIBERADO.

### D-02 · notificações de checklist de Flow · 2026-12-15

Revisados listagem e mark-read: o GET restringe tenant/destinatário e mascara título quando o Flow não está visível; o POST limita tenant, ID e destinatário, respondendo 404 sem alterar notificação de outro usuário/tenant. E2E reforçado com minimização de campos e ramo de título mascarado; suíte Flows 7/7 em PostgreSQL 16/Chrome sintético. Relatório `docs/qa/FLOW-CHECKLIST-NOTIFICATION-AUTH-REVIEW-20261215.md`. Nenhum bypass encontrado neste recorte; conclusão não amplia a revisão para as demais rotas.

## Resgate de convite e sessão criada · evidência CI · 2026-12-15

Revisão focada da rota anônima `POST /api/auth/invitations/redeem` e migration `0062`: token de uso único com hash persistido, perfil/expiração/estado revalidados sob lock, senha Argon2id, limite de cinco reservas e criação atômica do usuário/aceitação. A sessão é criada no tenant após resgate. Testes de uso único, replay, revogação, limite e sessão fazem parte de `backend/test/access-session-revocation-integration.test.ts`; a suíte integral passou no CI Node 22/PostgreSQL 16 nos runs push/PR `49680026936`/`49680038071` (5/5 cada). Tentativa local Node 20 abortou com SIGSEGV do runner e não conta como evidência. Relatório `docs/qa/INVITATIONS-SESSIONS-AUTHORIZATION-REVIEW-20261214.md`. Sem bypass identificado nesta fatia; inventário global permanece incompleto.

### Adendo 2026-12-16 · concorrência em conteúdo privado CTT-13/22

Revisão estática identificou janela entre checagem de `contact_view` e leitura de bytes em downloads privados de documentos (`GET /api/documents/:id/content`) e fotos (`GET /api/contacts/:contactId/photo`). Ambos agora mantêm lock da linha do proprietário com o predicate de visibilidade durante a leitura/validação e o liberam antes do envio HTTP. Pareceres `CTT22-DOCUMENT-DOWNLOAD-VISIBILITY-RACE-REVIEW-20261216.md` e `CTT13-CONTACT-PHOTO-VISIBILITY-RACE-REVIEW-20261216.md`. CI dos códigos `beb360d` e `f01501b` passou 5/5 jobs nos eventos push/PR (`49698684358`/`49698692265` e `49699370537`/`49699379353`). São revisões focais; não alteram `semantic_authorization_reviewed:false`.

### Recontagem AST e rotas sem `requireAuth` inline · 2026-12-16

Nova varredura AST do TypeScript sobre os 47 arquivos atuais de `backend/src` encontrou 260 chamadas `app.get/post/put/patch/delete` e um registro genérico `app.route` com dois métodos (`GET` e `POST`): 261 chamadas de registro e 262 handlers HTTP. As referências históricas a “260 rotas” neste inventário contam somente as chamadas com verbo como método, não os dois handlers do registro genérico. Não houve instalação de dependências.

A busca por `requireAuth` no corpo inline retornou 11 candidatos; inspeção manual classificou todos: health live/ready, login, resgate de convite e oferta pública LST são rotas anônimas intencionais já protegidas/minimizadas conforme descrito acima; `GET/POST /api/flows/:id/conversation-start` autentica e falha fechado com 403; e cinco rotas de configurações de requisição/orçamento chamam o helper `authorize`, que aplica `requireAuth`, `flow.config.manage` e tipo de organização Negócios. Nenhuma falha de autenticação foi identificada neste recorte. O filtro por texto não resolve chamadas indiretas e não constitui auditoria completa.

`semantic_authorization_reviewed:false` permanece: a verificação não mapeia individualmente cada handler aos requisitos aprovados, campos, visões, estados, testes negativos e corridas concorrentes.

### Revisão focal dos helpers centrais de política · 2026-12-16

Leitura estática de `access-policy.ts`, `access-scope.ts`, `need()`/`loadPrincipal()` e callsites de perfil, convite e grupos. Permissões indisponíveis permanecem negadas pelo gate central mesmo com grant legado; grants comuns são limitados às permissões/visões do ator; escopos preservam vínculos existentes mas bloqueiam novas atribuições fora do alcance; filtros de contato são tenant-scoped. O convite confere grants e visões do perfil alvo. Não identifiquei bypass neste recorte. Relatório `docs/qa/ACCESS-POLICY-CENTRAL-AUTH-REVIEW-20261216.md`; testes existentes não executados nesta revisão. A análise não prova condições de corrida administrativas nem reconcilia cada requisito/handler; `semantic_authorization_reviewed:false` permanece.


### Revisão focal · atividades de contato e responsáveis · 2026-12-16

Em `contact-activities.ts`, as gravações de CTT-21 agora revalidam grants e `contact_view` sob o lock de autorização compartilhado usado pelas rotas administrativas. A atribuição confere acesso efetivo do responsável e se a visão dele alcança o contato. Parecer `docs/qa/CONTACT-ACTIVITIES-AUTHORIZATION-RACE-REVIEW-20261216.md`. Sem mudança de permissões; CTT-21/C-08 permanecem PARCIAIS por automação externa gated e revisão global incompleta. CI do código `f7a64e5` passou 5/5 nos runs push/PR `49726474701`/`49726480253`; a reconciliação documental atualizada no HEAD `8af41a4` passou 5/5 no push `49732111007`.

### Revisão focal · catálogo de tipos de atividade C-08 · 2026-12-16

As quatro rotas administrativas em `activity-types.ts` foram comparadas a C-08/MK-127 e às migrations 0024/0031. Observei sessão, `access.view`/`access.manage`, RLS/`withTenant`, colisões sem sobrescrita e exclusão serializada com `ever_used`; não identifiquei bypass nesta família. A permissão específica continua sem decisão. Parecer `docs/qa/ACTIVITY-TYPES-AUTHORIZATION-REVIEW-20261216.md`. Nenhum teste executado nesta leitura; auditoria global segue `false`.


### CTT-21 · leitura do lembrete e revogação concorrente · 2026-12-16

`POST /api/notifications/:id/read` conferia grant e `contact_view` no principal carregado antes da transação. Agora adquire o lock compartilhado de autorização, relê usuário/perfil/grants/visão e usa a visão efetiva na leitura bloqueante da notificação e do contato antes de marcar `read_at`. O escopo continua limitado ao destinatário e ao tenant. Parecer `docs/qa/CONTACT-ACTIVITY-REMINDER-READ-AUTHORIZATION-RACE-REVIEW-20261216.md`. Revisão estática; nenhum teste adicionado/executado. CI existente não demonstra especificamente esta interleaving. `semantic_authorization_reviewed:false` permanece.

### CTT-20/21 · leituras de timeline e atividade · 2026-12-16

Timeline de contato, tipos e atividades revalidam grants, `contact_view` e escopo de conversas sob lock antes de ler fontes pessoais/sensíveis. Parecer `docs/qa/CTT20-21-PRIVATE-TIMELINE-ACTIVITY-READ-REVALIDATION-20261216.md`; CI do código `01ecf65` passou 5/5 em push/PR `49747825943`/`49747834241`. A suíte não prova a interleaving; CTT-20/21 mantêm PARCIAL e revisão semântica global permanece `false`.

### Contatos · leituras principais e histórico · 2026-12-16

`GET /api/contacts/:id`, `POST /api/contacts/search` e históricos de status, alterações, primeiro contato, consentimento e conversas agora recarregam usuário/perfil/grants/`contact_view` sob lock compartilhado. Histórico de conversas também exige `conv.view` efetivo e usa `visibility()` do acesso atual. Parecer `docs/qa/CONTACT-READ-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; CI de `07b2ca3` passou 5/5 no PR `49750518167`; CI de `3342960` passou 5/5 push/PR `49751244622`/`49751252438`. Revisão focal estática, não comprova a interleaving nem conclui `semantic_authorization_reviewed`.

### Flows · autorização concorrente de leituras e mutações · 2026-12-16

Rotas GET de Flows, configuração, automações, execuções, notificações e tarefas recarregam grants/escopos atuais sob lock. Valores respeitam `flow.value.view`; IDs de conversa exigem `conv.view`; títulos são mascarados quando falta `flow.view`. Mutações de Flow, checklist, configuração, automações e tarefas revalidam grants e usuário ativo dentro da transação; campos de contato/conversa/valor seguem os grants atuais. Parecer `docs/qa/FLOW-CRM-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; CI de `981f958`, `72cfb36`, `fdf742d` e `06d169a` passou 5/5 em push/PR (`49752636905`/`49752648058`, `49753951251`/`49753963410`, `49755039184`/`49755051661`, `49755528281`/`49755538203`); `f45cb4a` passou 5/5 (`49756671417`/`49756683852`) e `2b0810c` passou 5/5 (`49757017905`/`49757027339`). Revisão estática; não demonstra a interleaving nem conclui a auditoria semântica global.

### Canais, filas e distribuição · revogação concorrente · 2026-12-16

As seis mutações de configuração em `channels.ts` agora adquirem o lock compartilhado de autorização, recarregam usuário/perfil/grants e escopos atuais de canais/filas dentro da transação e só então verificam permissão e escopo, preservando lock até commit. Abrange distribuição de grupo, horário geral, capacidade, edição de canal, criação de fila e edição de fila. Parecer atualizado `docs/qa/CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md`. Revisão estática; nenhum teste adicionado ou executado localmente. `semantic_authorization_reviewed:false` permanece.

### CONV-12 e EML · revogação durante gravação · 2026-12-16

As gravações `POST /api/conversations/:id/pending`, `POST /api/conversations/:id/resume`, baixa do lembrete Pendentes, `PATCH /api/email/items/:id/read` e `POST /api/email/items/:id/close` agora adquirem o lock compartilhado de acesso, recarregam usuário/perfil/grants e revalidam `conv.transfer`, `conv.view` ou `conv.close` dentro da transação. A visibilidade em criar/retomar Pendentes usa os escopos atuais de canal/fila. Pareceres `docs/qa/PENDING-CONVERSATIONS-AUTHORIZATION-REVIEW-20261214.md` e `docs/qa/EMAIL-QUEUE-AUTHORIZATION-REVIEW-20261214.md`. Revisão estática; nenhum teste específico adicionado/executado localmente. `semantic_authorization_reviewed:false` permanece.

Relatório consolidado: `docs/qa/CONV12-EMAIL-AUTHORIZATION-RACE-REVIEW-20261216.md`.

### CTT-17 / CTT-28 · mutações de tags de contato · 2026-12-16

`PUT /api/contacts/:id/tags` e `PUT /api/contacts/:id/professional-tags` recarregam grants efetivos e `contact_view` sob o lock de acesso antes de bloquear/escrever o contato. Parecer `docs/qa/CONTACT-TAGS-AUTHORIZATION-RACE-REVIEW-20261216.md`; CTT-17/28 mantêm rótulos e classificação atuais, e `semantic_authorization_reviewed:false` permanece. Revisão estática; sem teste específico local.

### CONV-25 · respostas rápidas pessoais · 2026-12-16

`POST`, `PUT` e `DELETE /api/personal-quick-replies` revalidam o grant de gestão sob o lock de acesso antes da escrita. Parecer `docs/qa/CONV25-PERSONAL-QUICK-REPLIES-AUTHORIZATION-RACE-REVIEW-20261216.md`. Revisão estática; status CONV-25 não alterado e auditoria semântica global segue incompleta.

### CHT-01 · chat interno legado · 2026-12-16

Leituras autenticadas e envio revalidam `conv.chat` sob lock antes da consulta/gravação. Parecer `docs/qa/CHT01-PERSONAL-CHAT-AUTHORIZATION-RACE-REVIEW-20261216.md`. A chave continua indisponível; CHT-01 permanece GATED e nenhuma autorização de produto foi inferida.

### CTT-09 · configuração das listas de qualificação · 2026-12-16

POST/PUT/DELETE de opções revalidam `access.manage` sob lock compartilhado antes de modificar catálogo e dados relacionados. Parecer `docs/qa/CTT09-QUALIFICATION-OPTIONS-AUTHORIZATION-RACE-REVIEW-20261216.md`. Revisão estática; classificação de CTT-09 preservada.

### Catálogo geral de tags · 2026-12-16

POST/PUT de `/api/settings/tags` revalidam `access.manage` sob lock compartilhado. Parecer `docs/qa/TAG-CATALOG-AUTHORIZATION-RACE-REVIEW-20261216.md`. Revisão estática; regras por tipo preservadas.

### CONV-24 · respostas rápidas compartilhadas · 2026-12-16

Listagem e edição administrativa revalidam `access.manage`; leitura por conversa revalida `conv.message`; todos usam escopo atual de filas sob lock. Parecer `docs/qa/CONV24-COMPANY-QUICK-REPLIES-AUTHORIZATION-RACE-REVIEW-20261216.md`. Revisão estática; decisões de produto preservadas.

### CTT-27 · importação, exportação e ações em lote · 2026-12-16

As rotas CSV e bulk revalidam grants de ação e `contact_view` sob lock antes de consultar ou gravar. Parecer `docs/qa/CTT27-CONTACT-OPERATIONS-AUTHORIZATION-RACE-REVIEW-20261216.md`; classificação e permissões permanecem sem mudança.

### Dashboards · revogação concorrente · 2026-12-16

As oito rotas atuais de `backend/src/dashboards.ts` recarregam usuário/perfil/grants/visões/escopos sob lock compartilhado dentro da transação e revalidam gates de página e domínio antes de consultar. Exposição monetária é determinada pelo grant atual. Parecer focal `docs/qa/DASHBOARD-AUTHORIZATION-REVIEW-20261214.md`; revisão estática, sem teste local dedicado e sem prova específica da interleaving. `semantic_authorization_reviewed:false` permanece até revisão integral e independente dos 262 handlers.

### Tags e encerramento · revogação concorrente · 2026-12-16

Catálogos de tags/motivos, mutações de tags e configuração de regras de Flow agora recarregam grants atuais dentro da transação. Prévia, encerramento individual/em lote e fechamento na Entrada remontam `visibility()` com o escopo atual. Parecer `docs/qa/CLOSE-TAG-FLOW-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática, sem teste local dedicado e sem prova específica da interleaving. REC/PROP e grants não foram alterados; auditoria global continua incompleta.

### Conversas, mensagens e requisição · revogação concorrente · 2026-12-16

Listagem/detalhe/timeline, aceite, mensagens simuladas/resposta/inbound/entrega/retry e leitura/escrita da requisição revalidam grants e escopos sob lock transacional; campos de saúde são selecionados apenas após revalidar `contact.sensitive.read`. Parecer `docs/qa/CONVERSATION-READ-MESSAGE-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática, sem teste local dedicado e sem prova específica da interleaving. Envio permanece simulado; auditoria global continua incompleta.

### Transferências e notificações · revogação concorrente · 2026-12-16

Transferência, destinos elegíveis e leitura/marcação de notificações agora revalidam grants/visões/escopos sob lock dentro da transação. Parecer `docs/qa/CONVERSATION-TRANSFER-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática, sem teste local dedicado, CI pendente e sem prova específica da interleaving. Auditoria global continua incompleta.

### Administração de acesso · revogação concorrente · 2026-12-16

Mutações de perfis, grupos, usuários, convites e revogação de sessões agora adquirem o lock administrativo exclusivo, recarregam o ator e revalidam `access.manage`/autoridade de grants e escopos dentro da transação. Leituras de perfis, convites, grupos, usuários, prévia de visibilidade e recursos usam o principal/escopos atuais sob lock compartilhado. A entrada simulada monta a visibilidade de conversa reutilizada com o principal atual. Parecer `docs/qa/ACCESS-ADMINISTRATION-AUTHORIZATION-RACE-REVIEW-20261216.md`; revisão estática; CI do código `30c6197` passou push/PR 5/5, sem teste dedicado que prove a interleaving; CI das leituras está pendente. O escopo global de 262 handlers segue incompleto.

### Gravações de contatos · principal atualizado · 2026-12-16

Criação/edição, atribuição de gerente, fila preferencial, contatos semelhantes, duplicidade e cartão após gravação usam grants/visões atuais sob lock; a verificação de ID no pre-handler e as opções de fila também usam escopos atuais. Dados profissionais recebem o principal atualizado. CPF em duplicidade só é consultado com `contact.sensitive.read`. Parecer `docs/qa/CONTACT-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`; revisão estática, sem teste local dedicado, CI de `8e1f7a9` passou 5/5 (push/PR), commit integrado `5aa77e0` passou CI push/PR 5/5 (`49771634118`/`49771647948`) e sem prova específica de interleaving. Auditoria global permanece incompleta.

### Organização e tipos de atividade · revogação concorrente · 2026-12-16

Leituras/escritas de organização, unidades, departamentos e catálogo de tipos de atividade revalidam seus grants `org.view`/`org.manage` ou `access.view`/`access.manage` sob lock compartilhado na transação. Parecer `docs/qa/ORG-ACTIVITY-CATALOG-AUTHORIZATION-RACE-REVIEW-20261216.md`; revisão estática, sem teste local dedicado, CI de `8e1f7a9` passou 5/5 (push/PR), commit integrado `5aa77e0` passou CI push/PR 5/5 (`49771634118`/`49771647948`) e sem prova específica da interleaving. `semantic_authorization_reviewed:false` permanece.


### CTT-12 · links sociais de contatos · 2026-12-17

Revisão focal de criação, edição, leitura do cartão, persistência e histórico dos links sociais. `POST/PATCH` exigem `contact.write` e revalidam grant/visão atuais; a leitura exige `contact.read`, recarrega escopo e limita contato/tenant; a junção dos links é tenant-scoped. Histórico guarda somente nomes de campos. Teste E2E existente cobre criação, edição parcial, limpeza, validação de host, isolamento entre organizações e ausência dos valores no histórico; migration 0068/db-checks cobrem RLS e privilégios. Nenhum bypass identificado neste recorte. A decisão de grant dedicado/classificação do link precisa ser reconciliada com o catálogo de dados; não alterei permissões. Parecer `docs/qa/CTT12-SOCIAL-PROFILES-AUTHORIZATION-REVIEW-20261217.md`. Revisão estática, sem teste novo ou prova de corrida de revogação; `semantic_authorization_reviewed:false` permanece.


### Produtos · revalidação de grants em transações · 2026-12-17

As rotas transacionais não relacionadas a arquivos em `backend/src/products.ts` agora usam `withProductAccess`: lock compartilhado, principal/grants atuais e validação de todos os grants do handler dentro da transação tenant-scoped, mantendo o lock até commit. Campos de custo/estoque e o teto derivado do perfil usam o principal atualizado. Rotas de arquivos mantêm `lockAndReloadFileAccess`. Código `8a6bb39`; CI push `50099152879` passou 5/5. Parecer `docs/readiness/2026-12-17-product-auth-revalidation/reports/PRODUCT-AUTH-REVALIDATION.md`. Sem teste dedicado de interleaving; isso fecha apenas a corrida de revogação no recorte de produtos, não a revisão semântica global de 262 handlers. `semantic_authorization_reviewed:false` permanece; PRD-09–12 e primeiro cliente seguem abertos.


### CTT-21 · leitura sensível da caixa de notificações · 2026-12-17

`GET /api/notifications` agora recarrega usuário/perfil/grants/`contact_view` sob o lock compartilhado dentro de `withTenant`; revogação de `contact.read` ou `contact.sensitive.read` durante o scheduler impede que a consulta use o principal antigo. Sem acesso sensível a resposta permanece vazia. O filtro segue limitado a tenant/destinatário. Parecer `docs/readiness/2026-12-17-notification-read-authorization/reports/NOTIFICATION-INBOX-AUTH-REVIEW.md`; código `2d653a2`, CI push/PR `50103792083`/`50103806033` passou 5/5. Teste Fastify focal adicionado para modelar grant revogado após `requireAuth`, confirmar lock/reload e impedir SELECT sensível; teste `ae74bc2` passou CI push/PR `50106678640`/`50106693972`, 5/5 jobs cada, incluindo backend/PostgreSQL. O mock não prova disputa entre transações PostgreSQL reais. CTT-21/PRM-R5 e `semantic_authorization_reviewed:false` permanecem.


### PRM-R10 / CTT-27 · busca de contatos semelhantes e revogação · 2026-12-17

Revisão do `POST /api/contacts/similar` encontrou principal obsoleta entre `requireAuth` e a consulta tenant-scoped: a revogação concorrente podia deixar CPF entrar na consulta de candidatos via `contact_sensitive`. A rota agora usa `lockAndVerifyContactWrite` na transação antes de consultar; revalida `contact.write`, `contact.read` e condicional `contact.sensitive.read`, e usa `contact_view`/grants atuais na busca, auditoria e resposta. A regressão em `backend/test/contact-search.test.ts` simula a revogação depois da autenticação, espera 403 e garante que não há consulta de similaridade/CPF. CI do código `ac16728` push/PR `50109148761`/`50109167238` passou 5/5 jobs cada, incluindo backend/PostgreSQL. Teste usa pool mockado, não prova interleaving PostgreSQL concorrente. Relatório `docs/readiness/2026-12-17-contact-similarity-auth/`; PRM-R10/CTT-27 e `semantic_authorization_reviewed:false` permanecem.

### Caixa de e-mail · leituras · 2026-12-17

`GET /api/email/close-reasons`, `/api/email/tags`, `/api/email/queue` e `/api/email/items/:id` revalidam `conv.view` e o perfil atual sob lock compartilhado dentro da transação tenant-scoped. A busca e a exposição de nomes de contatos na fila usam `contact.read`/`contact_view` atuais. Teste focal modela revogação pós-autenticação, mas usa pool mockado e não prova interleaving PostgreSQL real; CI do commit `aca49dcd` pendente de read-back. Parecer `docs/readiness/2026-12-17-email-queue-read-auth/`. A auditoria semântica dos 262 handlers permanece incompleta.

### Conversas Pendentes · leitura e escopo atuais · 2026-12-17

`GET /api/conversations/pendentes` agora revalida usuário, perfil, `conv.view`, canais/filas e visão de conversa sob lock compartilhado dentro da transação antes de montar a visibilidade e selecionar a fila/contato. Teste focal de revogação pós-auth em `backend/test/access-routes.test.ts`; usa pool mockado, sem prova de interleaving PostgreSQL real. Relatório `docs/readiness/2026-12-17-pending-inbox-auth/`. A auditoria semântica global permanece incompleta.

### Lembretes Pendentes · leitura · 2026-12-17

`GET /api/conversations/pending-reminders` agora recarrega sessão/perfil e revalida `conv.view` sob lock compartilhado dentro da transação antes de consultar os metadados do ator. Regressão Fastify simula revogação e impede qualquer leitura de pendências. Parecer `docs/readiness/2026-12-17-pending-reminders-auth/`; pool mockado, sem prova de interleaving PostgreSQL real.

### Configuração de Requisição/Orçamento · revogação concorrente · 2026-12-17

As cinco rotas GET/POST/PATCH de `requisition-settings.ts` agora revalidam usuário ativo, perfil ativo e `flow.config.manage` sob lock compartilhado dentro da transação antes de ler/criar defaults ou mutar categorias. Regressão Fastify modela retirada do grant e garante 403 sem SELECT/INSERT. Parecer `docs/readiness/2026-12-17-requisition-settings-auth/`; pool mockado, sem prova de interleaving PostgreSQL real. Status REC/PROP não foi alterado.

### CONV-01 · revogação de `conv.transfer` durante logout · 2026-12-17

`POST /api/auth/logout` agora recarrega `conv.transfer` sob o lock compartilhado de autorização dentro da mesma transação que transforma conversas em Pendentes. Isso fecha a janela entre autenticação e uso de um principal antigo. O teste de integração revoga o grant depois de preparar um principal autenticado e confirma 403, sessão ainda válida e conversa sem alterações. O caso `revalida conv.transfer se o grant for revogado depois do principal autenticado` apareceu como `ok 11` no job backend/PostgreSQL do CI push `50126721220`; CI push/PR `50126721220`/`50126736696` passou 5/5 jobs cada. O recorte cobre apenas a opção Pendentes; logout para manter/devolver fila não exige esse grant. Não encerra a revisão dos 262 handlers.

### CTT-13 · fotos privadas de contato · 2026-12-17

Revisão estática dos três handlers em `contact-photos.ts`: `contact.read`/`contact.write`, reload de grants e `contact_view` sob lock, tenant scoping, `no-store`, validação de imagem e antimalware fail-closed no Customer. Migrations 0072 mantém RLS, limite de uma foto pronta e sweeper de uploads S3 `pending`; worker processa a fila durável. Não identifiquei bypass de autorização neste recorte. Sem teste novo nem validação de provedor real; consentimento/retenção e aceite seguem pendentes. Relatório `docs/qa/CONTACT-PHOTO-AUTHORIZATION-REVIEW-20261217.md`; a auditoria global dos 262 handlers segue incompleta.
