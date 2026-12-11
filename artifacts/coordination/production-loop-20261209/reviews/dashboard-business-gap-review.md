# Parecer · Auditoria de cobertura e dependências dos Dashboards Business (DSB-01 a DSB-09)

**Data:** 2026-12-09
**Task:** `task_c563ed6be11a` · Dispatch `ctx_1facddfca338`
**Escopo:** somente leitura. Nenhum código, decisão, catálogo, estado, contrato ou banco foi alterado. Único arquivo gravado: este parecer.
**Limites:** não houve execução de testes, build, Docker ou acesso ao banco (`doctorsale-mvp-pgdata` não foi tocado). Os números de linha referem-se ao working tree atual (o `backend/` e o `frontend/` estão como não rastreados no `git status`, então não há histórico de commit para essas partes).

---

## 0. Resumo executivo

- **Nenhum dos nove requisitos DSB-01..09 está implementado.** Não há rota `/api/dashboard*` nem `/api/reports*` no backend (busca por `dashboard` em `backend/src` sem resultado), e o menu marca `dashboards` como `implemented: false` (`frontend/src/shell.tsx:56`).
- **Os requisitos estão Validados na fonte** (`docs/product/recursos-e-configuracoes.md:361-369`, rótulo "Validado"). **As regras de cálculo estão marcadas como "Regras de cálculo (proposta)"** (`recursos-e-configuracoes.md:371-375`). Este parecer não promove nenhuma delas.
- **Três lacunas bloqueiam a maior parte da matriz sem decisão do produto:**
  1. **Fórmulas ausentes:** TME, TMR e TMA não têm definição em nenhuma fonte (nem Validado, nem Proposta).
  2. **Módulos ausentes ou não concluídos:** Flows (backend em andamento, não commitado, sem UI e sem QA), Agenda de Serviços (sem módulo), Meus E-mails (sem módulo), Listas Inteligentes → Flow (pedido/conversão ausentes) e Central de Disparos (somente status `simulated`).
  3. **Campos ausentes:** a origem da conversa não existe em `conversations`; não há vínculo motivo→tag de conversão (BL-05); não há permissão de página para Dashboards.
- **Sequência recomendada:** começar por uma fatia de **contagens de Atendimento** (DSB-01/03/04 parcial), sem valores monetários e sem fórmulas pendentes, após decidir a chave de acesso à página. Depois, Vendas (DSB-02/05–08) somente após Flows aceito. DSB-09 só depois de decisão sobre origem e alteração de schema de conversas.

---

## 1. Matriz DSB-01..09

Legenda de status do requisito: **Validado** (fonte, `recursos-e-configuracoes.md`), com o rótulo do mockup entre parênteses quando houver (`MK-79` a `MK-82`, status "Aplicado (v1.7.0)", linhas 1441-1444). "Proposta" indica regra de cálculo marcada como proposta na fonte.

Legenda de cobertura: **Ausente** = nenhuma rota, tela ou coluna. **Bloqueado** = depende de módulo/campo ausente. Ausência de módulo ou coluna **não** conta como implementação.

| ID | Requisito (rótulo da fonte) | Status do requisito | Cobertura atual real (repo) | Fonte de dados disponível | Dependências ausentes | Evidência necessária |
|---|---|---|---|---|---|---|
| **DSB-01** | Visão rápida · Atendimento (sem gráfico nos indicadores): total de entradas, TME, TMR, TMA, encerrados, encerrados por inatividade, pendentes, inativos, e-mails recebidos, e-mails finalizados, e-mails em andamento (`:361`) | Validado (MK-79, Aplicado v1.7.0) | **Ausente.** Sem rota, sem tela. | `conversations`: `opened_at`, `accepted_at`, `closed_at`, `status` (`fila`, `em_atendimento`, `encerrada`), `queue_id`, `channel_id`, `assigned_user_id`, `close_reason_id` (`backend/migrations/0001_schema.sql:105-122`). `messages.direction`, `messages.created_at` (`0001:136-147`). | (a) **TME/TMR/TMA: sem fórmula em nenhuma fonte** (não há "Proposta" para eles). (b) **"encerrados por inatividade"**: não há automação de inatividade para conversas no repo; a única automação de inatividade é de contato (CTT-16, `backend/src/contact-status-automation.ts`). (c) **"pendentes"**: o status `pendente` não existe no schema (só `fila`, `em_atendimento`, `encerrada`), embora CONV-12 fale em "enviar para pendentes" (`:479`). (d) **"inativos"**: ambíguo, pode ser contato `inativo` (`0001:25`) ou conversa; a fonte não diz. (e) **e-mails ×3**: módulo Meus E-mails ausente (`shell.tsx:53`, `implemented: false`). | Rótulos de TME/TMR/TMA definidos pelo produto; decisão sobre (b), (c), (d); módulo EML para (e). Contagens de "total de entradas" e "encerrados" são derivadas de dados existentes, mas o período e o fuso dependem de decisão (ver G2). | Testes de API com escopo (canal/fila/visão), período inválido, conjunto vazio; E2E de UI com fixtures sintéticas; revisão visual desktop e mobile; QA em `artifacts/qa/<run>/`. |
| **DSB-02** | Visão rápida · Conversão: novos leads (novos contatos), agendamentos realizados, oportunidades criadas, fechadas e perdidas (unidades), receita prevista gerada e receita fechada (R$) (`:362`) | Validado (MK-79) | **Ausente.** | Contatos: `contacts.first_contact_at`, `first_contact_active` (`0011_contact_first_interaction.sql`, CTT-15 Validado). `flows` (após 0040): `kind`, `status`, `value_cents`, `created_at`, `closed_at`, `responsible_user_id` (`0040_flows_core.sql:199-242`). | (a) **"novos leads"**: a regra "primeiro contato (CTT-15)" está em **Proposta** (`:373`). (b) **"agendamentos realizados"**: Agenda de Serviços ausente (AGD em validação de mockup, `:378-398`; sem tabela de agendamento). (c) **Flows**: backend em andamento e não commitado (`0040`, `backend/src/flows.ts`); sem UI; sem `backend/test/flows.test.ts`; sem `docs/contracts/LOCAL-FLOWS.md` (citado no cabeçalho de `0040` e na spec, mas inexistente). (d) **"receita prevista gerada" e "receita fechada"**: a fonte não define o que é "prevista" nem o que é "fechada" além do rótulo; `value_cents` existe só para `kind = opportunity`. | Módulo Flows com evidência; módulo AGD; decisão sobre a regra de "novo lead" (promover ou não a Proposta de `:373`); definição de receita prevista × fechada (G4). | Igual à linha anterior, mais: teste de que nenhum valor R$ aparece sem `flow.value.view`; teste de que contagens não revelam soma. |
| **DSB-03** | Visão rápida · Evolutivas: atendimento por hora (entradas × atendidos), encerramentos por hora (entradas × encerramentos), oportunidades geradas e fechadas por dia, mês e período (`:363`) | Validado (MK-79; "Dia/Mês") | **Ausente.** | `conversations.opened_at`, `accepted_at`, `closed_at`; `flows.created_at`, `closed_at`. | (a) **Fuso horário da organização** não existe: "fuso horário" está em Proposta (`docs/product/proposta-configuracoes-e-permissoes.md:38`, ➕), e não há coluna em `organizations`. Sem ele, "por hora" e "por dia" são ambíguos. (b) **"entradas × atendidos"**: o mapeamento entrada = `opened_at` e atendido = `accepted_at` é **inferência** minha, não consta na fonte; precisa de confirmação. (c) Oportunidades: depende de Flows (ver DSB-02). | Confirmação do mapeamento de "atendidos" e "encerramentos"; decisão de fuso (G2); Flows aceito para a parte de oportunidades. | Testes de agregação por hora/dia/mês em fixtures com fronteiras de dia e de mudança de horário; API com período inválido; UI com estados vazio/carregando/erro. |
| **DSB-04** | Atendimento: ranking de agentes, motivos de encerramento, tags de conversão dos motivos e atendimentos por fila de entrada, 10 primeiros + **Ver todos** (popup) (`:364`) | Validado (MK-80, Aplicado v1.7.0) | **Ausente.** | `conversations.assigned_user_id`, `close_reason_id` (tabela `close_reasons`, `0001:96-103`), `queue_id` (`queues`). | (a) **Ranking de agentes: critério não definido** (por quantidade? por tempo?). (b) **"tags de conversão dos motivos"**: BL-05 aberto (tipo de tag "tag de conversão" não existe; os seis tipos de tag em `0008_tags.sql:6` não incluem essa categoria; `docs/qa/PRODUCTION-READINESS-GAP-MAP.md:528`). Não há vínculo motivo→tag. | Decisão de BL-05 e de critério do ranking (G1, G8). A parte "motivos" e "atendimentos por fila" não depende dessas decisões. | Teste de top 10 e de "Ver todos" (paginação); teste de escopo; teste de que motivos inativos (`close_reasons.active = false`) não aparecem como ativos sem sinalização. |
| **DSB-05** | Vendas · indicadores: oportunidades geradas, fechadas, perdidas; receita fechada e gerada; conversão de oportunidades de Listas Inteligentes; receita gerada por Lista Inteligente (`:365`) | Validado (MK-81) | **Parcial, não utilizável como dashboard.** `GET /api/flows/summary` (`backend/src/flows.ts:851-887`) retorna contagem e soma por etapa **somente de flows com `status = 'open'`** (`:862` e a cláusula `f.status = 'open'` do LEFT JOIN). Não há ganhos, perdas, filtro de período nem vínculo com lista. | `flows`, `flow_stages` (`percent`, `role`), `lst_lists`, `lst_list_snapshots` (`0036`). | (a) **Nenhum vínculo flow → lista**: `flows` não tem `list_id` (`0040:199-242`). (b) **LST-11 "Pedido / Quero esta oferta" não existe** (roteiro: "Pedido/Flow ... seguem indisponíveis", `PRODUCTION-READINESS-ROADMAP.md`, linha Listas Inteligentes). Logo "conversão" e "receita gerada por Lista" não têm fonte. (c) Módulo Flows não aceito. | Flows aceito com QA; LST-11 (pedido → Flow) implementado e validado; decisão sobre como a conversão de Lista é atribuída. | Teste que a parte de Lista só aparece após vínculo real; teste de valores só com `flow.value.view`. |
| **DSB-06** | Vendas · ranking de fechamentos por agente (10 primeiros + Ver todos), com valor total fechado (`:366`) | Validado (MK-81) | **Ausente.** | `flows.status = 'won'`, `responsible_user_id`, `closed_at`, `value_cents` (após 0040). | (a) **Critério de ordenação do ranking não está na fonte** (quantidade ou valor). (b) "fechado" é `won` (Ganho) pela fonte de Flows (C-06, `:372` e `DECISIONS-DELEGATED`); não há agregação pronta. (c) Flows aceito. (d) Valor exige `flow.value.view` (ver seção 3). | Critério de ranking (G8); Flows aceito. | Teste de ranking com empates; teste de top 10 + "Ver todos"; teste de que o valor total some sem `flow.value.view`. |
| **DSB-07** | Vendas · funil por **quantidade** de oportunidades, todos os funis, faixas de 10% até 100%, legenda com total perdido e cancelado (`:367`) | Validado (MK-81) | **Ausente.** `flow_stages.percent` (0–100) e `role` existem (`0040:126-150`), mas nada agrega por faixa. | `flow_stages.percent`, `flows.status`, `flows.stage_id`. | **A regra de faixa está em "Regras de cálculo (proposta)"** (`:372`): "A faixa X% soma as oportunidades em andamento ou ganhas com evolução ≥ X%; 10% é o topo (todas) e 100% são as ganhas." Isso **não pode ser implementado como requisito aprovado**. Flows aceito. | Decisão explícita para promover a regra de faixa (G4). Sem decisão, só é possível exibir a **etapa** e o % cadastrado, com rótulo de "proposta". | Teste de cálculo por faixa com limites (10%, 100%), funis sem etapa aberta e percentuais iguais; teste de legenda de perdidas/canceladas. |
| **DSB-08** | Vendas · funil por **valor (R$)** negociado, faixas de 10%, legenda com perdido e cancelado (`:368`) | Validado (MK-81) | **Ausente.** | `flows.value_cents` (bigint em centavos, `0040`). | Mesma regra de faixa **Proposta** de DSB-07. "Valor negociado" não está definido (é `value_cents` do flow? é o valor do orçamento de ORC-01–08?). Flows aceito. **Exige `flow.value.view`.** | Definição de "valor negociado" (G4); decisão sobre faixa; Flows aceito. | Teste de soma em centavos sem arredondamento de ponto flutuante; teste de negação sem `flow.value.view` sem vazamento (nem em faixa nem em legenda). |
| **DSB-09** | Conversas · origem da conversa: ativa (iniciada pelo agente), orgânica (cliente), resposta de Lista Inteligente, resposta de automação (confirmações, lembretes, notificações), resposta de campanha (`:369`) | Validado (MK-82) | **Ausente.** | **Nenhuma.** `conversations` não tem coluna de origem (`0001:105-122`; nenhuma migration posterior faz `ALTER TABLE conversations`). | (a) **Origem não gravada** na abertura. As regras de gravação estão em **Proposta** (`:376`). (b) **"Origem" de contato existe, mas não é a mesma coisa**: `contacts.origin` (CTT, ex.: "Indicação") não serve para DSB-09. (c) **Resposta de campanha**: `dsp_campaigns` só tem status `simulated` e "não há tipos de entrega, leitura, clique, resposta ou custo" (`0036:166` e comentário ao lado). (d) **Resposta de LST**: LST-11 ausente. (e) **Resposta de automação**: não há motor de confirmação/lembrete (AGD-08/09 ausentes). (f) **Mudar `conversations` conflita com o P2 de CONV** (ver seção 6). | Decisão sobre as regras de origem (promover de `:376`); migration aditiva; alterações em `app.ts` e no fluxo de entrada de canal; eventos reais de resposta de campanha/lista/automação. | Teste de origem gravada uma vez e imutável; teste de classificação; teste de que "resposta de campanha/lista" não aparece sem o fato de origem correspondente; nenhum envio externo. |

**Nota sobre DSB-07/08 e MK-81:** o mockup aplicado (`MK-81`) não prova a regra de faixa. Mockup "Aplicado" não é implementação (`PRODUCTION-READINESS-ROADMAP.md`, regra de conclusão).

---

## 2. Separação: requisito Validado × regra de cálculo Proposta

### 2.1 Requisito Validado (pode ser implementado como requisito, sem fórmula inventada)

| Item | Situação |
|---|---|
| Existência do módulo Dashboards · Business, sem filtro de unidade, com filtros de período e avançados (fila, canal, agente) | Validado (`recursos-e-configuracoes.md:357`) |
| DSB-01..09 como lista de indicadores | Validado (`:361-369`) |
| Divisão em Visão rápida, Atendimento, Vendas e Conversas | Validado (estrutura de MK-79 a MK-82, `:1441-1444`) |
| Top 10 com **Ver todos** (DSB-04, DSB-06) | Validado |
| Funis com faixas de 10% (**o rótulo** "faixas de 10%") | Validado no rótulo; **a regra** é Proposta (ver 2.2) |
| Contagens e somas com rótulo da fonte: total de entradas, encerrados, encerrados por motivo, atendimentos por fila, oportunidades (contagem), fechamentos por agente (contagem) | Validado no rótulo. A fórmula de "encerrado" e de "entrada" é direta (`status`, `opened_at`, `closed_at`), mas confirme o mapeamento antes de publicar (ver 1, DSB-03). |

### 2.2 Regras de cálculo que continuam **Proposta** (não implementar como aprovadas)

| Regra | Fonte | Ação |
|---|---|---|
| **Funil por faixas de 10%**: faixa X% = oportunidades em andamento ou ganhas com evolução ≥ X%; 10% = todas; 100% = ganhas; perdidas e canceladas fora do funil | `recursos-e-configuracoes.md:372` | Proposta. Gate G4. |
| **Novos leads** = contatos cujo primeiro contato (CTT-15) ocorreu no período | `:373` | Proposta. Gate G4. |
| **Origem da conversa**: gravada na abertura; resposta a disparo = campanha; resposta a confirmação/lembrete/notificação = automação; resposta ao link/botão de lista = Lista Inteligente | `:374` | Proposta. Gate G5. |
| **Indicadores comparam com o período anterior de mesmo tamanho** | `:375` | Proposta. **Não implementar** comparação. Gate G3. |
| **TME, TMR, TMA** | **Nenhuma fonte define fórmula** (busca em `docs/product`, `docs/architecture`, `docs/qa`, `backend`, `frontend`, `tests`) | Não inventar. Gate G1. Exibir "indisponível: aguarda definição". |
| **"Receita prevista gerada" e "receita fechada"** | Só o rótulo em `:362`; sem definição | Gate G4. |
| **"Valor negociado"** (DSB-08) | Só o rótulo em `:368` | Gate G4. |
| **"Pendentes", "inativos", "encerrados por inatividade"** | Só o rótulo em `:361` | Gate G1 (definição). |
| **Critério do ranking de agentes e de fechamentos** | Não definido em `:364` e `:366` | Gate G8. |
| **Tag de conversão** | BL-05 aberto (`PRODUCTION-READINESS-GAP-MAP.md:528`) | Gate G6. |
| **Dashboards Saúde** (com filtro de unidade de atendimento) | `recursos-e-configuracoes.md:1556` (§7.3 item 6): "hoje só Business (DSB)" | Gate G7. |

**Conflito a registrar:** `docs/qa/PRODUCTION-READINESS-GAP-MAP.md:593` descreve a fatia F9 como "DSB-01 (com dados atuais: TME, TMR, TMA, encerrados)". Isso sugere que TME/TMR/TMA podem ser calculados com os dados atuais. **Não é possível**, porque a fórmula não existe nas fontes. A F9 deve ser corrigida ou a fórmula decidida antes da implementação. Não altero o gap map (fora do escopo deste parecer).

---

## 3. Permissões e filtros de escopo

### 3.1 Estado atual das chaves (`backend/src/permissions.ts`)

- **Não existe chave de acesso à página Dashboards.** Os itens "Acessar páginas" (✔ em `proposta-configuracoes-e-permissoes.md:180`; §11.4 em `recursos-e-configuracoes.md:1682`) não têm chave no catálogo. Não há `dsp.report` aplicável como substituto, porque ele é de Central de Disparos. **Gate G0.** Pela decisão de menor privilégio (`DECISIONS-DELEGATED-2026-12-08.md`, princípio 1 (`:8-13`)), a chave nova deve nascer **negada** e só o Master recebe por padrão. Não criar chave antes da decisão de nome e de escopo.
- **Valores financeiros de oportunidade:** `flow.value.view` ("Ver e informar valor de oportunidade", `permissions.ts:90`). A decisão de Flows (`DECISIONS-DELEGATED-2026-12-08.md`, linha 131) diz que valores de oportunidade só saem com `flow.value.view` e que **contagens não revelam soma monetária**. Isso é o equivalente existente mais próximo.
- **"Ver valores financeiros"** (➕ em `proposta-configuracoes-e-permissoes.md:180-182`; §11.4 em `recursos-e-configuracoes.md:1682`) **não tem chave própria** e é distinto de `flow.value.view` na fonte. Não presumir que `flow.value.view` cubra o painel. **Recomendação:** usar `flow.value.view` para qualquer R$ em DSB-02, 05, 06 e 08 (que é a regra existente e mais restritiva) e **pedir decisão** se "ver valores financeiros" do Dashboards é uma permissão separada (PRM-R10, `proposta:130`, diz que valores e margens têm permissão própria). Não criar a chave sem decisão.
- **Acesso a conversas:** `conv.view` mais o escopo de canal/fila e a visão (`backend/src/app.ts:149-175`, função `visibility()` e `levelSql()`). Níveis: `none`, `mine`, `group`, `scope`, `all` (`permissions.ts`, `CONVERSATION_VIEWS`). **Reutilizar `visibility()`** para DSB-01, 03, 04 e 09; não criar filtro paralelo.
- **Acesso a flows:** `flow.view`, `flow.view_group`, `flow.view_global` com `visibleSql()` em `backend/src/flows.ts:192`. **Reutilizar** para DSB-02, 05–08.
- **Contatos (DSB-02, novos leads):** `contact.read`. Não expor nome, telefone, e-mail ou CPF no payload. Só contagens.
- **Dados sensíveis (Saúde, convênio, sexo, idade):** `contact.sensitive.read`. Não devem entrar em nenhum DSB Business. Saúde segue no gate G7.
- **Listas e Disparos (DSB-05 Lista, DSB-09 campanha):** `lst.view`, `dsp.view`. Não há dados que justifiquem exibição hoje (ver seção 1).

### 3.2 Regras que o dashboard deve aplicar

| # | Regra | Motivo |
|---|---|---|
| D1 | **Sem permissão de página, a rota responde 403** e a tela não aparece no menu (`shell.tsx:56` é o ponto de entrada). Gate G0. | PRM-R4, R5 (`proposta:124-125`) |
| D2 | **Todo agregado respeita a visão do usuário** (canal, fila, visão Meus/Meu grupo/Todos). Não contar conversas que o usuário não veria. | PRM-R5 ("contadores, relatórios, dashboards"). |
| D3 | **Valores monetários (R$)** só com `flow.value.view`. A resposta **não** deve incluir a chave monetária (nem `null`, nem `0`) quando a permissão falta. O código atual já faz isso em `/api/flows/summary` (`flows.ts:862` e `:879`), e o mesmo padrão deve valer para o dashboard. | `DECISIONS-DELEGATED` linha 131 |
| D4 | **Contagens sem valor não revelam soma monetária.** | mesma decisão |
| D5 | **Nenhum dado pessoal de contato ou conteúdo de mensagem** no payload: só contagens, nomes de usuários (equipe) dentro da visão e rótulos. | Minimização (AGENTS.md; `PRM-R10`) |
| D6 | **Ranking de agentes** mostra apenas agentes dentro da visão do usuário. Se "Todos" não estiver liberado, o ranking só traz o próprio usuário. | PRM-R5 |
| D7 | **Filtros de período, fila, canal e agente** são validados no servidor. Filtro por **unidade** não existe em Business (`:357`); a API não deve aceitar esse parâmetro para `org_type = 'negocios'`. | Validado (`:357`) |
| D8 | **Não exibir Business para organização Saúde** (`organizations.org_type = 'saude'`, `0001:13-14`). Dashboards Saúde ficam em gate G7. | §7.3 item 6 |
| D9 | **Chat interno não é conversa**: `internal_chat_threads` e `internal_chat_messages` (`0038`) não entram em nenhum total de Atendimento. | Separação de domínios |
| D10 | **Drill-down de conversas** (`PRM-R1`, `R2`, `R4`) reutiliza `GET /api/conversations` (`app.ts:486`) com os mesmos filtros, sem consulta nova. | Não criar caminho paralelo |

---

## 4. Sequência de fatias locais, gates e critérios de aceite

### 4.1 Gates que exigem decisão (não implementar antes)

| Gate | Pergunta | Quem decide | Bloqueia |
|---|---|---|---|
| **G0** | Nome e escopo da chave de acesso à página Dashboards (Atendimento, Vendas, Conversas); quem recebe por padrão (somente Master, por princípio 1). | Coordenador ou direção | Qualquer rota de DSB |
| **G1** | Fórmulas de **TME, TMR e TMA**. Definição dos rótulos "pendentes", "inativos" e "encerrados por inatividade" (com fonte no schema). | Produto (direção) | DSB-01 (partes), DSB-04 (ranking) |
| **G2** | **Fuso horário** da organização para agregação por hora e dia. Hoje só existe como Proposta (`proposta:38`). Alternativa: UTC na API e conversão na tela, com decisão explícita. | Produto | DSB-03 |
| **G3** | **Período comparativo**: manter fora da primeira versão (recomendado), ou aprovar. | Produto | Comparação em todos |
| **G4** | Regra de **faixas do funil** (10%), **novos leads** (CTT-15), **receita prevista × fechada**, **valor negociado**. Promover de Proposta para Validado ou manter. | Produto | DSB-02, 07, 08 |
| **G5** | Regras de **origem da conversa** e alteração de schema de `conversations`. | Produto e coordenador (conflito com P2) | DSB-09 |
| **G6** | BL-05: tipo de tag "tag de conversão" e vínculo motivo→tag. | Direção (catálogo) | DSB-04 (parte de tags) |
| **G7** | Versão Saúde de Dashboards (REC §7.3 item 6; unidade de atendimento; dados sensíveis). | Produto | Qualquer exibição Saúde |
| **G8** | Critério de ordenação dos rankings (DSB-04 agentes, DSB-06 fechamentos): quantidade ou valor. | Produto | DSB-04, DSB-06 |
| **G9** | Dependências de módulo: Flows aceito com QA (0040); LST-11 (pedido → Flow); Agenda (AGD); Meus E-mails (EML). | Coordenador (ordem) | DSB-02, 05, 06, 07, 08, 09 (partes), DSB-01 (e-mails) |

### 4.2 Fatias implementáveis (locais, sem provedor)

Todas as fatias são **somente leitura** sobre dados existentes, com rota nova em `backend/src/dashboards.ts` (arquivo novo) registrada com uma linha em `backend/src/app.ts`, e tela nova em `frontend/src/Dashboards.tsx` (arquivo novo). Não alterar `flows.ts`, `dsp-lst.ts` nem migrations existentes.

**F-D1 · Atendimento: contagens sem fórmula pendente** (**pode começar após G0**)
- Escopo: total de entradas (`opened_at` no período), encerrados (`status = 'encerrada'`, `closed_at` no período), encerrados por motivo (`close_reasons`), atendimentos por fila (`queue_id`). Cobre partes de DSB-01 e DSB-04.
- Filtros: período, fila, canal, agente (sem unidade).
- Persistência: nenhuma migration. Agregados calculados por consulta. Sem cache.
- Autorização: G0 + `visibility()`. Sem payload monetário.
- Erros: período inválido → 400; intervalo acima do limite definido → 400; falta de permissão → 403; sem dados → 200 com listas vazias, não erro.
- Interface: estados carregando, vazio, erro com "Tentar novamente"; "Ver todos" em motivos e filas. Nenhum "0" onde o dado é indisponível.
- **Aceite:** testes de API para escopo (usuário sem canal não vê contagem desse canal), para negação de página, para período e filtros inválidos; E2E com fixtures sintéticas; db-checks sem regressão; revisão visual 1440×900 e 390×844.

**F-D2 · Evolutivas de atendimento** (**após G2**)
- DSB-03 (atendimento por hora e encerramentos por hora; dia e mês). Usa `opened_at`, `accepted_at`, `closed_at`.
- Aceite adicional: fronteira de dia, horário de verão (se o fuso for escolhido), agregação por hora sem duplicar, período de um dia ou mais de um ano com limite.

**F-D3 · Métricas de tempo (TME, TMR, TMA)** (**após G1**)
- Não implementar antes da fórmula. Se a fórmula for aprovada, o cálculo deve ser feito no servidor, com casos de limite (conversa sem aceite, sem resposta, reaberta).
- Aceite: fixtures com cada caso; resposta com `null` explícito e rótulo "sem dados" para conjunto vazio.

**F-D4 · Ranking de agentes e "Ver todos"** (**após G8**)
- Top 10 e popup com paginação por cursor, não por lista completa.
- Aceite: empates, usuário fora da visão, agente inativo (`users.status = 'inativo'`) com rótulo explícito.

**F-D5 · Vendas: funil e indicadores de Flows** (**após G9 para Flows, e G4 para faixas**)
- Pré-condição: Flows aceito (núcleo 0040 commitado com `backend/test/flows.test.ts`, `docs/contracts/LOCAL-FLOWS.md` e QA em `artifacts/qa/`).
- Primeiro passo: DSB-05 e DSB-06 (contagens, sem faixa), depois DSB-07/08 (funis) só com faixa aprovada.
- `GET /api/flows/summary` **não deve ser alterado** para incluir ganhos e perdas. O dashboard deve ter consultas próprias em `dashboards.ts`, para não mexer no contrato de Flows em uso.
- Valores: `flow.value.view` (D3, D4).
- Aceite: teste de ganho, perda, cancelamento e finalizado; teste de faixa com limites; teste de ausência de R$ sem permissão; teste de escopo `flow.view` × `flow.view_group` × `flow.view_global`.

**F-D6 · Conversas: origem da conversa** (**após G5 e após decisão de P2 de CONV**)
- Requer migration aditiva (próximo número livre, ver seção 6), gravação na abertura da conversa, e um fato de origem por evento real.
- Não derivar origem por heurística.
- Sem fato real de resposta de campanha/lista/automação, o indicador fica "indisponível" (não "0").
- Aceite: origem gravada uma vez e imutável; teste de cada categoria; teste de origem indisponível; teste que nenhum envio externo ocorre.

**F-D7 · Itens que dependem de módulos ausentes** (**após G9**)
- DSB-01 (e-mails ×3): após Meus E-mails aceito.
- DSB-02 (agendamentos realizados): após Agenda de Serviços Business aceita.
- DSB-05 (conversão e receita de Lista): após LST-11 e vínculo flow→lista.
- DSB-09 (campanha e lista como origem): após DSP com resposta real e LST-11.

**F-D8 · Saúde** (**após G7**): fora deste parecer.

### 4.3 Critérios de aceite comuns (aplicam-se a toda fatia)

- **Funcional:** cada indicador tem rótulo da fonte, período explícito e escopo explícito.
- **Persistência:** agregados reproduzíveis a partir das tabelas-fonte; nenhuma métrica guardada sem migration aprovada.
- **Autorização:** 403 sem a chave de página; sem R$ sem `flow.value.view`; sem dado fora da visão (PRM-R5); testes negativos sem escrita parcial (leitura apenas).
- **Erros:** 400 para parâmetros inválidos; 403 para permissão; sem resposta 200 com "0" quando o dado não existe.
- **Interface:** carregando, vazio, erro com retry; sem overflow em 390×844; "indisponível" com rótulo "aguarda definição" em vez de número.
- **Evidência:** ver seção 5.

---

## 5. Evidências necessárias (e o que não conta como conclusão)

**Não conta como concluído:** build, typecheck, mockup "Aplicado (v1.7.0)" (MK-79 a MK-82), Validado na fonte, ou tela visual sem dado real de API.

| Evidência | Onde registrar |
|---|---|
| Testes de API (escopo, permissão, período, valores ausentes) | `backend/test/dashboards.test.ts` (novo), `docs/qa/DASHBOARDS-QA.md` (novo) |
| E2E de UI com fixtures sintéticas | `tests/e2e/dashboards.test.mjs` (novo) |
| db-checks (RLS, grants, sem escrita) | `backend/src/db-checks.ts` (acrescentar, só após migration) |
| Persistência após reinício (quando houver migration) | padrão de `tests/e2e/persistence.test.mjs` |
| Revisão visual 1440×900 e 390×844 | `artifacts/qa/<run>/` com manifesto e SHA256 |
| Revisão independente do diff | parecer de revisão, com ReportFindings ou arquivo em `reviews/` |

Padrão de referência para QA local: `docs/qa/VERIFY-LOCAL-QA.md` e `scripts/verify-local.sh`. Não executar o script aqui; ele isola projeto e volumes próprios.

---

## 6. Conflitos com Flows, LST, DSP, Agenda e Chat e ordem sem sobreposição

### 6.1 Estado atual de migrations (`backend/migrations/`)

| Número | Conteúdo | Situação observada |
|---|---|---|
| 0036 | DSP/LST base | Presente |
| 0037 | DSP ciclo de campanha | Presente |
| 0038 | Chat interno | Presente |
| 0039 | DSP/LST integridade | Presente |
| **0040** | **Flows núcleo** | **Não commitado** (`backend/` inteiro está como `??` no `git status`); spec em `artifacts/coordination/production-loop-20261209/specs/flows-core-backend.md` indica ownership: `0040`, `flows.ts`, `permissions.ts`, `app.ts`, `db-checks.ts`, `backend/test/flows.test.ts`, `docs/contracts/LOCAL-FLOWS.md`, `artifacts/qa/flows-core-local-20261209/` |
| 0041+ | livre | Reservar para Dashboards **somente** se alguma migration for necessária (F-D6) |

### 6.2 Conflitos de arquivos ativos

| Arquivo | Conflito | Regra |
|---|---|---|
| `backend/src/app.ts` | Registro de rotas (Flows, Chat, DSP, Dashboards) e `visibility()` | Edição de Dashboards: **uma linha** de registro, depois que Flows for aceito. Não reescrever `visibility()`. |
| `backend/src/permissions.ts` | Catálogo de chaves | Dashboards só acrescenta chave após G0; ordem: Flows primeiro (já está em edição) |
| `backend/src/flows.ts` | Summary e rotas de flows | Não alterar. Dashboards lê com consultas próprias. |
| `backend/src/dsp-lst.ts` | Campanhas e métricas (`/api/dsp/campaigns/:id/metrics`, `:834`) | Não usar as métricas de DSP como fonte de DSB-09 (só `simulated`). |
| `frontend/src/shell.tsx` | Menu (`dashboards` `implemented: false`, linha 56) | Alterar só para marcar a entrada como implementada, depois de F-D1 aceito. Outros workers também editam este arquivo. |
| `frontend/src/App.tsx` | Roteamento de telas | Serializar com Chat UI e Dispatches. |
| `conversations` (tabela, `0001`) e `app.ts:486-800` | DSB-09 e P2 de CONV | F-D6 **só** após decisão de P2. Conflito direto com CONV-08/CONV-02 (prioridade e pausa pendentes, `TRACKING.md:89`, `:103`). |

### 6.3 Conflitos por módulo

- **Flows:** DSB-02, 05, 06, 07, 08 dependem do summary e de `flow_stages.percent`. O núcleo ainda não tem `flows.test.ts` nem contrato. **Não iniciar F-D5 antes do aceite do núcleo.**
- **LST:** DSB-05 exige LST-11 (pedido → Flow) e vínculo flow→lista. Hoje `lst_lists` não se liga a `flows`. A ordem é: LST-11 (módulo LST) → vínculo → DSB-05 Lista.
- **DSP:** DSB-09 "resposta de campanha" precisa de fato real de resposta. DSP só tem `simulated` (`0036:166`). Não gerar eventos sintéticos de resposta para alimentar dashboards.
- **Agenda:** DSB-02 "agendamentos realizados" depende de AGD (Em validação, mockup), que não tem tabela. D-08 está pendente (`ROADMAP` P6).
- **Chat:** `internal_chat_*` (`0038`) não é conversa de cliente. Excluir de DSB-01 e DSB-09 (D9).
- **Contatos:** DSB-02 "novos leads" depende de CTT-15 (Validado) e da regra em Proposta (G4). A coluna `contacts.first_contact_at` (`0011`) existe.

### 6.4 Ordem recomendada (sem sobreposição)

1. **Agora (sem migration, sem arquivo ativo):** responder G0 (chave de página) e G1 (TME/TMR/TMA e rótulos ambíguos). Sem essas respostas, nenhuma fatia de Dashboards deve começar.
2. **Paralelo aos workers ativos, sem tocar em arquivos deles:** redigir o contrato `docs/contracts/LOCAL-DASHBOARDS.md` (novo) com as consultas de F-D1 e os campos ausentes marcados como "indisponível".
3. **Após Flows aceito (núcleo 0040 commitado com QA):** F-D1 (se G0 e G2 resolvidos), F-D2 (G2), F-D3 (G1), F-D4 (G8), F-D5 (G4 para faixas).
4. **Após P2 de CONV decidir os pontos pendentes e G5:** F-D6 (migration 0041 ou o próximo livre).
5. **Após LST-11 e Agenda/E-mails aceitos:** F-D7.
6. **Após G7:** Dashboards Saúde (F-D8).

Esta ordem não cria migration antes de 0040 ser aceito, não altera `flows.ts`, e não altera `dsp-lst.ts`.

---

## 7. O que não pode ser exibido até haver definição ou fonte confiável

Regra geral: quando a fonte não existe ou a regra é Proposta, a tela mostra **"indisponível: aguarda definição"** (ou "aguarda módulo X"), e **nunca** `0`, `—` silencioso ou valor estimado.

| Item | Motivo | Gate |
|---|---|---|
| **TME, TMR, TMA** | Fórmula inexistente nas fontes | G1 |
| **"Encerrados por inatividade"** | Sem automação de inatividade de conversa | G1 |
| **"Pendentes"** | Status `pendente` não modelado | G1 |
| **"Inativos"** | Ambíguo (contato ou conversa) | G1 |
| **E-mails recebidos, finalizados, em andamento** | Meus E-mails ausente | G9 |
| **Agendamentos realizados** | Agenda de Serviços ausente | G9 |
| **Novos leads** | Regra em Proposta (`:373`) | G4 |
| **Receita prevista e receita fechada (R$)** | Sem definição de "prevista" e "fechada" | G4 |
| **Valor negociado (DSB-08)** | Sem definição | G4 |
| **Faixas do funil (10%)** | Regra em Proposta (`:372`) | G4 |
| **Comparação com período anterior** | Regra em Proposta (`:375`) | G3 |
| **Origem da conversa (todas as categorias)** | Campo inexistente, regra em Proposta | G5 |
| **Tags de conversão dos motivos** | BL-05 aberto | G6 |
| **Conversão e receita de Listas Inteligentes** | LST-11 e vínculo flow→lista ausentes | G9 |
| **Qualquer valor R$ sem `flow.value.view`** | Permissão (D3) | — (regra existente) |
| **Qualquer painel Saúde** | §7.3 item 6 | G7 |
| **Ranking de agentes e de fechamentos (ordem)** | Critério não definido | G8 |

**Recomendação final:** nenhuma das fatias F-D1..F-D8 deve sair de "Em construção" sem os itens da seção 5. A tela de Dashboards deve mostrar, para cada indicador, a origem do dado, o período e se há permissão. Se um item não tiver fonte, aparece como **"indisponível"**, não como zero.

---

## 8. Referências verificadas

| Referência | O que foi conferido |
|---|---|
| `AGENTS.md` (raiz) | Regras de trabalho, leitura obrigatória, proibições de deploy/publicação, sem dados reais |
| `docs/product/recursos-e-configuracoes.md` | DSB-01..09 (`:356-375`), inventário (`:10-40`), MK-79..82 (`:1441-1444`), §7.1 Fechado (`:1542`), §7.3 item 6 (`:1556`), §11.3 e §11.4 (`:1664-1682`) |
| `docs/product/proposta-configuracoes-e-permissoes.md` | §3.2, §3.4 PRM-R1..R11 (`:112-127`), §3.5 Dashboards (`:179-182`), fuso (`:45`) |
| `docs/architecture/PRODUCTION-READINESS-ROADMAP.md` | Linha "Dashboards" (`:40`), P8 (`:71`), regra de conclusão |
| `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` | Princípios (`:8-13`), aditivo Flows (`:125-135`), `flow.value.view` |
| `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` | DSB-01..09 "AUSENTE" (`:334-342`), F9 (`:593`), BL-05 (`:528`) |
| `PROJECT_STATE.md`, `TRACKING.md` | Estado de CONV-02/08 (`TRACKING.md:89`, `:103`); Flows sem marco concluído |
| `backend/migrations/0001_schema.sql` | `organizations.org_type` (`:13-14`), `conversations` (`:105-122`), `close_reasons` (`:96-103`), `messages` (`:136-147`) |
| `backend/migrations/0011_contact_first_interaction.sql` | `contacts.first_contact_at` e `contact_interactions` |
| `backend/migrations/0036_dsp_lst.sql` | `lst_lists`, `dsp_campaigns` com `status` e "único fato de execução local: simulated" (`:157-180`) |
| `backend/migrations/0040_flows_core.sql` | `flow_stages` (`:126-150`), `flows` (`:199-242`), `flow_timeline_events` (`:328`), chaves `flow.*` (`:1-40`) |
| `backend/src/permissions.ts` | Catálogo e `flow.value.view` (`:21`, `:90`) |
| `backend/src/app.ts` | `visibility()` (`:149`), `levelSql()` (`:163`), `GET /api/conversations` (`:486`) |
| `backend/src/flows.ts` | `visibleSql` (`:192`), `GET /api/flows/summary` (`:851-887`), valores só com `flow.value.view` (`:309-310`, `:862`, `:879`, `:894`, `:967`) |
| `backend/src/contact-status-automation.ts` | Única automação de inatividade (contato) |
| `backend/src/dsp-lst.ts` | Métricas (`:834`) |
| `frontend/src/shell.tsx` | Menu, `dashboards` `implemented: false` (`:19`, `:56`) |
| `docs/contracts/` | `LOCAL-FLOWS.md` **ausente**, citado em `0040` e na spec de Flows |
| `backend/test/` | Sem `dashboards.test.ts` e sem `flows.test.ts` |
| `artifacts/qa/` | Sem QA de Dashboards nem de Flows |

---

## 9. Pontos para revisão do coordenador

1. **Divergência de estado de Flows:** o roteiro (`PRODUCTION-READINESS-ROADMAP.md`, linha Flows) diz "Sem módulo", mas `backend/migrations/0040_flows_core.sql` e `backend/src/flows.ts` existem (não commitados). Recomendo tratar como **em andamento, sem aceite**, até haver commit, teste e contrato.
2. **Gap map F9 (`PRODUCTION-READINESS-GAP-MAP.md:593`)** sugere calcular TME/TMR/TMA com dados atuais. Corrigir ou decidir G1.
3. **Permissão de página (G0):** o item ✔ "Acessar páginas" não tem chave. Decidir antes de qualquer rota.
4. **"Ver valores financeiros" (➕) × `flow.value.view`:** decidir se a permissão de dashboard é separada (PRM-R10).
5. **DSB-09 altera `conversations`**, que é a tabela central de P2. Não agendar antes de P2.
6. **Não converti nenhuma regra de Proposta em requisito** e não criei chave de permissão nova. Todas as propostas acima estão marcadas como gate.
