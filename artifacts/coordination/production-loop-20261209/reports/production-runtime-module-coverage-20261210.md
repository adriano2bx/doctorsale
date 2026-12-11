# Auditoria de cobertura runtime dos módulos DoctorSale

- **Data do relatório:** 2026-12-10 (nome solicitado pelo coordenador). Estado lido: últimas entradas de `PROJECT_STATE.md` e `TRACKING.md` até 2026-12-09 20:55-03.
- **Base:** HEAD `df75e95` (`main` = `origin/main`), com alterações locais não commitadas no workspace.
- **Modo:** somente leitura. Não foram executados testes, builds, servidores, Docker/Compose, instalação de dependências nem qualquer acesso ao volume `doctorsale-mvp-pgdata`, a `secrets/` ou a dados de paciente/cliente.
- **Referência visual:** `docs/references/DoctorSale_v2.6.1.html` com SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` (conferido, sem alteração). O mockup é referência e não comprova funcionamento.
- **Não é prontidão de produção.** Nenhuma conclusão abaixo declara prontidão global com base em build ou teste focal.

---

## 1. Resumo executivo

1. **Não há módulo com cobertura runtime completa no escopo integral.** Todos os módulos documentados têm recortes locais parciais, e vários requisitos *Validado* não têm nenhuma rota, tela ou schema localizado. `docs/readiness/2026-12-09-production-gates-reconciliation/report.md` (seção "Conclusão") diz que o DoctorSale não está pronto para produção, e `PROJECT_STATE.md` (linha 29 e seguintes) mantém "produção global parcial".
2. **Ausência total de runtime (com placeholder ou sem rota):** Agenda de Serviços (AGD-01 a 14, todos *Em validação (mockup)*), Copilot Business e Copilot/IA (CPB-01 a 33 e CONV-28 a 30, 42), Orçamento Inteligente/PDF (ORC-01 a 08), voz (CONV-16 a 19, 45, 46) e landpage das Listas (LST-09 a 11).
3. **Lacunas de requisitos *Validado* sem runtime:** CONV-12, 13, 14, 15, 20 a 23, 39, 40, 41; CTT-12, 13, 22, 27, 30; PRD-08 (excluir); EML-09, 10, 13, 15; FLW-12, 18; DSB-05 a 09.
4. **Recortes com evidência mais consistente (focal + E2E ou QA reportado):** Contatos e Empresas (CTT), Produtos (PRD, incl. arquivos PRD-05 em recorte local), Dashboards DSB-01 a 04, histórico CONV-37, respostas e status de entrega (CONV-26/27), fila local Meus E-mails (EML, sem provedor) e Chat Interno (CHT-01, somente texto).
5. **Evidência fraca ou contraditória:** Flows (aceite parcial por recorte, FLW-18 pendente), Listas/Disparos (somente simulação; DSP-03 sem aceite final registrado; LST-05 em execução em 2026-12-09 20:55), e o rascunho `reviews/approved-modules-gap-audit.md` (marcado DRAFT, com afirmações falsas; por exemplo, diz que Dashboards não tem arquivo, o que é contrariado por `backend/src/dashboards.ts`). Esse rascunho **não** foi usado como evidência.

---

## 2. Método, rótulos e critérios

### 2.1 Rótulos documentais (preservados literalmente)

Contagem feita a partir das tabelas de `docs/product/recursos-e-configuracoes.md` (REC), com awk sobre as linhas `| ID | ... | Status |`:

| Módulo (REC) | Linhas | Rótulos documentais |
|---|---|---|
| Conversas e Atendimentos (CONV) | 46 | Validado 42; Aplicado 3 (CONV-44 v2.1.0, CONV-45 e 46 v2.6.0); Substituído 1 (CONV-43) |
| Contatos & Empresas (CTT) | 30 | Validado 26; Aplicado 3 (CTT-28, 29, 30); Consolidado 1 (CTT-25) |
| Produtos e Serviços (PRD) | 12 | Validado 12 |
| Flows (FLW) | 27 | Validado 19; Aplicado 4 (FLW-21, 23, 26, 27); Em validação (mockup) 4 (FLW-20, 22, 24, 25) |
| Módulos de apoio | 2 | CHT-01 Aplicado (v2.1.0); COB-01 Aplicado (v2.2.0), com nota "Não é requisitada" |
| Listas Inteligentes (LST) | 15 | Validado 15 |
| Central de Disparos (DSP) | 12 | Validado 12 |
| E-mail "Meus E-mails" (EML) | 15 | Validado 14; Ajustado (v2.4.0) 1 (EML-11) |
| Orçamento Inteligente / PDF (ORC) | 9 | Validado 8; Sugestão ❓ 1 (ORC-09) |
| Copilot Business (CPB) | 33 | Validado 30 (inclui CPB-20 "Validado (futuro)"); Em validação (mockup) 1 (CPB-31); Consolidado 1 (CPB-03); Removido 1 (CPB-26) |
| Dashboards · Business (DSB) | 9 | Validado 9 |
| Agenda de Serviços · Business (AGD) | 14 | Em validação (mockup) 13; Removido 1 (AGD-04). Cabeçalho do módulo: "em construção" |

Proposta de configurações (`docs/product/proposta-configuracoes-e-permissoes.md`): marcadores ✔ (pedido do usuário), ➕ (sugestão, não aprovada) e ⚠ (divergência). Decisões C-01 a C-16 (seção 5) estão marcadas como Aprovado, Decidido, Mantido ou Resolvido. As sugestões ➕ **não** são requisitos aprovados e não são promovidas aqui.

Termos usados para o estado de decisão: *Validado*, *Aplicado*, *Ajustado*, *Em validação (mockup)*, *Sugestão ❓*, *Proposta* (➕), *Divergência* (⚠), *Pendente*, *Gated* (depende de integração, decisão ou autorização externa, conforme `PROJECT_STATE.md`).

### 2.2 Cobertura runtime

- **completo:** comportamento do requisito existe em rota/tela, sem lacuna citada por nenhuma fonte, e com teste localizável. Nenhum módulo inteiro atinge esse critério.
- **parcial:** rota, tela ou schema existe, mas há lacuna citada ou só um recorte local foi evidenciado.
- **ausente:** nenhuma rota, tela ou schema localizado, ou placeholder explícito.
- **não verificável:** só há relato em documento de acompanhamento, sem artefato localizável nesta leitura, ou o item não foi verificado item a item.

### 2.3 Distinção de evidência

- **Teste focal:** um arquivo ou subconjunto (ex.: `backend/test/flows.test.ts` 14/14 reportado).
- **Cobertura integral:** suíte completa, ambiente completo ou jornada ponta a ponta com todos os módulos. A última suíte backend integral reportada é 406/406 em Node 22 (`PROJECT_STATE.md` linha 39, reconciliação 20:24-03; `artifacts/qa/backend-suite-post-eml-acl-20261210/REPORT.md`). O último E2E integral reportado é `verify-local` com 80 aprovados, 0 falhas e 2 skips em 2026-12-08 (`docs/qa/VERIFY-LOCAL-QA.md`). Não foi repetido após as alterações de 2026-12-09.
- **QA reportado ≠ reexecutado:** todo resultado de QA citado abaixo vem de documento ou relatório. Não foi reexecutado nesta auditoria.

---

## 3. Matriz por módulo

| Módulo | Classificação documental | Cobertura runtime | Evidências localizadas (caminhos e símbolos) | Principais lacunas | Dependências e gates |
|---|---|---|---|---|---|
| **Conversas e Atendimentos (CONV)** | 42 Validado; 3 Aplicado; 1 Substituído | **parcial** | `backend/src/app.ts`: `GET /api/conversations` (553), `GET /:id` (592), `POST /:id/accept` (653), `POST /:id/messages` (717), `simulated-reply` (727), `simulated-delivery` (738), `retry` (772), `POST /:id/close` (799), `timeline` (829), `requisition` GET/PUT (978, 1012), `transfer` (1898), `transfer-targets` (2357); presença/pausa (499–511); `frontend/src/Atendimento.tsx`; `backend/src/distribution.ts` (CONV-08); `backend/src/personal-quick-replies.ts` (CONV-25); `backend/src/company-quick-replies.ts:17` (CONV-24); testes `tests/e2e/conversation-message-replies.test.mjs`, `conversation-delivery-status.test.mjs`, `conv37-history-search*.test.mjs`, `conversation-transfer-availability.test.mjs`, `canais-atendimento.test.mjs`, `journey.test.mjs` | Sem início de conversa pelo agente (CONV-03); transferência só para usuário ou fila do mesmo canal (`app.ts:1933`), sem CONV-12 (pendente), CONV-13 (troca de canal); sem encaminhamento de contato/mensagem (CONV-14/15); sem mídia (CONV-20 a 23); sem e-mail a partir da conversa (CONV-41); sem encerramento em lote (CONV-40); encerramento exige status `em_atendimento` e responsável (`app.ts:806–810`), sem CONV-39 localizado; CONV-36 sem vínculo de tag à conversa (`tags.ts:9` só cataloga o tipo `conversation`); CONV-09 pendente de modelo (TRACKING: fila pertence a um canal); CONV-10 sem distribuição para gerente localizada; CONV-02 sem configuração de motivo/duração/aprovação da pausa (PROJECT_STATE 2026-12-07) | Gate para envio real por canal (BL-08/BL-10); decisão de modelo de roteamento (CONV-09); armazenamento de mídia (mesmo padrão de PRD-05, com gate de antimalware e retenção) |
| **Contatos & Empresas (CTT)** | 26 Validado; 3 Aplicado; 1 Consolidado | **parcial** | `frontend/src/Contatos.tsx`, `frontend/src/Empresas.tsx`; `backend/src/contact-companies.ts` (CTT-07, 23, 24; campos `website/linkedin/instagram/facebook` em `:46`); `contact-activities.ts` (CTT-21); `contact-activity-reminders.ts`; `contact-timeline.ts` (CTT-20); `contact-status-automation.ts` (CTT-16); `contact-tags.ts` (CTT-17/29); `contact-qualification-options.ts` (CTT-09); migrations 0009–0029; testes `tests/e2e/contact-search*.test.mjs`, `contact-filters.test.mjs`, `contact-drawer-ui.test.mjs`, `company-search.test.mjs`, `company-professional.test.mjs`, `contact-list-create-flow*.test.mjs`, `contact-health.test.mjs`, `contact-marketing-consent.test.mjs`, `contact-change-history.test.mjs`, `contact-tags.test.mjs`; `backend/test/contact-timeline.test.ts` | Sem redes sociais do contato (CTT-12; só empresa); sem foto (CTT-13); sem documentos/OCR (CTT-22); sem importação, exportação ou lote (CTT-27); sem agendar serviço (CTT-30, depende de AGD); CTT-23 com linha do tempo só de atividades (PROJECT_STATE 2026-12-07); CTT-02 parcial (PROJECT_STATE 2026-12-08); CTT-10 sem peso e altura (P-12); CTT-20 com fontes indisponíveis e protocolo sem semântica (PROJECT_STATE 2026-12-08); CTT-05 não verificado item a item | Decisão de permissão para importar/exportar (proposta §3.5, marcada ➕); tecnologia de OCR (CTT-22); armazenamento de documentos e fotos; P-12 (peso/altura) |
| **Produtos e Serviços (PRD)** | 12 Validado | **parcial** | `backend/src/products.ts`: categorias e famílias (338–444), produtos CRUD e status (467–598), ajuste de estoque (620), regras de pagamento (663–676, 949–981), políticas de desconto (705–718, 1019–1074), aprovações de desconto (1092), simuladores (757, 1121), cross-selling (778–878), teto de desconto por perfil (898–917), soma de descontos (`apply_rule='sum'`, `:1177`), arquivos (16–21 tipos e MIME; 253–312); migrations 0032–0035; `frontend/src/Products.tsx`; testes `backend/test/products*.test.ts` (products, products-integration, products-rules, products-validation, products-files) e `tests/e2e/products-price-ui.test.mjs`, `products-drawer-ui.test.mjs`, `products-files*.test.mjs` | **Excluir (PRD-08) ausente**: não há `DELETE` em `products.ts` (só `status` em 598); PRD-08 exige inativar se em uso e excluir se nunca usado (C-07); teste de rota PostgreSQL de Produtos ausente (`reviews/products-focal-review-20261209.md`); PRD-05: sem antimalware, retenção, backup e storage real (PROJECT_STATE 18:35); foto e arquivos em UI mockada, sem API real (PROJECT_STATE 16:47) | Gates de storage e antimalware para arquivos reais (PRD-05); permissões de Produtos ainda não aprovadas (proposta §3.5 ➕; TRACKING.md linha 174, "Decisão para desbloquear Produtos e Serviços") |
| **Flows (FLW)** | 19 Validado; 4 Aplicado; 4 Em validação (mockup) | **parcial** | `backend/src/flows.ts`: configuração (590–757, `flow-definitions`, funis, etapas, checklist, motivos), flows (816–967), mover etapa (1080), checklist (1138–1170), atribuição (1021), tags (1052), timeline (1194), tarefas (1237–1330; `ACTIVITY_TYPES` em `:43`); `frontend/src/Flows.tsx` (`FlowTasks`, `TaskView = 'cards' \| 'list' \| 'calendar'` em `:1186`); testes `backend/test/flows.test.ts`, `tests/frontend/flows-tabs.test.mjs`, `tests/e2e/flows-ui-scenarios.test.mjs`, `flows-ui-validation.test.mjs`, `flows-ui-browser-qa.test.mjs`; QA `artifacts/qa/flows-ui-validation-20261209/REPORT.md` (22/22 reportado) e `artifacts/qa/flows-ui-full-matrix-20261210/` (S1–S7, 7/7 reportado) | **FLW-18 ausente** (sem gatilho de automação em `flows.ts`; task `task_e74fe0d72714` pendente de LST-05, `TRACKING.md`); **FLW-12 ausente** (sem rota de conversa iniciada a partir do flow; a busca por "conversa" em `flows.ts` não retorna ocorrência de ação); **FLW-20 ausente** (Minhas agendas, Em validação); FLW-22, 24, 25 (Em validação) sem anexos de checklist nem editar requisição/orçamento localizados; FLW-09 sem anexos, template, texto por IA nem alerta a grupos; FLW-10 (aprovação de atividade) não localizado; aceite UI do módulo ainda parcial (PROJECT_STATE 2026-12-09 17:18 e 20:19) | FLW-18 depende de LST-05 e de migration 0045 após 0044 (TRACKING 20:48); FLW-12 depende de CONV-03; FLW-20 depende de AGD |
| **Listas Inteligentes (LST)** | 15 Validado | **parcial** (simulação local, sem página pública) | `backend/src/dsp-lst.ts`: cabeçalho `:1–25` ("Nenhuma rota envia mensagem… Não há página nem rota pública"); listas CRUD (`/api/lst/lists`, 544–617), público (`/audience`, 648), duplicar (661), publicar com snapshot (695), encerrar (756); migrations 0036, 0039, 0044 (`lst_company_audience_filters`); `frontend/src/Dispatches.tsx`; testes `backend/test/dsp-lst.test.ts`, `tests/e2e/dispatches-lst-company-audience.test.mjs`; `docs/contracts/LOCAL-DSP-LST.md`; LST paginação aceita localmente (PROJECT_STATE 2026-12-09 16:22) | **Landpage, chat da landpage e pedido "Quero esta oferta" ausentes** (LST-09, 10, 11; `grep landpage` vazio em backend e frontend); LST-04 cross-selling na landpage não localizado em `dsp-lst.ts`; LST-06 envio real, link público e agendamento não implementados; LST-12 métricas nulas (sem evento persistido); LST-13 depende de Copilot (ausente); LST-05 (filtros de empresa) em execução: task `task_e5a737121dab` viva em 2026-12-09 20:55 (TRACKING); LST-14 e LST-15 não verificados item a item | Gate de exposição pública (TLS, proxy, GATE-04); gate de envio externo (BL-08/BL-10); consentimento e janela de 7 dias (`dsp-lst.ts` cabeçalho, realSendBlockedBy) |
| **Central de Disparos (DSP)** | 12 Validado | **parcial** (simulação) | `backend/src/dsp-lst.ts`: campanhas CRUD (777–837), duplicar (873), agendar (890), simular (918), lançar (935; grava só `simulated`, mensagem `NOT_SENT_MESSAGE` em `:31`), métricas nulas (984), destinatários (1019, `dsp.recipients.view` e `contact.read`); `frontend/src/Dispatches.tsx`; testes `backend/test/dsp-lst.test.ts`, `tests/e2e/dispatches-pagination-ui.test.mjs`, `dispatches-lst-company-audience.test.mjs` | **Envio real ausente por design** (gate). DSP-03 (campanhas ativas e encerradas): aceite focal limitado a busca e buckets, "sem fechar DSP/LST" (PROJECT_STATE linha 37, reconciliação 20:13-03); há registro de outcome `failed` na mesma Task (PROJECT_STATE linha 314). DSP-08 planilha e integração não localizadas (`grep planilha/csv` vazio); DSP-09 templates e variáveis, DSP-10 respostas por agente de IA e DSP-11 custo não localizados; DSP-12 não verificado | Gate de envio real (BL-08/BL-10); consentimento; provedor WhatsApp Oficial, Telegram e e-mail (fora de autorização) |
| **E-mail "Meus E-mails" (EML)** | 14 Validado; 1 Ajustado | **parcial** (fila local, sem provedor) | `backend/src/email-queue.ts` (cabeçalho `:1–12`: "provider-neutral, sem caixa real"; rotas `GET /api/email/queue` (97), `items/:id` (154), `read` (176), `close` (200), `tags` (87), `close-reasons` (77)); migration 0043 (grants por coluna); `frontend/src/EmailQueue.tsx`, `email-queue.css`; testes `tests/e2e/email-queue.test.mjs`, `email-queue-mobile-layout.test.mjs`, `contact-similarity.test.mjs` (EML-14); contrato `docs/contracts/LOCAL-EMAIL-QUEUE.md`; QA reportado: browser 14/14, DB 48/48 (TRACKING 20:35) | **Entrada automática por provedor ausente**: itens entram só por `insertEmailFixture` (`email-queue.ts:12`, uso exclusivo de teste); **EML-11 (contas Zernio, Google, Microsoft, IMAP) ausente** (`grep zernio/imap` sem rota); **EML-13 (Novo e-mail) e EML-09/10 (responder, compor, anexos) sem rota de envio**; **EML-15 (busca por texto) ausente** (rota `GET /api/email/queue` aceita só `view`, `read` e `tagId`, `email-queue.ts:97–110`); EML-12 coletivas ausentes (só caixa individual do dono, `:4–6`); EML-14 com `pg_trgm` depende de decisão arquitetural | Gate: provedor de e-mail (Zernio) e credenciais (não configurados, sem autorização); decisão de `pg_trgm` (PROJECT_STATE, EML-14); PRM-R3 (não promovida) |
| **Orçamento Inteligente e PDF (ORC)** | 8 Validado; 1 Sugestão ❓ | **ausente** | Sem rota em `backend/src` (`grep orcamento\|budget\|quote` sem rota); "Requisição e Orçamento" aparece como *Em construção* em `frontend/src/App.tsx:210`; o PDF tem `grep pdf` vazio no runtime | Todo o módulo. ORC-06 depende de requisição e Copilot. ORC-03 e ORC-07 dependem de landpage pública e de gerador de PDF (decisão técnica) | Gate de exposição pública; decisão de gerador de PDF; ORC-09 é Sugestão ❓ e não entra no escopo aprovado |
| **Copilot Business (CPB)** | 30 Validado; 1 Em validação; 1 Consolidado; 1 Removido | **ausente** | `frontend/src/App.tsx:218` ("Copilot e IA", *Em construção*); `grep copilot` em `backend/src` sem ocorrência. Somente a requisição existe (CPB-10 parcial): `app.ts:978, 1012` (requisição GET/PUT) e `Atendimento.tsx` (Editar/Salvar, `:455, 620, 646`) | Todo o Copilot (painel, consultas, catálogo, estoque, pagamento, disponibilidade, Agendar, Lista Inteligente, sugestão de oferta, Pergunte à IA). CPB-27 (categorias de requisição) não localizado; CPB-31 Em validação | Gate de IA/provedor (não configurado); gate de integração ERP e estoque; CPB-20 é "Validado (futuro)" e depende de ERP; decisão de base de conhecimento |
| **Dashboards · Business (DSB)** | 9 Validado | **parcial** (DSB-01 a 04) | `backend/src/dashboards.ts`: cabeçalho `:1` ("DSB-01/02/03/04"); rotas `GET /api/dashboards/attendance` (73), `/attendance/rankings` (290), `/attendance/series` (397), `/conversion` (539); `appointmentsScheduled` marcado `unavailable` (`:564`); `frontend/src/Dashboards.tsx`, `dashboards.css`; testes `backend/test/dashboards.test.ts`, `tests/e2e/dashboards-rankings-see-all.test.mjs`; QA `docs/qa/DASHBOARDS-BUSINESS-BACKEND-QA.md` | **DSB-05 a 08 (Vendas) ausentes**: sem rota ou campo de oportunidades, receita ou funil em `dashboards.ts` (busca por `sales/funnel/receita/revenue` no backend sem ocorrência); **DSB-09 (origem da conversa) ausente** (sem campo de origem em `dashboards.ts`); DSB-02 e DSB-03 parciais (agendamentos indisponíveis; oportunidades não localizadas no arquivo). DSB-04: top 10 e "Ver todos" aceitos focal (PROJECT_STATE 20:48). Regras de cálculo da seção "Regras de cálculo (proposta)" do REC são **proposta**, não requisito | Dependência de Flows (valores e etapas) e de `flow.value.view`; dependência de AGD para agendamentos; DSB-09 depende de registro de origem na abertura do protocolo (contrato a definir) |
| **Agenda de Serviços · Business (AGD)** | 13 Em validação (mockup); 1 Removido | **ausente** | `frontend/src/shell.tsx:59` (`agenda`, `implemented: false`) e `shell.tsx:232` (placeholder "Em validação · FLW-20"); sem rota de agenda em `backend/src` (ocorrências de "agenda" são de atividades de contato e de flows) | Todo o módulo. Não promover: o rótulo permanece *Em validação (mockup)* (`docs/product/recursos-e-configuracoes.md`, seção Agenda). Existe auditoria técnica de contrato em `reviews/agd-business-technical-contract-audit-20261210.md` (leitura, não aceite) | Decisão de validação do módulo; contrato técnico; permissões de agenda (AGD-12) |
| **Chat Interno (CHT-01)** | Aplicado (v2.1.0) | **parcial** (texto 1:1) | `backend/src/internal-chat.ts` (cabeçalho `:1–12`; rotas `/api/chat/participants` (181), `/threads/:peerId/messages` (190, 227)); `frontend/src/InternalChat.tsx`; `backend/test/internal-chat.test.ts`; `docs/contracts/LOCAL-INTERNAL-CHAT.md`; QA `artifacts/qa/internal-chat-ui-browser-qa-20261209/REPORT-BROWSER-2026-12-09.md` (5 cenários NOT RUN para erro visual, paginação e notificações) | **Mídia ausente**: o contrato local exclui áudio, arquivos, fotos, imagens e vídeos, que o REC lista como requisito aplicado. Divergência já registrada (PROJECT_STATE linha 391: "CHT-01 mantém conflito") e não resolvida | Decisão sobre mídia no chat interno; armazenamento |
| **Cobranças (COB-01)** | Aplicado (v2.2.0), com nota "Não é requisitada" | **ausente** (esperado) | Nenhuma tela, rota ou tabela localizada (`grep -i cobran` em `frontend/src` e `backend/src` sem ocorrência útil) | Nenhuma: o próprio REC diz que não é requisitada, não tem configurações e não se integra | Não há ação. Não tratar como lacuna |
| **Usuários e Acesso / Permissões (proposta §3)** | Aprovado: C-01, C-02, C-14, C-15; Decidido: C-16; ➕ demais regras (PRM-R1 a R11) | **parcial** | `backend/src/access-policy.ts`, `access-scope.ts`, `permissions.ts`; rotas `/api/access/*` (`app.ts`); `frontend/src/Acesso.tsx`; testes `backend/test/access-policy.test.ts`, `access-routes.test.ts`, `tests/e2e/acesso-usuarios.test.mjs`, `last-master-concurrency.test.mjs`, `sensitive-hidden.test.mjs`; migration 0004; QA `docs/qa/ACESSO-USUARIOS-QA.md`; PRM-R6 aceito tecnicamente local (PROJECT_STATE, "Coordenação paralela de prontidão") | Regras PRM-R8 (derrubar sessões), PRM-R9 (inativação e redistribuição), PRM-R10 (dados sensíveis, parcialmente via `contact.sensitive.read`), PRM-R7 (auditoria de liberações especiais) e a matriz completa de permissões (proposta §3.5 ➕) não verificadas item a item; convite e identidade sem decisão | BL-01/R6 (aprovação); identidade (IdP, 2FA, convite, senha) e P-05/P-06 (gates) |
| **Configurações (seções de apoio)** | Mistura de Aprovado (C-xx), ➕ (sugestão) e ⚠ (divergência) | **parcial** | Seções com tela: Sobre a Empresa (`SobreEmpresa.tsx`, `sobre-empresa.test.mjs`), Canais (`CanaisAtendimento.tsx`, `channels.ts`, `canais-atendimento.test.mjs`), Atendimento (filas e distribuição), Tags (`tags.ts`, `Tags.tsx`, `contact-tags.test.mjs`), Atividades (`activity-types.ts`, `ActivityTypeSettings.tsx`, `activity-types.test.mjs`), Listas de contatos (`contact-qualification-options.ts`, `ContactQualificationSettings.tsx`); `frontend/src/App.tsx:196–222` | Marcadas *Em construção* em `App.tsx`: Templates (202), Contatos e Empresas (207), Produtos e Serviços (208), Requisição e Orçamento (210), Agendas (214), Central de Disparos (215), Copilot e IA (218), Integrações (219), Segurança e auditoria (220). Canais: provedores externos desconectados (PROJECT_STATE 2026-12-07). Aplicação de tags por tipo pendente (App.tsx:203). Prioridade e política de pausa pendentes | Templates dependem de aprovação de canal (externo); Integrações (gate de integração externa); Segurança e auditoria (gate de hosting/retenção) |

---

## 4. Lacunas por requisito (itens verificados)

Notação: **A** = ausente (nenhuma rota/tela/schema localizado); **P** = parcial; **I** = implementado no recorte local; **NV** = não verificado item a item nesta leitura.

### 4.1 Conversas e Atendimentos

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| CONV-01 | Validado | P | Login/logout em `app.ts` (`/api/auth/login`, `/logout`); `auth-invalid-cookie.test.mjs`; `auth-hardening.test.ts` |
| CONV-02 | Validado | P | Presença e pausa em `app.ts:499–511` (`available` / `paused`); timer visual (TRACKING 2026-12-07); motivo, duração e aprovação de pausa pendentes |
| CONV-03 | Validado | A | Não há rota para o agente iniciar conversa; a entrada é simulada (`POST /api/channels/simulated/inbound`) |
| CONV-04 | Validado | I | `POST /api/conversations/:id/accept` (`app.ts:653`) |
| CONV-05 | Validado | NV | Sem teste específico localizado |
| CONV-06 | Validado | P | Reativação de contato inativo ao iniciar conversa (`contact-status-automation.ts`, CTT-16); sem evidência de fluxo de conversa |
| CONV-07 | Validado | NV | Não localizado |
| CONV-08 | Validado | I | `backend/src/distribution.ts`; `canais-atendimento.test.mjs`; QA `docs/qa/CANAIS-ATENDIMENTO-QA.md` |
| CONV-09 | Validado | P | Modelo fila→canal sem solução para fila preferencial (TRACKING, "Resolver modelo de roteamento de CONV-09") |
| CONV-10 | Validado | NV | Gerente é atribuído no cadastro (migration 0023; `contact-account-manager.test.mjs`); distribuição para o gerente não localizada em `distribution.ts` |
| CONV-11 | Validado | P | `app.ts:1898–1934`: usuário ou fila do mesmo canal; `conversation-transfer-availability.test.mjs` |
| CONV-12 | Validado | A | Sem destino "pendente" em `transfer`; status `pendente` sem ocorrência em `app.ts` |
| CONV-13 | Validado | A | `app.ts:1933` exige fila do mesmo canal |
| CONV-14 | Validado | A | Sem rota de encaminhamento de contato |
| CONV-15 | Validado | A | Sem rota de encaminhamento de mensagem (`encaminh` só aparece em `seed.ts`) |
| CONV-16 a 19 | Validado | A | Voz SIP, WhatsApp Call, URA e texto durante ligação: `channels.ts:14` só cataloga a chave `sip` |
| CONV-20 a 23 | Validado | A | Sem upload ou mídia em conversas (`attachment\|upload` só em `products.ts` e `app.ts:286`, ligado a produtos) |
| CONV-24 | Validado | I | `company-quick-replies.ts:17` (rota por conversa) e `company-quick-replies.test.mjs` |
| CONV-25 | Validado | I | `personal-quick-replies.ts`; `personal-quick-replies.test.mjs` |
| CONV-26 | Validado | I | Citação em `conversation-message-replies.test.mjs`; QA `CONVERSATION-MESSAGE-REPLIES-QA.md` |
| CONV-27 | Validado | I | `app.ts:738, 772`; `conversation-delivery-status.test.mjs` |
| CONV-28 a 30, 42 | Validado | A | Copilot ausente |
| CONV-31 a 33 | Validado | NV | Sem gatilho de flow localizado a partir da conversa (`flows.ts` não tem a ação de iniciar a partir da conversa) |
| CONV-34 | Validado | A | Copilot ausente |
| CONV-35 | Validado | P | Requisição: `app.ts:978, 1012`; UI com Editar e Salvar (`Atendimento.tsx:455, 620, 646`) |
| CONV-36 | Validado | P | Catálogo de tags do tipo `conversation` (`tags.ts:9`); não há rota para aplicar tag à conversa |
| CONV-37 | Validado | I | `app.ts:829`; `conv37-history-search.test.mjs`; `conv37-history-search-ui.test.mjs`; E2E 3/3 e UI 1/1 (PROJECT_STATE 2026-12-08, reportado) |
| CONV-38 | Validado | P | `app.ts:799–812` exige motivo, status `em_atendimento` e responsável |
| CONV-39 | Validado | A | Encerrar na fila de entrada: `app.ts:806` só aceita `em_atendimento` |
| CONV-40 | Validado | A | Sem rota de encerramento em lote |
| CONV-41 | Validado | A | Sem e-mail a partir da conversa (depende de EML com provedor) |
| CONV-43 | Substituído | — | Substituído por CONV-44 |
| CONV-44 | Aplicado (v2.1.0) | P | Requisição com Editar e Salvar na UI |
| CONV-45 / 46 | Aplicado (v2.6.0) | A | Painel PABX e encerramento obrigatório da ligação: sem runtime |

### 4.2 Contatos e Empresas

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| CTT-01 a 04, 06, 26 | Validado | P | `Contatos.tsx`, `Empresas.tsx`; `contact-search*.test.mjs`; `contact-filters.test.mjs`; `contact-drawer-ui.test.mjs`; QA `docs/qa/CONTACT-SEARCH-QA.md` |
| CTT-02 | Validado | P | Lista e cards (`contact-results-views.test.mjs`); PROJECT_STATE 2026-12-08 registra CTT-02 parcial |
| CTT-05 | Validado | NV | Filtros de empresa (gerente, relacionamento, status) não verificados item a item |
| CTT-07 | Validado | I | `contact-companies.ts`; `company.test.ts`; `company-search.test.mjs` |
| CTT-08 | Validado | P | Campos de contato (`contact-activities`, nascimento migration 0022, gerente migration 0023) |
| CTT-09 | Validado | I | `contact-qualification-options.ts`; migrations 0010–0013; `contact-qualification-options.test.mjs` |
| CTT-10 | Validado | P | Convênio, sexo e idade (migration 0028; `contact-health.test.mjs`); peso e altura pendentes (P-12) |
| CTT-11 | Validado | I | Migration 0021; `company-professional.test.mjs` |
| CTT-12 | Validado | A (contato) | Sem redes sociais do contato. Só a empresa tem `website`, `linkedin`, `instagram`, `facebook` (`contact-companies.ts:46`) |
| CTT-13 | Validado | A | Sem foto de contato (`grep foto/photo` em `contact*.ts` vazio) |
| CTT-14 | Validado | I | Migration 0020; `contact-marketing-consent.test.mjs` |
| CTT-15 | Validado | P | Migration 0011 (primeiro contato, remoção manual com histórico) |
| CTT-16 | Validado | I | Migration 0015; `contact-status-automation.ts`; `contact-status-automation.test.mjs`. Atividades agendadas não consideradas (TRACKING) |
| CTT-17 | Validado | I | Migration 0009; `contact-tags.ts`; `contact-tags.test.mjs` |
| CTT-18 | Validado | P | Gerente de contas (migration 0023); fila preferencial pendente (CONV-09) |
| CTT-19 | Validado | P | `contact-list-create-flow.test.mjs` (criar flow a partir do contato); FLW-12 ausente |
| CTT-20 | Validado | P | `contact-timeline.ts`; `contact-timeline-filters.test.mjs`; `backend/test/contact-timeline.test.ts`; fontes indisponíveis e protocolo sem semântica (PROJECT_STATE 2026-12-08) |
| CTT-21 | Validado | I | Migrações 0025, 0027, 0031; `contact-activities.ts`; `contact-activities.test.mjs`; envio por canal gated (BL-08/BL-10) |
| CTT-22 | Validado | A | Sem documentos nem OCR em `contact*.ts` e `company*.ts` (`grep document\|ocr` vazio) |
| CTT-23 | Validado | P | `contact-companies.ts`; linha do tempo só com atividades (PROJECT_STATE 2026-12-07) |
| CTT-24 | Validado | NV | Navegação contato↔empresa: `company-professional.test.mjs` (NV item a item) |
| CTT-25 | Consolidado | — | Consolidado em CTT-01 e CTT-08 |
| CTT-27 | Validado | A | Sem rota de importação, exportação ou ações em lote de contatos |
| CTT-28 | Aplicado (v2.1.0) | P | Tipo `professional` no catálogo de tags (`tags.ts:9`); aplicação no card não verificada |
| CTT-29 | Aplicado (v2.1.0) | I | Migration 0009; `contact-tags.test.mjs` |
| CTT-30 | Aplicado (v2.1.0) | A | Agendar serviço depende de AGD (ausente) |

### 4.3 Produtos e Serviços

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| PRD-01, 02 | Validado | P | `products.ts` (listagem, categorias e famílias); `products-services.test.mjs` |
| PRD-03, 04 | Validado | P | CRUD em `products.ts` (`POST/PUT /api/products`); SKU obrigatório para produto e único por organização (decisão delegada de 2026-12-09) |
| PRD-05 | Validado | P (recorte local) | `products.ts:16–21, 253–312`; migration 0032; `products-files.test.ts`, `products-files-browser.test.mjs`, `products-files-storage-qa.test.mjs`; aceite focal em storage local (PROJECT_STATE 18:35). Antimalware, retenção, backup e storage real são gates |
| PRD-06 | Validado | P | `products.ts:778–878`; cross-sell no drawer, aceite focal (PROJECT_STATE 19:01) |
| PRD-07 | Validado | P | Ajuste de estoque `products.ts:620`; alerta de estoque baixo não verificado |
| PRD-08 | Validado | P (inativar) / A (excluir) | `products.ts:598` (status); sem `DELETE` de produto. C-07 exige exclusão só se nunca usado |
| PRD-09 | Validado | I | Regras de pagamento `products.ts:663–676, 949–981`; migrações 0033–0034 |
| PRD-10 | Validado | I | Políticas de desconto `products.ts:705–718, 1019–1074` |
| PRD-11 | Validado | I | `products.ts:1177` (`apply_rule='sum'`) |
| PRD-12 | Validado | I | `products.ts:757, 1121` (simuladores); `products-integration.test.ts` |

### 4.4 Flows

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| FLW-01 | Validado | I (recorte) | Abas Oportunidades, Processos e Minhas tarefas; aceite focal de navegação (PROJECT_STATE 20:19; 35/35 reportado) |
| FLW-02 a 08 | Validado | P | `flows.ts` (`/api/flows`, `/summary`, `/move`, checklist); `flows-ui-*.test.mjs` |
| FLW-09 | Validado | P | `flow_tasks` com `activity_type` (`flows.ts:43, 1281–1304`); sem anexos, template nem alerta a grupos |
| FLW-10 | Validado | NV | Aprovação de atividade não localizada (só `complete` e `reopen`, `flows.ts:1312–1330`) |
| FLW-11 | Validado | I | `flows.ts:1194` (timeline com origem) |
| FLW-12 | Validado | A | Sem iniciar conversa a partir do flow |
| FLW-13, 14 | Validado | P | `flows.ts:894` (POST), `:967` (PATCH) |
| FLW-15, 16, 17 | Validado | P | `flow-tasks` (`flows.ts:1237–1330`); cards, lista e calendário (`Flows.tsx:1186`) |
| FLW-18 | Validado | A | Sem automação entre flows; task pendente de LST-05 (TRACKING 20:48) |
| FLW-19 | Validado | P | `flow-definitions` (`flows.ts:596–757`) |
| FLW-20 | Em validação (mockup) | A | Minhas agendas depende de AGD |
| FLW-21 | Aplicado (v2.1.0) | I | `Flows.tsx:1186` (cards, lista, calendário) |
| FLW-22, 24, 25 | Em validação (mockup) | NV | Não localizados no runtime |
| FLW-23, 26, 27 | Aplicado (v2.3.1) | P | Tags do flow (`flows.ts:1052`); % de evolução por etapa; card do flow |

### 4.5 Listas Inteligentes e Central de Disparos

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| LST-01 a 03 | Validado | P | `dsp-lst.ts:544–617`; itens (`:385–393`) |
| LST-04 | Validado | A | Cross-selling na landpage não localizado em `dsp-lst.ts` nem `Dispatches.tsx` |
| LST-05 | Validado | P (em execução) | Público por contato em `dsp-lst.ts:648`; filtros de empresa em migration 0044 e task `task_e5a737121dab` viva (TRACKING 20:55); aceite pendente |
| LST-06 | Validado | P | Publicação com snapshot (`:695`); envio real, link público e agendamento ausentes |
| LST-07 | Validado | P | Publicar grava snapshot; "dispara" é simulado (`:935`) |
| LST-08 | Validado | I | Duplicar (`dsp-lst.ts:661`) |
| LST-09 a 11 | Validado | A | Landpage, chat da landpage e pedido "Quero esta oferta": `dsp-lst.ts:14` ("Não há página nem rota pública") |
| LST-12 | Validado | P | Métricas nulas (sem evento persistido) |
| LST-13 | Validado | A | Depende de Copilot |
| LST-14, 15 | Validado | NV | Não verificados item a item |
| DSP-01, 02 | Validado | P | Painel e métricas (`dsp-lst.ts:984`) com campos nulos para entrega, leitura, clique e conversão |
| DSP-03 | Validado | P | Ativas e encerradas; aceite focal limitado a busca e buckets (PROJECT_STATE linha 37) |
| DSP-04 | Validado | P | Detalhe, pausar e encerrar não verificados item a item |
| DSP-05 | Validado | I | `dsp-lst.ts:1019` (destinatários, filtro por situação) |
| DSP-06, 07 | Validado | P | `dsp-lst.ts:777–837` (CRUD de campanha) |
| DSP-08 | Validado | P | Público por plataforma; planilha e integração não localizadas |
| DSP-09 | Validado | A | Templates, e-mail básico e avançado, variáveis e prévia não localizados |
| DSP-10 | Validado | A | Respostas por agente de IA não localizadas |
| DSP-11 | Validado | P | Agendar (`dsp-lst.ts:890`) e simular (`:918`); custo estimado não localizado |
| DSP-12 | Validado | NV | Campanhas vindas de Listas não verificadas item a item |

### 4.6 E-mail (Meus E-mails)

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| EML-01 | Validado | P | Fila local e filtros lidos e não lidos (`email-queue.ts:97–110`); entrada automática por provedor ausente |
| EML-02 | Validado | NV | Chave por e-mail do remetente (contact search by email) |
| EML-03 | Validado | P | Remetente não cadastrado (fluxo de similaridade, `contact-similarity.test.mjs`) |
| EML-04 | Validado | P | Unificação de contato com e-mail existente (`contact-similarity.test.mjs`) |
| EML-05 | Validado | I | Tipo Individual ou Coletivo (migration 0012; `contact-email-type.test.mjs`) |
| EML-06 | Validado | I | Encerrar com motivo e tag (`email-queue.ts:200`) |
| EML-07 | Validado | I | Filtro de enviados e encerrados (`email-queue.ts`, `VIEWS`) |
| EML-08 | Validado | I | Tags de e-mail (`email-queue.ts:87`) |
| EML-09 | Validado | A | Responder e compor dentro da conversa: sem rota de envio |
| EML-10 | Validado | A | Anexos, Flows e Copilot no e-mail: ausentes |
| EML-11 | Ajustado (v2.4.0) | A | Contas Zernio, Google, Microsoft e IMAP: sem rota (gate: provedor e credenciais) |
| EML-12 | Validado | P | Só caixa individual do dono (`email-queue.ts:4–6`); coletivas ausentes |
| EML-13 | Validado | A | Novo e-mail (De, Para, Cc, Cco): sem rota de envio |
| EML-14 | Validado | P | `contact-similarity.test.mjs` (`pg_trgm`); decisão arquitetural pendente |
| EML-15 | Validado | A | Busca por texto ausente em `GET /api/email/queue` (`email-queue.ts:97–110`) e na UI |

### 4.7 Dashboards · Business

| ID | Rótulo | Runtime | Evidência / lacuna |
|---|---|---|---|
| DSB-01 | Validado | P | `dashboards.ts:73` (atendimento: TME, TMR, TMA, encerrados, pendentes, inativos, e-mails); fórmulas não reverificadas |
| DSB-02 | Validado | P | `dashboards.ts:539` (leads); agendamentos indisponíveis (`:564`); oportunidades e receita não localizadas |
| DSB-03 | Validado | P | `dashboards.ts:397` (série de atendimento por hora); oportunidades por dia e mês não localizadas |
| DSB-04 | Validado | I (focal) | `dashboards.ts:290` (rankings com paginação e "Ver todos", aceite focal PROJECT_STATE 20:48) |
| DSB-05 a 08 | Validado | A | Vendas (oportunidades, receita, ranking de fechamento, funil) não localizados no backend |
| DSB-09 | Validado | A | Origem da conversa não localizada em `dashboards.ts` |

---

## 5. Fluxos críticos para uso ponta a ponta

"Focal" = arquivo ou subconjunto. "Integral" = suíte completa ou ambiente completo, com a ressalva de que a última integral é anterior às alterações de 2026-12-09.

| # | Fluxo | Requisitos | Testes focais localizados | Evidência integral ou QA (reportado) | Situação |
|---|---|---|---|---|---|
| F1 | Login, sessão e menu por permissão | CONV-01; PRM-R1, R2 (proposta) | `backend/test/auth-hardening.test.ts`, `access-policy.test.ts`; `tests/e2e/auth-invalid-cookie.test.mjs`, `shell-module-permissions-ui.test.mjs` | Suíte backend 406/406 (2026-12-09, reportado) | Parcial |
| F2 | Atendimento de entrada simulada: aceitar, responder, status, encerrar | CONV-04, 27, 38; CONV-03 (parcial: só entrada) | `tests/e2e/journey.test.mjs`, `conversation-delivery-status.test.mjs`, `conversation-message-replies.test.mjs` | Jornada 14/14 (PROJECT_STATE 2026-12-07, reportado) | Parcial. Não há início de conversa pelo agente |
| F3 | Transferência de conversa | CONV-11 | `tests/e2e/conversation-transfer-availability.test.mjs` | Não reexecutado | Parcial. CONV-12, 13 ausentes |
| F4 | Distribuição automática | CONV-08 | `tests/e2e/canais-atendimento.test.mjs`, `backend/test/channels.test.ts` | QA `docs/qa/CANAIS-ATENDIMENTO-QA.md` (reportado) | Parcial. CONV-09 e CONV-10 pendentes |
| F5 | Histórico do contato | CONV-37; CTT-20 | `tests/e2e/conv37-history-search*.test.mjs`, `contact-timeline-filters.test.mjs`; `backend/test/contact-timeline.test.ts` | `docs/qa/CONTACT-TIMELINE-QA.md` (CTT-20 10/10, reportado) | Parcial. Fontes indisponíveis |
| F6 | Contato e empresa: cadastro, busca, edição, vínculo | CTT-01 a 07, 26, 29 | `contact-search.test.mjs`, `contact-filters.test.mjs`, `contact-drawer-ui.test.mjs`, `company-search.test.mjs`, `company-professional.test.mjs`, `contact-list-create-flow*.test.mjs` | `docs/qa/CONTACT-*.md`; `artifacts/qa/contact-mobile-edit-empty-20261209/` (citado em PROJECT_STATE) | Parcial. CTT-27 ausente |
| F7 | Produtos: cadastro, preço, regras, descontos, simulador | PRD-01 a 04, 06, 07, 09 a 12 | `backend/test/products.test.ts`, `products-integration.test.ts`, `products-rules.test.ts`, `products-validation.test.ts`; `tests/e2e/products-price-ui.test.mjs`, `products-drawer-ui.test.mjs` | `docs/qa/PRODUCTS-SERVICES-QA.md` (125/125 reportado, 2026-12-09) | Parcial. PRD-08 excluir ausente |
| F8 | Arquivos do item | PRD-05 | `backend/test/products-files.test.ts`; `tests/e2e/products-files*.test.mjs` | Aceite focal em storage local (PROJECT_STATE 18:35) | Parcial local. Gates de storage real e antimalware |
| F9 | Flows: kanban, card, checklist, tarefas | FLW-01 a 17 | `backend/test/flows.test.ts` (14/14, reportado); `tests/frontend/flows-tabs.test.mjs`; `tests/e2e/flows-ui-*.test.mjs` | `artifacts/qa/flows-ui-full-matrix-20261210/` (S1–S7, reportado); PROJECT_STATE "Flows parcial" | Parcial |
| F10 | Flow automático e início a partir de conversa ou flow | FLW-12, FLW-18; CONV-31 a 34 | Nenhum | Nenhum | **Ausente** |
| F11 | Listas Inteligentes (público, publicação, duplicar, encerrar) | LST-01 a 03, 05 a 08, 12 | `backend/test/dsp-lst.test.ts`; `tests/e2e/dispatches-lst-company-audience.test.mjs` | LST paginação 97/97 (PROJECT_STATE 2026-12-09 16:22, reportado) | Parcial. LST-05 em execução |
| F12 | Central de Disparos (simulação) | DSP-01 a 11 | `backend/test/dsp-lst.test.ts`; `tests/e2e/dispatches-pagination-ui.test.mjs` | DSP-03 com aceite focal limitado (PROJECT_STATE linha 37) | Parcial. Envio real bloqueado por gate |
| F13 | Landpage da lista e pedido do cliente | LST-09 a 11; ORC-03, 04, 07 | Nenhum | Nenhum | **Ausente** (gate de exposição pública) |
| F14 | Meus E-mails (fila local) | EML-01, 06 a 08, 14 | `tests/e2e/email-queue.test.mjs`, `email-queue-mobile-layout.test.mjs`, `contact-similarity.test.mjs` | Browser 14/14 e DB 48/48 (TRACKING 20:35, reportado) | Parcial. Sem provedor; entrada só por fixture |
| F15 | Dashboards Business (atendimento e conversão) | DSB-01 a 04 | `backend/test/dashboards.test.ts`; `tests/e2e/dashboards-rankings-see-all.test.mjs` | Focal 73/73 (PROJECT_STATE 20:48, reportado) | Parcial. DSB-05 a 09 ausentes |
| F16 | Chat interno (texto) | CHT-01 | `backend/test/internal-chat.test.ts` | QA browser com 5 cenários NOT RUN | Parcial. Mídia não suportada no contrato local |
| F17 | Acesso e usuários, persistência e segurança | Proposta §3; PRM-R6; GATE-02/03/04 | `tests/e2e/acesso-usuarios.test.mjs`, `last-master-concurrency.test.mjs`, `security.test.mjs`, `proxy-security-headers.test.mjs`, `persistence.test.mjs` | `verify-local` 2026-12-08 (80 aprovados, 2 skips); persistence 1/1 (reportado) | Parcial. Gates de identidade e hosting |
| F18 | Agenda, Copilot, Orçamento, voz | AGD-01 a 14; CPB; ORC; CONV-16 a 19, 45, 46 | Nenhum | Nenhum | **Ausente** |

---

## 6. Próximas fatias priorizadas (implementáveis no ambiente local)

Ordem por valor para o fluxo de atendimento, custo e independência de gate. Cada fatia usa apenas dados sintéticos e não envia nada a provedor externo. Quando a fatia depender de decisão de permissão ou de modelo de dados ainda não aprovado, isso é indicado e a fatia não deve avançar sem essa decisão.

| Prio | IDs | Escopo técnico sugerido | Dependências | Critérios de aceite mensuráveis | Limite |
|---|---|---|---|---|---|
| 1 | PRD-08 | `DELETE /api/products/:id` (ou equivalente): exclusão só se nunca usado; inativação se usado (C-07). Checagem de uso em `lst_list_items`, cross-sell e flows | Nenhuma | Teste: produto nunca usado → exclusão e sumiço na listagem; produto usado → 409 e inativação; isolamento por organização; UI com botão condicionado | Permissão de exclusão usa `products.*` já existente; sem nova permissão |
| 2 | CONV-03 | Rota `POST /api/conversations` para o agente iniciar conversa com contato, somente em canal simulado | Canal simulado existente | Teste: conversa criada, persistida, visível só ao permitido; 403 sem `conv.*`; 404 para contato de outra organização | Envio real continua gated |
| 3 | CONV-39, CONV-40 | Encerrar conversa na fila de entrada e encerramento em lote por fila (com motivo) | `close` existente (`app.ts:799`) | Teste: lote com resultado por item (sucesso e falha); sem permissão → 403; conversas de outra fila não afetadas; auditoria por item | Nenhum gate externo |
| 4 | CONV-12, CONV-13, CONV-14, CONV-15 | Transferência para "pendente", troca de canal e encaminhamento de contato e de mensagem | **Confirmar modelo de status e de canal** em `docs/architecture/MVP-LOCAL-DECISIONS.md` antes de implementar | Teste por caso: destino válido aceito, destino de outro canal recusado (ou aceito se a decisão permitir), histórico com "Transferida por…" (C-12) | Depende de decisão de modelo |
| 5 | EML-15 | Parâmetro `q` em `GET /api/email/queue` com `escapeLike` e busca por assunto, endereço e corpo, restrita à caixa do dono | Fila local (`email-queue.ts`) | Teste: busca não vaza itens de outros usuários; 390 px e 1440 px sem overflow (browser) | Sem provedor |
| 6 | DSB-05 a 08 | Rotas de Vendas (oportunidades geradas, fechadas, perdidas, receita, ranking e funil) a partir de Flows, com `dashboard.view` e `flow.value.view` | Flows (FLW-01 a 17) aceitos; **regras de cálculo ainda são proposta** (REC, "Regras de cálculo (proposta)") | Teste: valores somados por faixa de 10%; perdidas e canceladas fora do funil; 403 sem `flow.value.view` | Confirmar regras antes de codar |
| 7 | FLW-18 | Automação oportunidade ganha → processo (migration 0045 após 0044) | LST-05 concluída (task `task_e5a737121dab` viva); especificação em `artifacts/coordination/production-loop-20261209/specs/flw18-opportunity-won-start-process-20261210.md` | Teste: oportunidade ganha cria exatamente um processo (idempotente); sem duplicar em reexecução; permissões respeitadas | Ordem de migrations |
| 8 | FLW-12 | Iniciar conversa a partir do flow | Fatia 2 (CONV-03) | Teste: conversa criada com o contato do flow; flow fica vinculado | Canal simulado |
| 9 | CTT-27 | Importação e exportação de contatos (CSV) com validação por linha e minimização de campos sensíveis | **Decisão de permissão** para importar e exportar (proposta §3.5, marcada ➕) | Teste: exportação sem campos sensíveis sem `contact.sensitive.read`; importação com relatório de erros por linha; limite de linhas | Depende de decisão de permissão |
| 10 | CTT-12, CTT-13 | Redes sociais e canais do contato; foto do contato reutilizando o padrão de arquivos de PRD-05 | Storage local do padrão PRD-05 | Teste: dados persistidos e isolados por organização; foto recusada se não for imagem válida; tamanho limitado | Antimalware e retenção permanecem gates |
| 11 | CONV-20 a 23, CONV-41 | Anexos e mídia em conversa (local, sintético) com o mesmo padrão de PRD-05 | Fatias 2 e 10; decisão sobre mídia no chat interno (divergência CHT-01) | Teste: upload e download autenticados; MIME validado; 20 MiB; isolamento | Envio real e antimalware gated |
| 12 | DSB-09 | Campo de origem da conversa gravado na abertura do protocolo, com valores do REC | Contrato a definir (origem por campanha, automação, lista e ativa) | Teste: origem gravada uma vez; agregados por origem no período | Contrato a definir |
| 13 | CONV-09, CONV-10 | Roteamento de fila preferencial e distribuição para gerente de contas | **Decisão de modelo** (fila vinculada a um canal) | Teste: preferência respeitada; fallback explícito, nunca silencioso | Decisão de modelo |
| 14 | AGD-01 a 14 | **Não implementar.** Somente contrato técnico, já em `reviews/agd-business-technical-contract-audit-20261210.md` | Aprovação da validação do módulo (*Em validação (mockup)*) | — | Não promover |
| 15 | ORC, CPB, LST-09 a 11 | **Não implementar** antes de decisão de exposição pública, gerador de PDF e provedor de IA | Gates externos (seção 7) | — | Gated |

---

## 7. Gates de produção dependentes de integração, decisão ou autorização externa

Nenhuma configuração, credencial ou valor foi inventado. Os itens abaixo vêm de `docs/readiness/2026-12-09-production-gates-reconciliation/report.md`, `PROJECT_STATE.md` e `TRACKING.md`.

**Decisão ou owner:**
- Owner técnico não designado; arquitetura, tenancy e hosting de produção não aprovados (`PROJECT_STATE.md`, Handoff).
- Empresa e owner técnico de negócio (TRACKING, "Confirmar empresa e owner técnico").
- BL-01 e R6: aprovação pendente (`PROJECT_STATE.md`, "Decisão" e "Riscos").
- GATE-02: hash de senha de produção e plano para os hashes locais.
- Identidade: IdP, 2FA, convite, política e reset de senha, TTL e revogação ampliada (P-05, P-06).
- Retenção, auditoria e privacidade (P-05).
- Arquivos reais: antimalware, retenção, backup e storage de produção (PRD-05).
- OCR para documentos de contato (CTT-22): tecnologia não decidida.
- `pg_trgm` no banco-alvo para EML-14 (decisão arquitetural).
- Permissões específicas ainda sem aprovação: produtos, importação e exportação, aplicação de tags por tipo, CONV-09 (modelo de roteamento).
- Unidade de negócio: fora da primeira versão (REC, "Status do inventário"), com divergência na Sobre a Empresa (PROJECT_STATE, "Sobre a Empresa").

**Integração ou autorização externa:**
- Provedores de canal: WhatsApp (Meta Cloud, Gupshup, Z-API), Telegram e e-mail via Zernio. Não configurados e não chamados (PROJECT_STATE 2026-12-07; proposta §3 "Canais").
- Envio real de mensagens e campanhas: bloqueado por BL-08 e BL-10; sem prova de consentimento e sem janela de 7 dias (`dsp-lst.ts` cabeçalho).
- Voz: SIP/PABX, WhatsApp Call e URA (CONV-16 a 19, 45, 46).
- IA e Copilot: provedor e base de conhecimento (CONV-28 a 30, CPB).
- ERP, estoque, financeiro, calendário e pagamentos (CPB-02, CPB-11, CPB-20, PRD-09).
- Exposição pública: landpage e pedido (LST-09 a 11, ORC-03), que exigem TLS, proxy, HSTS, cookie `__Host-` e trust proxy (GATE-04; `backend/src/config.ts` recusa origem não canônica em production).
- Limite de taxa por origem confiável e de borda (GATE-03 e GATE-04).
- Backup, restore, RPO, RTO, observabilidade, SLO e carga (readiness report).

**Operação:**
- Volume `doctorsale-mvp-pgdata`: conteúdo, schema, migrations, integridade e backup desconhecidos. Não montar, iniciar, migrar, parar nem consultar (readiness report, "Ambiente Docker principal"; PROJECT_STATE 2026-12-09).
- Compose sem containers ativos do projeto `doctorsale-mvp` na consulta de metadados de 2026-12-09 16:52 UTC (readiness report). Não há evidência de que o runtime principal esteja saudável.

---

## 8. Inconsistências entre fontes (não resolvidas aqui)

1. **DSP-03:** `PROJECT_STATE.md` (linha 37) fala em aceite focal limitado a busca e buckets, enquanto `PROJECT_STATE.md` (linha 314) registra outcome `failed` para a Task `task_c745badb5e1a` com falhas na suíte compartilhada. Mantido como *Validado* na fonte e *parcial* no runtime.
2. **Rascunho `reviews/approved-modules-gap-audit.md`** (DRAFT): afirma que Dashboards não tem arquivo, o que é falso. Não usado como evidência. O próprio `approved-modules-gap-audit-next-20261210.md` corrige o rascunho.
3. **CHT-01:** o REC lista áudio, arquivos, fotos, imagens e vídeos como requisito aplicado, enquanto o contrato local (`docs/contracts/LOCAL-INTERNAL-CHAT.md`) exclui mídia. Divergência mantida como divergência.
4. **Configurações:** o menu (`frontend/src/shell.tsx:53`) marca Contatos e Produtos como implementados, enquanto as seções de Configurações (`frontend/src/App.tsx:207–208`) marcam as mesmas áreas como *Em construção*. Não são contraditórios: o menu cobre o módulo operacional, e a Configuração cobre o cadastro de regras.
5. **FLW-21 e FLW-01:** `TRACKING.md` e `PROJECT_STATE.md` dão aceite focal a recortes de Flows, enquanto o REC marca Validado para todo o módulo. Os rótulos documentais são preservados e a cobertura runtime fica *parcial*.
6. **Mockup e evidência:** o hash do mockup está preservado. A presença do mockup e de telas de referência não comprova funcionamento, e isso foi tratado nesta auditoria.

---

## 9. Limitações da auditoria e comandos de leitura

### 9.1 Limitações

- **Nenhum teste foi executado.** Todos os resultados de QA citados foram reportados em `PROJECT_STATE.md`, `TRACKING.md`, `docs/qa/` ou `artifacts/qa/` e não foram reexecutados. Os números (406/406, 125/125, 73/73 e outros) são registros, não verificação atual.
- **Estado de cobertura pode ter mudado** após 2026-12-09 20:55-03 (LST-05, DSB, Flows e QA de EML em execução). Este relatório reflete o workspace lido, não um estado futuro.
- **Artefatos grandes** (`artifacts/qa/` com cerca de 2.230 entradas) foram amostrados por listagem de nomes e pelas referências em documentos, não lidos integralmente.
- **Linhas de código** foram localizadas por `grep` e `sed` sobre o workspace e podem deslocar-se com novas alterações.
- **Não verificado item a item:** CONV-05, 07, 10, 31 a 33; CTT-05, 24; DSP-04, 12; LST-14, 15; FLW-10, 22, 24, 25; EML-02; DSB-01 (fórmulas). Esses itens estão marcados como NV e não foram classificados.
- **Não lidos:** `secrets/` (ignorado pelo Git via `.gitignore:19`, sem arquivos rastreados), `backend/server.js.log` e `frontend/vite.uiqa.log` (ignorados, `.gitignore:20`), o volume `doctorsale-mvp-pgdata`, qualquer serviço externo, e dados reais.
- **Nenhum dado real** de paciente, cliente ou profissional foi copiado para este relatório. Exemplos citados são caminhos, identificadores de requisito e nomes de símbolo.

### 9.2 Comandos de leitura usados

```sh
cd /media/adriano/Projetos/Doctorsale
git status --short
git rev-parse --short HEAD
git ls-files secrets | wc -l                      # 0: nada rastreado em secrets/
git check-ignore -v secrets/postgres_password.txt # regra .gitignore:19 (nome apenas)
find . -path ./.git -prune -o -type f -print      # inventário de arquivos
ls backend/src backend/test backend/migrations frontend/src tests/e2e docs/qa docs/contracts
grep -n '^#' docs/product/recursos-e-configuracoes.md docs/product/proposta-configuracoes-e-permissoes.md TRACKING.md
awk '...' docs/product/recursos-e-configuracoes.md  # contagem de rótulos por módulo (seção 2.1)
grep -o -h -E "app\.(get|post|put|patch|delete)\('[^']+'" backend/src/*.ts   # rotas de app.ts
grep -n -o -E "'/api/(lst|dsp|products|flows|email|dashboards)[^']*'" backend/src/*.ts
grep -n -i -E <termos> backend/src/*.ts frontend/src/*.tsx   # ausências: copilot, orcamento, pabx/sip, landpage, agenda, attachment, bulk, import/export, ocr, zernio, photo, origem, receita
sed -n 'faixa' <arquivo>                          # trechos citados (app.ts, dashboards.ts, dsp-lst.ts, email-queue.ts, flows.ts, products.ts, App.tsx, shell.tsx)
sha256sum docs/references/DoctorSale_v2.6.1.html  # somente leitura: beaf9f87…51de
mkdir -p artifacts/coordination/production-loop-20261209/reports   # única escrita: pasta do entregável
```

Leitura direta com a ferramenta Read: `PROJECT_STATE.md`, `docs/readiness/2026-12-09-production-gates-reconciliation/report.md`, `artifacts/coordination/production-loop-20261209/module-coverage.spec.md`, `artifacts/coordination/production-loop-20261209/reviews/approved-modules-gap-audit-next-20261210.md` (trecho).

### 9.3 Arquivos alterados por esta auditoria

- **Criado:** `artifacts/coordination/production-loop-20261209/reports/production-runtime-module-coverage-20261210.md` (este arquivo).
- **Criada a pasta** `artifacts/coordination/production-loop-20261209/reports/` para receber o arquivo.
- Nenhum outro arquivo foi criado, alterado ou removido. Nenhum commit, push, PR, deploy, publicação, instalação ou execução de serviço.
