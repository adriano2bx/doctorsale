# Prontidão de schema e consultas · Dashboards Business (DSB-01 a DSB-09)

**Data:** 2026-12-09
**Task:** `task_5c41620230c0` · Dispatch `ctx_788903737ad0`
**Escopo:** somente leitura sobre `docs/product/*`, `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (aditivo "Dashboards Business · 2026-12-09"), `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, `backend/src/**`, `backend/migrations/**`, `backend/test/**` e `frontend/src/**`.
**Limites:** nenhum código, migração, contrato, decisão, tracking ou estado foi alterado. Não houve instalação, build, testes, Docker, consulta a banco ou volume, nem acesso a dados reais. Os números de linha são do working tree atual; `backend/`, `frontend/` e `docs/architecture/` aparecem como não rastreados no `git status` do início da sessão, então a auditoria é do conteúdo presente, não de um commit.
**Relatório anterior:** `artifacts/coordination/production-loop-20261209/reviews/dashboard-business-gap-review.md` foi lido. Ele afirma que TME, TMR e TMA não têm fórmula em nenhuma fonte; o aditivo de 2026-12-09 (`DECISIONS-DELEGATED-2026-12-08.md:148`) passou a definir essas três métricas como decisão local. Este parecer usa o aditivo e não reabre a decisão.

---

## 0. Verificação de integridade

| Momento | SHA-256 de `docs/references/DoctorSale_v2.6.1.html` |
|---|---|
| Antes da leitura | `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` |
| Depois da escrita deste relatório | ver seção 9 (verificado após a escrita) |

`git status` no início não listava `docs/references/`, portanto o mockup estava sem alterações em relação ao HEAD.

---

## 1. Resumo

- **Nenhum dos nove indicadores DSB está implementado.** Não há rota `dashboard*` nem `reports*` em `backend/src` (busca por `dashboard` sem resultados fora de `shell.tsx`), e o menu marca Dashboards como `implemented: false` (`frontend/src/shell.tsx:56`).
- **Permissão `dashboard.view` não existe.** Ela só aparece no aditivo (`DECISIONS-DELEGATED-2026-12-08.md:146`). `backend/src/permissions.ts:7-22` não a contém, e nenhuma migração a cria. Como o `CHECK` de `access_profile_permissions` lista as chaves permitidas (`0040_flows_core.sql:12-33`), a chave exige migração nova (0041 ou posterior) que recrie o `CHECK` e conceda ao Master.
- **Atendimento é reproduzível agora, sem heurística**, para: total de entradas, encerrados, pendentes (estado atual `fila`), TME, TMR, TMA, evolutivas por hora/dia/mês, ranking de agentes, motivos de encerramento e filas de entrada. Os dados estão em `conversations`, `messages`, `conversation_events` e `close_reasons`.
- **Novos leads (DSB-02) é reproduzível** a partir de `contacts.first_contact_at`, com ressalvas de semântica (seção 4.4).
- **Vendas (DSB-05 a 08) depende de Flows aceito.** Os fatos existem em `flows` (`0040_flows_core.sql:199-242`) e há endpoint de resumo (`backend/src/flows.ts:853`), mas o resumo só conta flows abertos (`flows.ts:870`) e não serve a DSB-06 a DSB-08 como estão.
- **Indisponíveis sem nova fonte de dados:** encerrados por inatividade, inativos, e-mails (três indicadores), agendamentos realizados, tags de conversão, origem da conversa (DSB-09), conversão e receita por Lista Inteligente. Devem aparecer como "Indisponível", nunca como zero.

---

## 2. Fatos do schema atual (base para as citações)

### 2.1 Conversas e atendimento

| Fato | Onde | Observação para DSB |
|---|---|---|
| `conversations.status` in `fila`, `em_atendimento`, `encerrada`; `assigned_user_id` nulo só em `fila` | `backend/migrations/0001_schema.sql:105-134` (CHECKs nas linhas 120-122) | "Pendentes" = `status='fila'`, estado atual (aditivo, linha 149). |
| `conversations.opened_at` default `now()`; `accepted_at`, `closed_at` nulos até o evento | `0001_schema.sql:115-117` | Entradas = `opened_at`; TME = `accepted_at - opened_at`; encerrados = `closed_at`. |
| `CHECK (status='encerrada') = (closed_at IS NOT NULL)`; `CHECK status='fila' OR accepted_at IS NOT NULL` | `0001_schema.sql:120-122` | Garante que TMA não tem `closed_at` sem `accepted_at`. |
| Índice único de conversa aberta por contato | `0001_schema.sql:132-134` | Não há reabertura: cada contato tem no máximo um protocolo aberto. |
| Aceite manual grava `accepted_at=now()` | `backend/src/app.ts:595` | |
| Aceite automático pela distribuição grava `accepted_at=now()` | `backend/src/distribution.ts:76` | Fonte de TME também para conversas distribuídas. |
| Encerramento exige `reasonId` ativo e grava `closed_at=now()` | `backend/src/app.ts:732-757` (UPDATE em 751-752) | Motivo de encerramento é obrigatório na API. |
| `close_reasons` tem só `name` e `active`; nenhum tipo, nenhuma tag, nenhum "inatividade" | `0001_schema.sql:96-103` | Motivos (DSB-04) agrupam por `close_reason_id`. Tags de conversão não têm vínculo (ver 2.4). |
| Mensagens: `direction` in `entrada`, `saida`; `author_user_id` preenchido para saída; `created_at` default `now()` | `0001_schema.sql:136-147` | TMR usa `created_at`; empate dentro da mesma transação é possível (ver 4.3). |
| Inbound simulado grava `direction='entrada'` sem autor | `backend/src/app.ts:886-887` | Mensagens de simulação entram nos mesmos agregados. |
| Saída grava `author_user_id=p.userId`; `delivery_status` in `sent`, `delivered`, `read`, `failed` | `backend/src/app.ts:631-633`; `backend/migrations/0019_simulated_message_delivery_status.sql:2-30` | `failed` continua em `direction='saida'`; regra do TMR precisa decidir se entra (4.3). |
| `conversation_events` com `kind` in `aberta`, `aceita`, `distribuida`, `mensagem_entrada`, `mensagem_saida`, `requisicao_salva`, `encerrada`, `transferida` | `backend/migrations/0007_auto_distribution.sql:6-8` (CHECK atual) | Nenhum `kind` de inatividade, automação, campanha, lista ou e-mail. |
| Conversa criada pelo canal simulado não grava origem | `backend/src/app.ts:859-864` | `conversations` não tem coluna de origem (DSB-09). |
| Visibilidade por conversa: canal, fila, `conversation_view` (`none`, `mine`, `group`, `scope`, `all`), exclusão por `conversation_hidden` | `backend/src/app.ts:149-158` (função), `:163-180` (níveis); `permissions.ts:94-100` (níveis) | Agregados devem reutilizar esta função com alias de `conversations`. |
| Chat interno em tabelas próprias | `backend/migrations/0038_internal_chat.sql:96-110` | Fora de `conversations`; não entra nos agregados por construção. |

### 2.2 Contatos e início de relacionamento

| Fato | Onde | Observação |
|---|---|---|
| `contacts.first_contact_at`, `first_contact_active`, `first_contact_removed_at` | `backend/migrations/0011_contact_first_interaction.sql:3-5` | |
| Primeira interação grava `first_contact_at=now()` e `first_contact_active=true` | `backend/src/app.ts:868-873` | |
| Segunda interação desativa (`first_contact_active=false`) mas mantém `first_contact_at` | `backend/src/app.ts:874-880` | Filtrar por `first_contact_active` subconta novos leads (4.4). |
| Histórico append-only com `registered`, `second_interaction_removed`, `manually_removed` | `0011_contact_first_interaction.sql` (tabela `contact_first_contact_history`) | |
| `contact_interactions(interaction_no)` por conversa | `0011_contact_first_interaction.sql:10-20` | Base da regra "conta conversas inbound distintas" (CTT-15, gap map linha 132). |
| `contacts.status` com "Ativo, Inativo, Perdido, Encerrado ou Cancelado" | `0010_contact_qualification.sql:31` | Não é fato de conversa; aditivo proíbe derivar inatividade dele. |
| Atividades já realizadas (`contact_activities`) | `0025_contact_activities.sql:3-13` | Registro de atividade realizada, sem agenda. Não serve como "agendamento realizado". |

### 2.3 Flows (oportunidades e processos)

| Fato | Onde | Observação |
|---|---|---|
| `flow_definitions.kind` in `opportunity`, `process`; `active` | `backend/migrations/0040_flows_core.sql:111-121` | Funis = definições ativas do tipo `opportunity`. |
| `flow_stages.percent` 0–100, `role` in `open`, `won`, `lost`, `finished`, `cancelled` | `0040_flows_core.sql:126-150` | Base da faixa de funil (DSB-07/08). |
| `flows.kind`, `status` in `open`, `won`, `lost`, `finished`, `finished_pending`, `cancelled`; `value_cents bigint` (0–10^11); `closed_at`; `created_at` | `0040_flows_core.sql:199-242` | Valor é atual, sem histórico (4.5). `closed_at` obrigatório fora de `open` (CHECK `(status='open') = (closed_at IS NULL)`). |
| `flows.responsible_user_id`, `contact_id`, `company_id` | `0040_flows_core.sql:199-242` | Base de DSB-06 (agente) e de cruzamento com contato. |
| Ausência de `list_id`, `campaign_id` ou origem em `flows` | `0040_flows_core.sql:199-242` (busca por `list`, `lst`, `campaign`, `dsp` sem resultado no arquivo) | Bloqueia conversão e receita por Lista Inteligente (DSB-05). |
| Terminal imutável por trigger | `0040_flows_core.sql` (seção 14, "Gatilhos") | `closed_at` e `status` terminais são confiáveis para período. |
| Permissões `flow.*`; `flow.value.view` | `0040_flows_core.sql:31-32`; `backend/src/permissions.ts:20-21` | Só Master por padrão. |
| Visibilidade de flows: `mine`, `group`, `global` | `backend/src/flows.ts:172-175` (`widestScope`), `:192` (`visibleSql`) | Função `visibleSql` não é exportada; reutilizá-la exige extração (ver 5). |
| Resumo `/api/flows/summary` conta só `status='open'` e grava `valueCents: '0'` quando o valor é nulo | `backend/src/flows.ts:853-885`, principalmente `:870` (`f.status='open'`) e `:881` (`r.value_cents === null ? '0'`) | Não reutilizar para DSB: não conta ganhas/perdidas e trata valor ausente como zero. |
| Evento de linha do tempo com `event_type` (`created`, `stage_changed`, `closed` etc.) e `origin` fixo `manual` | `0040_flows_core.sql:328-340` | Histórico de etapas existe, mas o DSB-07/08 pede estado atual. |

### 2.4 Tags, listas e disparos

| Fato | Onde | Observação |
|---|---|---|
| `tags.tag_type` in `conversation`, `contact`, `professional`, `email`, `flow`, `ai` | `backend/migrations/0008_tags.sql:6` | Tipo `conversation` existe no catálogo. |
| Vínculo de tag só para contato (`tag_type = 'contact'`) | `backend/migrations/0009_contact_tags.sql:10` | Não há tabela de tags de conversa nem vínculo motivo↔tag. Bloqueia DSB-04 (tags de conversão). Gap map BL-05 (linha 528). |
| Listas: `lst_lists`, `lst_list_items`, `lst_list_snapshots` (payload JSON, sem PII) | `backend/migrations/0036_dsp_lst.sql:97-155` | Sem vínculo a flow ou conversa. |
| Campanhas: `dsp_campaigns` com `status='simulated'`; `dsp_campaign_events` com único `event_type='simulated'` | `0036_dsp_lst.sql:157-190` | Simulação local, não envio. Não entra em receita nem em conversão. |
| Origem de conversa | Nenhuma coluna em `conversations`; nenhum `kind` em `conversation_events` | DSB-09 (gap map linha 342: GATED). |

### 2.5 Dados explicitamente indisponíveis hoje

- **E-mail:** não há tabela de e-mail. `contact-timeline.ts:61` já devolve `unavailableSources: ['E-mails','Flows','Agenda de Serviços']`. Use o mesmo padrão nos indicadores.
- **Agenda de Serviços:** nenhuma tabela ou rota (`grep agenda` em `backend/src` só encontra textos de mensagem de disparo e `contact-timeline`).
- **Sensível:** `contact_sensitive` (`0001_schema.sql:85-94`) contém CPF, convênio e plano. Nenhum indicador DSB precisa dele; a consulta não deve juntar essa tabela.

---

## 3. Matriz DSB-01 a DSB-09

Legenda de estado: **Implementável agora** (fatos e filtros existem, sem decisão adicional além do aditivo); **Após Flows** (depende de F8 aceito); **Indisponível** (exige tabela, módulo ou decisão de produto).
Rótulos normativos preservados: DSB-01 a DSB-09 = **Validado** (`recursos-e-configuracoes.md:361-369`); regras de cálculo = **Proposta** (`recursos-e-configuracoes.md:371-376`); decisões de acesso e cálculo deste aditivo = **decisão local**, não Validado.

### DSB-01 · Visão rápida · Atendimento

| Indicador | Fatos / colunas | Filtro atual | Estado | Reproduzível sem heurística? |
|---|---|---|---|---|
| Total de entradas | `conversations.id`, `opened_at` (`0001:115`) | `opened_at` no período; `visibility()` (`app.ts:149`) | Implementável agora | Sim: contar `DISTINCT id`. |
| TME | `accepted_at - opened_at` (`app.ts:595`, `distribution.ts:76`) | Período sobre `accepted_at` (A1) | Implementável agora | Sim. Sem aceite no período: indisponível, não zero. |
| TMR | `messages.direction`, `created_at`, `author_user_id` (`0001:136`); `app.ts:631`, `:886` | Período da primeira inbound; primeira saída posterior | Implementável agora, com decisões (4.3) | Parcial: depende de regra para falha de envio e simulação. |
| TMA | `closed_at - accepted_at` | Período sobre `closed_at` | Implementável agora | Sim. |
| Encerrados | `closed_at` (`app.ts:751`) | `closed_at` no período | Implementável agora | Sim. |
| Encerrados por inatividade | Nenhum fato: `close_reasons` sem tipo; `conversation_events` sem `kind` de inatividade | — | **Indisponível** | Não. Proibido por aditivo derivar de nome de motivo ou tempo sem mensagem. |
| Pendentes | `status='fila'` | Estado atual (não é filtro de período) | Implementável agora | Sim, mas é snapshot; exibir rótulo "agora". |
| Inativos (aba operacional) | Nenhum fato de conversa; `contacts.status='Inativo'` (`0010:31`) não serve | — | **Indisponível** | Não. |
| E-mails recebidos / finalizados / em andamento | Nenhuma tabela de e-mail | — | **Indisponível** | Não. Bloqueado por EML (gap map linha 334). |

Lacunas de consentimento/visibilidade: aplicar `visibility()` integral, inclusive `conversation_hidden` (`app.ts:158`). Não há exigência de consentimento de contato, pois a consulta é agregada. Testes: ver seção 6.

### DSB-02 · Visão rápida · Conversão

| Indicador | Fatos / colunas | Filtro atual | Estado | Reproduzível sem heurística? |
|---|---|---|---|---|
| Novos leads (novos contatos) | `contacts.first_contact_at` (`0011:3`); `contact_first_contact_history` | Período sobre `first_contact_at` | Implementável agora, com decisão de semântica (4.4) | Sim, se a regra local for `first_contact_at` no período sem exigir `first_contact_active`. |
| Agendamentos realizados | Nenhuma Agenda; `contact_activities` (`0025`) é registro de atividade, não agendamento | — | **Indisponível** | Não. Usar `contact_activities` seria heurística. |
| Oportunidades criadas | `flows.created_at`, `kind='opportunity'` | Período; visão de flows | Após Flows | Sim. |
| Oportunidades fechadas | `status='won'`, `closed_at` | Período sobre `closed_at` | Após Flows | Sim. |
| Oportunidades perdidas | `status='lost'`, `closed_at` | Período sobre `closed_at` | Após Flows | Sim. Cancelada fica fora (aditivo, DSB-07). |
| Receita prevista gerada | `flows.value_cents` atual de oportunidades criadas no período | Período sobre `created_at`; `flow.value.view` | Após Flows | Sim, como valor atual (4.5). |
| Receita fechada | `value_cents` de `won` com `closed_at` no período | `flow.value.view` | Após Flows | Sim. |

Lacunas: o "Ver todos" e o drill-down não devem revelar flows fora da visão. Sem `flow.value.view`, as chaves monetárias não existem na resposta (aditivo, linha 151).

### DSB-03 · Visão rápida · Evolutivas

| Série | Fato | Estado |
|---|---|---|
| Atendimento por hora (entradas × atendidos) | `opened_at` e `accepted_at` | Implementável agora |
| Encerramentos por hora (entradas × encerramentos) | `opened_at` e `closed_at` | Implementável agora |
| Oportunidades geradas e fechadas por dia, mês e período | `flows.created_at`, `closed_at` com `status='won'` | Após Flows |

Reprodutibilidade: agrupar com `date_trunc(..., ts AT TIME ZONE 'UTC')`. Não há fuso da organização: `0005_sobre_a_empresa.sql:4` deixa fuso fora do MVP. A UI deve dizer UTC (aditivo, linha 150).
Zero: contagem de série vazia é zero real e pode ser preenchida; média (TME/TMR/TMA) por bucket vazio é indisponível.
Comparação com período anterior: intervalo de mesma duração imediatamente anterior, marcado como comparação (aditivo).

### DSB-04 · Atendimento · rankings e motivos

| Item | Fato | Estado |
|---|---|---|
| Ranking de agentes (por encerradas no período) | `conversations.assigned_user_id` com `status='encerrada'` e `closed_at` no período (aditivo, linha 152) | Implementável agora |
| Motivos de encerramento | `close_reason_id` → `close_reasons.name` (`0001:96-103`, `:114`) | Implementável agora |
| Tags de conversão dos motivos | Sem vínculo motivo↔tag; tags de conversa existem no catálogo (`0008:6`) mas sem atribuição | **Indisponível** (BL-05) |
| Atendimentos por fila de entrada | `queues.kind='entrada'` (`0001:40-52`), `conversations.queue_id` | Implementável agora |
| Top 10 + "Ver todos" | Paginação no servidor | Implementável agora |

Lacuna: a regra de "Ver todos" precisa do mesmo filtro de visão; o popup não pode listar conversas fora de `visibility()`.

### DSB-05 · Vendas · indicadores

| Indicador | Fato | Estado |
|---|---|---|
| Oportunidades geradas / fechadas / perdidas | `flows` | Após Flows |
| Receita fechada / gerada | `flows.value_cents` | Após Flows, com `flow.value.view` |
| Conversão de oportunidades de Listas Inteligentes | Não há `list_id` em `flows` (`0040:199-242`) | **Indisponível** |
| Receita gerada por Lista Inteligente | Idem | **Indisponível** |

São sete indicadores no MK-81 (`recursos-e-configuracoes.md:1443`); dois ficam indisponíveis.

### DSB-06 · Vendas · ranking de fechamentos por agente

Fato: `flows.responsible_user_id` com `status='won'`, `closed_at` no período; soma de `value_cents` com `flow.value.view`.
Estado: **Após Flows**.
Risco de vazamento: a ordenação do aditivo é por valor total `won` (linha 152). Quem não tem `flow.value.view` não pode receber uma lista ordenada por valor, pois a ordem revela a grandeza. O aditivo não define o que acontece nesse caso. Precisa de decisão (ver 7).

### DSB-07 · Vendas · funil por quantidade

Fatos: `flow_stages.percent`, `role`; `flows.status`, `stage_id`, `definition_id`.
Regra local (aditivo, linha 152): faixa X% soma oportunidades abertas ou ganhas com percentual da etapa ≥ X; perdidas e canceladas ficam na legenda.
Reprodutível: sim, como estado atual. Atenção: a etapa "Ganho" pode ter percentual diferente de 100; a inclusão de `won` deve ser por `status`, não por percentual.
Estado: **Após Flows**. O resumo atual (`flows.ts:870`) só conta abertas, não serve.

### DSB-08 · Vendas · funil por valor (R$)

Mesma regra de DSB-07, somando `value_cents`.
Estado: **Após Flows**, com `flow.value.view`.
Risco de nulo: `value_cents` pode ser nulo em oportunidade (`0040:199-242`). Soma de zero linhas e número de oportunidades sem valor precisam aparecer separados. O resumo atual trata nulo como `'0'` (`flows.ts:881`); não copiar esse padrão.

### DSB-09 · Conversas · origem da conversa

Fatos: nenhum. `conversations` não tem origem; `conversation_events` não tem `kind` de automação, lista ou campanha; a abertura do canal simulado não grava origem (`app.ts:859-864`).
Estado: **Indisponível**.
Caminho futuro (não aprovado aqui): coluna de origem gravada na abertura, com "Indisponível" para conversas anteriores à migração. Não preencher com "ativa" ou "orgânica" para histórico.
Pendência de produto: DSP/LST/automação (BL-10, gap map linha 342).

---

## 4. Riscos transversais

### 4.1 Autorização e visão

1. **Chave `dashboard.view` ausente** (`permissions.ts:7-22`; nenhuma migração). Exige migração nova que recrie `access_profile_permissions_permission_check` (padrão de `0040_flows_core.sql:12-33`), com backfill só para Master (princípio 1 do aditivo).
2. **Permissão por indicador não definida:** o aditivo exige `dashboard.view` e `flow.value.view`, mas não diz qual permissão de conversa (`conv.view`) nem de flow (`flow.view`, `flow.view_group`, `flow.view_global`) limita cada bloco. Nas rotas atuais, `conv.view` é exigido em listagem (`app.ts:488`, `:527`); `visibility()` não verifica `conv.view` sozinha.
3. **Escopo de flows:** `visibleSql` (`flows.ts:192`) não é exportada. Reaproveitá-la pede extração para módulo compartilhado, o que toca arquivo de Flows.
4. **Contatos:** novos leads contam contatos sem regra de visão definida. Rotas de contato exigem `contact.read` (`app.ts:1271`). Decidir se a contagem respeita essa permissão ou a visão de conversa.
5. **Hidden:** `conversation_hidden` (`app.ts:158`) reduz o total do usuário. Agregados devem herdar isso por `visibility()`, senão contam conversas que ele não pode ver.
6. **Drill-down:** "Ver todos" e popups devem usar a mesma consulta filtrada. O aditivo proíbe consulta paralela que revele conversas fora do escopo (linha 147).
7. **Saúde:** `org_type` (`0001_schema.sql:14`) deve decidir 404 para `saude` (aditivo, linha 146). Não há rota.

### 4.2 Tenant

- Todas as tabelas de negócio usam chave composta com `organization_id` (`0001_schema.sql`, `0040_flows_core.sql`) e RLS por `app_current_org()` (`0002_security.sql:13-30`). Consultas novas devem ser executadas dentro de `withTenant` (`app.ts`) e filtrar `organization_id` explicitamente nos JOINs de agregação. Não há teste de isolamento de agregados porque não há agregados.

### 4.3 Relógio e TMR

- Todos os instantes são `timestamptz` (UTC internamente). A agregação por hora, dia e mês deve usar `AT TIME ZONE 'UTC'` explicitamente. Sem fuso da organização.
- Intervalo: início inclusivo, fim exclusivo (aditivo, linha 147).
- `now()` é o início da transação. Inbound e evento na mesma transação compartilham instante; para TMR, a ordem "primeira saída posterior" depende de `created_at` mais um desempate. `messages.id` é UUID aleatório e não serve como desempate cronológico. Recomendação: desempate por `created_at, id` com teste de mesma transação, ou usar `conversation_events` (que também tem `created_at`).
- **Decisão pendente para TMR:** (a) saída com `delivery_status='failed'` conta como resposta do agente? (b) mensagens simuladas (`app.ts:631`, sem flag de simulação) contam? Pela decisão 4 do aditivo ("uma simulação local nunca é contabilizada como mensagem enviada", linha 13 do documento), (b) pede rótulo explícito. Recomendação não decidida aqui: excluir `failed` e expor a origem simulada como rótulo.

### 4.4 Novos leads

- `first_contact_active` vira `false` na segunda interação (`app.ts:874-880`). Filtrar por ele daria só contatos ainda ativos, o que não é "novo lead no período". Filtrar só por `first_contact_at` é reproduzível.
- A unidade "interação" é BL-06 (gap map linha 529) e CTT-15 (linha 132): a fonte não confirma. A decisão local do aditivo escolhe `first_contact_at`; manter o rótulo de Proposta.
- `manually_removed` existe no histórico (`0011`), mas não há rota que o grave hoje (busca não feita neste escopo). Se houver, `first_contact_at` continua preenchido. Confirmar antes de implementar.

### 4.5 Dinheiro

- Valores em `bigint` centavos (`0040:199-242`); somas devem ser `bigint` e serializadas como texto (padrão de `flows.ts:864`).
- Valor sem `flow.value.view`: omitir chaves (aditivo, linha 151); não enviar `0`.
- Receita gerada usa valor atual, não snapshot (aditivo, linha 151). Mostrar essa nota na UI. Se valor de oportunidade mudar depois, a receita de períodos passados muda; isso é limitação aceita, não erro.
- Valor nulo: contar separadamente ("sem valor"), nunca somar como zero.

### 4.6 Dados ausentes versus zero

| Tipo | Regra |
|---|---|
| Contagem | Zero é zero real quando a fonte existe e o filtro não tem linhas. |
| Média (TME/TMR/TMA) | Sem observação elegível: indisponível, com denominador 0 exibido. |
| Indicador sem fonte (e-mail, agenda, origem, tags, lista→flow, inatividade) | "Indisponível — módulo/dado ainda não disponível", com causa; nunca zero, mock ou heurística. |
| Valor monetário sem permissão | Chave ausente. |
| Valor monetário nulo | "Sem valor", contagem separada. |

Precedente: `contact-timeline.ts:61` (`unavailableSources`). O resumo de flows (`flows.ts:881`) não segue essa regra e não deve ser modelo.

### 4.7 Semântica

- **Pendentes** é snapshot atual, não período. A UI precisa dizer "agora".
- **Encerrados** e **TMA** usam `closed_at`; **Entradas** e **Novos** usam o instante de abertura ou de primeiro contato. Cada card deve mostrar qual data usa.
- **Atendidos** em DSB-03 usa `accepted_at`, mas TME usa `accepted_at` também. Coerente com aditivo.
- O aditivo marca como decisão local as fórmulas de funil, rankings e novos leads. O produto mantém essas regras em **Proposta** (`recursos-e-configuracoes.md:371-376`).

---

## 5. Ordem de implementação vertical proposta

Ordem por fatia independente, cada uma com aceite próprio. Não altera contratos nem decisões.

**Fatia 0 · Gate de acesso (pré-requisito de tudo)**
- Migração nova (0041 ou posterior, a numerar): recriar `access_profile_permissions_permission_check` com `dashboard.view`; backfill Master; novos perfis padrão sem a chave.
- `backend/src/permissions.ts`: adicionar `dashboard.view` ao catálogo e aos rótulos (linhas 7-22 e 31-80).
- Rotas `/api/dashboards/...`: 403 sem chave, 404 para `saude`.
- Menu: `frontend/src/shell.tsx:56` (`implemented` continua falso até a tela existir; a visibilidade pela chave é nova).
- Arquivos compartilhados: `permissions.ts`, `shell.tsx`, `app.ts` (apenas uma linha de registro). Tocar só após liberação de quem estiver nesses arquivos.

**Fatia 1 · DSB-01 e DSB-04 (sem tags) · Atendimento**
- Novo módulo `backend/src/dashboards.ts` (rota de atendimento) que reutiliza `visibility()` exportado de `app.ts:149`.
- Indicadores: entradas, encerrados, pendentes, TME, TMA, TMR (com decisões de 4.3 pendentes), motivos, ranking de agentes, filas de entrada.
- Indisponíveis com estado explícito: inatividade, inativos, e-mails, tags de conversão.
- Frontend: nova tela `frontend/src/Dashboards.tsx` (arquivo próprio).

**Fatia 2 · DSB-03 (atendimento) e DSB-02 parcial (novos leads)**
- Séries por hora/dia/mês em UTC; comparação de período anterior.
- Novos leads por `first_contact_at`; agendamentos indisponíveis.
- Depende das decisões de 4.4 e 7.

**Fatia 3 · Vendas (após F8 aceito)**
- Extrair `visibleSql` de `flows.ts:192` para módulo compartilhado (requer liberação de Flows).
- DSB-02 oportunidades e receita; DSB-05 (sem listas); DSB-06 (ranking); DSB-07 e DSB-08 (funil); DSB-03 oportunidades.
- Não reutilizar `/api/flows/summary` (`flows.ts:853`).

**Fatia 4 · Dependências externas**
- DSB-05 listas e DSB-09 origem exigem migração e fato novo (sem data).
- Tags de conversão exigem BL-05.
- E-mails exigem módulo EML; agenda exige AGD.

---

## 6. Lacunas de teste

Não há teste de dashboard. Testes próximos existentes: `backend/test/flows.test.ts:343-429` (valor só com `flow.value.view`; resumo sem valor para usuário restrito; `scope=global` sem permissão = 403) e `backend/test/access-routes.test.ts` (visibilidade de conversa por rota). Os testes de integração precisam de PostgreSQL; não foram executados.

Casos a cobrir antes de aceitar cada fatia:

1. **Tenant:** conversa e flow de outra organização não entram em nenhum agregado.
2. **Visão:** `mine`, `group`, `scope`, `all`, `none` batem com as rotas de conversa.
3. **Hidden:** conversa em `conversation_hidden` do usuário sai do total dele.
4. **Chat interno:** `internal_chat_*` não altera nenhum número.
5. **Período:** início inclusivo, fim exclusivo; virada de hora e dia em UTC.
6. **Média vazia:** TME/TMR/TMA sem observação retornam indisponível, não zero.
7. **TMR:** múltiplas entradas e saídas; saída posterior única; saída `failed`; mesma transação.
8. **Valor:** sem `flow.value.view`, nenhuma chave monetária; ranking não ordena por valor para quem não vê valor.
9. **Valor nulo:** contagem "sem valor" separada; soma não converte nulo em zero.
10. **Funil:** ganhas entram por status mesmo com percentual < 100; perdidas e canceladas só na legenda.
11. **Novos leads:** contato com segunda interação ainda conta no período.
12. **Permissões:** 403 sem `dashboard.view`; 404 para `saude`; "Ver todos" sem escopo não vaza linhas.
13. **Indisponíveis:** cada indicador sem fonte retorna estado explícito com causa.

---

## 7. Decisões que o coordenador precisa tomar (sem decidir aqui)

1. **Permissão de conversa e de flow** para cada bloco de DSB-01 a DSB-08 (além de `dashboard.view`).
2. **Ranking de valor sem `flow.value.view`** (DSB-06): ordenar por contagem ou omitir o ranking?
3. **TMR:** falha de envio e mensagens simuladas entram ou não?
4. **Novos leads:** visão de contatos (`contact.read`) ou de conversas?
5. **Tags de conversão** (BL-05), **origem** (DSB-09, BL-10) e **conversão de Lista** (DSB-05) continuam pendentes; confirmar que a fatia 4 fica fora da entrega DSB.
6. **Unidade de interação** (BL-06): aditivo escolheu `first_contact_at`; manter como decisão local.

---

## 8. Divergências com o relatório anterior

- `dashboard-business-gap-review.md` afirma que TME, TMR e TMA não têm fórmula em nenhuma fonte. O aditivo de 2026-12-09 define essas três métricas como decisão local (`DECISIONS-DELEGATED-2026-12-08.md:148`). Este parecer segue o aditivo.
- O relatório anterior menciona `flows` com backend em andamento e não commitado. Nesta leitura, `0040_flows_core.sql` e `flows.ts` existem no working tree; a afirmação de "sem UI" continua válida (`App.tsx:200`: "Em construção").

---

## 9. Confirmação de integridade (pós-escrita)

Hash do mockup depois da escrita deste relatório: conferido com `sha256sum` (resultado registrado no `worker_done`). Nenhum arquivo além de `artifacts/coordination/production-loop-20261209/reviews/dashboard-schema-readiness.md` foi criado ou alterado.
