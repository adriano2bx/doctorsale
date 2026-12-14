# Local Contract · Dashboards Business (DSB-01 to DSB-09)

**Date:** 2026-12-09  
**Task ID:** `task_0dd7416bf738` · Dispatch `ctx_8b2aa9ee514b`  
**Status:** Contract specification only. No runtime, no deployment, no data collection. All implementations remain local and synthetic.

**Atualização 2026-12-09 (DSB-02 parcial):** a Visão rápida passou a mostrar oportunidades geradas, fechadas, perdidas e canceladas a partir de `GET /api/dashboards/sales`, e as receitas geradas/fechadas somente com `flow.value.view`. Agendamentos (AGD), conversão e receita por Lista (LST-11) continuam indisponíveis. Este contrato não declara o Dashboard completo.

**Atualização DSB-03 (série de oportunidades, fatia local):** Evolutivas passou a mostrar oportunidades geradas e fechadas (ganhas) por bucket UTC a partir de `GET /api/dashboards/sales/series` (§6.4.2). Só contagens, sem valor monetário. Perdidas e canceladas não entram na série. Filtros de Atendimento não se aplicam. Esta fatia não declara DSB-03 nem o Dashboard completos: a série de Atendimento, AGD, LST-11 e os funis DSB-07/08 seguem como estavam.

**Scope:** Technical contract for Dashboards Business module (DSB-01 to DSB-09) based on requirements marked **Validado** in `docs/product/recursos-e-configuracoes.md:356-369`. Local decisions for implementation are taken from `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (aditivo "Dashboards Business · 2026-12-09"). **This contract uses local implementation decisions but does NOT promote Proposta or Pendente items to Validado.** Rótulos de fonte permanecem inalterados; product approval is a separate gate.

**Prerequisite reads:**
- `docs/product/recursos-e-configuracoes.md` sections 1.4 (DSB), 2 (detailing rules), and refs to MK-79/MK-80/MK-81/MK-82
- `docs/product/proposta-configuracoes-e-permissoes.md` §3 (permissioning model PRM-R1..R11)
- `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` lines 143–169 (aditivo "Dashboards Business")
- `artifacts/coordination/production-loop-20261209/reviews/dashboard-business-gap-review.md` (coverage audit and gates)
- `artifacts/coordination/production-loop-20261209/reviews/dashboard-schema-readiness.md` (schema fidelity and decision points)

---

## 1. Module Identity and Access

| Item | Value | Reference |
|---|---|---|
| **Module name** | Dashboards · Business | REC §1.4 `:356` |
| **Organization type** | `org_type='negocios'` only; `saude` returns 404 | REC §7.3 (item 6); DECISIONS-DELEGATED `:146` |
| **Filters** | Period, Queue, Channel, Agent; **no Unit filter** | REC `:357` |
| **Authorization key** | `dashboard.view`, negated by default | DECISIONS-DELEGATED `:146` |
| **Default recipients** | Master profile only (by principle "least privilege") | DECISIONS-DELEGATED `:10–13` |
| **Fallback** | 403 Forbidden if key absent; 404 Not Found if `org_type='saude'` | DECISIONS-DELEGATED `:146` |

### 1.1 Permission Matrix

| Permission | Applies to | Requirement |
|---|---|---|
| `dashboard.view` | Access to any DSB route and UI menu entry | Gate G0: local decision resolved; migration and runtime key still require implementation |
| `conv.view` + visibility level | DSB-01, DSB-03, DSB-04 (Atendimento blocks) | PRM-R5; aggregates apply same `visibility()` as conversation routes |
| `flow.view` + visibility level | DSB-02, DSB-05–08 (Vendas blocks) | PRM-R5; `visibleSql` from flows.ts must filter results |
| `flow.value.view` | Any monetary value (R$) in DSB-02, DSB-05, DSB-06, DSB-08 | DECISIONS-DELEGATED `:151` |
| `contact.read` | DSB-02 (novos leads contagem) | Required to count contacts. **Payload must not expose:** names, e-mails, CPF, or any personal data. Return count only. Sem `contact.read` → 403. |

### 1.2 Tenant and Row-Level Security

- All queries execute within `withTenant()` and filter `organization_id` explicitly on JOINs
- `app_current_org()` applies RLS at database level (`backend/migrations/0002_security.sql:13–30`)
- No cross-tenant data leakage in aggregates or drill-down

---

## 2. Requisito Mapping (DSB-01 to DSB-09)

**Legend:**
- **Validado** = requirement approved in source (REC §1.4)
- **Proposta** = calculation rule marked as proposal in source (not approved; this contract uses local decision)
- **Implementável agora** = data source exists, no additional gate
- **Após F8** = depends on Flows core module (0040_flows_core.sql, flows.ts, test, contract). Atualização 2026-12-09: schema 0040 e rotas locais de Flows já são usados pelo Dashboard (contagens e receitas de oportunidades, DSB-02/05/06); a reconciliação do gate F8 nos documentos de estado é tarefa do coordenador.
- **Indisponível** = missing data source or external integration gate

| DSB ID | Requisito | Fonte | Cobertura | Implementação | Gates / Dependências |
|---|---|---|---|---|---|
| **DSB-01** | Visão rápida · Atendimento (9 indicadores: entradas, TME, TMR, TMA, encerrados, inatividade, pendentes, inativos, e-mails) | Validado (REC `:361`) | Parcial | TME, TMA, entradas, encerrados, pendentes (snapshot) implementáveis. TMR **Indisponível** (proveniência). Inatividade, inativos, e-mails **Indisponível** | G1 (inatividade/inativos normativo), G9 (EML) |
| **DSB-02** | Visão rápida · Conversão (novos leads, agendamentos, oportunidades ×4 contagens, receita ×2) | Validado (REC `:362`) | Parcial | Novos leads ✓ (`/api/dashboards/conversion`, aditivo `:151`). Oportunidades geradas, fechadas, perdidas e canceladas ✓ (`/api/dashboards/sales`, período comum, sem filtros de fila/canal/agente). Receita gerada e fechada ✓ **somente com `flow.value.view`**. Agendamentos **Indisponível** (AGD). Conversão e receita por Lista **Indisponível** (LST-11) | G9: AGD e LST-11 pendentes; schema/rotas F8 locais já em uso. DSB-02 **não** está completo |
| **DSB-03** | Visão rápida · Evolutivas (entradas/atendidos por hora, encerramentos, oportunidades por dia/mês/período) | Validado (REC `:363`) | Parcial | Hour/day/month aggregation on `opened_at`, `accepted_at`, `closed_at` implementável em UTC. Oportunidades **Após F8** | Nenhum gate adicional (G2 resolvido: UTC) |
| **DSB-04** | Atendimento: ranking de agentes (10+Ver todos), motivos de encerramento, tags de conversão dos motivos, atendimentos por fila | Validado (REC `:364`) | Parcial | Ranking por contagem (decidido localmente, aditivo `:152`), motivos, filas implementáveis. Tags de conversão **Indisponível** (BL-05) | G1 (inatividade/inativos), G6 (BL-05 tag conv) |
| **DSB-05** | Vendas · indicadores (oportunidades ×3 estados, receita ×2, conversão LST, receita LST) | Validado (REC `:365`) | Parcial (fatia local) | Implementado: oportunidades geradas/fechadas/perdidas+canceladas e receitas geradas/fechadas (§6.4, com `flow.value.view`). Conversão e receita de LST **Indisponível** (LST-11, flow→list link), DSB-05 aberto nessa parte | Usa schema 0040 e rotas locais de Flows; F8 local já em uso; reconciliação de estado a cargo do coordenador; G9 (LST) pendente |
| **DSB-06** | Vendas · ranking de fechamentos (10+Ver todos), valor total fechado | Validado (REC `:366`) | Implementado (fatia local) | Ranking por agente do evento histórico `closed/won` (§6.4): valor com `flow.value.view`, contagem sem; Top 10 + "Ver todos" paginado | Usa schema 0040 e rotas locais de Flows; F8 local já em uso; reconciliação de estado a cargo do coordenador |
| **DSB-07** | Vendas · funil por **quantidade** (faixas 10–100%, legenda perdido/cancelado) | Validado rótulo; **Proposta** fórmula (REC `:372`) | Ausente | Após F8 com fórmula local (aditivo `:152`, Proposta status preservado) | F8 somente |
| **DSB-08** | Vendas · funil por **valor (R$)** (faixas 10%, legenda) | Validado rótulo; **Proposta** fórmula (REC `:372`) | Ausente | Após F8 com `flow.value.view`, fórmula local (aditivo `:152`, `:151`) | F8 somente |
| **DSB-09** | Conversas · origem (ativa, orgânica, LST resposta, automação, campanha) | Validado rótulo; **Proposta** regra de registro (REC `:374–376`) | Ausente | Requer `conversations.origin` column e event markers | G5 (origem decision + migration) |

---

## 3. Data Schema and Availability

### 3.1 Conversations (Atendimento base)

| Coluna / tabela | Tipo | Exisência | Uso em DSB | Referência |
|---|---|---|---|---|
| `conversations.id` | UUID | ✓ | Contagens, agregações | `0001_schema.sql:107` |
| `conversations.opened_at` | timestamptz | ✓ | Entradas (count DISTINCT aberta no período), atendimento por hora | `0001:115` |
| `conversations.accepted_at` | timestamptz | ✓ | TME (`accepted_at - opened_at`), TMA base, atendidos por hora | `0001:115` |
| `conversations.closed_at` | timestamptz | ✓ | Encerrados (count no período), TMA (`closed_at - accepted_at`), encerramentos por hora | `0001:115` |
| `conversations.status` | text CHECK(status IN ...) | ✓ | Snapshots: `fila` = pendentes agora, `em_atendimento` ou `encerrada` | `0001:111`, `:120–122` |
| `conversations.assigned_user_id` | UUID FK users | ✓ | Ranking de agentes; visibilidade via `visibility(user_id, ...)` | `0001:116` |
| `conversations.queue_id` | UUID FK queues | ✓ | Atendimentos por fila; visibilidade `PRM-R2` | `0001:117` |
| `conversations.channel_id` | UUID FK channels | ✓ | Filtro canal (DSB-01/03/04 parcial); visibilidade `PRM-R1` | `0001:118` |
| `conversations.close_reason_id` | UUID FK close_reasons | ✓ | Motivos de encerramento (DSB-04), agregação por nome/ativo | `0001:114` |
| `conversations.organization_id` | UUID FK organizations | ✓ | Tenant RLS `app_current_org()` | `0001:109` |
| `close_reasons(id, name, active, ...)` | table | ✓ | DSB-04: motivos ativos listados com contagem | `0001:96–103` |
| `messages(id, conversation_id, direction, author_user_id, created_at, ...)` | table | ✓ | TMR (indisponível): sem proveniência de simulação, não calcular | `0001:136–147` |
| `conversation_events(id, conversation_id, kind, created_at, ...)` | table | ✓ | Histórico imutável (origem futura em DSB-09) | `0007_auto_distribution.sql:6–8` |
| `conversation_hidden` | table | ✓ | Exclusão de conversa do usuário via `visibility()` | `app.ts:158` |

### 3.2 Contacts (Novos leads, DSB-02)

| Coluna / tabela | Tipo | Existência | Uso em DSB | Referência |
|---|---|---|---|---|
| `contacts.first_contact_at` | timestamptz | ✓ | DSB-02: novos leads = count(first_contact_at no período) | `0011_contact_first_interaction.sql:3` |
| `contacts.first_contact_active` | boolean | ✓ | Histórico: sai na 2ª interação; _não_ usado em DSB (gate G4 decisão) | `0011:5` |
| `contact_first_contact_history` | table | ✓ | Auditoria, não DSB | `0011:21–28` |

### 3.3 Flows (Vendas; schema local 0040)

| Coluna / tabela | Tipo | Existência | Uso em DSB | Referência |
|---|---|---|---|---|
| `flow_definitions(id, kind, active, ...)` | table | ✓ Não commitado | DSB-05/06/07/08: oportunidades, processes, funis | `0040_flows_core.sql:111–121` |
| `flow_stages(id, definition_id, percent, role, ...)` | table | ✓ Não commitado | DSB-07/08: faixa (percent 0–100), role em `open/won/lost/finished/cancelled` | `0040:126–150` |
| `flows(id, kind, status, value_cents, created_at, closed_at, ...)` | table | ✓ Não commitado | DSB-02/05/06: oportunidades criadas/ganhas/perdidas; valor_cents | `0040:199–242` |
| `flows.responsible_user_id` | UUID | ✓ Não commitado | DSB-06: ranking por agente | `0040:200` |
| `flows.contact_id` | UUID | ✓ Não commitado | Cruzamento com contato (relação) | `0040:200` |
| `flows.organization_id` | UUID | ✓ Não commitado | Tenant RLS | `0040:201` |

### 3.4 Dados explicitamente indisponíveis (retornar "Indisponível" na UI)

| Item | Motivo | DSB IDs | Alternativa futura |
|---|---|---|---|
| `conversations.origin` coluna | Não existe; regra de gravação é Proposta | DSB-09 | G5: migration 0041+ com decision |
| Tags de conversa aplicadas | Vinculação `conversation_id` → `tag_id` não existe; tipo de tag "conversão" não existe | DSB-04 (tags de motivos) | G6: BL-05 (criar tipo, vincular) |
| E-mail: 3 indicadores | Nenhuma tabela de e-mail; `EML` módulo ausente | DSB-01 | G9: módulo EML (Zernio) |
| Agendamentos realizados | Agenda de Serviços ausente (Em validação, mockup) | DSB-02 | G9: módulo AGD |
| Encerrados por inatividade | Sem automação de inatividade de conversa; sem `kind='inatividade'` em eventos | DSB-01 | G1: modelo de estado (F3) |
| "Inativos" (aba) | Ambíguo: `contacts.status='Inativo'` ou conversa? Schema sem estado separado | DSB-01 | G1: esclarecimento + modelo |
| "Pendentes" | Status `pendente` não modelado (só `fila`, `em_atendimento`, `encerrada`) | DSB-01 | G1: extensão de estado (F3) |
| Conversão de Listas × receita | `flows` sem `list_id`; LST-11 (pedido) não existe | DSB-05 | G9: vínculo flow ← list + LST-11 |

---

## 4. Metric Definitions (Local Implementation Decisions)

**Distinção importante:**
- **Métricas com fórmula definida na fonte (Validado):** TME, TMA, contagens, rankings — usam fórmula do aditivo para implementação local
- **Métricas com rótulo Validado mas fórmula Proposta:** Faixas de funil, novos leads, receita — rótulos da fonte permanecem **Proposta** até aprovação separada. Este contrato usa a decisão local do aditivo para **implementação pilot**, não para aprovar o produto.
- **Métricas indisponíveis:** TMR (proveniência), origem, e-mails, agenda, listas — sem fórmula local

Nenhuma regra marcada Proposta é promovida a Validado por este contrato.

### 4.1 Atendimento (DSB-01, DSB-03 parcial)

#### Entradas
- **Fórmula:** COUNT(DISTINCT `conversations.id`) WHERE `opened_at` NO INTERVALO DO PERÍODO
- **Período:** Inclusivo no início, exclusivo no fim, UTC
- **Zero ou indisponível:** 0 (zero real) se nenhuma entrada no período
- **Sem dados:** 0
- **Referência:** REC `:361` "total de entradas"

#### TME (Tempo Médio de Espera)
- **Fórmula:** AVG(`accepted_at - opened_at`) para conversas aceitas no período (accepted_at no período)
- **Unidade:** segundos (exibir em formato legível: 2m 30s)
- **Denominador:** Número de conversas com aceite (N)
- **Ausência:** Sem conversa aceita no período → "Indisponível (nenhuma conversa aceita)"
- **Referência:** DECISIONS-DELEGATED `:148`

#### TMR (Tempo Médio de Resposta)
- **Status:** Indisponível — falta proveniência confiável
- **Motivo:** Backend local grava `delivery_status='sent'` para ambos os casos: mensagens reais e simuladas. Sem um marcador confiável de origem (simulado vs. real), não é possível distinguir envio real de simulação. Saídas com `failed` sempre ficam fora. Ver DECISIONS-DELEGATED `:166–167` ("TMR é Indisponível até existir um marcador de proveniência confiável").
- **Sem implementação:** Não calcular TMR localmente nem incluir em testes até que a origem simulada seja marcada explicitamente no schema
- **Referência:** DECISIONS-DELEGATED `:148`, `:166–167`

#### TMA (Tempo Médio de Atendimento)
- **Fórmula:** AVG(`closed_at - accepted_at`) para conversas encerradas no período (closed_at no período)
- **Denominador:** N (encerradas no período)
- **Ausência:** Sem conversa encerrada no período → "Indisponível"
- **Referência:** DECISIONS-DELEGATED `:148`

#### Encerrados
- **Fórmula:** COUNT(DISTINCT `conversations.id`) WHERE `status='encerrada'` AND `closed_at` NO PERÍODO
- **Zero ou indisponível:** 0 (zero real)
- **Referência:** REC `:361` "encerrados"

#### Pendentes (Snapshot)
- **Fórmula:** COUNT(DISTINCT `conversations.id`) WHERE `status='fila'` AGORA (snapshot, não período)
- **UI label:** Adicionar "(agora)"
- **Referência:** DECISIONS-DELEGATED `:149` "snapshot"

#### Encerrados por inatividade, Inativos, E-mails
- **Status:** Indisponível — módulo/dado ainda não disponível
- **Motivo:** Fórmula não definida (G1); módulo ausente (G9)
- **UI:** Exibir estado, nunca zero

### 4.2 Conversão (DSB-02)

#### Novos leads (novos contatos)
- **Fórmula:** COUNT(DISTINCT `contacts.id`) WHERE `first_contact_at` NO PERÍODO
- **Sem dados:** 0 (zero real) se nenhum contato novo no período
- **Permissão:** Exigir `contact.read`; sem ela, retornar 403
- **Payload:** Retornar **somente** a contagem, nunca nomes, e-mails, CPF ou dados pessoais
- **Rótulo da fonte:** Proposta (`:373`); local decision: usar `first_contact_at`, não `first_contact_active`
- **Referência:** REC `:373`; DECISIONS-DELEGATED `:151`

#### Agendamentos realizados
- **Status:** Indisponível — módulo Agenda de Serviços ainda não disponível
- **Referência:** G9 (AGD)

#### Oportunidades criadas / fechadas / perdidas
- **Fórmula (criadas):** COUNT(DISTINCT `flows.id`) WHERE `kind='opportunity'` AND `created_at` NO PERÍODO
- **Fórmula (fechadas/won):** COUNT(...) WHERE `status='won'` AND `closed_at` NO PERÍODO
- **Fórmula (perdidas/lost):** COUNT(...) WHERE `status='lost'` AND `closed_at` NO PERÍODO
- **Canceladas:** contagem própria (`status='cancelled'` com `closed_at` no período), exibida na Visão rápida e em Vendas. O funil e sua legenda seguem em DSB-07/08 (Proposta).
- **Referência:** REC `:362`, `:372`; DECISIONS-DELEGATED `:152`; F8 (Flows)

#### Receita prevista gerada e receita fechada (R$)
- **Fórmula (gerada):** SUM(`flows.value_cents`) em centavos para oportunidades criadas no período
- **Fórmula (fechada):** SUM(`value_cents`) em centavos para `status='won'` com `closed_at` no período
- **Serialização:** somas `bigint` como texto decimal de centavos; a UI formata para BRL sem converter para `Number`.
- **Valor atual:** A receita gerada usa o valor **atual** do flow, não snapshot. Se o valor muda depois, períodos passados mudam.
- **Sem `flow.value.view`:** Omitir chave inteiramente (não enviar 0 ou null)
- **Sem valor:** Contagem separada "sem valor" (valor_cents IS NULL)
- **Referência:** REC `:362`; DECISIONS-DELEGATED `:151` (valor atual)

#### Conversão de Listas e Receita por Lista
- **Status:** Indisponível — LST-11 e flow→list link ainda não disponíveis
- **Referência:** G9 (LST)

### 4.3 Evolutivas (DSB-03)

#### Atendimento por hora e Encerramentos por hora
- **Agregação:** `DATE_TRUNC('hour', ts AT TIME ZONE 'UTC')`
- **Série (entradas):** COUNT(DISTINCT opened_at no bucket de hora)
- **Série (atendidos):** COUNT(DISTINCT accepted_at no bucket de hora)
- **Série (encerramentos):** COUNT(DISTINCT closed_at no bucket de hora)
- **Zero:** 0 real se nenhum evento no bucket
- **Comparação com período anterior:** Intervalo imediatamente anterior de mesma duração, marcado como "comparação"
- **Rótulo:** "Período comparativo" é Proposta (`:375`); incluir por local decision
- **Referência:** REC `:363`; DECISIONS-DELEGATED `:150`

#### Oportunidades geradas e fechadas por dia / mês / período
- **Agregação:** `DATE_TRUNC('day'|'month', created_at|closed_at AT TIME ZONE 'UTC')`
- **Série:** COUNT(flows criadas/ganhas por bucket), implementada em §6.4.2 (fatia local DSB-03)
- **Geradas:** `kind='opportunity'` com `created_at` no bucket, intervalo semiaberto `[from, to)`
- **Fechadas (ganhas):** `status='won'` com `closed_at` no bucket, mesma regra de DSB-05. Perdidas e canceladas não entram nesta série.
- **Referência:** REC `:363`; F8 (Flows)

### 4.4 Rankings (DSB-04, DSB-06)

#### Ranking de agentes (Encerradas)
- **Fórmula:** Top 10 agentes (by `assigned_user_id`) ordered by COUNT(conversas encerradas) DESC, desempate por nome
- **Critério:** Contagem, não valor (G8 decision pending)
- **Escopo:** Apenas agentes dentro da visão do usuário; se "Todos" não liberado, ranking só do próprio usuário
- **"Ver todos" (DSB-04, Local):** popup com lista paginada por offset via `GET /api/dashboards/attendance/rankings?type=agents` (seção 6.1.1). Ordenação determinística: contagem DESC, nome ASC, ID ASC
- **Referência:** REC `:364`; DECISIONS-DELEGATED `:152`

#### Motivos de encerramento
- **Fórmula:** Motivos ativos (`close_reasons.active=true`) com COUNT(conversas) DESC, top 10
- **Sem motivo:** Incluir "(sem motivo)" se houver conversas com null
- **"Ver todos" (DSB-04, Local):** `type=reasons` (seção 6.1.1). Motivo nulo sempre ao final da ordenação
- **Referência:** REC `:364`

#### Atendimentos por fila de entrada
- **Fórmula:** Filas com `kind='entrada'` e COUNT(DISTINCT conversas `status='encerrada'` com `closed_at` no período) DESC, desempate por nome ASC. Filas `kind='restrita'` não entram no ranking, mesmo com conversas encerradas no período
- **Mesma população no top 10 e na paginação (DSB-04):** o bloco `byQueue` de 6.1 e a classificação `type=queues` de 6.1.1 usam a mesma população (`kind='entrada'`, mesmo período, mesmos filtros `queueIds`, `channelIds`, `agentId`) e a mesma ordenação. O top 10 são exatamente os 10 primeiros itens da página completa; nenhuma fila restrita aparece em nenhuma das duas
- **Top 10 + "Ver todos" (DSB-04, Local):** `type=queues` (seção 6.1.1), mesma base de contagem do bloco `byQueue`
- **Referência:** REC `:364`

#### Tags de conversão dos motivos
- **Status:** Indisponível — BL-05 aberto (tipo de tag "conversão", vínculo motivo→tag não existe)
- **Referência:** G6

#### Ranking de fechamentos por agente (Vendas)
- **Com `flow.value.view`:** Top 10 agentes by SUM(value_cents) dos flows `won`, desempate por COUNT, depois nome
- **Sem `flow.value.view`:** Top 10 agentes by COUNT(flows `won`), desempate por nome. **Nunca** ordenar por valor oculto (leak de informação).
- **Referência:** REC `:366`; DECISIONS-DELEGATED `:152`; F8 (Flows)

---

## 5. Funils e Indicadores (DSB-05 a DSB-08)

### 5.1 Funil por faixas de 10%

**Regra (Proposta na fonte, local decision aqui):**
- Cada oportunidade em flow `definition_id` usa `flow_stages[stage_id].percent`
- Faixa X%: SUM(oportunidades abertas **ou** ganhas com `percent ≥ X%`) + SUM(ganhas regardless of percent)
- 10% = todas (topo)
- 100% = só ganhas
- Perdidas e canceladas: fora do funil, legenda com COUNT

**Estados:**
- Abertas: `status='open'`
- Ganhas: `status='won'`
- Perdidas: `status='lost'` → legenda
- Canceladas: `status='cancelled'` → legenda

**Sem oportunidades:** 0 (zero real)
**Referência:** REC `:372` (Proposta); DECISIONS-DELEGATED `:152` (local decision)

### 5.2 Funil por valor (R$)

**Regra:** Mesma fórmula de faixas, mas SUM(`value_cents`) / 100
**Sem `flow.value.view`:** Omitir chave inteiramente
**Valor nulo:** COUNT separada "sem valor"
**Referência:** REC `:368`, `:372`; DECISIONS-DELEGATED `:152`, `:151`; F8

---

## 6. HTTP API Specification

### 6.1 Atendimento

**Endpoint:** `GET /api/dashboards/attendance?from=<iso>&to=<iso>&queueIds=uuid1&channelIds=uuid1&agentId=uuid`

**Parâmetros de query:**
- `from` (required): ISO 8601 UTC, início inclusivo (ex.: `2026-12-01T00:00:00Z`)
- `to` (required): ISO 8601 UTC, fim exclusivo (ex.: `2027-01-01T00:00:00Z` para dezembro inteiro)
- `queueIds` (optional): UUIDs de fila, comma-separated; padrão: todas as visíveis
- `channelIds` (optional): UUIDs de canal, comma-separated
- `agentId` (optional): UUID único de agente

**Resposta (200 OK):**
```json
{
  "period": {
    "from": "2026-12-01T00:00:00Z",
    "to": "2027-01-01T00:00:00Z"
  },
  "metrics": {
    "totalInbound": 42,
    "timeMeanExpectancy": {
      "value": 125,
      "unit": "seconds",
      "displayFormat": "2m 5s",
      "observations": 42
    },
    "timeMeanResponse": {
      "status": "unavailable",
      "reason": "Tempo médio de resposta requer proveniência de simulação marcada no schema"
    },
    "timeMeanAttendance": {
      "value": 456,
      "unit": "seconds",
      "displayFormat": "7m 36s",
      "observations": 38
    },
    "enclosed": 38,
    "pending": 4,
    "enclosedByInactivity": {
      "status": "unavailable",
      "reason": "Automação de inatividade de conversa não está modelada"
    },
    "inactive": {
      "status": "unavailable",
      "reason": "Estado 'Inativos' não está modelado no schema"
    },
    "emailMetrics": {
      "status": "unavailable",
      "reason": "Módulo de E-mail ainda não disponível"
    }
  },
  "byReason": [
    {
      "reasonId": "550e8400-e29b-41d4-a716-446655440000",
      "reasonName": "Resolvido",
      "count": 20
    }
  ],
  "byQueue": [
    {
      "queueId": "550e8400-e29b-41d4-a716-446655440001",
      "queueName": "Suporte",
      "count": 25
    }
  ],
  "limitations": {
    "untrackedMetrics": ["Encerrados por inatividade", "Inativos", "E-mails"],
    "unavailableReasons": "Veja 'metrics' acima para explicações específicas"
  }
}
```

**`byQueue`:** no máximo 10 itens, somente filas `kind='entrada'` (seção 4.4). Filas `kind='restrita'` não aparecem, mesmo com conversas encerradas no período, e `queueIds` apontando para fila restrita devolve lista vazia.

**Erros:**
- `400 Bad Request`: Período inválido (from não ISO 8601 ou to não ISO 8601 ou from >= to)
- `403 Forbidden`: Sem `dashboard.view` ou `conv.view`
- `404 Not Found`: `org_type='saude'`

### 6.1.1 Rankings paginados — "Ver todos" (DSB-04)

**Endpoint:** `GET /api/dashboards/attendance/rankings?type=agents|reasons|queues&from=<iso>&to=<iso>&limit=25&offset=0[&queueIds=uuid1,uuid2][&channelIds=uuid1][&agentId=uuid]`

**Escopo:** Complementa `GET /api/dashboards/attendance` (seção 6.1) sem alterar sua forma nem seus top-10. Os blocos `byAgent`, `byReason` e `byQueue` continuam retornando no máximo 10 itens; o popup "Ver todos" usa este endpoint para paginar a mesma classificação. Para `queues`, a página completa e o top 10 são a mesma população (filas `kind='entrada'`, seção 4.4): o top 10 é o prefixo de 10 itens desta classificação.

**Autorização e escopo (idênticos a 6.1):**
- Autenticação obrigatória; `dashboard.view` e `conv.view` obrigatórias (403 caso contrário)
- `org_type='saude'` → 404
- `conversationView='none'` → 403
- Tenant: `organization_id` explícito; visibilidade via `visibility(p, 'c', 2)`, a mesma usada por attendance
- Filtros `from`, `to`, `queueIds`, `channelIds`, `agentId` com as mesmas regras e validações de 6.1
- Métrica de contagem: `COUNT(DISTINCT c.id)` de conversas `status='encerrada'` com `closed_at` em `[from, to)`, como nos blocos top-10
- População de `queues`: somente filas `kind='entrada'`. Filas `kind='restrita'` não aparecem em nenhuma página, mesmo com conversas encerradas no período; `queueIds` apontando para fila restrita devolve lista vazia

**Parâmetros:**

| Parâmetro | Regra | Erro |
|---|---|---|
| `type` | Obrigatório; allowlist `agents`, `reasons`, `queues` | 400 `validation_error` |
| `limit` | Opcional, padrão `25`; inteiro decimal 1–100 | 400 `validation_error` |
| `offset` | Opcional, padrão `0`; inteiro decimal 0–10000 | 400 `validation_error` |
| `from`, `to`, filtros | Como em 6.1 | 400 `validation_error` |

**Ordenação determinística** (todas as consultas):
- `agents`: contagem DESC, `full_name` ASC, `user_id` ASC
- `reasons`: contagem DESC, motivo **nulo por último**, nome ASC, `close_reason_id` ASC. Conversas sem motivo aparecem como `reasonName: "(sem motivo)"` e `reasonId: null`
- `queues`: contagem DESC, nome ASC, `queue_id` ASC

**Paginação:** cada consulta lê `limit + 1` linhas, devolve no máximo `limit` e calcula `hasMore` pela linha excedente. Não há `total` (exigiria agregação separada e não é retornado). Páginas são leituras independentes: se os dados mudarem entre chamadas, uma página pode não corresponder a um snapshot coerente. Em dataset estático, não há duplicatas nem lacunas entre páginas.

**Resposta (200 OK):**
```json
{
  "period": { "from": "2026-12-01T00:00:00.000Z", "to": "2027-01-01T00:00:00.000Z" },
  "type": "agents",
  "items": [
    { "agentId": "550e8400-e29b-41d4-a716-446655440010", "agentName": "Agente Sintético 01", "count": 12 }
  ],
  "page": { "limit": 25, "offset": 0, "hasMore": true, "nextOffset": 25 }
}
```
Forma dos itens por `type`:
- `agents`: `{ agentId, agentName, count }`
- `reasons`: `{ reasonId | null, reasonName, count }`
- `queues`: `{ queueId, queueName, count }`

`nextOffset` é `null` quando `hasMore` é `false`. Nenhum campo monetário (`value`, `valueCents`, receita ou equivalente) existe na resposta, independentemente de `flow.value.view`.

**Erros:** 400 (parâmetros inválidos), 401 (sem sessão), 403 (sem `dashboard.view`/`conv.view` ou visão `none`), 404 (`saude`).

**Interface (DSB-04):** Cada classificação mostra "Ver todos" quando o bloco top-10 retornou 10 linhas (sinal de que pode haver mais). O popup é acessível (`role="dialog"`, `aria-modal`, foco inicial dentro, Esc fecha, foco retorna ao acionador), usa o período e filtros vigentes, pagina por `limit=25` com anterior/próxima, e exibe loading, vazio, erro com nova tentativa.

**Fora deste contrato:** tags de conversão dos motivos (BL-05, Indisponível) e qualquer dado de Vendas, listas, e-mail ou agenda (gates F8, LST-11, EML, AGD). Esta seção não altera a Visão de Drill-down de 7.3 para outras áreas.

**Testes mínimos:** `backend/test/dashboards.test.ts` (bloco `rankings`: autorização, saúde, tenant, filtros, validação, três tipos, limites, ordenação e paginação com 27 grupos sintéticos; população de filas: fila restrita com conversas encerradas fora do top 10 e de todas as páginas, contagem de fila de entrada preservada); `tests/e2e/dashboards-rankings-see-all.test.mjs` (popup em desktop e mobile, fixtures sintéticos).

---

### 6.2 Evolutivas (Hora / Dia / Mês)

**Endpoint:** `GET /api/dashboards/attendance/series?from=<iso>&to=<iso>&bucketSize=hour|day|month&queueIds=uuid1&channelIds=uuid1&agentId=uuid`

**Parâmetros de query:** Mesmos do /api/dashboards/attendance, plus `bucketSize` (obrigatório, hour/day/month)

**Resposta (200 OK):**
```json
{
  "period": {
    "from": "2026-12-01T00:00:00Z",
    "to": "2027-01-01T00:00:00Z"
  },
  "buckets": [
    {
      "timestamp": "2026-12-01T00:00:00Z",
      "inbound": 5,
      "attended": 4,
      "enclosed": 2
    }
  ],
  "comparison": {
    "enabled": true,
    "label": "Período anterior de mesma duração",
    "priorPeriod": {
      "from": "2026-11-01T00:00:00Z",
      "to": "2026-12-01T00:00:00Z"
    },
    "buckets": [...]
  }
}
```

### 6.3 Conversão e Visão rápida (DSB-02)

**Endpoints:**
- `GET /api/dashboards/conversion?from=<iso>&to=<iso>`: novos leads e agendamentos. Autorização: `dashboard.view` e `contact.read`.
- `GET /api/dashboards/sales?from=<iso>&to=<iso>`: oportunidades e receita (§6.4). Autorização: `dashboard.view` e `flow.view`; receita só com `flow.value.view`.

**Resposta de `/conversion` (200 OK, forma real):**
```json
{
  "period": { "from": "2026-12-01T00:00:00.000Z", "to": "2027-01-01T00:00:00.000Z" },
  "newLeads": 12,
  "appointmentsScheduled": { "status": "unavailable", "reason": "Módulo Agenda de Serviços ainda não disponível", "observations": 0 }
}
```
Esta rota não devolve campos de oportunidade, receita ou Lista. A Visão rápida (`frontend/src/Dashboards.tsx`) monta o bloco "Oportunidades" a partir de `/sales`:

| Cartão na Visão rápida | Campo de `/sales` | Condição |
|---|---|---|
| Oportunidades geradas / fechadas / perdidas / canceladas | `indicators.opportunities.generated`, `won`, `lost`, `cancelled` | `flow.view` |
| Receita de oportunidades geradas / fechadas | `indicators.revenue.generatedCents` / `closedCents` (e `…WithoutValue`) | `flow.value.view`; sem a chave, o grupo não é renderizado |
| Receita gerada por Lista Inteligente | `indicators.listRevenue` (unavailable) | `flow.value.view`; LST-11 |
| Conversão de oportunidades de Listas Inteligentes | texto fixo (LST-11), sem dado de `/sales` | `dashboard.view` |

**Regras de UI (DSB-02):**
- Sem `flow.view`: nenhuma chamada a `/sales`; o bloco mostra a explicação de acesso indisponível.
- Sem `flow.value.view`: nenhum valor, placeholder monetário ou rótulo de receita é renderizado; as contagens permanecem.
- O bloco de oportunidades tem loading e erro com "Tentar novamente" próprios; a falha não apaga Atendimento nem Conversão.
- Filtros de fila, canal e agente não se aplicam a `/sales` e não são enviados; a tela informa isso.
- Período comum da tela, em UTC (início inclusivo, fim exclusivo).
- Agendamentos, conversão e receita por Lista permanecem **Indisponível** com a dependência específica (AGD, LST-11), nunca zero.

**Teste:** `tests/e2e/dashboards-quick-dsb02.test.mjs` (navegador, fixtures sintéticos).

### 6.4 Vendas (Flows) · DSB-05/06 implementados (fatia local)

**Status:** implementado localmente, sem alterar Validado/Proposta. Funis (DSB-07/08) **não** fazem parte desta fatia; o rascunho anterior desta seção (`funnelByQuantity`, `funnelByValue`, `topAgents` dentro de `/sales`, centavos como string) foi substituído pelo contrato abaixo.

**Endpoint de indicadores:** `GET /api/dashboards/sales?from=<iso>&to=<iso>`

**Autorização:** autenticação obrigatória; `dashboard.view` e `flow.view` (403 caso contrário); `org_type='saude'` → 404; tenant por `organization_id` explícito; visibilidade de Flows pela maior visão do perfil (`flow.view_global` → global; `flow.view_group` → grupo Equipe; senão Minhas). A visibilidade replica `visibleSql` de `flows.ts` (não exportada; qualquer mudança em Flows deve ser espelhada e coberta por `backend/test/dashboards-sales.test.ts`).

**Filtros:** somente período (`from`, `to`), com as mesmas regras de validação de §6.1 (ISO UTC, `from < to`, intervalo semiaberto). Filtros de fila, canal e agente **não** se aplicam: Flows não tem esses vínculos. A UI informa isso na própria aba.

**Resposta 200, com `flow.value.view`:**
```json
{
  "period": { "from": "2026-12-01T00:00:00.000Z", "to": "2027-01-01T00:00:00.000Z" },
  "indicators": {
    "opportunities": { "generated": 10, "won": 6, "lost": 1, "cancelled": 1, "lostOrCancelled": 2 },
    "revenue": { "generatedCents": 10187701, "generatedWithoutValue": 3, "closedCents": 206157, "closedWithoutValue": 1 },
    "listConversion": { "status": "unavailable", "reason": "Indisponível: vínculo flow → Lista Inteligente (LST-11)…" },
    "listRevenue": { "status": "unavailable", "reason": "…" }
  },
  "attribution": { "wonWithoutActor": 1 }
}
```
**Sem `flow.value.view`:** as chaves `revenue` e `listRevenue` **não existem** (omitidas, não `null` nem zero). Contagens permanecem.

**Regras dos indicadores (Validado: rótulos de REC §1 DSB-05; regras abaixo são decisões locais):**
- Oportunidades = `flows.kind='opportunity'`. Processos nunca entram.
- **Geradas:** `created_at` em `[from, to)`, qualquer status.
- **Fechadas:** `status='won'` com `closed_at` em `[from, to)`.
- **Perdidas:** `status='lost'` ou `'cancelled'` com `closed_at` em `[from, to)`. `lostOrCancelled` é o total do rótulo "Oportunidades perdidas" do mockup; `lost` e `cancelled` são expostos separadamente.
- **Receita gerada / fechada:** soma de `value_cents` do mesmo conjunto. Valor nulo não entra na soma e é contado à parte (`generatedWithoutValue`, `closedWithoutValue`); nunca é tratado como zero. Zero real (`value_cents = 0`) é valor.
- **Centavos:** inteiros JSON. Soma acima de `Number.MAX_SAFE_INTEGER` falha com erro em vez de arredondar.
- `attribution.wonWithoutActor`: fechamentos ganhos sem evento histórico `closed/won`. Entram nos indicadores, ficam fora do ranking.
- **Listas Inteligentes:** conversão e receita por lista permanecem `unavailable` (LST-11 inexistente). Não há atribuição simulada nem zero. Esta parte do DSB-05 continua **em aberto**.

**Endpoint de ranking:** `GET /api/dashboards/sales/rankings?from=<iso>&to=<iso>&limit=25&offset=0`

- Mesma autorização, tenant e visibilidade de `/sales`. O ranking **não amplia** visibilidade: só agrega flows que o ator já pode ver.
- **Agente = ator do fechamento:** `flow_timeline_events` com `event_type='closed'`, `status='won'`, `actor_user_id` (evento mais recente do flow). O responsável atual **nunca** é usado. Ganhos sem esse evento ficam fora do ranking.
- Período por `closed_at` em `[from, to)`.
- **Ordenação estável:**
  - Com `flow.value.view`: `valueCents` DESC (NULLS LAST), depois `count` DESC, nome ASC, id ASC. Resposta com `orderedBy: "valueCents"`.
  - Sem `flow.value.view`: `count` DESC, nome ASC, id ASC. Resposta com `orderedBy: "count"`. Nunca ordena por valor oculto.
- **Itens:** `{ agentId, agentName, count }`, mais `valueCents` (inteiro, ou `null` quando nenhum fechamento do agente tem valor) somente com `flow.value.view`.
- **Paginação:** `limit` 1–100 (padrão 25), `offset` 0–10000, `limit+1` para `hasMore`, sem total. Top 10 da tela = `limit=10&offset=0`; "Ver todos" pagina por 25 sobre a mesma ordenação, então o top 10 é prefixo da lista completa.

**Interface (aba Vendas):** 7 indicadores com estados loading/erro (`role="alert"` + nova tentativa)/vazio; campos sem permissão aparecem como "Indisponível" com o motivo do gate; ranking "Top 10 + Ver todos" com o mesmo popup acessível de DSB-04 (`role="dialog"`, `aria-modal`, Esc, foco preso e devolvido ao acionador).

**Testes:** `backend/test/dashboards-sales.test.ts` (21 casos: 401/403/404, sem `flow.value.view`, visões Minhas/Grupo/Global, tenant, período e fronteiras, ator histórico, centavos, zero, ordenação, paginação, processos); `tests/e2e/dashboards-sales-dsb05-06.test.mjs` (9 casos de navegador, fixtures sintéticos, mobile 390px).

**Fora desta fatia:** funis por quantidade e valor (DSB-07/08), conversão e receita de Listas Inteligentes (DSB-05, LST-11). A Visão rápida (DSB-02) exibe as contagens e, com `flow.value.view`, as receitas deste endpoint (§6.3); o texto de gate antigo de DSB-02 foi removido.

### 6.4.2 Série de oportunidades por bucket UTC (DSB-03, fatia local)

**Endpoint:** `GET /api/dashboards/sales/series?from=<iso>&to=<iso>&bucketSize=hour|day|month`

- **Autorização:** autenticação obrigatória; `dashboard.view` e `flow.view` (403 caso contrário); `org_type='saude'` → 404; tenant por `organization_id`; visibilidade de Flows igual a `/api/dashboards/sales` (mine, group ou global, conforme a maior visão do perfil). Sem `flow.view`, a UI não faz chamada.
- **Valores monetários:** nunca lidos nem devolvidos por este endpoint. A resposta contém só contagens.
- **Filtros:** somente período e `bucketSize`. `queueIds`, `channelIds` e `agentId` (mesmo vazios) são recusados com 400, para não alterar a população de Flows.
- **Validação:** `from` e `to` em ISO 8601 UTC com sufixo `Z` (mesma regra de §6.1); `from < to`; `bucketSize` ausente assume `hour`, como a série de Atendimento; `bucketSize` fora de hour/day/month → 400.
- **Limite:** intervalo que gere mais de 2000 buckets (no período ou na comparação) → 400, com aviso para reduzir o período ou usar dia/mês.
- **Buckets:** UTC de parede (sem dependência do fuso da sessão do banco); início inclusivo, fim exclusivo. Buckets sem evento são zero real.
- **Comparação:** intervalo imediatamente anterior de mesma duração e mesma regra de agregação.

**Resposta (200 OK):**
```json
{
  "period": { "from": "2026-12-01T00:00:00.000Z", "to": "2027-01-01T00:00:00.000Z" },
  "buckets": [ { "timestamp": "2026-12-01T00:00:00Z", "generated": 3, "won": 1 } ],
  "comparison": {
    "enabled": true,
    "label": "Período anterior de mesma duração",
    "priorPeriod": { "from": "2026-10-31T00:00:00.000Z", "to": "2026-12-01T00:00:00.000Z" },
    "buckets": [ { "timestamp": "2026-10-01T00:00:00Z", "generated": 0, "won": 0 } ]
  }
}
```

**Interface (Visão rápida, Evolutivas):** bloco "Oportunidades por bucket" abaixo das séries de Atendimento, com "Oportunidades geradas" e "Fechadas (ganhas)". Loading, erro e "Tentar novamente" próprios; falha ou nova tentativa não afetam Atendimento, e vice-versa. Sem `flow.view`: aviso de acesso, nenhuma chamada e nenhuma contagem. Filtros de fila, canal e agente não são enviados e a tela informa isso. Um 400 de intervalo grande mostra aviso específico, sem zero falso.

**Testes:** `backend/test/dashboards-opportunity-series.test.ts` (21 casos: 401/403/404, filtros recusados, ISO e limites, visibilidade mine/group/global, tenant, UTC, statuses, fronteiras, zero real, comparação, consistência com /sales, ausência de campos monetários); `tests/e2e/dashboards-opportunity-series-dsb03.test.mjs` (10 casos de navegador, fixtures sintéticos, desktop e mobile 390px).

**Verificação de fuso da série de Atendimento:** a execução atual de `attendanceBucketsCte` mantém os buckets em UTC de parede, independente do fuso da sessão PostgreSQL. O teste focal `backend/test/dashboards.test.ts` passou 78/78 com sessões em `UTC` e 78/78 com `America/Sao_Paulo`, incluindo fronteiras e comparação mensal (`artifacts/qa/dsb-attendance-timezone-verification-20261210/REPORT.md`). Isso confirma o comportamento da árvore local verificada; não define fuso organizacional nem certifica Dashboards por inteiro ou produção.

### 6.5 Origem (DSB-09)

**Endpoint:** `GET /api/dashboards/conversations/origin`

**Resposta (Futuro; hoje Indisponível):**
```json
{
  "status": "unavailable",
  "reason": "DSB-09: origem da conversa não está gravada no schema",
  "gate": "G5"
}
```

---

## 7. Authorization and Visibility Rules

### 7.1 Filter Application (PRM-R5)

Cada agregado aplica:
1. **Tenant:** `organization_id` explícito no WHERE
2. **Visão:** `visibility()` function do módulo de Atendimento; `visibleSql()` do módulo de Flows
3. **Permissão:** `dashboard.view` obrigatória
4. **Dados sensíveis:** `contact.sensitive.read` não é exigido; nenhum CPF, convênio ou dados clínicos são retornados

**Regra D1:** Sem `dashboard.view` → 403, não carregar dados
**Regra D2:** Agregado respeita visão completa do usuário (canal, fila, agente, visão Meus/Meu grupo/Todos)
**Regra D3:** Sem `flow.value.view` → chaves monetárias omitidas inteiramente (não "null", não "0")
**Regra D4:** Contagens não revelam soma monetária
**Regra D5:** Nenhum dado pessoal: só nomes de usuários (equipe dentro da visão), rótulos

### 7.2 Valor monetário sem permissão

**Cenário:** Usuário tem `dashboard.view` mas **não** `flow.value.view`

| Bloco | Comportamento |
|---|---|
| DSB-02 (receita, Visão rápida) | Chave `revenue` de `/api/dashboards/sales` **não existe** no JSON (omitida, nem null nem zero); o grupo de receita não é renderizado |
| DSB-05/06 (Vendas indicadores e ranking) | Idem; ranking sem valor retorna "Indisponível" ou lista vazia |
| DSB-08 (funil por valor) | Chave `funnelByValue` **não existe** ou retorna null |

**Implementação:** Consultas no backend adicionam coluna `value_cents` condicionalmente; serializador remove chave se null.

### 7.3 Drill-down ("Ver todos")

**Status:** Out of scope neste contrato. A mecânica de paginação e os popups não têm definição rastreável ainda.

**Futuro:** Quando implementada, drill-down deve:
- Reutilizar os mesmos filtros da tabela principal
- Aplicar `visibility()` integral (nenhuma linha fora do escopo)
- Usar keyset pagination ou cursor, nunca offset
- Respeitar a mesma autorização de valores (não mostrar R$ sem `flow.value.view`)
- Nunca revelar ordem por valor oculto

---

## 8. Test Coverage (Minimum)

### 8.1 Funcional

| Teste | Escopo | Arquivo |
|---|---|---|
| Sem `dashboard.view` → 403 | Permissão | `backend/test/dashboards.test.ts` |
| `org_type='saude'` → 404 | Organização | Idem |
| Período inválido → 400 | Entrada: validar ISO 8601, from < to | Idem |
| Contagem de entradas = SELECT COUNT DISTINCT | Fórmula TME, etc. | Idem |
| TME sem aceite no período → Indisponível, não zero | Semântica zero vs. ausência | Idem |
| Conversa em `conversation_hidden` sai do total | Visibilidade | Idem |
| Chat interno (`internal_chat_*`) não entra em conversas | Separação de domínios | Idem |
| Sem `flow.value.view`, chave `revenue` omitida (não null/0) | Permissão valor | Idem |
| Valor NULL separado de zero em soma | Semântica dinheiro | Idem |
| Novo lead com 2ª interação ainda conta | Semântica CTT-15 | Idem |
| Funil: ganhas entram por status mesmo com percent < 100 | Semântica funil | Idem |

### 8.2 Visibilidade (reutiliza testes de Atendimento e Flows)

- Usuário sem canal → não vê conversas desse canal (PRM-R1)
- Usuário sem fila → não vê conversas dessa fila (PRM-R2)
- Usuário com `conv.view` = none → 403
- Usuário com `flow.view_global` → vê todos os flows; sem `flow.view_global` → só seus ou do seu grupo

### 8.3 Tenant

- Conversa de outra organização nunca entra em agregado
- Flow de outra organização nunca entra em agregado

### 8.4 E2E (UI)

| Teste | Verificação | Arquivo |
|---|---|---|
| Página Dashboards carrega sem erro | Rota, permissão | `tests/e2e/dashboards.test.mjs` |
| Filtro de período (picker, validação) | Entrada | Idem |
| "Ver todos" abre popup, lista paginada | UI | Idem |
| Indicador "Indisponível" exibe texto, não zero | UI | Idem |
| Sem `flow.value.view`, receita não exibida | Permissão | Idem |
| Zoom em 390×844; overflow → scroll | Responsive | Idem |
| Comparação com período anterior marcada | UI | Idem |
| Visão rápida · oportunidades (DSB-02): valores só com `flow.value.view`; sem `flow.view` nenhuma chamada; período; filtros de Atendimento não entram; erro e nova tentativa isolados; 390px | UI (Chrome, fixtures sintéticos) | `tests/e2e/dashboards-quick-dsb02.test.mjs` |

### 8.5 Não foi testado (porque requer módulos ausentes ou indisponível)

- DSB-05 conversão de Listas (LST-11 não existe)
- DSB-09 origem da conversa (coluna não existe)
- E-mails (módulo EML não existe)
- Agenda (módulo AGD não existe)
- Tags de conversão (BL-05 aberto)
- **TMR (indisponível até proveniência de simulação estar marcada no schema)**

---

## 9. Dependencies and Gates

**Distinção:**
- **G0, G2, G8:** Decisões de implementação local DETERMINADAS no aditivo (não humanas, não pendentes). G0/G2 requerem execução técnica; G8 (rankings por contagem) já aplicado.
- **G1:** Fórmulas TME/TMA DETERMINADAS localmente (aditivo `:148`); pendentes apenas: definição normativa de "pendentes"/"inativos"/"inatividade" na fonte (não G1 de fórmula).
- **G4:** Regras Proposta (faixa, novos leads, receita) COM DECISÃO LOCAL no aditivo `:152`, `:151`; Proposta status preservado na fonte. Não é pending.
- **G5, G6:** Decisões de PRODUTO sem decisão local (origem, BL-05); requerem decisão da direção.
- **G9:** Dependências de módulos e aceite de outros módulos (não decisão de fórmula).

| Gate | Tipo | Status / Decisão | Bloqueia |
|---|---|---|---|
| **G0** | Implementação | ⏳ REQUER EXECUÇÃO: Criar migration para chave `dashboard.view`, conceder Master (aditivo `:146`) | Qualquer rota de DSB |
| **G1** | Produto | ⏳ PENDENTE: Definição normativa de "pendentes"/"inativos"/"inatividade" na fonte (fórmulas TME/TMA decididas locally) | DSB-01 (inatividade/inativos) |
| **G2** | Implementação | ✓ DECIDIDO: UTC confirmado (aditivo `:150`). Implementação técnica local existe na árvore: séries de Atendimento (§4.3, `attendanceBucketsCte` em UTC de parede) e de oportunidades (§6.4.2). Evidência de 2026-12-11 (snapshot atual, migrações 0001–0058): focal de oportunidades 21/21, E2E 10/10, Atendimento 78/78 com `UTC` e 78/78 com `America/Sao_Paulo`, Vendas 21/21 (`artifacts/qa/dsb03-current-reconciliation-20261211/REPORT.md`). Fuso organizacional segue gate; o limite de 2000 buckets é detalhe local, não requisito. | DSB-03 agregações (parcial; não completo) |
| **G4** | Implementação | ✓ DECIDIDO: Regras Proposta locais (faixa, novos leads, receita per aditivo `:152`, `:151`); Proposta status preservado | DSB-02, 07, 08 |
| **G5** | Produto | ⏳ PENDENTE: Regras de origem + P2 (CONV-02/08) | DSB-09 |
| **G6** | Produto | ⏳ PENDENTE: BL-05 (tipo tag conversão, vínculo motivo→tag) | DSB-04 |
| **G8** | Implementação | ✓ DECIDIDO: Ranking por contagem (DSB-04, 06 sem flow.value.view, aditivo `:152`) | Implementação (testes, API) |
| **G9** | Módulo | ⏳ BLOQUEADOR: Flows (F8), AGD, EML, LST-11 aceitos | Vários DSB (partes) |

### 9.1 Ordem de implementação sem sobreposição

1. **Gate G0 (criar migration, conceder Master):** requer execução. G2 não está nesta lista: a implementação técnica local existe (ver linha G2 em §8). G8 (ranking por contagem) segue com estado separado: decisão registrada, sem evidência própria de aceite reconciliada nesta frente; motivo: a verificação de G8 não foi feita aqui, então não é classificado como concluído.
2. **F-D1 (Atendimento):** DSB-01/04 (TME, TMA, entradas, encerrados, pendentes snapshot); sem tags de conversão; inatividade/inativos indisponíveis (G1 pendente)
3. **F-D2 (Evolutivas):** DSB-03 parcial. Já implementado localmente: séries de Atendimento por hora/dia/mês em UTC (§4.3) e série de oportunidades geradas/ganhas por bucket UTC (§6.4.2), com evidência de 2026-12-11. Ainda faltam: fuso organizacional (gate) e aceite de produto da fatia local, sem promoção de Proposta. Não há série de AGD (indisponível, PENDENTE) nem de Listas (LST-11). O limite de 2000 buckets é detalhe local, não requisito. Não declara o Dashboard completo.
4. **Paralelo:** F8 (Flows) aceito + extração `visibleSql` para DSB-05/06
5. **F-D5 (Vendas):** DSB-02/05–08 (após F8; usar fórmulas locais decididas em aditivo). Entregue até aqui: contagens e receitas de oportunidades na Visão rápida (DSB-02 parcial) e indicadores de Vendas (DSB-05 parcial); pendentes: AGD, LST-11, DSB-07/08.
6. **F-D6 (Origem):** DSB-09 (após G5: decisão + migration `conversations.origin`)
7. **F-D7 (Dependências módulos):** DSB-01 e-mails (EML), DSB-02 agendamentos (AGD), DSB-05 listas (LST-11, vínculo)

---

## 10. Version Control and Preservation

| Item | Preservado | Referência |
|---|---|---|
| `docs/references/DoctorSale_v2.6.1.html` (mockup) | SHA-256 `beaf9f87...` imutável | AGENTS.md proibição |
| Rótulos de requisito (Validado, Proposta, etc.) | **Não alterados** na fonte | REC, PROP |
| Status de fonte (Em construção, implementação) | Não reclassificado | PRODUCTION-READINESS-GAP-MAP.md |
| Contrato | Nova fatia; não impacta APIs ativas | LOCAL-FLOWS.md, LOCAL-DSP-LST.md referência |

---

## 11. Limitations and Out of Scope

| Item | Motivo |
|---|---|
| Envio externo de campanhas | Simulação local somente (DECISIONS-DELEGATED `:44–48`) |
| Cobertura de Agenda/E-mail/Listas no dashboard | Módulos/dados ausentes (G9) |
| Integrações com sistemas reais | Fora de escopo autorizado (BL-08 a BL-10) |
| Dados reais de pacientes | Proibido por AGENTS.md |
| Deploy ou publicação | Proibido por AGENTS.md |
| 2FA, senha, identidade, credenciais | Produção/gates operacionais não resolvidos (AGENTS.md) |

---

## 12. Checklist for Implementation

**Before starting each slice:**
- [ ] Gate resolvido (G0–G9 conforme aplicável)
- [ ] Contrato de módulo upstream aceito (F8 para Vendas, etc.)
- [ ] Migração necessária commitada (se houver)
- [ ] Testes preliminares em fixtures sintéticas
- [ ] Revisão visual em 1440×900 e 390×844

**Before acceptance:**
- [ ] Todos os testes de API em `backend/test/dashboards.test.ts` passam
- [ ] E2E com fixtures em `tests/e2e/dashboards.test.mjs` passa
- [ ] Ausência de vazamento de dados (tenant, visão, permissão)
- [ ] Indicadores "Indisponível" exibem estado, não zero
- [ ] QA registrada em `docs/qa/DASHBOARDS-QA.md`
- [ ] Nenhuma alteração fora de `LOCAL-DASHBOARDS.md` (ficheiros ativos: `app.ts` linha de registro; `permissions.ts` chave; `shell.tsx` menu)

---

## References

- **Source product:** `docs/product/recursos-e-configuracoes.md` sections 1.4 (DSB), 2 (detailing rules)
- **Product proposals:** `docs/product/proposta-configuracoes-e-permissoes.md` §3 (permissioning)
- **Architecture decisions:** `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` lines 143–169
- **Readiness audits:** `artifacts/coordination/production-loop-20261209/reviews/`
- **Schema:** `backend/migrations/0001_schema.sql`, `0040_flows_core.sql`
- **Existing contracts:** `docs/contracts/LOCAL-FLOWS.md`, `LOCAL-DSP-LST.md`
- **QA references:** `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` (gap review), `VERIFY-LOCAL-QA.md` (procedure)

---

**Contract prepared by:** Coordenador (delegação de direção, 2026-12-09)  
**Contract status:** Runtime local documentado; ver aditivo de autorização abaixo. Não representa aceite do módulo nem autorização de produção.
**Last updated:** 2026-12-12

### Aditivo · autorização por página · 2026-12-12

Este aditivo atualiza a matriz §1.1 e as referências antigas a G0 como “a implementar”. REC §11.4 aprova acesso por página. Migration `0064_dashboard_page_permissions.sql` e runtime local aplicam:

| Página/rota | Permissão de página exigida além de `dashboard.view` | Gating de dados mantido |
|---|---|---|
| Visão rápida | `dashboard.quick.view` | `conv.view`, `contact.read`, `flow.view`, `flow.value.view`, conforme bloco |
| Atendimento | `dashboard.attendance.view`; endpoints compartilhados com Visão rápida aceitam qualquer uma das duas chaves | `conv.view`, visão de conversas e escopo de fila/canal |
| Vendas | `dashboard.sales.view` para ranking e funil; `/sales` também aceita `dashboard.quick.view` porque entrega o resumo mostrado na Visão rápida | `flow.view`, visão de Flows e `flow.value.view` |

O menu só aparece quando o perfil tem `dashboard.view` e pelo menos uma chave de página. Os grants existentes de `dashboard.view` foram copiados às três páginas atuais na migração; novos Masters também recebem os grants. Não foram criadas permissões para páginas futuras. Exportação e controle de dados financeiros separados continuam fora do escopo implementado; o módulo permanece parcial.
