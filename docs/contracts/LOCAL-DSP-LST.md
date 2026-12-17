# Contrato local · Listas Inteligentes e Central de Disparos (LST/DSP)

> Contrato **apenas local** (MVP; sem provedor). Não autoriza envio externo, webhook, custo ou dados reais. A página pública de leitura de ofertas descrita nesta revisão só publica snapshot explicitamente marcado para divulgação pelo usuário. **Não é prova de módulo LST/DSP completo**: o §10 lista o que está ausente.
> Fontes: `docs/product/recursos-e-configuracoes.md` (LST-01..15, DSP-01..12), `docs/product/proposta-configuracoes-e-permissoes.md` (§3.2 e §13), `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (seção "Listas Inteligentes e Disparos", aditivo "ciclo de campanha sem envio" de 2026-12-09 e aditivo "correções da revisão DSP/LST" de 2026-12-09, que prevalece sobre o texto anterior), `docs/contracts/MVP-LOCAL-HTTP.md` (erros, sessão, origem).
> Revisão independente: `artifacts/coordination/production-loop-20261209/dsp-lst-review.md`. Os achados foram tratados neste contrato e no §10.
> Implementação: `backend/src/dsp-lst.ts`; migrações `backend/migrations/0036_dsp_lst.sql`, `0037_dsp_campaign_cycle.sql`, `0039_dsp_lst_integrity.sql`, `0044_lst_company_audience_filters.sql` (LST-05, filtros de empresa), `0057_dsp_campaign_schedule_type.sql` (DSP-07), `0058_dsp_campaign_permanent_gate.sql` (DSP-07) e `0091_lst_public_links.sql` (link público LST-09); testes `backend/test/dsp-lst.test.ts`, `tests/e2e/lst-public-offer-ui.test.mjs` e `tests/frontend/lst-public-offer-wiring.test.mjs`, além dos testes existentes listados nesta seção. Tela: `frontend/src/Dispatches.tsx` (`ListasInteligentes` e `CentralDisparos`) e `frontend/src/App.tsx`.
> Situação por requisito (LST-01..15, DSP-01..12): §10.3. Este contrato descreve a fatia local, sem envio real, e não declara o módulo completo.

## 0. Três conceitos que não se confundem

| Conceito | O que é | O que **não** é |
|---|---|---|
| **Candidato local de simulação** | Contato com status `Ativo`, último evento promocional `granted`, fora da janela local de 7 dias no mesmo canal, gravado como referência em `dsp_campaign_candidates` com `state = simulated_not_sent`. | Não é destinatário de envio, não é elegível para envio real, não prova consentimento para o canal de destino. |
| **Destinatário simulado** | Mesmo registro de candidato, mostrado em `GET …/recipients` com campos mínimos (nome, telefone mascarado, categoria, canal, estado). | Não há entrega, leitura, clique ou resposta associadas. |
| **Alcance real** | Mensagem efetivamente entregue a um contato por um provedor. | Não existe nesta fatia: sem provedor, sem webhook, sem evento de entrega. Permanece bloqueado (§10). |

Mensagem obrigatória em respostas de simulação e de detalhe: `notSent: true` e "Simulação local registrada. Nenhuma mensagem foi enviada." Agendamento retorna `automaticDispatch: false` e a mensagem "Agendamento é metadado local: não dispara automaticamente…". Nenhum status `sent`, `enviada`, `delivered`, `entregue`, `read` ou `lida` é produzido.

## 1. Erros

Formato de MVP-LOCAL-HTTP §1: `{ "error": { "code", "message", "details?" } }`, mensagens em português, sem dado pessoal e sem eco de chave ou valor enviado.

| HTTP | `code` | Quando |
|---|---|---|
| 400 | `validation_error` | Campo ausente, tipo, faixa, data ou fuso inválidos; canal/status fora da lista; `confirmNotSent` diferente de `true`; `clientRequestId` ausente ou que não é UUID; `scheduledAt` sem fuso explícito ou no passado; filtro `state` desconhecido |
| 401 | `unauthenticated` | Sem sessão válida |
| 403 | `forbidden` | Permissão ausente (negação por padrão). Verificada **antes** de qualquer leitura de negócio ou escrita (§2) |
| 404 | `not_found` | Id malformado, inexistente ou de outro tenant (nunca revela existência). Inclui `listId` inexistente ou de outro tenant em criação de campanha, troca de lista, simulação e lançamento; a resposta é idêntica nos dois casos |
| 409 | `version_conflict` | `expectedRevision` diferente da revisão atual |
| 409 | `list_not_draft` / `campaign_not_draft` | Edição de lista ou campanha que não é rascunho |
| 409 | `list_not_published` | Encerrar, simular ou lançar com lista não publicada |
| 409 | `list_incomplete` | Publicação sem título, validade futura, canal ou itens. `details.missing` ∈ `title`, `validUntil`, `channel`, `items` |
| 409 | `item_inactive` / `product_inactive` | Item inativo na publicação / ao salvar |
| 409 | `list_expired` | Simulação ou lançamento de oferta com validade vencida |
| 409 | `channel_mismatch` | Canal diferente do canal da lista |
| 409 | `channel_not_available` | `email`: e-mail em massa é fase 2 (C-03) |
| 409 | `channel_blocked` | `telegram`. `details.reason = telegram_conversa_com_bot_nao_comprovavel` |
| 409 | `audience_empty` | Nenhum candidato local após exclusões. `details.excluded` com contagens e `details.matched` (contatos que atenderam a status e filtros de empresa); **nada é gravado** (inclui a janela de 7 dias e a seleção somente de status não ativo) |
| 409 | `idempotency_conflict` | `clientRequestId` já usada pelo mesmo usuário com payload diferente. Nada é gravado (§3.3) |
| 409 | `campaign_state_invalid` | Transição não permitida para o estado atual |
| 409 | `campaign_without_list` | Campanha sem lista vinculada (apenas dados antigos) |

Falhas de validação e de estado desfazem a transação inteira: nenhuma campanha, candidato, evento ou chave de idempotência parcial é persistida.

## 2. Permissões

Catálogo em `backend/src/permissions.ts`. Negação por padrão; Master recebe todas por migração explícita (0036) e no perfil padrão de novas organizações. Rótulos mantêm a marcação da proposta: ✔ aprovado, ➕ proposta, "decisão delegada" quando a permissão vem só das decisões delegadas.

| Permissão | Rótulo | Gateia |
|---|---|---|
| `lst.view` | Visualizar listas ativas ✔ | listar, consultar, prévia de público (também exige `contact.read`); **e** toda rota de campanha que lê a lista (§2.1) |
| `lst.manage` | Criar e editar rascunhos (editar e duplicar ➕) | criar, editar rascunho, duplicar |
| `lst.publish` | Criar e disparar listas; encerrar oferta ✔ | publicar, encerrar oferta |
| `dsp.view` | Visualizar módulo e detalhes dos disparos ✔ | listar/consultar campanhas |
| `dsp.manage` | Criar campanhas ✔ | criar rascunho, editar rascunho, duplicar, agendar (metadado) |
| `dsp.launch` | Lançar campanha (simulação local; não envia) · decisão delegada | simular disparo (`…/simulate` e `POST /api/dsp/launch`) |
| `dsp.pause` | Pausar e retomar campanha ➕ | pausar, retomar |
| `dsp.end` | Encerrar campanha · decisão delegada | encerrar campanha |
| `dsp.report` | Ver resultados e métricas ➕ | métricas |
| `dsp.recipients.view` | Ver lista de destinatários ➕ | destinatários simulados (também exige `contact.read`) |
| `dsp.approve_volume` | Aprovar campanha acima do limite ➕ | **gate de envio real, sem rota nesta fatia** (§7) |

Campanhas e listas de outro tenant não são visíveis mesmo com a permissão (RLS + filtro explícito de `organization_id`).

### 2.1 Leitura de lista exige `lst.view`

Rotas que leem a lista exigem `lst.view` além da permissão da própria ação, e a verificação ocorre antes de qualquer leitura:

- `POST /api/dsp/campaigns` (criar): `dsp.manage` + `lst.view`.
- `PUT /api/dsp/campaigns/:id` quando o corpo traz `listId` ou `channel`: `dsp.manage` + `lst.view`. Editar só o nome não lê a lista e não exige `lst.view`.
- `POST /api/dsp/campaigns/:id/simulate`: `dsp.launch` + `lst.view`.
- `POST /api/dsp/launch`: `dsp.launch` + `lst.view`.

As rotas próprias da lista (criar, editar, duplicar, publicar, encerrar) continuam com a permissão de ação do módulo de listas, como antes.

## 3. Rotas

Todas exigem sessão (`ds_session`) e, nas mutações, o mesmo `Origin` de `PUBLIC_ORIGIN` (MVP-LOCAL-HTTP §2). Corpo de mutação é `application/json`.

### 3.1 Listas (sem alteração de rota)

| Método | Rota | Permissão | Resposta |
|---|---|---|---|
| GET | `/api/lst/lists?status=&channel=&q=&limit=&offset=` | `lst.view` | `200 {items,limit,offset,hasMore}` |
| POST | `/api/lst/lists` | `lst.manage` | `201` detalhe (rascunho) |
| GET | `/api/lst/lists/:id` | `lst.view` | `200` detalhe com itens e total |
| PUT | `/api/lst/lists/:id` | `lst.manage` | `200`; exige `expectedRevision`; incrementa `revision` |
| GET | `/api/lst/lists/:id/audience` | `lst.view` + `contact.read` | `200` prévia agregada (§5); em `customer`, omite contagem/bloqueio de simulação e cooldown de registros simulados |
| POST | `/api/lst/lists/:id/duplicate` | `lst.manage` | `201` novo rascunho `"<nome> (cópia)"` |
| POST | `/api/lst/lists/:id/publish` | `lst.publish` | `201 {list, publication:{snapshotId, revision, note}}`; grava snapshot privado sem link |
| POST | `/api/lst/lists/:id/public-link` | `lst.publish` | Emite ou reemite link somente para oferta publicada e ainda válida; token bruto retornado uma vez |
| GET | `/api/public/lst/offer` | token Bearer no cabeçalho | Retorna somente snapshot público vigente; sem sessão/cookie |
| POST | `/api/lst/lists/:id/end` | `lst.publish` | `200`; repetição é idempotente |

Corpo de lista: `name` 2–120; `title` 1–120; `presentation` até 500; `validUntil` `YYYY-MM-DD`; `channel` `whatsapp|telegram|email`; `audience.statuses` subconjunto de `Ativo|Inativo|Perdido|Encerrado|Cancelado` (padrão `["Ativo"]`; ver §5 sobre o que este campo faz e não faz); `audience.companies` (LST-05, opcional): `relationships` até 5 valores de `Cliente potencial|Cliente|Parceiro|Prestador|Fornecedor`, `sizes` até 7 valores de porte (mesmos rótulos do cadastro de empresas) e `accountManagerIds` até 50 UUIDs de usuários **ativos da própria organização**. Campo omitido, nulo ou lista vazia equivale a sem filtro. Valor fora do catálogo, tipo errado ou lista acima do limite responde `400 validation_error` com `Campo inválido: audience.companies.<campo>`; gerente inexistente, de outra organização ou inativo recebe a mesma resposta, sem revelar existência; `items` até 50 com `{productId, discountPercent 0–90, specialCondition ≤200}`. Preço: `offerPriceCents = round(priceCents × (100 − discount) / 100)`.

**Semântica da listagem (LST-01, fatia local)**:
- `status` filtra por rascunho, publicada (não vencida), vencida ou encerrada. Ausente: todas as listas.
- `channel` filtra por canal. Ausente: todos os canais.
- `q` é busca literal por nome, sem distinção de maiúsculas, com trim. Curingas `%` e `_` não têm significado. Limite de 100 caracteres; vazio ou só espaços é ausente; mais de um valor ou valor longo: `400 validation_error`. A busca ocorre antes de `LIMIT/OFFSET`, com parâmetros bindados.
- `hasMore` é `true` quando existe ao menos um item após a página, calculado no servidor com uma linha a mais, antes do limite. Não há contagem total.
- Organização: o filtro por organização é aplicado primeiro. Listas de outra organização nunca aparecem, mesmo com o mesmo nome.

**Lista publicada é imutável no banco.** A migração 0039 substitui o gatilho `lst_lists_guard_published`: após publicação, a única transição permitida é `published → ended`. Qualquer instrução que tente `published → draft`, `published → paused` ou qualquer alteração de conteúdo, data de publicação ou revisão é recusada, inclusive quando as instruções seguem em sequência na mesma transação. Encerrada não reabre. Duplicar cria nova lista em rascunho (LST-08). A migração 0044 estende a mesma guarda aos filtros de empresa: após a publicação, nenhum dos três campos muda, nem por API nem por SQL do papel de runtime.

#### 3.1.1 Link público de leitura

A publicação continua gravando um snapshot imutável sem torná-lo público. Um usuário com `lst.publish` deve chamar explicitamente `POST /api/lst/lists/:id/public-link`; a API exige estado `published` e validade não vencida. Ela emite 32 bytes aleatórios em base64url (43 caracteres), persiste apenas SHA-256 e retorna `{publicToken}` uma única vez. Reemitir revoga o token anterior da lista de forma atômica. O token não entra em logs, auditoria, URLs HTTP ou referrer. A interface monta `/oferta/#<token>`; o frontend lê e remove o fragmento do histórico antes da chamada e envia o token como Bearer para a API da mesma origem, sem cookie.

`GET /api/public/lst/offer` é anônimo, ignora cookies e não revela a lista/tenant quando o token é inválido. Responde somente `{title,presentation,validUntil,channel,items:[{name,priceCents,discountPercent,offerPriceCents,specialCondition}],totalOfferCents}`; nunca retorna IDs internos, nome de lista, organização, contatos, métricas ou público. A API recalcula validade e estado na leitura; validade é inclusiva até o fim da data local do banco, lista encerrada/revogada não é servida. Resposta sempre `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`; UI não carrega recursos de terceiros. Link inválido/encerrado/vencido retorna erro genérico sem payload. Nenhuma mensagem é enviada.

### 3.2 Campanhas

| Método | Rota | Permissão | Resposta |
|---|---|---|---|
| GET | `/api/dsp/campaigns?bucket=&status=&channel=&q=&limit=&offset=` | `dsp.view` | `200 {items,limit,offset,hasMore}`; em `customer`, omite campanhas `simulated` |
| POST | `/api/dsp/campaigns` | `dsp.manage` + `lst.view` | `201` rascunho `{listId, channel, name?, scheduleType?, recurrenceFrequency?}`; `channel` deve igualar o canal da lista (`409 channel_mismatch`); `listId` inexistente ou de outro tenant: `404`; tipo e frequência: §3.2.1 |
| GET | `/api/dsp/campaigns/:id` | `dsp.view` | `200` detalhe (`notSent`, `automaticDispatch:false`); campanha `simulated` retorna `404` em `customer` |
| PUT | `/api/dsp/campaigns/:id` | `dsp.manage` (+ `lst.view` se trocar lista ou canal) | `200` `{expectedRevision, name?, channel?, listId?, scheduleType?, recurrenceFrequency?}`; só `draft`; `409 campaign_not_draft` / `version_conflict`; lista inexistente: `404` |
| POST | `/api/dsp/campaigns/:id/duplicate` | `dsp.manage` | `201` novo rascunho com `sourceCampaignId`, com o mesmo tipo e frequência; original e candidatos não são copiados |
| POST | `/api/dsp/campaigns/:id/schedule` | `dsp.manage` | `200` `{scheduledAt, expectedRevision?}`; de `draft` ou `scheduled` (reagendar) → `scheduled` |
| POST | `/api/dsp/campaigns/:id/simulate` | `dsp.launch` + `lst.view` | `200` `{confirmNotSent:true}`; de `draft` ou `scheduled` → `simulated`; repetição é idempotente; em `customer`, `409 simulation_unavailable` antes de qualquer escrita |
| POST | `/api/dsp/launch` | `dsp.launch` + `lst.view` | `201` (novo) ou `200` (repetição) · atalho idempotente, ver §3.3; em `customer`, `409 simulation_unavailable` antes de qualquer escrita |
| GET | `/api/dsp/metrics/by-channel` | `dsp.report` | Agregados locais no modo `evaluation`; em `customer`, usuário autorizado recebe `409 provider_metrics_unavailable` até haver eventos reais de provedor (sem permissão continua `403`) |
| POST | `/api/dsp/campaigns/:id/pause` | `dsp.pause` | `200` `paused` |
| POST | `/api/dsp/campaigns/:id/resume` | `dsp.pause` | `200` `scheduled` |
| POST | `/api/dsp/campaigns/:id/end` | `dsp.end` | `200` `ended` (com `endedAt`) |
| GET | `/api/dsp/campaigns/:id/metrics` | `dsp.report` | `200` (§4); em `customer`, usuário autorizado recebe `409 provider_metrics_unavailable` (sem permissão continua `403`) |
| GET | `/api/dsp/campaigns/:id/recipients?state=&limit=&offset=` | `dsp.recipients.view` + `contact.read` | `200 {items,count,limit,offset,notSent:true}` (§6); campanhas `simulated` ficam ocultas em `customer` |

**Modo de implantação e dados simulados.** As gravações de simulação e leitura de campanhas `simulated` só existem no modo `evaluation`. No modo `customer`, os endpoints de lançamento/simulação retornam `409 simulation_unavailable`; listagem, detalhe e transições ocultam campanhas simuladas (404 no acesso direto). Endpoints de métricas retornam `409 provider_metrics_unavailable`, e a prévia não retorna contagem/bloqueio de simulação nem cooldown de registros simulados. A UI customer não oferece controles nem indicadores de simulação e informa que nenhum provedor de envio está conectado. Nenhum registro pré-existente é apagado por essa regra; a inicialização customer já recusa o tenant reservado de avaliação.

Campos de campanha: `id, name, channel, kind ("Promoção"), source ("Lista inteligente"), status, audienceSize, listId, sourceCampaignId, scheduleType, recurrenceFrequency, scheduledAt, revision, createdAt, simulatedAt, endedAt, automaticDispatch:false`. Não há campo de contato (telefone, e-mail, nome de pessoa ou CPF) em campanha nem em auditoria.

#### 3.2.1 Tipo de campanha (DSP-07, fatia local)

Fonte: `docs/product/recursos-e-configuracoes.md` DSP-07 ("Tipo **Pontual**, **Recorrente** (semanal, quinzenal, mensal) ou **Permanente** (só cobrança por integração)"). Migração `0057_dsp_campaign_schedule_type.sql` (SHA-256 atual `8cd566797e02d05d3151cb3109feaa108a0c1094432389ecdce6b51ea1a0787c`): colunas `schedule_type` (`NOT NULL`, padrão `pontual`, valores gravados `pontual` e `recorrente`) e `recurrence_frequency` (anulável, `semanal`, `quinzenal`, `mensal`), com check de combinação: recorrente exige frequência; os demais tipos não têm frequência. Campanhas anteriores recebem `pontual`. A 0057 atual já recusa `permanente` no check de tipo, mas bases que registraram a 0057 da rodada 1 (definição permissiva, hash `e315f5efd5d3907875112e826b873db47394caacefa4cbb05c183f2f6b2713c8`, não recuperado) não têm essa recusa. Por isso a barreira de banco é a **0058**, que vale para todas as bases, fresh ou atualizadas. A 0057 não é alterada: seu conteúdo é imutável após aplicação, e o runner (`src/migrate.ts`) registra só `version` e `applied_at`, sem checksum.

Migração `0058_dsp_campaign_permanent_gate.sql` (DSP-07, aditiva, transacional, fail-closed): adiciona o check nomeado `dsp_campaigns_schedule_type_no_permanente_check` (`schedule_type <> 'permanente'`). Se já existir campanha com `schedule_type = 'permanente'`, a migração falha com erro explícito (`migração 0058 recusada: N campanha(s) ... nenhuma linha foi alterada`), a transação é revertida e nenhuma linha é apagada, convertida ou reclassificada. Resolver a origem dessa linha é decisão fora da migração; depois disso a 0058 pode ser reaplicada. Permanente só volta a ser aceito por nova migração, com origem de cobrança por integração aprovada.

| Entrada | Resultado |
|---|---|
| `scheduleType` ausente na criação | `pontual`, sem frequência |
| valor fora de `pontual`, `recorrente`, `permanente` (incluindo `null`, vazio e não texto) | `400 validation_error` |
| `recurrenceFrequency` fora de `semanal`, `quinzenal`, `mensal` | `400 validation_error` |
| `recorrente` sem frequência (também na edição, quando o tipo atual não é recorrente) | `400 validation_error` |
| frequência informada com tipo `pontual` ou `permanente` | `400 validation_error` |
| `permanente` | `409 schedule_type_unavailable` na criação e na edição, antes de qualquer escrita (revisão, tipo e frequência ficam iguais). Só existe para cobrança por integração, origem ausente no ambiente local. O banco também recusa: check `dsp_campaigns_schedule_type_no_permanente_check` da 0058 com `23514`, mesmo em SQL direto. Revisar só por nova migração quando houver origem de integração aprovada |
| edição de tipo ou frequência | só em `draft`; revisão obrigatória (`version_conflict`); fora de rascunho, `409 campaign_not_draft`; o gatilho `dsp_campaigns_guard` recusa a alteração direta com `42501` |
| trocar recorrente por pontual na edição | limpa a frequência |
| agendar, simular, lançar ou duplicar | mantêm o tipo como metadado. Agendar não cria tarefa, worker, cron nem disparo (`automaticDispatch:false`) |
| simular campanha recorrente | uma única execução local, não enviada; `simulated` é estado final, sem recorrência ativa. A tela mostra o aviso "Simulação única local, não enviada" com "nenhuma recorrência está ativa" e mantém o tipo cadastrado visível |

Auditoria: `dsp_campaign_created` e `dsp_campaign_updated` registram `scheduleType` (enumeração na allowlist de `backend/src/audit.ts`); a frequência não é auditada.

Semântica da listagem (DSP-03, fatia local):
- `bucket` agrupa por situação: `active` = `draft`, `scheduled`, `simulated`, `paused`; `ended` = `ended`, `cancelled`, `failed`. Ausente ou vazio: sem agrupamento (compatibilidade). Outro valor: `400 validation_error`.
- `status` e `bucket` combinam por E. Combinação impossível (ex.: `bucket=ended&status=draft`) devolve `200` com `items: []`.
- `q` é busca literal por nome, sem distinção de maiúsculas, com trim. Curingas `%` e `_` não têm significado. Limite de 80 caracteres; vazio ou só espaços é ausente; mais de um valor ou valor longo: `400 validation_error`. A busca ocorre antes de `LIMIT/OFFSET`, com parâmetros bindados.
- `hasMore` é `true` quando existe ao menos um item após a página, calculado no servidor com uma linha a mais, antes do limite. Não há contagem total.
- Organização: o filtro por organização é aplicado primeiro. Campanhas de outra organização nunca aparecem, mesmo com o mesmo nome.

**Máquina de estados de campanha**

| Ação | De | Para | Repetição |
|---|---|---|---|
| criar / duplicar | — | `draft` | — |
| editar | `draft` | `draft` | — (`campaign_not_draft` fora de rascunho) |
| agendar | `draft`, `scheduled` | `scheduled` | mesma data → `200` sem alteração |
| simular | `draft`, `scheduled` | `simulated` | `simulated` → `200` sem novos registros |
| pausar | `scheduled` | `paused` | `paused` → `200` |
| retomar | `paused` | `scheduled` | `scheduled` → `200` |
| encerrar | `scheduled`, `paused` | `ended` | `ended` → `200` |

`simulated` é final (pausar, agendar, editar e encerrar respondem `409`). `ended` não reabre. Um gatilho no banco congela o conteúdo de campanhas fora de rascunho e impede sair de `simulated`/`ended`.

**Agendamento** (`scheduledAt`): ISO 8601 com fuso explícito (`Z` ou `±hh:mm`), no futuro; é gravado em UTC. **Não cria tarefa em segundo plano**: `scheduled` não dispara nada. A única execução local é o botão "Simular disparo — não enviado" (`POST …/simulate`), e é manual.

### 3.3 Lançamento idempotente (`POST /api/dsp/launch`)

Corpo: `{listId, channel, confirmNotSent:true, clientRequestId, name?}`. `clientRequestId` é obrigatório, é um UUID gerado pelo cliente por tentativa e fica no escopo do **usuário autenticado dentro da organização**.

- **Primeira chamada bem-sucedida**: cria rascunho e simula na mesma transação, grava a chave com o hash SHA-256 do payload canônico (`channel`, `confirmNotSent`, `listId` em minúsculas e `name` ou `null`, nessa ordem) e responde `201`.
- **Repetição com a mesma chave e o mesmo payload**: responde `200` com a mesma campanha já simulada e o mesmo corpo. Não grava campanha, candidato, evento, auditoria nem chave nova. Vale mesmo depois de a janela de 7 dias ter excluído o público, porque o resultado original é devolvido.
- **Mesma chave com payload diferente**: `409 idempotency_conflict`, nada gravado.
- **Falha** (lista não publicada, canal bloqueado, público vazio, lista vencida): transação inteira desfeita; nenhuma chave é gravada, e o cliente pode repetir a mesma chave depois de corrigir o problema.
- **Concorrência**: a transação adquire um advisory lock pela chave antes de ler a tabela de chaves. Duas requisições simultâneas com a mesma chave são serializadas: a segunda espera o COMMIT da primeira e recebe `200`. A chave primária `(organization_id, actor_user_id, client_request_id)` é a defesa adicional no banco.
- A chave não entra em log, auditoria ou mensagem de erro; a tabela `dsp_launch_requests` não guarda conteúdo de contato.

## 4. Métricas (`GET …/metrics`)

Contam apenas o snapshot de candidatos e o evento `simulated`:

```json
{ "campaignId": "…", "channel": "whatsapp", "notSent": true, "simulatedRuns": 1, "audienceSize": 2,
  "candidateStates": { "simulated_not_sent": 2 },
  "delivered": null, "read": null, "clicks": null, "responses": null, "conversions": null,
  "failures": null, "costCents": null, "unavailableReason": "sem evento de provedor persistido" }
```

`audienceSize` conta candidatos da simulação, nunca mensagens enviadas. Entrega, leitura, clique, resposta, conversão, falha e custo são sempre `null`.

## 5. Público (prévia agregada), `audience.statuses` e regras de candidato

`GET /api/lst/lists/:id/audience` devolve **somente contagens**, sem IDs, telefone, e-mail, nome, CPF, convênio ou critério sensível.

```json
{ "listId": "…", "channel": "whatsapp", "matched": 4,
  "excluded": { "withoutPromotionalConsent": 1, "inactiveOrLostStatus": 1, "localCooldown7d": 2 },
  "companyFilterActive": false, "localCandidates": 0, "simulationBlockedBy": null,
  "realSendBlockedBy": ["consentimento_canal_destino_nao_comprovado", "janela_7_dias_real_nao_comprovavel", "aprovacao_volume_nao_configurada", "envio_externo_nao_configurado"],
  "proofs": { "consentForDestinationChannel": "unproven", "realSevenDayWindow": "unavailable", "realVolumeApproval": "not_configured", "externalDispatch": "not_configured", "localCandidateRule": "local_only" } }
```

**`audience.statuses` (decisão de 2026-12-09)**: o campo delimita as linhas contadas na **prévia diagnóstica** (`matched`). Ele não cria candidato. Um candidato de simulação precisa também ser `Ativo`. Por isso:

- Selecionar somente status não ativo (por exemplo `["Perdido"]`) produz `matched > 0`, `localCandidates = 0` e, ao simular, `409 audience_empty` com `details.excluded.inactiveOrLostStatus` igual ao número de contatos excluídos. Nada é gravado.
- As exclusões continuam explícitas em `excluded`: `withoutPromotionalConsent` (sem `granted` como último evento; conta qualquer status), `inactiveOrLostStatus` (com consentimento, status diferente de `Ativo`), `localCooldown7d` (ativos com consentimento e já simulados no canal nos últimos 7 dias). A soma das três mais os candidatos é igual a `matched`.
- O filtro não permite campanha a contato inativo, perdido ou encerrado.

**Filtros de empresa (LST-05).** Campanhas miram contatos, não empresas: o filtro seleciona contatos vinculados (`contact_professional`) a empresas da mesma organização. Dentro de cada dimensão vale OR (`relationships` = relacionamento da empresa, `sizes` = porte, `accountManagerIds` = gerente de contas); entre dimensões vale AND, e a mesma empresa precisa atender a todas as dimensões escolhidas. Sem nenhum critério de empresa, contato sem empresa segue incluído. Com critério, contato sem empresa fica de fora. A prévia (`matched`), a simulação e o lançamento usam a mesma consulta, sobre o público congelado na publicação; nenhum destinatário de empresa é criado. `companyFilterActive` na prévia indica que algum critério de empresa está ativo.

**Regra de candidato local** (a mesma usada na prévia e na simulação; os filtros de empresa entram antes, em `matched`):
1. Contato com status `Ativo`.
2. Último evento de `contact_marketing_consent_events` é `granted` (sem evento = sem consentimento). O `collection_channel` não é usado como prova de canal de destino.
3. Sem candidatura em simulação do mesmo canal nos últimos 7 dias (`localCooldown7d`). Simulações mais antigas não bloqueiam.
4. Canal `whatsapp` é o único simulável. `telegram` e `email` aparecem com `simulationBlockedBy`, e `localCandidates` fica `null`.

`localCandidates` **não é público elegível**: é a fotografia local que a simulação grava. `realSendBlockedBy` lista o que impede envio real.

## 6. Snapshot de candidatos e destinatários simulados

- **Persistência** (`dsp_campaign_candidates`): `(organization_id, campaign_id, contact_id, channel, state)`, com `state = simulated_not_sent`. Sem nome, telefone ou e-mail. Chave composta `(organization_id, campaign_id, channel)` impede canal divergente da campanha. Único por `(campaign, contact)`. Índice de janela por `(organization_id, channel, contact_id, created_at)`. Append-only (grants sem `UPDATE`/`DELETE`/`TRUNCATE` e gatilho).
- **Simulação** (`…/simulate`): a transação trava a linha da campanha (`FOR UPDATE`), depois a linha da lista (`FOR UPDATE`), depois um advisory lock por organização. No lançamento (§3.3) a ordem começa pelo lock da chave, depois a lista e depois o lock da organização. Em todas as rotas a lista vem antes do lock da organização, o que evita deadlock. Dentro do lock a contagem é refeita, então duas campanhas com o mesmo público não passam juntas: a segunda recebe `409 audience_empty`. A transação grava candidatos, `status = simulated`, `audience_size`, evento `simulated` e auditoria. Se não houver candidatos, nada é gravado.
- **Destinatários** (`GET …/recipients`): paginado (`limit` 1–100, `offset`), filtro `state=simulated_not_sent`, ordenado por nome. Cada item traz **somente** `name`, `phoneMasked` (últimos dígitos), `category`, `channel`, `state`. **Sem `relationship`**: o valor padrão "Paciente" revelaria contexto de Saúde, e a decisão local de 2026-12-09 omite o campo. Também sem e-mail, telefone completo, CPF, convênio, plano nem ID de contato. Exige `dsp.recipients.view` **e** `contact.read`.

## 7. Gates de envio real

Nenhuma rota envia. `dsp.approve_volume` é gate de envio real: não há limiar de volume normativo nem configuração de limite, então nenhum limite arbitrário foi implementado. Enquanto não houver configuração aprovada, o envio real permanece bloqueado por `aprovacao_volume_nao_configurada`.

## 8. Auditoria

`audit_events` sem conteúdo livre. Ações: `lst_list_created`, `lst_list_updated`, `lst_list_duplicated`, `lst_list_published`, `lst_list_ended`, `dsp_campaign_created`, `dsp_campaign_updated`, `dsp_campaign_duplicated`, `dsp_campaign_scheduled`, `dsp_campaign_simulated`, `dsp_campaign_paused`, `dsp_campaign_resumed`, `dsp_campaign_ended`. Detalhes usam só chaves permitidas (`count`, `status`, `channel`, `version`, `itemCount`). Repetições de lançamento não geram auditoria, e a chave de idempotência nunca entra no detalhe.

## 9. Persistência e integridade

| Tabela | Conteúdo | Integridade e acesso |
|---|---|---|
| `lst_lists` | Rascunho e estado; nome interno, título, apresentação, validade, canal, filtros de status e de empresa (`audience_company_relationships`, `audience_company_sizes`, `audience_company_manager_ids`, 0044) | RLS; FK composta com `users`; sem `DELETE`/`TRUNCATE`; gatilho (0036, substituído pela 0039) só permite `draft → …` e `published → ended`, impede alterar conteúdo fora de rascunho e reabrir encerrada |
| `lst_list_items` | Itens (produto, desconto, condição, posição) | FK composta com `lst_lists` e `products`; `UNIQUE` por produto e por posição; gatilho só em rascunho |
| `lst_list_snapshots` | Publicação imutável (payload público, hash do token) | Append-only |
| `dsp_campaigns` | Campanha (estado, canal, lista, agendamento `scheduled_at`, origem `source_campaign_id`) | RLS; FKs compostas com lista, snapshot e origem; `UNIQUE (organization_id, id, channel)`; `scheduled` exige `scheduled_at`; gatilho congela conteúdo e impede sair de `simulated`/`ended` |
| `dsp_campaign_candidates` | Referências de candidatos locais (`simulated_not_sent`) | Append-only; RLS; FK composta com campanha (incluindo canal) e contato **sem `ON DELETE`**: contato referenciado não pode ser excluído |
| `dsp_campaign_events` | Fato `simulated` (único tipo) | Append-only; `UNIQUE (campaign, event_type)` |
| `dsp_launch_requests` (0039) | Chave `clientRequestId` por usuário e organização, hash do payload canônico, campanha resultante | RLS; `PRIMARY KEY (organization_id, actor_user_id, client_request_id)`; append-only; sem conteúdo de contato |

Nenhuma tabela guarda telefone, e-mail ou nome nas linhas de candidato. Nome e telefone vêm de `contacts` por junção na leitura.

## 10. Pendências, indisponibilidades e gaps (não implementados, não afirmados)

Esta seção não declara nenhum módulo como completo. Itens marcados **ausente** não existem nesta fatia.

### 10.1 Envio, consentimento e público

| Item | Situação | Dependência |
|---|---|---|
| Alcance real de qualquer mensagem | **Indisponível** | Provedor, templates aprovados e eventos de entrega persistidos |
| Consentimento para canal de destino | Não comprovado | Registro de consentimento por canal de destino |
| Janela de 7 dias real | Não comprovável | Registro de alcance de envio real. A janela local existe só entre simulações |
| Telegram | Bloqueado (`channel_blocked`) | Prova de que o contato já falou com o bot |
| E-mail em massa | Bloqueado (`channel_not_available`) | Fase 2 (C-03) |
| Gate de volume (`dsp.approve_volume`) | Sem rota e sem limiar | Configuração normativa de limite |
| Entrega, leitura, clique, resposta, conversão, custo | `null` | Eventos de provedor persistidos |
| Agendamento automático | Não existe | Scheduler e autorização normativa; `scheduled` não dispara |
| Exibição de contato completo na lista de destinatários | Omitida por contrato | Justificativa normativa para abrir registro autorizado |
| Consentimento com validade temporal | Não existe: vale o último evento `granted`, sem prazo | Política de consentimento aprovada |

### 10.2 Página pública, token e validade

| Item | Situação | Dependência |
|---|---|---|
| Página responsiva mínima (LST-09) | **PARCIAL**: `/oferta` lê snapshot publicado por link explícito; `lst.publish`, token aleatório não enumerável, hash persistido, fragmento removido do histórico, Bearer sem cookie, sem cache/referrer/indexação e validade/encerramento aplicados | PDF (BL-07), marca/contato da empresa, revisão visual e aceite funcional/privacidade/hosting final |
| Expiração/revogação de oferta pública | Implementada nesta fatia: validade inclusiva no dia e estado `published` verificados em cada leitura; reemissão invalida o token anterior | Teste no hosting final e eventual política de retenção; nenhuma promessa de disponibilidade/SLA |
| Retenção de snapshots, candidatos e chaves de lançamento | **ausente**: sem política, sem expurgo automático | Política de retenção e LGPD aprovada (gate da decisão) |
| Exclusão de contato referenciado | **Bloqueada pelo banco** (FK sem `ON DELETE`). Não há exclusão de contato na aplicação; o bloqueio é coberto por teste | Política de retenção |
| Deduplicação de público | Limitada à unicidade de telefone por organização (`contacts (organization_id, phone_digits)`). **Ausente** para pessoa, e-mail ou CPF | Regra de identidade aprovada |

### 10.3 Situação das linhas LST/DSP (classificação do mapa, 2026-12-10)

Esta tabela espelha a classificação de `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` §3.6 e §3.7, reconciliada em 2026-12-10 e atualizada para a página mínima em 2026-12-14. **PARCIAL** significa que a parte listada existe localmente e que o requisito completo não existe. A página não implementa envio real nem fecha o módulo. Os rótulos de fonte (REC §1) são os do mapa.

| Requisito | Classificação | O que existe nesta fatia | Ausente ou gated |
|---|---|---|---|
| LST-01 listar na UI | PARCIAL | `GET /api/lst/lists` (filtros `status`, `channel`, `q`; paginação com `hasMore`; contagem de itens); tela de listas com busca | Miniaturas, cross-sell, "Agendada", métricas por lista, "Ver landpage", "Ver disparo" |
| LST-02 criar e editar lista | PARCIAL | `POST` e `PUT` com `expectedRevision` (409 `version_conflict`); tela de criação e edição | Visualização da landpage (LST-09). Descarte com confirmação não verificado |
| LST-03 itens da oferta | PARCIAL | Itens com produto, desconto e preço de/por (`lst_list_items`, FK para `products`) | Aprovação do supervisor acima do teto (PRD-10) não consultada; estoque (PRD-07) ausente |
| LST-04 cross-selling | AUSENTE | — (o cross-sell de produto existe em PRD-06, fora da lista) | Renderização na landpage (LST-09, GATED) |
| LST-05 público com filtros de empresas | PARCIAL | Prévia agregada de público (somente contagens); filtros de empresa por relacionamento, porte e gerente (0044); tela; consentimento `granted` como regra | Filtros de contato por categoria, relacionamento, convênio, tags e situação profissional; envio real |
| LST-06 canal e envio | GATED | Campo `channel`; Telegram (`channel_blocked`) e e-mail em massa (`channel_not_available`) bloqueados e testados; existe link manual de leitura da oferta | Envio real (BL-08); e-mail (BL-10); integração explícita de compartilhamento; agendamento de lista |
| LST-07 salvar rascunho e disparar | PARCIAL | Rascunho com nome; campanha criada a partir da lista (`listId`); simulação e `POST /api/dsp/launch` sem envio | Envio real (GATED, BL-08/BL-10); envio individual. Resumo de confirmação não verificado |
| LST-08 duplicar em vez de editar | PARCIAL | Publicada não é editada (409 `list_not_draft`; gatilho da migração 0039); duplicar; encerrar; tela com essas ações | Critério "Oferta encerrada" depende de LST-09. Sem aceite funcional independente |
| LST-09 landpage e PDF | PARCIAL | Página responsiva de leitura do snapshot e link manual revogável; sem sessão, bearer em fragmento removido antes da chamada e payload público mínimo | PDF BL-07, identidade visual/contato, aceite e hospedagem final |
| LST-10 chat da landpage | GATED | — (o chat interno CHT-01 não é canal de cliente) | LST-09; canal público de chat (BL-08) |
| LST-11 "Quero esta oferta" | GATED | — (`flows` não tem `list_id`) | LST-09; CONV-10 e BL-03 |
| LST-12 métricas e acompanhamento | AUSENTE | Métricas por campanha, com campos de provedor `null` | Agregado por lista; acessos e pedidos (LST-09, LST-11) |
| LST-13 Copilot | GATED | — | BL-09 |
| LST-14 design em 4 blocos | AUSENTE | — | Campos de design em `lst_lists` e na tela; depende de LST-09 |
| LST-15 forma de pagamento | AUSENTE | — (regras de pagamento de Produtos existem, PRD-09) | Campo de forma de pagamento na lista; exibição depende de LST-09 |
| DSP-01 painel com filtros | PARCIAL | `GET /api/dsp/campaigns` (`bucket`, `status`, `channel`, `q`, paginação); abas Ativas e Encerradas na tela | Período (7/30/90 dias, de/até), cards e filtros por categoria e responsável |
| DSP-02 cards por canal | AUSENTE | Métricas só por campanha, com campos de provedor `null` | Cards agregados por canal; métricas de provedor (BL-08) |
| DSP-03 tabelas de ativas e encerradas | PARCIAL | Ativas e Encerradas por `bucket`, busca literal por nome, filtros combinados e `hasMore` (API e UI). Focal 99/99 e navegador 16/16 registrados em versão anterior dos arquivos (§11.5) | Categoria, tipo, fonte, responsável e ordenação por coluna |
| DSP-04 detalhe: funil, pausar, encerrar, duplicar, exportar | PARCIAL | Pausar, retomar, encerrar e duplicar, com confirmação na tela | Funil; exportação (sem rota e sem permissão no catálogo; "Exportar" é ➕ de PROP §3.5) |
| DSP-05 contatos da campanha | PARCIAL | `GET …/recipients` com `state`, `limit` e `offset`; paginação na tela; campos mínimos e mascarados (§6) | Busca e filtro por situação além de "simulado"; card e conversa a partir do contato |
| DSP-06 criar campanha: modelos e rascunhos | PARCIAL | Criar, editar e duplicar rascunho; "Nova campanha" na tela | Modelos prontos (depende de Configurações §5 e de templates aprovados, BL-08) |
| DSP-07 passo 1: canal e campanha | PARCIAL | Nome e canal (o canal deve igualar o da lista, 409 `channel_mismatch`); **tipo** pontual ou recorrente com frequência semanal, quinzenal ou mensal, na criação e na edição de rascunho (§3.2.1); permanente recusado (409 na API, 23514 no banco); simulação de recorrente rotulada como execução única local, sem recorrência ativa | **Categoria e validade**: catálogo e semântica não definidos na especificação (§10.5); selo de prontidão (BL-08, DV-12); e-mail em massa (fase 2, C-03) |
| DSP-08 passo 2: público | PARCIAL | Público simulado com exclusões contadas (status, consentimento e janela local de 7 dias) | Fontes Flows, planilha e integração |
| DSP-09 passo 3: mensagem | GATED | — (a tela declara que nenhuma área desta tela envia mensagem) | BL-10 (fase 2, C-03), DV-12, templates (BL-08) |
| DSP-10 passo 4: respostas e envio | GATED | Agendamento como metadado (`automaticDispatch: false`) | BL-09 (agente de IA), BL-08 (envio). Horário comercial é ➕ de PROP §13, não promovido |
| DSP-11 passo 5: revisão, checklist e lançamento | PARCIAL | Simulação "Simular disparo — não enviado" (`POST …/simulate`) e prévia de público | Checklist, custo estimado e data planejada de encerramento; lançamento real (BL-08) |
| DSP-12 campanhas vindas das listas | PARCIAL | Campanha com `listId`, `kind` "Promoção" e `source` "Lista inteligente"; criação a partir da lista na tela | "Ver lista"; funil de acessos e pedidos (LST-09, LST-11) |
| Interface de listas e disparos | PARCIAL local | `ListasInteligentes` e `CentralDisparos` em `frontend/src/Dispatches.tsx`, ligadas em `frontend/src/App.tsx:187`–`:188`; `frontend/src/shell.tsx:55` e `:60` com `implemented: true`; testes e2e em `tests/e2e/dispatches-lst-company-audience.test.mjs` e `tests/e2e/dispatches-pagination-ui.test.mjs` | Não há aceite de módulo. `frontend/src/App.tsx:330` ainda mostra "Central de Disparos" com "Em construção" (fora desta atualização) |

Contagem desta tabela: 15 PARCIAL, 5 AUSENTE e 7 GATED (LST-01..15 e DSP-01..12). Nenhuma linha é PRONTO.

### 10.5 DSP-07: categoria e validade de campanha (lacuna normativa, não implementada)

A tarefa DSP-07 pediu categoria, validade e tipo. **Só o tipo foi implementado** (§3.2.1). Categoria e validade ficaram fora, porque os documentos aprovados não determinam nem o valor nem a regra:

| Campo | O que os documentos dizem | Por que não é determinável |
|---|---|---|
| Categoria de campanha | `docs/product/recursos-e-configuracoes.md` DSP-07 cita "categoria"; DSP-03 cita "categoria (e tipo)"; DSP-06 cita "categoria" nos modelos prontos; MK-49 cita filtro por categoria | Nenhum documento aprovado lista os valores. `docs/product/proposta-configuracoes-e-permissoes.md` §13 (linha "Categoria de disparo (criar, editar, inativar)") está marcada como ➕ (proposta, não requisito). O mockup `docs/references/DoctorSale_v2.6.1.html` mostra categorias de exemplo (Reativação, Promoção, Avisos, NPS etc.), mas é referência visual e não fonte normativa (AGENTS.md) |
| Validade de campanha | DSP-07 cita "validade". DSP-11 traz "data de **encerramento** da campanha" no passo 5, que é outro conceito. LST-02 trata a validade como prazo da **oferta** da lista (`validUntil`). O mockup de referência mostra "Data de validade (prazo da oferta ou aviso)" no passo 1 e a oculta para permanente (não é fonte normativa) | Não há regra aprovada para a campanha: se a validade é o prazo da oferta, o encerramento automático ou um prazo de lançamento. Sem isso não há semântica de validação |

Para fechar a lacuna: a direção ou o documento normativo deve definir (1) o catálogo de categorias de campanha, com criação e inativação se forem configuráveis (PROP §13, ainda ➕), e (2) a semântica de validade da campanha, incluindo se ela se relaciona com o encerramento de DSP-11 e com a validade de LST-02. Até lá, categoria e validade continuam **AUSENTES** localmente; não há coluna, rota nem campo de tela para elas.

### 10.4 Limites já declarados

Permanecem como limites declarados, sem prova de execução: alcance real, consentimento por canal de destino, janela real de 7 dias, Telegram, e-mail em massa, gate de volume, métricas de provedor, agendamento automático, exportação, Copilot, landpage, PDF, pedido "Quero esta oferta", limites de envio externo e a classificação de `relationship`/`category` no catálogo de Saúde (dúvida para a direção).

## 11. Validação

### 11.1 Histórico (QA anterior, preservada)

Evidência em `artifacts/qa/dsp-lst-local-20261209/` (ver `README.md` nessa pasta). Os logs são da execução final reportada, feita sobre as fontes da época. Não são evidência das correções desta revisão.

| Arquivo | SHA-256 | Resultado |
|---|---|---|
| `artifacts/qa/dsp-lst-local-20261209/typecheck.log` | `e607e0a15c035e5f8e687ce6121b23dc50494c08a0b96f832c2f1a31b481afcc` | `npm run typecheck` (backend) sem erros |
| `artifacts/qa/dsp-lst-local-20261209/focal-dsp-lst-57.log` | `cee07a6c56f5eed6a1308b6cfa32e25030cb5a4f8d32c0ca82e2a461803e01ea` | `test/dsp-lst.test.ts`: 57 pass, 0 fail |
| `artifacts/qa/dsp-lst-local-20261209/full-backend-220.log` | `1ef8831daab9dbb46b3f756baaae370e6fb23daa89e200d9769011024554989c` | `npm test` (backend completo): 220 pass, 0 fail, 0 cancelled |
| `artifacts/qa/dsp-lst-local-20261209/migrations/MANIFEST.txt` | `bad1b52dcfb09ab7fc3aca54126149a5c6e2e88a2c8edc983ab803b369867e2a` | Migrações 0001–0037 com hash por arquivo |
| `artifacts/qa/dsp-lst-local-20261209/sources.sha256.txt` | `4b22e33340694909568310ac0417468ab6e40f1b6f790e6919787c5099732ca4` | Hashes de `dsp-lst.ts`, `dsp-lst.test.ts`, `permissions.ts`, `app.ts` |
| `artifacts/qa/dsp-lst-local-20261209/SHA256SUMS.txt` | (arquivo de somas dos anteriores) | Verificação com `sha256sum -c SHA256SUMS.txt` |

- Execução histórica em PostgreSQL 16 descartável, sem volume. `DATABASE_APP_URL` aponta para o papel `doctorsale_app`; `DATABASE_URL` aponta para o superusuário, usado para fixtures e pela suíte existente. Sem senhas nos logs.
- A execução de 203/203 de rodadas anteriores não é evidência desta versão e não deve ser lida como 220/220.

### 11.2 Correções da revisão DSP/LST (outra revisão, 2026-12-09)

Evidência em `artifacts/qa/dsp-lst-fixes-local-20261209/` (ver `README.md` nessa pasta). Esta é **outra revisão**: os hashes abaixo não substituem os da seção 11.1.

Resultados nesta revisão:

- `npm run typecheck` (backend): exit 0.
- Focal `test/dsp-lst.test.ts`: 78 pass, 0 fail, 0 cancelled, 0 skipped. Inclui a concorrência (§11.3).
- Suíte completa `test/*.test.ts` (backend): 269 pass, 0 fail, 0 cancelled, 0 skipped, com as migrações 0001–0039 aplicadas (0038 de Chat presente e não alterada; o número de testes inclui os de Chat presentes no snapshot executado).
- Aceite: este resultado é de **backend focal e suíte do backend**. Não é aceite de módulo LST/DSP nem de produção (§10).

Os hashes e as saídas integrais estão em `artifacts/qa/dsp-lst-fixes-local-20261209/SHA256SUMS.txt` e nos logs da pasta. Esses arquivos são a fonte de verdade; esta seção não repete os valores para evitar divergência.

### 11.3 Concorrência demonstrada

Testes no bloco "concorrência em PostgreSQL descartável" de `backend/test/dsp-lst.test.ts`, com requisições simultâneas e tenants isolados por cenário:

| Cenário | Resultado demonstrado |
|---|---|
| Duas repetições simultâneas do lançamento, mesma chave | Respostas 201 e 200; 1 campanha, 1 evento, 3 candidatos, 1 chave |
| Duas simulações simultâneas da mesma campanha | Respostas 200 e 200; 1 evento, 3 candidatos, 1 auditoria |
| Duas campanhas com o mesmo público | Respostas 200 e 409 `audience_empty`; 1 evento e 3 candidatos no tenant (cooldown respeitado) |
| Publicação concorrente com PUT (5 rodadas) | Snapshot e lista com o mesmo conteúdo em todas as rodadas; sem mutação após publicação |
| Pausa concorrente com simulação (5 rodadas, ordem alternada) | Exatamente uma ação com efeito; estado final `paused` (0 eventos e 0 candidatos) ou `simulated` (1 evento e 3 candidatos) |

### 11.4 Reversão e legado (plano, sem execução)

**Não há script de reversão no repositório.** `backend/src/migrate.ts` só avança. O plano abaixo é o que uma reversão exigiria, e só é seguro em ambiente descartável ou após backup verificado.

- **0039**: restaurar a função `lst_lists_guard_published` da 0036 (permite `published → draft`, o que a 0039 proíbe); remover `dsp_launch_requests` (perde-se a idempotência de lançamentos, não os dados de campanha).
- **0037**: remover os candidatos (`dsp_campaign_candidates`), as colunas `scheduled_at` e `source_campaign_id`, as constraints e o gatilho `dsp_campaigns_guard`. Remove a evidência de simulação com candidatos.
- **0036**: remover as 11 permissões `lst.*`/`dsp.*` concedidas ao Master; restaurar o `CHECK` de permissões da 0035 (falha se houver linhas `lst.*`/`dsp.*`); restaurar a função `access_create_default_profiles` da 0035; remover as 5 tabelas, com dados, e os gatilhos.
- **0044**: restaurar a função `lst_lists_guard_published` da 0039, remover o trigger `lst_lists_guard_audience_managers` e depois as três colunas `audience_company_*`. Filtros de empresa das listas são perdidos.
- Ordem: 0044, 0039, 0037, 0036. Dados de LST/DSP são perdidos sem backup.

**Legado (risco, sem afirmar execução no volume principal):**

- `ADD CONSTRAINT dsp_campaigns_scheduled_has_time` (0037) falha com segurança se existir campanha `scheduled` sem `scheduled_at`. Não há conversão silenciosa.
- Campanhas `simulated` criadas antes da 0037 têm `audience_size > 0` sem linhas em `dsp_campaign_candidates`, e não há backfill. As métricas delas mostram `candidateStates` vazio.
- Lançamentos feitos antes da 0039 não têm chave `clientRequestId` e não podem ser reconciliados com a idempotência nova. A API nova exige a chave, então um cliente que ainda envie o formato antigo recebe `400 validation_error` após a troca de versão.
- Esta revisão não consultou o volume principal `doctorsale-mvp-pgdata`. Não há registro, nesta revisão, de que 0036–0039 foram aplicadas nele. A aplicação verificada foi somente no PostgreSQL descartável (§11.2).

### 11.5 Evidência de QA de 2026-12-10 (registrada, não reexecutada nesta atualização)

- LST-05 (`artifacts/qa/lst05-company-audience-20261210/REPORT.md`): focal `test/dsp-lst.test.ts` com 131 pass e 0 fail, em banco fresh e em banco atualizado; E2E `tests/e2e/dispatches-lst-company-audience.test.mjs` com 7 pass; E2E `tests/e2e/dispatches-pagination-ui.test.mjs` com 2 pass; typecheck e build de backend e frontend com exit 0. Registra fatia LST-05 parcial.
- DSP-03 (`artifacts/qa/dsp03-closeout-20261210/REPORT.md`): focal 99/99 e navegador 16/16 (desktop e mobile). Esses resultados valem para versões anteriores de `backend/src/dsp-lst.ts`, `frontend/src/Dispatches.tsx` e `backend/test/dsp-lst.test.ts`; os hashes atuais desses arquivos são diferentes, conforme o relatório de reconciliação, seção 7.
- `frontend/src/styles.css` foi alterado depois do QA de LST-05; a evidência visual dessa tela não cobre o CSS atual.
- Nenhuma dessas evidências é aceite funcional de módulo LST/DSP nem prova de envio real. Os limites de §10 continuam válidos.

### 11.6 Evidência DSP-07 · tipo de campanha (2026-12-10, fatia local)

Rodada 1 em `artifacts/qa/dsp07-campaign-metadata-20261210/REPORT.md` (mantida sem alteração). Acrescentou o tipo e a frequência de campanha: migração 0057 aditiva, catálogo `pontual`, `recorrente` e `permanente` no check de tipo, gatilho que só permite mudar tipo e frequência em rascunho, API, UI e teste de navegador com fixtures sintéticos.

Rodada 2 (correções da revisão independente, achados 2 a 4) em `artifacts/qa/dsp07-campaign-metadata-20261210/round2/REPORT.md`, com manifesto SHA-256 próprio. Recusou `permanente` em três camadas: API na criação e na edição (409 `schedule_type_unavailable`, antes de qualquer escrita), check de `schedule_type` da 0057 (`23514`, inclusive em SQL direto) e UI (opção desabilitada). Acrescentou o aviso explícito de simulação única para campanha recorrente simulada (navegador, fixtures sintéticos) e o teste de API de `PUT permanente` (409, revisão e tipo preservados).

Rodada 3 (`artifacts/qa/dsp07-campaign-metadata-20261210/round3/REPORT.md`, manifesto próprio) não altera a 0057 e acrescenta a migração 0058 como barreira aditiva, com um check nomeado. Bases que registraram a 0057 sem a recusa (rodada 1) passam a recusar `permanente` pela 0058; se já houver linha `permanente`, a 0058 falha com erro explícito, sem alterar linha e sem registrar a 0058. A divergência de hash da 0057 da rodada 1 (esperado `e315f5…`, atual `8cd566…`) não foi recuperada e está registrada em `artifacts/coordination/production-loop-20261210/reviews/dsp07-migration-provenance-note.md`, sem promessa de restauração exata. A rodada 3 cobre fresh 0001–0058, upgrade de registro legado da 0057 e teste fail-closed.

Limites desta evidência: aceite apenas na fatia local de tipo e frequência (§3.2.1). Categoria e validade continuam ausentes (§10.5). Não há envio, scheduler nem recorrência ativa; campanha recorrente simulada é uma única execução local não enviada. Permanente segue indisponível localmente. Dados sintéticos, PostgreSQL descartável, sem provedor. **DSP-07 não está concluído**, e DSP e prontidão global seguem parciais.

### 11.7 DSP-02 · agregados locais por canal

`GET /api/dsp/metrics/by-channel` exige `dsp.report` e retorna os três canais conhecidos para a organização da sessão, incluindo canais sem campanhas. O escopo é histórico integral da organização. `campaigns` conta campanhas; `simulatedCampaigns` conta campanhas em estado simulado; `simulatedRuns` conta eventos locais; `simulatedAudienceNotSent` soma o snapshot associado às campanhas simuladas. Todos são dados locais e não representam envio. Entrega, leitura, cliques, respostas, conversões, falhas e custo permanecem `null` até integração aprovada e eventos autenticados do provedor. A tela declara esses limites e não mostra cartões a quem não tem `dsp.report`. QA integrado e smoke visual/API 2/2 estão registrados em `docs/qa/DSP02-CHANNEL-METRICS-QA-20261213.md`; read-back autenticado comparou duas organizações e confirmou 403 sem `dsp.report`. A suíte focada `dsp-lst.test.ts` contém a mesma cobertura, mas não foi executada nesta rodada porque `backend/node_modules/tsx` não está presente.
