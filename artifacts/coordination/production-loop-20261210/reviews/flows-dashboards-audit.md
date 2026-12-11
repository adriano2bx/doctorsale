# Auditoria local · Flows, Tarefas e Dashboards Business · 2026-12-10

**Tipo:** revisão read-only. Nenhum código, teste, contrato, documento normativo, mockup ou banco foi alterado. Nenhum teste foi executado, nenhum runtime foi iniciado, nenhuma dependência foi instalada. Os aceites citados vêm dos pacotes de evidência já existentes em `artifacts/qa/`, lidos e conferidos por hash ou por conteúdo, não reexecutados.

**Escopo lido:** `docs/product/recursos-e-configuracoes.md` (REC), `docs/product/proposta-configuracoes-e-permissoes.md`, `docs/contracts/LOCAL-FLOWS.md`, `docs/contracts/LOCAL-DASHBOARDS.md`, `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (aditivos de Flows e Dashboards), `backend/src/flows.ts`, `backend/src/dashboards.ts`, `backend/test/{flows,dashboards,dashboards-sales,dashboards-opportunity-series,flow-conversation-start,flow-automation-grants}.test.ts`, `frontend/src/Flows.tsx`, `frontend/src/Dashboards.tsx`, `tests/e2e/` e `tests/frontend/` relacionados, `artifacts/qa/` (pacotes listados na seção 3), `TRACKING.md` e `PROJECT_STATE.md` (somente datas e estados).

**Convenções desta auditoria**
- **Validado** = status do REC, mantido como está. Não foi alterado nem "corrigido" por este relatório.
- **Implementado** = código lido confirma o comportamento.
- **Parcial** / **Ausente** / **Gated** = conforme código lido e contrato local. "Gated" significa dependência de decisão ou módulo externo ao escopo.
- **Não demonstrado** = nenhum teste ou evidência citado cobre o caso. Não significa que o código falha.
- Tipo de prova: **API real** (HTTP com PostgreSQL descartável), **browser real** (Chrome/browser do Orca com dados sintéticos), **fixture** (API simulada em memória).

---

## 1. Resumo executivo

1. **As cinco tarefas aceitas estão consistentes com o código atual**, com ressalvas. Hashes de `backend/src/flows.ts` (`7cc086…423d32`), `backend/test/flows.test.ts` (`0ed874…f7c4cac`) e `backend/src/dashboards.ts` (`b02cf2…66cc`) batem com os registros de evidência. `backend/test/dashboards.test.ts` (`fbf8d7…d9fc`) bate com o estado documentado após o reparo. Detalhes na seção 2.
2. **Há três status Validado no REC sem cobertura de código correspondente:** FLW-09 e FLW-10 (atividades por canal, aprovação, template, IA, anexos), FLW-12 (iniciar conversa, hoje bloqueado com 403 em todos os perfis) e FLW-18 (só a origem "oportunidade ganha → processo"). Os três dependem de decisões ou módulos gated, não de falha local.
3. **Em Dashboards Business, DSB-07 e DSB-08 (funis) estão ausentes.** Não há rota no backend nem bloco na UI. Não dependem de AGD, LST nem de nova migração: a decisão local delegada (aditivo DSB de 2026-12-09, linha "Rankings e funil", em `DECISIONS-DELEGATED-2026-12-08.md`) já define a fórmula de implementação, e o schema 0040 (`flow_stages.percent`, `role`) existe. **Esta é a próxima correção local implementável recomendada** (seção 6).
4. **Lacunas locais menores em Flows, sem decisão explícita nos documentos:** filtro de período em FLW-02/FLW-05, ação "Ligar / Iniciar conversa / Enviar e-mail" no card (FLW-03/FLW-07, detalhado em `recursos` §FLW-07), "próxima tarefa" no card (FLW-07), contato opcional em tarefa (FLW-16, contrário ao que `recursos` pede e a `LOCAL-FLOWS.md` §9).
5. **Divergências documentais** que o coordenador precisa reconciliar (não corrigidas aqui): `recursos` §7.1 marca "Flows FLW-01 a FLW-19" e "Dashboards Business DSB-01 a DSB-09" como **Fechado**, enquanto o contrato local e o código dizem o contrário. O texto de FLW-08 no REC ainda fala de responsável e prazo por item, substituído pela decisão D-02.

---

## 2. Verificação das tarefas aceitas (não repetidas)

| Tarefa | Evidência lida | Estado posterior verificado | Limites que permanecem |
|---|---|---|---|
| **FLW-01** (abas Oportunidades / Processos / Minhas tarefas, estado de navegação) | `artifacts/qa/flows-ui-flw01-fix-20261209/REPORT.md`; `tests/frontend/flows-tabs.test.mjs` | `Flows.tsx` tem `MAIN_TABS`, `selectTab`, `tabKind`; `App.tsx` usa chaves distintas (`flows` e `tasks`). Relatório: 35/35 browser em stack isolado com dados sintéticos e API de isolamento 6/6. | Mobile: a barra de ícones da sidebar tem rolagem horizontal própria (observação C de `flows-ui-browser-next-20261210/REPORT.md`), não corrigida. |
| **C-14 rodada 2** (escopo Equipe, visão `group`) | `artifacts/qa/flows-c14-scope-20261210/round-2/REPORT.md` e `logs/` | Hashes antes/depois idênticos para `flows.test.ts` e `flows.ts`; `timestamp.txt` 10:50 (-03), posterior a `flows.test.ts` (mtime 10:43). Focal HTTP 27/27 com PostgreSQL descartável (**API real**). | Arquivos de Flows estão **não rastreados** no git (`?? backend/`). A evidência prova estabilidade da rodada, não a origem histórica das mudanças. Relatório admite a lacuna de baseline pré-rodada 1. |
| **Regressão backend global** | `artifacts/qa/backend-global-regression-20261210/REPORT.md` e `logs/backend-test.tap` (08:56, HEAD `df75e95`) | 663 testes, 663 pass, 0 fail, 0 skip, 90 suítes; migrações 0001–0052 aplicadas em banco descartável. | (a) A execução (08:56) é **anterior** à última modificação de `backend/test/flows.test.ts` (10:43). O MANIFEST do pacote não registra hashes de `flows.ts`, `flows.test.ts`, `dashboards.ts` ou `dashboards.test.ts`, então não é possível afirmar que a suíte global cobriu o conteúdo atual desses arquivos. (b) A causa da falha "647 pass, 1 falha" citada na ordem não foi determinada; o relatório diz isso. |
| **Reparo runtime DSB** (500 em `attendance/series`) | `artifacts/qa/dashboards-runtime-repair-20261210/REPORT.md`, `changed-code-sha256.txt`, `hypothesis-offset3-*.log` | `dashboards.ts` **não foi alterado** pelo reparo (hash igual ao da cópia prévia). Única mudança: +7 casos de visibilidade em `dashboards.test.ts` (sem remover linhas). Focal 47/47. A suíte à época falhava por `flows-continuation6.test.ts`; esse scaffold foi removido depois (`backend-suite-unblock-20261210`). | O defeito original (500) **não foi reproduzido no código atual**. Foi reproduzido só por mutante de offset (`vis(p,'c',3)`) em cópia. O relato histórico de "15 respostas 500" não está preservado. |
| **DSP-03 fechamento** | `artifacts/qa/dsp03-closeout-20261210/REPORT.md` | Suíte completa exit 0; nenhuma mudança em `dsp-lst.ts` ou `Dispatches.tsx`; duas asserções novas em `dsp-lst.test.ts`. | Fora do escopo desta auditoria (módulo DSP/LST). Registrado só para reconciliação. |

**Observação transversal:** toda a árvore `backend/` e `frontend/` aparece como não rastreada no git (`git status`: `?? backend/`, `?? frontend/`). Por isso os hashes de evidência são a única ligação entre pacote e código. Recomenda-se que o coordenador mantenha essa comparação em qualquer aceite futuro.

---

## 3. Matriz · requisitos FLW com status Validado (REC linhas 190–208)

Legenda de prova: **AR** = API real; **BR** = browser real; **FX** = fixture; **—** = não encontrado.

| Req. | Texto resumido (REC) | Código lido | Evidência existente | Situação | Lacuna ou nota |
|---|---|---|---|---|---|
| FLW-01 | Tela Flows: abas e Novo flow | `Flows.tsx` `MAIN_TABS`; botão "Novo flow" (`canCreate`) | FLW-01 fix: BR 35/35 (stack isolado, sintético); `flows-tabs` 9/9; `flows-ui-browser-next` S1, S7: BR com FX | Implementado (recorte aceito) | Permissão 403 real não exercitada no browser (NOT RUN no relatório). |
| FLW-02 | Kanban oportunidades: indicadores, escopo Minhas/Global, **período** | `GET /api/flows/summary`, `GET /api/flows` com `scope`; selector de escopo; **sem parâmetro de período** em `flows.ts` (rotas 938–1016) nem controle de período em `Flows.tsx` | C-14 r2: AR 27/27; `flows-ui-browser-next` S5, S6: BR com FX | **Parcial** | Período ausente no código **e** em `LOCAL-FLOWS.md` §5 (filtros listados não incluem período). Lacuna real em relação ao REC. |
| FLW-03 | Card da oportunidade no kanban | Card em `Flows.tsx`; sem botão de ações (busca por "Ligar", "Enviar e-mail", "Ações" retornou zero no frontend, exceto o estado bloqueado de "Iniciar conversa") | `flows-ui-browser-next` S1, S2: BR com FX | **Parcial** | O REC só diz "card"; o detalhe do botão de ações está em `recursos` (FLW-07, MK-41, MK-113) e não no REC. Confirmar qual texto é normativo. |
| FLW-04 | Mover etapa (arrastar ou seletor) | Seletor "Mover para etapa" (`Flows.tsx` ~918); `POST /api/flows/:id/move` com trava de checklist | AR: `flows.test.ts` (trava, terminalidade, checklist sem bypass); C-14 r2 27/27 | Implementado (seletor) | Movimentação pela UI não aparece em nenhum cenário browser citado. Não demonstrado em browser. |
| FLW-05 | Kanban processos: indicadores e **período** | Mesmo `summary`/`list` com `definitionId`; sem período | AR: `flows.test.ts`; sem BR específico | **Parcial** | Mesma lacuna de período de FLW-02. |
| FLW-06 | Avançar etapa e encerrar processo (encerrado, com pendência, cancelado) | `move` com `closeWithPending`, motivos de cancelamento, checkbox "Finalizar com pendência" (`Flows.tsx` ~906) | AR: `flows.test.ts`; sem BR | Implementado | "Voltar uma etapa" não é restringido (`LOCAL-FLOWS.md` §15); o REC não exige restrição explícita. |
| FLW-07 | Card completo: cabeçalho, valor, status, responsável, etapa, **próxima tarefa**, observações | Cabeçalho com tipo, funil/processo, etapa e `%`; observações (`Flows.tsx` ~696); **"próxima tarefa" não encontrado**; "Evolução:" não encontrado (o `%` aparece como "(x%)") | `flows-ui-browser-next` S2, S3: BR com FX | **Parcial** | Botão de ações (ver FLW-03) e próxima tarefa ausentes. Convênio e requisição são de Saúde/CONV-44 e não entram aqui. |
| FLW-08 | Checklist por etapa: itens padrão, responsável ou grupo, prazo, atraso | Concluir/reabrir (AR e BR); trava por etapa; **sem responsável nem prazo por item (D-02)**; sem atribuição automática nem alerta por etapa (`LOCAL-FLOWS.md` §15) | AR: `flows.test.ts`; BR: S3 (5/5, FX) | **Parcial** | Texto do REC ainda menciona "responsável ou grupo, prazo" (superado por D-02; `recursos` linhas 943–944). Atribuição automática, notificação e alerta de atraso por etapa: não implementados. |
| FLW-09 | Incluir ou programar atividade: tipos, canal, alerta, aprovação, template, texto por IA, anexos | Tarefas internas com 11 tipos de atividade (`POST /api/flow-tasks`). `Flows.tsx` ~1321: "Atividades por canal, envio externo, reunião e tarefas personalizadas não estão disponíveis nesta fatia." | AR: tarefas em `flows.test.ts` | **Gated** | Canal, aprovação, template, texto por IA, anexos e alertas: gated por BL-08/BL-10, C-08 e BL-07 (`LOCAL-FLOWS.md` §15). **Status Validado não corresponde ao código.** |
| FLW-10 | Visualizar, concluir ou aprovar atividade | Concluir tarefa (`POST /api/flow-tasks/:id/complete`); visualização na lista; **aprovação não existe** | AR: `flows.test.ts` (tarefas) | **Parcial / Gated** | Aprovação e execução por canal dependem de decisão de aprovação e de canal. Status Validado não corresponde ao código. |
| FLW-11 | Linha do tempo e origem (manual, IA, automação) | `GET /api/flows/:id/timeline`; origens `manual` e `automation` (FLW-18); origem IA **não existe** (`LOCAL-FLOWS.md` §8) | AR: `flows.test.ts` (timeline, sem valor/observação no evento) | **Parcial** | Origem IA gated por Copilot/IA (CPB/CONV-34). |
| FLW-12 | Iniciar conversa a partir do flow | `GET`/`POST /api/flows/:id/conversation-start` respondem **403 `conversation_start_blocked` para todos os perfis**; card mostra estado bloqueado e não monta o diálogo | AR: `flow-conversation-start.test.ts`; BR+AR: `tests/e2e/flw12-start-conversation-ui.test.mjs` (Chrome headless, API real, PostgreSQL descartável); evidência `artifacts/qa/flw12-start-conversation-20261210/round-2` e `round-3` | **Gated (decisão de matriz de acesso pendente)** | Canal, template aprovado, janela de 24 h e consentimento não implementados. **Validado no REC, mas o recurso está bloqueado por decisão.** |
| FLW-13 | Editar flow | `PATCH /api/flows/:id` com `expectedVersion`; UI "Editar dados" (`Flows.tsx` ~775) | AR: `flows.test.ts`; BR+FX: S4 (409 e recarregar, 7/7) | Implementado | Rascunho é descartado após "Recarregar card" (observação A da `flows-ui-browser-next`): decisão de produto em aberto. |
| FLW-14 | Novo flow pelo módulo (oportunidade ou processo) | `POST /api/flows`; modal "Novo flow" (`Flows.tsx` ~1148) com tipo da aba | AR: `flows.test.ts`; criação pela UI **não aparece** em cenários browser | Implementado (API); UI **não demonstrada** | Pedir evidência de browser para criação, ou aceitar como lacuna de QA. |
| FLW-15 | Minhas tarefas: "Atribuídas", colunas Atrasadas · Hoje · Esta semana · Próxima semana · Mês · Todos; card da tarefa; retorno à lista | Filtro "Atribuídas a mim" / "Criadas por mim"; buckets `overdue, today, week, next_week, month, later, all` (`backend/src/flows.ts` 52, 534–574); rótulos na UI: "Atrasada", "Hoje", "Esta semana", "Próxima semana", "Este mês", "Mais tarde", "Em aberto" (`Flows.tsx` ~1256) | AR: `flows.test.ts` (janelas); FLW-01: `flows-tabs` | Parcial | O rótulo do bucket `all` é "Em aberto", não "Todos". "Mês" aparece como "Este mês". Card da tarefa e retorno à lista: não verificados por evidência. |
| FLW-16 | Nova tarefa (inclusive pessoal): atividade, data e hora, **contato (opcional)**, empresa, detalhes, usuário | `POST /api/flow-tasks` (título, tipo, `dueAt`, `details`, `flowId?`, `assigneeUserId?`); **sem contato e sem empresa** (`LOCAL-FLOWS.md` §9: "Sem contato próprio") | AR: `flows.test.ts`; formulário em `Flows.tsx` ~1297 | **Parcial** | Divergência com `recursos` (FLW-16, linha 987). Decisão de privacidade (contato em tarefa) não consta nos documentos lidos. |
| FLW-17 | Finalizar tarefa com observação e reabrir | `complete` com `note?`, `reopen`; botões "Concluir" e "Reabrir" | AR: `flows.test.ts` | Implementado (API e UI por busca textual) | Sem evidência browser específica. |
| FLW-18 | Automações entre flows (ex.: oportunidade ganha → processo de onboarding) | Regra oportunidade ganha → processo (`/api/flow-automations`, prévia, ativação com `reviewToken`, execução na mesma transação do fechamento); UI "Automações" | AR: `flows.test.ts` (matriz FLW-18); `flow-automation-grants.test.ts`; E2E API + Chrome real `tests/e2e/flows-opportunity-won-automation.test.mjs` (aceite focal em 2026-12-09 21:29) | **Parcial** | Origens motivo de encerramento (CONV-32), requisição (CONV-33), Copilot/IA (CONV-34): ausentes e gated. **Validado no REC acima do que o código entrega.** |
| FLW-19 | Configurar funis, etapas, modelos, checklists, grupos de usuários | `/api/flows/config`, `flow-definitions`, `stages`, `checklist-items`, `flow-close-reasons`; UI "Configuração" | AR: `flows.test.ts` (configuração, invariantes); BR: S3/S4 indiretos | Parcial | "Responsável padrão do modelo" não existe (`LOCAL-FLOWS.md` §15). "Grupos de usuários": não há rota de criação de grupo no contrato de Flows; depende de Usuários e Acesso. A atribuição de etapa é gravada mas não alimenta visibilidade nem notificação (D-02). |

**Contagem:** dos 19 requisitos FLW Validados, 6 estão implementados em API e/ou UI (FLW-01, FLW-04, FLW-06, FLW-13, FLW-14 em parte, FLW-17); 10 estão parciais; 3 estão gated (FLW-09, FLW-10 em parte, FLW-12). Tudo o que está aqui é "recorte local", não módulo completo. Não há aceite integral de Flows.

---

## 4. Matriz · requisitos DSB com status Validado (REC linhas 361–376)

| Req. | Texto resumido | Código lido | Evidência existente | Situação | Lacuna ou dependência |
|---|---|---|---|---|---|
| DSB-01 | Visão rápida · Atendimento: entradas, TME, TMR, TMA, encerrados, encerrados por inatividade, pendentes, inativos, e-mails recebidos/finalizados/em andamento | `GET /api/dashboards/attendance` (`dashboards.ts` 217–430): entradas, TME, TMA, encerrados, pendentes (snapshot) implementados. TMR, inatividade, inativos e e-mails retornam `unavailable` | AR: `dashboards.test.ts` 47/47 (focal, PostgreSQL); UI: `artifacts/qa/dashboards-ui-local-20261209` aceito pelo TRACKING (não reli o pacote) | **Parcial** | TMR: depende de marcador de proveniência simulada (decisão em `DECISIONS-DELEGATED` aditivo DSB, linha de TMR). Inatividade e inativos: gate G1 (modelo de estado). E-mails: ver seção 5, item 3. |
| DSB-02 | Visão rápida · Conversão: novos leads, agendamentos, oportunidades (4 contagens), receita (2) | `GET /api/dashboards/conversion` (novos leads por `first_contact_at`, sem nome/CPF) e `GET /api/dashboards/sales` (4 contagens; receitas só com `flow.value.view`). Agendamentos: `unavailable` (`dashboards.ts` ~700) | AR: `dashboards-sales.test.ts`, focal de DSB-02; FX+BR: `tests/e2e/dashboards-quick-dsb02.test.mjs` (fixture de API) | **Parcial** | Agendamentos: AGD (Em validação). Conversão e receita por Lista: LST-11 (sem vínculo flow → lista). |
| DSB-03 | Visão rápida · Evolutivas: entradas × atendidos por hora; encerramentos por hora; oportunidades geradas e fechadas por dia, mês e período | Série de atendimento (`attendance/series`, hora/dia/mês em UTC); série de oportunidades (`sales/series`, dia/mês; só contagens) | AR: `dashboards-opportunity-series.test.ts`; focal de timezone 78/78 em UTC e em `America/Sao_Paulo` (`dsb-attendance-timezone-verification-20261210/REPORT.md`); FX+BR: `dashboards-opportunity-series-dsb03.test.mjs` | Implementado (recorte) | Fuso organizacional não decidido: a UI declara UTC. Comparação com período anterior é Proposta na fonte. |
| DSB-04 | Atendimento: ranking de agentes, motivos de encerramento, **tags de conversão dos motivos**, filas de entrada — 10 primeiros + Ver todos | Ranking de agentes, motivos e filas (entrada) com paginação em `attendance/rankings`; tags de conversão: `unavailable` (BL-05 — não existe tipo de tag "conversão" em `0008_tags.sql`) | AR: `dashboards.test.ts`; FX+BR: `tests/e2e/dashboards-rankings-see-all.test.mjs`; evidência `dsb04-ranking-see-all-20261210` e `dsb04-entry-queue-consistency-20261210` | **Parcial** | Tags de conversão: gated por BL-05 (decisão de modelo). |
| DSB-05 | Vendas · indicadores: oportunidades ×3 estados, receita ×2, conversão de Listas Inteligentes, receita por Lista | Oportunidades e receitas: implementadas (`sales`). Listas: `listConversion` e `listRevenue` = `unavailable` (`dashboards.ts` 775–776) | AR: `dashboards-sales.test.ts`; FX+BR: `tests/e2e/dashboards-sales-dsb05-06.test.mjs` | **Parcial** | Conversão e receita por Lista: LST-11 e vínculo flow → lista (ausentes em `flows` e em `0040`). |
| DSB-06 | Vendas · ranking de fechamentos por agente (10 + Ver todos), valor total fechado | `GET /api/dashboards/sales/rankings`; valor só com `flow.value.view`; desempate por quantidade e nome | AR: `dashboards-sales.test.ts`; FX+BR: `dashboards-sales-dsb05-06.test.mjs` | Implementado (recorte) | Ranking por valor e quantidade seguem a decisão local (aditivo DSB, "Rankings e funil"); critérios de produto ainda Proposta. |
| DSB-07 | Vendas · funil por **quantidade**, todos os funis, faixas de 10% a 100%, legenda com perdido e cancelado | **Ausente.** Nenhuma rota de funil em `dashboards.ts` (rotas: 217, 434, 541, 675, 708, 789, 834). Nenhum bloco de funil em `Dashboards.tsx` (busca por "funil" e "funnel" sem resultado). | Nenhuma | **Ausente, implementável localmente** | Fórmula definida no REC (linha 372) e na decisão local: faixa X% = oportunidades em andamento ou ganhas com evolução ≥ X%; 10% = todas (abertas + ganhas); 100% = ganhas; perdidas e canceladas ficam fora e aparecem na legenda. Dependências: schema 0040 (`flow_stages.percent`, `role`) **já existe**. Rótulo Validado; fórmula Proposta no REC, mas com decisão local delegada. |
| DSB-08 | Vendas · funil por **valor (R$)**, faixas de 10%, legenda com perdido e cancelado | **Ausente.** | Nenhuma | **Ausente, implementável localmente** | Igual a DSB-07, com `flow.value.view` e omissão da chave monetária (não zero, não null). |
| DSB-09 | Conversas · origem da conversa: ativa, orgânica, resposta de Lista, resposta de automação, resposta de campanha | **Ausente.** Não existe `conversations.origin` (`LOCAL-DASHBOARDS.md` §3.4). | Nenhuma | **Gated** | Exige migração de coluna e marcadores de evento; regra de registro é Proposta (REC linhas 374–376); gate G5 (decisão de origem). |

**Contagem:** dos nove DSB Validados, 3 estão implementados como recorte (DSB-03, DSB-06, DSB-02/DSB-05 em parte); 4 estão parciais (DSB-01, DSB-02, DSB-04, DSB-05); 2 são ausentes e implementáveis localmente (DSB-07, DSB-08); 1 é gated (DSB-09). **Não há aceite integral de Dashboards Business.** O contrato `LOCAL-DASHBOARDS.md` diz a mesma coisa em §2 e §11.

---

## 5. Dependências externas e itens que não são lacuna local

| Dependência | Requisitos afetados | Situação no repositório | Tipo |
|---|---|---|---|
| **AGD** (Agenda de Serviços) | DSB-02 (agendamentos realizados); FLW-20 (Em validação, fora da lista Validado) | Em validação (mockup). Há auditoria `agd-business-technical-contract-audit-20261210.md` em `production-loop-20261209/reviews`. | Módulo gated |
| **LST-11** (vínculo flow → lista e conversão por Lista) | DSB-02 (conversão e receita por Lista), DSB-05 | `lst_lists` existe (`0036`), mas `flows` não tem `list_id` e não há LST-11. | Módulo gated |
| **BL-05** (tipo de tag "conversão" e vínculo com motivo) | DSB-04 (tags de conversão dos motivos); CONV-32 (criação por motivo, em FLW-18) | Tipos de tag em `0008` não incluem "conversão". | Decisão de modelo |
| **G1** (modelo de estado de atendimento) | DSB-01 (encerrados por inatividade, inativos, pendentes com estado próprio) | Sem automação de inatividade; sem estado "inativo" separado. | Decisão de modelo |
| **Proveniência simulada vs real** | DSB-01 (TMR) | `delivery_status='sent'` não distingue simulado de real (`LOCAL-DASHBOARDS.md` §4.1). Há flag `SIMULATED_CHANNEL` no contrato de Flows (§17.3). | Decisão de modelo |
| **BL-08 / BL-10 / C-08 / BL-07** (canais, aprovação, anexos) | FLW-09, FLW-10 | Gated. | Módulo e decisão |
| **CONV-03, template aprovado, janela de 24 h, consentimento** | FLW-12 | Gated; rota bloqueada por decisão de matriz de acesso. | Decisão de produto |
| **CONV-32 / CONV-33 / CONV-34** | FLW-18, FLW-11 (origem IA) | Ausentes. | Módulo gated |
| **G5** (origem da conversa e migração) | DSB-09 | Pendente. | Decisão de modelo |
| **G9 (EML)** | DSB-01 (e-mails) | **Divergência:** `dashboards.ts` 408 diz "Módulo de E-mail ainda não disponível", mas a fila local de e-mail existe (`0043_email_queue.sql`, tabela `email_items`; `0047`; `LOCAL-EMAIL-QUEUE.md`). A decisão local (aditivo DSB) exige "fatos/tabelas explícitos". Ver seção 6, alternativa B. | Decisão de definição |

**Itens em validação ou proposta (não tratados como requisito aprovado):** FLW-20, FLW-22, FLW-24, FLW-25 (Em validação); FLW-21, FLW-23, FLW-26, FLW-27 (Aplicado, fora do escopo Validado); fórmulas de funil DSB-07/08, regra de origem DSB-09, comparação com período anterior e novos leads (Proposta na fonte, com decisão local).

---

## 6. Próxima Task recomendada

### 6.1 Escolha e justificativa

**DSB-07 e DSB-08 (funis de oportunidades por quantidade e por valor), no backend e na aba Vendas.**

- Estão no REC como Validado, com fórmula descrita no REC (linha 372) e confirmada pela decisão local delegada. Não exigem decisão nova do usuário.
- O schema necessário (`flows`, `flow_stages.percent`, `flow_stages.role`, `flow_definitions`) está na migração `0040`, já aplicada no fluxo fresh (`0001`–`0052`).
- Não dependem de AGD, LST, canal, IA ou nova migração.
- Hoje a lacuna é total (zero rotas, zero UI), enquanto DSB-01 a DSB-06 têm recorte implementado.

**Restrição de governança:** o aditivo local cobre a *implementação*, não aprova a fórmula como produto (a fonte segue Proposta). O coordenador deve confirmar que aceita a decisão local para esta Task. Sem essa confirmação, a Task não deve começar.

### 6.2 Escopo de arquivos

- **Alterar:** `backend/src/dashboards.ts` (nova rota `GET /api/dashboards/sales/funnel`, com parâmetro `mode=quantity|value`).
- **Alterar:** `frontend/src/Dashboards.tsx` (dois blocos na aba Vendas, com legenda de perdido e cancelado).
- **Criar:** `backend/test/dashboards-funnel.test.ts` (API real, PostgreSQL descartável).
- **Criar:** `tests/e2e/dashboards-funnel-dsb07-08.test.mjs` (browser real com fixture de API, rotulado como tal).
- **Criar:** `artifacts/qa/dashboards-funnel-dsb07-08-<data>/` (relatório, logs, `MANIFEST.sha256`).
- **Não alterar:** migrações, `LOCAL-DASHBOARDS.md`, `LOCAL-FLOWS.md`, REC, proposta, mockup, `PROJECT_STATE.md`, `TRACKING.md`. A reconciliação de status fica com o coordenador.

### 6.3 Regras a implementar

1. Faixa X% (10 a 100, de 10 em 10): soma oportunidades **em andamento ou ganhas** cujo `percent` da etapa atual é ≥ X. 10% inclui todas as abertas e ganhas. 100% é só as ganhas.
2. Perdidas e canceladas ficam fora do funil e aparecem na legenda, com contagem (e valor, em modo valor).
3. Visibilidade igual à de `GET /api/dashboards/sales`: `flow.view` obrigatório (403 sem ele); a maior visão do perfil; filtros nunca ampliam a visão.
4. Modo valor exige `flow.value.view`. Sem a permissão, a chave monetária **não aparece** (não zero, não null).
5. Sem `dashboard.view` ou sem organização `negocios`, aplicam-se as regras já existentes do módulo.

### 6.4 Aceite

- Testes de API real cobrindo: faixa de limite (evolução exatamente 40% entra em 40% e em todas as faixas abaixo); ganhas aparecem só em 100%; perdidas e canceladas fora do funil e presentes na legenda; soma entre funis diferentes; visibilidade `mine`, `group` e `global`; 403 sem `flow.view`; modo valor sem `flow.value.view` sem chave monetária.
- Verificações de integridade: ausência de migração nova (`git diff --stat` e lista de arquivos); `typecheck` e build do backend e do frontend com exit 0.
- Browser: pelo menos desktop e mobile, com fixture declarada como fixture. Não pode ser apresentado como prova de backend.
- Manifesto SHA-256 do pacote de evidência validado a partir da raiz do repositório.
- Relatório com declaração explícita: "DSB-07 e DSB-08 implementados como recorte local; Dashboards Business não é aceito integralmente".

### 6.5 Proibições

Sem dados reais, sem deploy, sem commit ou push, sem alterar a referência HTML, sem mudar rótulos de status do REC, sem instalar dependências sem ordem de trabalho, sem nova migração.

### 6.6 Alternativas (não recomendadas agora)

- **B. DSB-01 e-mails (3 indicadores)** a partir de `email_items`. Exige decidir definição de "recebidos", "finalizados" e "em andamento" sobre a fila local e a relação com o módulo EML. Precisa de decisão do coordenador antes de qualquer Task.
- **C. Filtro de período em FLW-02 e FLW-05.** Lacuna pequena e real, mas o contrato `LOCAL-FLOWS.md` §5 não lista período; a Task exige alteração de contrato, então é uma decisão de escopo.
- **D. FLW-16 com contato opcional.** Diverge de `recursos` e de `LOCAL-FLOWS.md` §9. Envolve privacidade; decisão do coordenador antes da Task.
- **E. Card de Flows: botão de ações e "próxima tarefa" (FLW-03/FLW-07).** Local e pequena, mas depende de confirmar se o texto de `recursos` é normativo para FLW-03 (o REC não detalha).

---

## 7. Divergências documentais para reconciliação (não corrigidas aqui)

1. **`recursos-e-configuracoes.md` §7.1 (linhas 1536 e 1542):** "Flows FLW-01 a FLW-19 · Fechado" e "Dashboards Business DSB-01 a DSB-09 · Fechado". O código e os contratos locais dizem que ambos estão parciais ou ausentes.
2. **REC, FLW-09, FLW-10, FLW-12, FLW-18 (Validado):** o código tem recorte parcial, gated ou bloqueado. O REC não diz isso.
3. **REC, FLW-08 (linha 197):** o texto ainda fala em "responsável ou grupo, prazo"; D-02 removeu isso (`recursos` linhas 943–944; `LOCAL-FLOWS.md` §6). Pedir ao coordenador que reconcilie o texto do REC com D-02.
4. **REC, DSB-01 a DSB-09 (Validado):** os nove têm pelo menos uma parte indisponível ou ausente, conforme `LOCAL-DASHBOARDS.md` §2.
5. **Dashboards, texto de e-mail (`dashboards.ts` 408):** diz que o módulo de e-mail não está disponível, mas `0043` e a fila local existem. Texto ou decisão precisam ser alinhados.
6. **Pacote `backend-global-regression-20261210`:** o MANIFEST não registra hashes dos arquivos de Flows e de Dashboards, e a execução (08:56) é anterior à última alteração de `flows.test.ts` (10:43). Se o coordenador exigir afirmação sobre o estado atual, convém um novo aceite com hashes registrados. Não é repetição de Task aceita, mas precisa de decisão.
7. **Arquivos de Flows e Dashboards não rastreados no git:** a origem histórica dos blocos continua sem prova (já registrado pelo próprio C-14 round 2).

---

## 8. Registro de limites desta auditoria

- Não reexecutei nenhum teste. Todos os resultados citados são dos pacotes de evidência e foram conferidos apenas por leitura, hash e conteúdo.
- Não li integralmente os pacotes `dashboards-ui-local-20261209` nem `flows-ui-flw01-fix-20261209`; os números usados vêm de seus relatórios `REPORT.md`.
- Não verifiquei por execução se o botão de ações, a "próxima tarefa" e o filtro de período existem com outros nomes de rótulo. A conclusão de ausência vem de busca textual em `Flows.tsx` e `flows.ts`.
- Não avaliei `frontend/src/Flows.tsx` integralmente (1830 linhas); a análise de telas usa busca por termos e trechos.
- Não há aceite integral de Flows nem de Dashboards Business em nenhuma das conclusões acima.
