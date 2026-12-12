# Mapa de lacunas de prontidão · DoctorSale

> Entregável da tarefa `task_522f7dcd7eb7` (dispatch `ctx_064e064f036e`), meta de prontidão de produção.
> Data da leitura-base: 2026-12-07. Atualizações registradas: CONV-37/CTT-02 (2026-12-08), Flows, Produtos, Dashboards e permissões locais (2026-12-10); DSB-03 com reprodução focal e correção da contagem da seção 4.1 (2026-12-11, seção 11). As contagens da seção 10.3 foram recalculadas para refletir as classificações deste documento; elas não certificam a prontidão integral do runtime. A leitura-base partiu de `HEAD` `df75e95` com alterações locais não commitadas já presentes no worktree.
> Escopo desta reconciliação: documentação factual e contagens. Neste turno foi atualizado este mapa; nenhum código, fonte de produto, teste, permissão, migration, Compose ou dado foi alterado. Não houve execução de teste/runtime, instalação, commit, push ou deploy.

---

## 0. Como ler este mapa

**Fontes preservadas (não reclassificadas aqui).** Os status são copiados das fontes: `docs/product/recursos-e-configuracoes.md` (abreviado **REC**) e `docs/product/proposta-configuracoes-e-permissoes.md` (abreviado **PROP**). Rótulos como "Validado", "Aplicado (vX)", "Em validação (mockup)", "Sugestão ❓", "Proposta", "✔", "➕", "D-xx" e "C-xx" aparecem exatamente como nas fontes.

**Base de aprovação.** Só o status **Validado** (REC) e as decisões **Aprovado/Decidido** (PROP §5, C-01 a C-16) são tratados como requisito aprovado. Itens **Aplicado (vX)** são decisões de mockup, não aprovação de requisito; aparecem no mapa, mas precisam de confirmação antes de virar meta. Itens **Em validação**, **Sugestão**, **Proposta** e **Pendente** não são requisito.

**Classificação de implementação (coluna "Classificação").**

| Código | Significado |
|---|---|
| **PRONTO** | Há código e teste/QA local registrado para o critério principal. Ressalvas aparecem na coluna de dependência. Os testes não foram reexecutados nesta tarefa. |
| **PARCIAL** | Parte do critério existe em código; o critério principal ou uma parte relevante falta. |
| **AUSENTE** | Nenhuma rota, tabela, tela ou símbolo encontrado; a construção local é possível sem decisão externa (há dependências internas, indicadas). |
| **GATED** | Aprovado na fonte, mas bloqueado por decisão, integração externa, arquitetura não aprovada ou fase posterior. Não iniciar sem a autorização indicada. |
| **PENDENTE** | Status na fonte não é aprovado (Em validação, Sugestão, Proposta, Pendente). Não é meta de prontidão. |
| **N/A** | Substituído, Removido ou Consolidado na fonte; não gera implementação própria. |
| **MOCKUP** | Item apenas de mockup, sem requisito (ex.: COB-01). |

**Itens "Aplicado (vX)".** Para estes, a classificação indica só o estado de implementação. Eles não são tratados como aprovados; ficam sujeitos à confirmação indicada em BL/DV.

**Convenções de evidência.** Caminhos são relativos à raiz do repositório. `app.ts:NNN` é linha em `backend/src/app.ts`. "QA registrada" significa que o arquivo indicado em `docs/qa/` ou no `TRACKING.md` descreve a validação; não foi reexecutada aqui.

---

## 1. Verificação de preservação das fontes

| Verificação | Resultado |
|---|---|
| `sha256sum docs/references/DoctorSale_v2.6.1.html` | `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` |
| Igual ao registrado em `docs/references/manifest.json` e `docs/references/SHA256SUMS` | **Sim.** `sha256sum -c docs/references/SHA256SUMS` retornou SUCESSO para o mockup, `recursos-e-configuracoes.md` e `proposta-configuracoes-e-permissoes.md`. |
| SHA-256 do mockup no `HEAD` (`git show HEAD:docs/references/DoctorSale_v2.6.1.html`) | `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`, igual ao arquivo de trabalho; `git status` sem alteração em `docs/references/` |
| SHA-256 dos documentos de produto vs manifesto | REC `145ccb9d7ad4c75c784939ac53d1344741d5df1a4768015bbec4e1d2817057dd` e PROP `bdacbf5bab521af37ea5cddc95a7738b6dce587a9d21c2615f9540772f02ed64`, iguais aos de `manifest.json` |
| **Mockup permaneceu preservado** | **Sim.** Nenhuma escrita foi feita no mockup; a leitura foi só por `grep`, sem alterar o arquivo. Os nomes de pessoas e dados fictícios que aparecem no mockup não foram copiados para este documento. |

Observação: o mockup não foi usado como evidência de cobertura. Textos, rótulos e a tela "Em construção" do mockup não contam como implementação; a comparação de implementação foi feita em código (`frontend/src`, `backend/src`, `backend/migrations`, `tests/e2e`) e em registros de QA.

---

## 2. Resumo

Contagens por classificação (todas as linhas de ID deste documento, seções 3 a 5). Os números exatos são calculados no final, na seção 10.

Principais conclusões:

1. **O que está pronto localmente** é um recorte real, mas pequeno: identificação e busca de contatos, cadastro e qualificação de contatos e empresas, tags, histórico de alterações, atividades com lembretes internos, respostas rápidas pessoais e da empresa, aceite e encerramento básico, Sobre a Empresa (parcial), Usuários e Acesso (parcial), Canais (provider-neutral, sem conexão real).
2. **A navegação não prova ausência de implementação:** em leituras posteriores, Flows, Produtos e outros módulos receberam fatias locais. A marca "Em construção" em um menu descreve o estado declarado da tela e não substitui a inspeção de rotas, componentes e QA. As classificações detalhadas abaixo são a leitura-base de 2026-12-07; a seção 11 registra a reconciliação de Flows em 2026-12-10. As demais linhas continuam exigindo conferência contra o estado atual.
3. **Bloqueio transversal de permissões permanece parcial:** há permissões específicas já implementadas, inclusive `flow.view`, `flow.view_group`, `flow.view_global` e `flow.value.view`. A matriz ainda não cobre todo o catálogo de REC §11.4 nem todos os módulos; o BL-01 segue aberto para as superfícies restantes e não autoriza ampliar permissões por inferência.
4. **Conversas, na prática:** o schema só tem três estados (`fila`, `em_atendimento`, `encerrada`; `backend/migrations/0001_schema.sql:111`). Não há Pendentes, Inativos, transferência por canal, tags de conversa aplicadas, encerramento na Entrada, encerramento em lote, Copilot, mídia/anexos, nem telefonia. A integração de canais reais está fora de escopo autorizado.
5. **Divergências de fonte** que não podem ser resolvidas por inferência (seção 6): unidade de negócio, perfis padrão, status de regras PRM, aprovação de regras de e-mail e domínio, interpretação de CTT-15, {protocolo}, tags de conversão.

---

## 3. Mapa por módulo e ID

### 3.1 Conversas e Atendimentos (CONV) · REC §1.1–1.10

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| CONV-01 | Logar e deslogar | Validado | PARCIAL | Logout com disposição/timeline migration 0053; focais 13/13 fresh+upgrade, regressões 47/47; browser logout 9/9 e timeline visual desktop/mobile com 403 sem conv.view. Backend pós-expansão 719/719, zero fail/skip/cancel e zero `not ok`, com teardown CONV-10 corrigido. | Revisão independente de fechamento da regressão ativa. G5 baseline histórico não recuperável; corrida logout/transferência não força ordem; ERR_ABORTED sem causa, leitor de tela/contraste não testados. 2FA e telefonia BL-02/BL-08. Não fecha o módulo. |
| CONV-02 | Agente solicitar pausa | Validado | PARCIAL | `PUT /api/me/presence` (`backend/src/app.ts:408`): `pauseReason` livre de 3 a 80 caracteres; cronômetro `pause-timer` (`frontend/src/App.tsx:134`); timer registrado em TRACKING (CONV-02). | Motivos configuráveis, tempo máximo e aprovação ausentes (REC §4 CONV-02); identidade do "supervisor" indefinida (BL-02). DV-06. |
| CONV-03 | Iniciar conversa (3 pontos de entrada) | Validado | AUSENTE | Não há rota de início outbound. Só entrada simulada: `POST /api/channels/simulated/inbound` (`app.ts:688`). | Janela 24h exige templates (Configurações §5, Em construção); canais reais (BL-08). |
| CONV-04 | Aceitar conversa | Validado | PRONTO | `POST /api/conversations/:id/accept` (`backend/src/app.ts:555`): UPDATE só se `status='fila'` e visível. Teste `tests/e2e/journey.test.mjs:31` (jornada: entrada, aceite, mensagens, requisição, encerramento) e `:81` (dois aceites simultâneos: um 200, um 409). | Ressalva: bloqueio do campo de resposta antes do aceite na UI NÃO VERIFICADO. |
| CONV-05 | Contato já em atendimento | Validado | PARCIAL | Inbound reutiliza conversa aberta (`app.ts:765`; teste `journey.test.mjs:90`). Aviso com opções abrir/solicitar transferência/assumir não encontrado na UI. | Assumir só com permissão de supervisor: chave ausente (BL-01). |
| CONV-06 | Conversa com contato inativo (aba Inativos, retorno automático) | Validado | AUSENTE | `conversations.status` aceita só `fila`, `em_atendimento`, `encerrada` (`backend/migrations/0001_schema.sql:111`). Sem timer de inatividade nem régua. | Régua e mensagens (Configurações §5, GATED pela aprovação de canal); prazo de inatividade em Configurações §4 ausente. Modelo de estado: ver fatia F3. |
| CONV-07 | Agente inativo (alerta ao supervisor, redistribuição) | Validado | AUSENTE | Presença existe (`backend/migrations/0007_auto_distribution.sql`, tabela `agent_presence`), mas sem alerta nem redistribuição por tempo. | Tempo limite configurável (Configurações §4). Modelo de estado: F3. |
| CONV-08 | Distribuição automática | Validado | PARCIAL | `distributeInbound` (`backend/src/distribution.ts`, lock consultivo por fila); capacidade por usuário (`PATCH /api/settings/distribution-capacity`, `backend/src/channels.ts:123`); canal e fila distribuídos (`channels.ts:141`, `:181`). Teste: `tests/e2e/canais-atendimento.test.mjs` (atribuição e exclusão de agente pausado, QA registrada em `docs/qa/CANAIS-ATENDIMENTO-QA.md`). | Critério de empate (há mais tempo sem receber), prioridade (regras "tag IA + urgência", VIP) e operadores não especificados (TRACKING P2). |
| CONV-09 | Fila preferencial (receptivo sem bot) | Validado | AUSENTE | Sem coluna de fila preferencial em `contacts` nem rota (busca em `backend/src`). | Modelo de roteamento fila × canal não decidido (BL-03; TRACKING "CONV-09 depende de compatibilizar"). |
| CONV-10 | Gerente de contas nomeado (conta nomeada) | Validado | PARCIAL | Gerente atribuído ao contato; roteamento local de inbound simulado escolhe gerente elegível respeitando tenant, canal/fila, grupo, capacidade e disponibilidade. QA focal 14/14 e regressão reportada 706/706; `docs/qa/CONV-10-ACCOUNT-MANAGER-ROUTING-QA.md`. | Contingência offline/pausa permanece BL-03; alterar gerente segue sem permissão específica (BL-01); sem telefonia/canal real. |
| CONV-11 | Transferir para agente ou fila | Validado | PARCIAL | `POST /api/conversations/:id/transfer` (`backend/src/app.ts:1805`; `to` = `user` ou `queue`); `GET /api/conversations/:id/transfer-targets` (`backend/src/app.ts`, rota local). Teste: `tests/e2e/conversation-transfer-availability.test.mjs` (12/12 em QA registrada, `docs/qa/CONV-11-AVAILABILITY-QA.md`). | Observação visível ao destino não existe no corpo do transfer; destino por canal (CONV-13) ausente; notificação ao sino ausente; fila sem distribuição automática não exibe aguardo na Entrada (NÃO VERIFICADO). |
| CONV-12 | Transferir para pendente (Do agente / Pública, "Lembrar em") | Validado | PARCIAL | Estado `pendente`, visibilidades Do agente/Pública, retomada, observação, controle de janela local e concorrência implementados (migration 0054; API/UI). Round4: backend 861/861 fresh+upgrade; db-checks 68/68 em ambos; E2E Chrome headless: pendentes 11/11, acesso 18/18, transferência 12/12; typechecks/builds ok. Evidência `artifacts/qa/conv12-final-validation-round4-20261211/REPORT.md`; QA consolidado `docs/qa/CONV-12-PENDENTES-QA.md`. | Campo "Lembrar em" e alerta no sino são funcionais pendentes; opção de pendência no logout também pendente. Template/envio com janela real é GATED por canal/provedor, templates aprovados e autorização de envio. Esses gaps não alteram o rótulo de origem Validado; aceite local da fatia não fecha produção global. |
| CONV-13 | Transferir conversa de canal (mesmo protocolo) | Validado | AUSENTE | `transfer` só aceita usuário ou fila (`app.ts:1702`). | Identificadores de contato por canal; canais reais (BL-08) para validar a janela. Versão simulada possível (F3). |
| CONV-14 | Encaminhar um contato (enviar card) | Validado | AUSENTE | Sem rota nem tipo de mensagem de contato. | Depende de anexos/tipos de mensagem (BL-07) ou de card textual (F3). |
| CONV-15 | Encaminhar uma mensagem | Validado | AUSENTE | Sem rota de encaminhamento entre conversas. | Regra de janela do destino (CONV-03); F3. |
| CONV-16 | Ligação SIP pela plataforma | Validado | GATED | Sem telefonia. `backend/src/channels.ts:14` lista `sip` como chave de provider com estado `not_configured` (`channels.ts:16`). | Integração SIP/PABX não autorizada (BL-08). |
| CONV-17 | Ligação WhatsApp Call | Validado | GATED | Providers WhatsApp (`channels.ts:11-13`) sem conexão real. | Integração WhatsApp e template de autorização (BL-08, BL-09). |
| CONV-18 | Atender ligação da URA | Validado | GATED | Sem URA, sem fila de voz, sem agente de voz. | PABX/URA e agente de voz (BL-08). |
| CONV-19 | Mensagem por canal de texto durante ligação | Validado | GATED | Depende de CONV-16. | BL-08. |
| CONV-20 | Enviar arquivos, documentos e anexos | Validado | GATED | Nenhuma rota de upload/anexo em `backend/src` (busca por `attach`, `anexo`, `upload`: sem resultado). | Armazenamento de arquivos (BL-07; arquitetura não aprovada). Limites por canal (BL-08). Biblioteca "Orientações de preparo" sem tela. |
| CONV-21 | Enviar foto | Validado | GATED | Idem CONV-20. | BL-07. |
| CONV-22 | Gravar vídeo e áudio | Validado | GATED | Idem CONV-20. | BL-07; captura de mídia no front (sem código). |
| CONV-23 | Enviar card de mídia | Validado | GATED | Sem biblioteca de cards. | BL-07. Lacuna de fonte: "cards cadastrados em Configurações" não consta na estrutura de REC §9 (DV-08). |
| CONV-24 | Enviar resposta rápida (com `/`, filtro por fila) | Validado | PARCIAL | `GET /api/conversations/:id/company-quick-replies` (`backend/src/company-quick-replies.ts:17`); configuração `/api/settings/company-quick-replies` (`:28`, `:32`, `:38`); `{nome}` interpolado. Teste `tests/e2e/company-quick-replies.test.mjs`; QA `docs/qa/COMPANY-QUICK-REPLIES-QA.md`. | `{protocolo}` permanece literal: a semântica não foi aprovada (TRACKING; BL-11). |
| CONV-25 | Minhas respostas rápidas (criar/editar) | Validado | PRONTO | CRUD: `GET/POST/PUT/DELETE /api/personal-quick-replies` (`backend/src/personal-quick-replies.ts:35-86`); `tests/e2e/personal-quick-replies.test.mjs`; QA `docs/qa/PERSONAL-QUICK-REPLIES-QA.md`. | Promoção a resposta da empresa (PROP "Proposta") não faz parte deste ID. |
| CONV-26 | Responder um item marcado | Validado | PARCIAL | `reply_to_message_id` (`backend/migrations/0018_conversation_message_replies.sql`); teste `tests/e2e/conversation-message-replies.test.mjs`; QA `docs/qa/CONVERSATION-MESSAGE-REPLIES-QA.md`. | Canal real (adaptador de provedor, BL-08). Só canal simulado. |
| CONV-27 | Status de leitura e entrega | Validado | PARCIAL | `backend/migrations/0019_simulated_message_delivery_status.sql`; `POST .../simulated-delivery` e `.../retry` (`app.ts:580`, `:614`); teste `tests/e2e/conversation-delivery-status.test.mjs`; QA `docs/qa/CONVERSATION-DELIVERY-STATUS-QA.md`. | Estados reais de provedor (BL-08). Só simulado. |
| CONV-28 | Acionar o Copilot | Validado | GATED | Sem código de Copilot (`frontend/src/App.tsx:180`: "Copilot e IA · Em construção"). | Provedor de IA e arquitetura não aprovados (BL-09); AGENTS.md: stack não aprovada. |
| CONV-29 | Enviar respostas do Copilot | Validado | GATED | Idem. | BL-09. |
| CONV-30 | Buscar novas opções do Copilot | Validado | GATED | Idem. | BL-09. |
| CONV-31 | Iniciar Flow manualmente | Validado | AUSENTE | Sem Flows (ver 3.4). | Depende de F8 (Flows) e de permissão "Criar Flow manualmente" (BL-01). |
| CONV-32 | Iniciar Flow pelo motivo de encerramento | Validado | AUSENTE | Motivos existem (`close_reasons`), mas sem regra "inicia Flow". | F8 (Flows) e BL-05 (tag de conversão). |
| CONV-33 | Iniciar Flow pela requisição | Validado | AUSENTE | Requisição existe (`app.ts:820`, `:854`), sem criação de card. | F8 (Flows). |
| CONV-34 | Iniciar Flow pelo Copilot | Validado | GATED | Depende de Copilot (CONV-28) e Flows. | BL-09; F8. |
| CONV-35 | Criar requisição para conversa em andamento | Validado | PARCIAL | `GET/PUT /api/conversations/:id/requisition` (`backend/src/app.ts:820`, `:854`; versionamento e `FOR UPDATE`); tabelas `requisitions` e `requisition_items` (`backend/migrations/0001_schema.sql:161-177`, `:185`); `requisition.read` e `requisition.write`. UI em `frontend/src/Atendimento.tsx:490-583`. Teste de concorrência em `journey.test.mjs:103`. | Faltam: "copiar informações do contato", preferências de agenda, documentos/OCR, indicadores visuais (REQ-SAÚDE), validação (`validation_status` só aceita `nao_validado`), Flow (CONV-33), agenda habilitada (Saúde, GATED). |
| CONV-36 | Taguear uma conversa | Validado | PARCIAL | Catálogo `tag_type='conversation'` (`backend/migrations/0008_tags.sql`; `/api/settings/tags`, `backend/src/tags.ts:23-27`). Nenhuma rota de aplicação a conversa. | Aplicação em conversa (AUSENTE, F3). Tags da IA: GATED (BL-09). |
| CONV-37 | Consultar histórico do contato (timeline e índice) | Validado | PARCIAL | `GET /api/contacts/:id/history` com busca `q` e índice em `frontend/src/Atendimento.tsx`; `GET /api/conversations/:id?aroundMessageId=` abre hits além das 200 mensagens iniciais. E2E API 3/3 com 250 mensagens e isolamento; UI 1/1; evidência `artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/`. | Busca/índice e navegação para mensagem estão locais; ainda há limite de 50 protocolos no conjunto de busca, sem filtros, sem timeline unificada com outras fontes/Flow/documentos e sem identificador curto. Quebra visual por protocolo, motivo e tag de conversão permanece condicionada a BL-05; transferências reais não foram exercitadas. |
| CONV-38 | Encerrar uma conversa | Validado | PARCIAL | `POST /api/conversations/:id/close` (`backend/src/app.ts:701`): motivo ativo obrigatório, só agente atribuído com `em_atendimento`; `GET /api/close-reasons` (`backend/src/app.ts:463`). Teste: `journey.test.mjs` (encerramento). | Tag de conversão (sem tipo de tag; BL-05), observação, **pesquisa de satisfação (sem nenhum código no repositório)**, resposta rápida pós-encerramento, associação de motivo por canal, prévia de card de Flow (CONV-32). |
| CONV-39 | Encerrar na fila de entrada (sem aceitar) | Validado | AUSENTE | `close` exige `em_atendimento` atribuído a quem encerra (`app.ts:654`). | Lista própria de motivos para a Entrada; permissão ausente (BL-01). |
| CONV-40 | Encerrar conversas em lote | Validado | AUSENTE | Sem rota em lote. | Permissão ausente (BL-01); mensagem de encerramento em lote. |
| CONV-41 | Enviar e-mail a partir da conversa | Validado | GATED | Sem canal de e-mail. | Zernio e canal de e-mail (BL-10; PROP C-03). |
| CONV-42 | Usar respostas do Copilot para novas buscas/ações | Validado | GATED | Sem Copilot. | BL-09. |
| CONV-43 | Salvamento automático da requisição | Substituído (CONV-44) | N/A | — | — |
| CONV-44 | Requisição com Editar e Salvar; aviso ao sair | Aplicado (v2.1.0) | PARCIAL | Botões "Editar" (`frontend/src/Atendimento.tsx:557`) e "Salvar" (`:583`); status "Requisição salva (versão N)" (`:521`). | Aviso ao sair sem salvar NÃO VERIFICADO. "Editar requisição" a partir do card de Flow (FLW-25) ausente. |
| CONV-45 | Painel da ligação do PABX | Aplicado (v2.6.0) | GATED | Sem painel nem PABX. `conv.pabx` ausente em `permissions.ts`. | Integração PABX (BL-08). |
| CONV-46 | Encerramento obrigatório da ligação do PABX | Aplicado (v2.6.0) | GATED | Idem. | BL-08; ramal bloqueado (MK-135) depende de telefonia. |

### 3.2 Contatos & Empresas (CTT) · REC §1 e §2

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| CTT-01 | Listar contatos e empresas; alternância; colunas; ações rápidas; ordenação e paginação | Validado | PARCIAL | Alternância Contatos/Empresas (`frontend/src/Contatos.tsx:336`, `showCompanies`); listagem com ordenação e cursor (`app.ts:1177`, `CONTACT_SEARCH_QUERY_KEYS` em `app.ts:103`); listagem de empresas (`backend/src/contact-companies.ts:91`); testes `contact-search-pagination.test.mjs`, `company-list-pagination.test.mjs`. | Ações rápidas na lista (Ligar, E-mail, Iniciar conversa, Criar Flow) ausentes; coluna 👁 não verificada; foto e selo Telegram ausentes (CTT-02/12/13). Paginação e ordenação em execução segundo TRACKING. |
| CTT-02 | Visualizar em lista ou cards | Validado | PARCIAL | Alternância Lista/Cards (QA `docs/qa/CTT-02-LISTA-CARDS-QA.md`; testes `contact-results-views.test.mjs`, `contact-search-views-api.test.mjs`). | Foto (CTT-13) e selo Telegram (CTT-12) ausentes; TRACKING CTT-02 marcado parcial. |
| CTT-03 | Busca de contato (nome, CPF, celular, e-mail) e empresa (nome, razão social, CNPJ) | Validado | PRONTO | Busca de contatos com `by`/`q` e CPF só com `contact.sensitive.read` (`app.ts:1177`); busca de empresas por nome, razão social e CNPJ (`contact-companies.ts:85`, `COMPANY_FILTER`). Testes: `contact-search.test.mjs`, `company-search.test.mjs`; QA `docs/qa/CONTACT-SEARCH-QA.md`, `docs/qa/CONTACT-COMPANY-SEARCH-QA.md`. | CNPJ de contato não faz parte do contrato (TRACKING). |
| CTT-04 | Filtrar contatos (convênio, origem, relacionamento, categoria, primeiro contato, status) | Validado | PRONTO | Parâmetros em `CONTACT_SEARCH_QUERY_KEYS` (`app.ts:103`); teste `tests/e2e/contact-filters.test.mjs`; QA `docs/qa/CONTACT-FILTERS-QA.md`. | Convênio oculto em Negócios verificado por `contact-search-views-api.test.mjs` (QA registrada). |
| CTT-05 | Filtrar empresas (gerente, relacionamento, status) | Validado | PRONTO | `COMPANY_FILTER` (`contact-companies.ts:85`): status, relacionamento e `managerId`. | — |
| CTT-06 | Adicionar contato (campos obrigatórios; checagem de duplicidade) | Validado | PRONTO | `POST /api/contacts` (`app.ts:1314`); checagem de similaridade `POST /api/contacts/similar` (`app.ts:1085`); duplicidade exata de e-mail Individual e de telefone/CPF; "abrir existente" (TRACKING CTT-06). Testes: `contact-similarity.test.mjs`, `contact-email-type.test.mjs`. Defaults no banco: `status='Ativo'`, `relationship='Paciente'`, `category='Contato Frio'` (`backend/migrations/0010_contact_qualification.sql:4-7`). | Obrigatoriedade de nome e celular e defaults na API (criação) NÃO VERIFICADOS além do schema. |
| CTT-07 | Adicionar empresa (CNPJ validado, duplicidade) | Validado | PRONTO | `POST /api/companies` (`backend/src/contact-companies.ts:144`); unicidade de CNPJ por organização (`0021_companies_professional_contacts.sql`). Teste `tests/e2e/company-professional.test.mjs`; QA `docs/qa/COMPANIES-PROFESSIONAL-QA.md`. | Validação de dígitos do CNPJ: NÃO VERIFICADA em detalhe. |
| CTT-08 | Card completo do contato (cabeçalho, ações, seções, informações gerais) | Validado | PARCIAL | Card em `frontend/src/Contatos.tsx`; campos de nascimento (`0022_contact_birth_date.sql`), gerente (`0023`), observações (`0026_contact_observations.sql`), consentimento e selo; testes `contact-birth-date`, `contact-account-manager`, `contact-observations`. | Cabeçalho com Iniciar conversa, Ligar, Enviar e-mail e Criar Flow ausente; fila preferencial (BL-03); seções Flows e Documentos ausentes; seção Conversas e atividades parcial (CTT-20). |
| CTT-09 | Qualificação (status, origem, categoria, relacionamento) com listas configuráveis | Validado | PRONTO | Listas por organização: `backend/migrations/0013_contact_qualification_options.sql`; `GET /api/contact-qualification-options` e `/api/settings/contact-qualification-options` (`backend/src/contact-qualification-options.ts:69-126`). Teste `contact-qualification-options.test.mjs`; QA `docs/qa/CONTACT-FILTERS-QA.md`. | Regras "Paciente potencial/Paciente" (REC §1 CTT-09) NÃO VERIFICADAS. |
| CTT-10 | Dados de saúde (convênio, plano, sexo, peso, altura, idade calculada) | Validado | PARCIAL | `backend/migrations/0028_contact_health_sex.sql` (sexo textual); idade calculada no servidor a partir de `birth_date` (`0022`); convênio/plano em `contact_sensitive`; Health-only em Business; teste `contact-health.test.mjs`; QA `docs/qa/CONTACT-HEALTH-QA.md`. | **Peso e altura pendentes (P-12)** e unidade não definida: GATED por decisão (BL-11). |
| CTT-11 | Dados profissionais (atividade, empresa, cargo, contatos corporativos) | Validado | PRONTO | `backend/migrations/0021_companies_professional_contacts.sql:43` (`contact_professional`: `activity` com as 8 opções do REC, `company_id`, `job_title`, celular/telefone/e-mail corporativos); exibição em `Contatos.tsx:629`. Teste `company-professional.test.mjs`. | Bloco de mobilidade já retirado (MK-32, sem código). |
| CTT-12 | Redes sociais e canais (preenchimento automático; selo Telegram validado) | Validado | AUSENTE | Sem campos de redes no contato. Empresa tem `website`, `linkedin`, `instagram`, `facebook` (`0021_companies_professional_contacts.sql`). | Preenchimento automático e selo Telegram dependem de canais reais (BL-08). Campos manuais do contato são local e podem ser feitos (F5). |
| CTT-13 | Foto do contato (upload; foto de WhatsApp/Instagram) | Validado | AUSENTE | Nenhum campo de foto ou upload (busca `foto`, `photo`, `avatar` sem resultado no front/back). | Armazenamento (BL-07); foto de canal (BL-08). |
| CTT-14 | Consentimento de mensagens promocionais (LGPD) | Validado | PARCIAL | `backend/migrations/0020_contact_marketing_consent.sql` (eventos append-only); `PUT /api/contacts/:id/marketing-consent` (`app.ts:1488`); teste `contact-marketing-consent.test.mjs`; QA `docs/qa/CONTACT-MARKETING-CONSENT-QA.md`. | Registro automático ao aceitar no WhatsApp/chatbot: GATED (BL-08). Campanhas (DSP) ausentes. |
| CTT-15 | Tag de primeiro contato (sai na segunda interação) | Validado | PARCIAL | `backend/migrations/0011_contact_first_interaction.sql`; eventos `registered` e `second_interaction_removed` (`app.ts:784`, `:791`); teste `contact-first-contact.test.mjs`. | Unidade de "interação" não confirmada pela fonte: o código conta conversas inbound distintas (TRACKING). BL-06 / DV-09. |
| CTT-16 | Status automático (inativo por prazo; reativação; histórico) | Validado | PRONTO | `backend/src/contact-status-automation.ts` (sweep com lock por organização); migration `0015_contact_status_automation.sql`; `app.ts:737-754` (reativação ao iniciar conversa); `GET /api/contacts/:id/status-history` (`app.ts:1404`); teste `contact-status-automation.test.mjs` (21 focais em QA registrada, `docs/qa/CONTACT-STATUS-AUTOMATION-QA.md`). | Ressalva: atividades agendadas não entram no cálculo (TRACKING). |
| CTT-17 | Tags do contato (lista de Configurações) | Validado | PRONTO | `backend/migrations/0009_contact_tags.sql`; `PUT /api/contacts/:id/tags` (`backend/src/contact-tags.ts:21`; exige `contact.write` **e** `contact.sensitive.read`); catálogo `tag_type='contact'` (`contact-tags.ts:20`, `:26`). Teste `contact-tags.test.mjs`; QA `docs/qa/CONTACT-TAGS-QA.md`. | Permissão extra adotada no código (exigida por privacidade, TRACKING) não está em REC/PROP: verificar aprovação (BL-01). |
| CTT-18 | Gerente de contas e fila preferencial no cadastro | Validado | PARCIAL | Gerente no cadastro (`0023`); edição de gerente bloqueada até permissão específica (TRACKING). | Fila preferencial ausente (BL-03). |
| CTT-19 | Flows vinculados ao contato/empresa | Validado | AUSENTE | Sem Flows. | F8 (Flows). |
| CTT-20 | Linha do tempo de conversas e atividades (filtros) | Validado | PARCIAL | `backend/src/contact-timeline.ts:15` junta conversas, mudanças de status, primeiro contato e atividades; `frontend/src/ContactTimeline.tsx`; E2E API `tests/e2e/contact-timeline-filters.test.mjs` passou **10/10, 0 skips** em QA isolado após correção de ordenação; `docs/qa/CONTACT-TIMELINE-QA.md`, evidência `artifacts/qa/2026-12-08-ctt20-isolated/`. | E-mails, Flows, Agenda de Serviços e ligações não têm módulos de origem. Integração destas fontes permanece ausente. Proxy/Nginx e jornada visual integral não foram validados nesse QA. |
| CTT-21 | Incluir atividade (realizada ou programada; lembrete ou automação) | Validado | PARCIAL | `backend/migrations/0025_contact_activities.sql` (atividades realizadas, `POST /api/contacts/:id/activities`, `backend/src/contact-activities.ts:95`); `0027_contact_activity_reminders.sql` (programação e lembretes internos, `contact-activity-reminders.ts`, `GET /api/notifications` em `:86`, `POST /api/notifications/:id/read` em `:107`); conclusão `backend/src/contact-activities.ts:72`. Testes: `contact-activities.test.mjs`, `contact-activity-reminders.test.mjs`; QA `docs/qa/CONTACT-ACTIVITIES-QA.md`, `docs/qa/CONTACT-ACTIVITY-REMINDERS-QA.md`. | **Automação** por e-mail/WhatsApp/Telegram/Direct: GATED (BL-08, BL-10). Sem envio externo (TRACKING). |
| CTT-22 | Documentos do contato/empresa (OCR, validade, acesso restrito) | Validado | AUSENTE | Nenhuma tabela, rota ou tela de documentos (`document` aparece só em comentários/ textos). | Armazenamento (BL-07), OCR (BL-09), tipos por organização (Configurações §7). |
| CTT-23 | Card completo da empresa (dados gerais, qualificação, redes, flows, documentos) | Validado | PARCIAL | `Empresas.tsx`: linha do tempo e seção "Contatos da empresa" no padrão do mockup; `GET /api/companies/:id` devolve até 100 contatos e `contactsNextCursor`; `GET /api/companies/:id/contacts?cursor=` continua por keyset `(lower(full_name),id)` (máx. 100; `contact.read`, tenant-scoped); campos por linha: nome, cargo, telefone completo formatado, status e "Ver card". QA focal 3/3, regressão 2/2, navegador 8/8; autorização da rota sem `contact.read` 3/3 em Fastify inject com principal sintético (não testa `requireAuth`/matriz real); `reports/permission-403-gap.tap` registra skip explícito para perfil persistido. Evidências `artifacts/qa/2026-12-07-ctt23-pagination-run-8c06d8510992/manifest.md`. | CTT-23 continua parcial: Flows, Documentos e eventos de e-mail/Flows/Agenda ausentes (BL-10, F8); proxy Nginx/browser ligado à API não foi testado nesta fatia. |
| CTT-24 | Navegar contato ↔ empresa; cadastrar empresa inline | Validado | PARCIAL | Correção focal aceita após revisão independente: busca paginada, proteção contra concorrência da mesma UI, recuperação de erro/resposta perdida e navegação/retorno foram exercitados com API e PostgreSQL descartável em desktop/mobile; 5/5 E2E, 2/2 API, 21/21 regressões de UI. Evidência `artifacts/qa/ctt24-inline-navigation-20261210/REPORT.md` e parecer `INDEPENDENT-REVIEW.md`. | Capturas de retorno transitórias reduzem a evidência visual desses estados; a exclusão mútua cobre a instância atual, não sessões distintas. Assets de build descartáveis foram removidos após QA; não revalidáveis. Aceite focal local, não certificação de produção. |
| CTT-25 | Ações rápidas no card (consolidado em CTT-01 e CTT-08) | Consolidado | N/A | — | — |
| CTT-26 | Editar e salvar cadastro (visualização × edição); histórico de alterações | Validado | PRONTO | `PATCH /api/contacts/:id` (`backend/src/app.ts:1605`); histórico `GET /api/contacts/:id/change-history` (`backend/src/app.ts:1733`); migration `0029_contact_change_history.sql`; UI com Editar/Salvar em `Contatos.tsx:619-656`. Teste `contact-change-history.test.mjs` (11/11 em QA registrada, `docs/qa/CONTACT-CHANGE-HISTORY-QA.md`). | — |
| CTT-27 | Ações em lote; importar e exportar contatos | Validado | AUSENTE | Sem rotas de lote, importação ou exportação (busca por `import`/`export`/`csv`/`lote`/`bulk` sem resultado nessas funções). | Permissões de importar/exportar não existem (BL-01); PROP §3.5 e REC §4 CTT-27. |
| CTT-28 | Tag Profissional (botão no bloco Profissional; cor roxa) | Aplicado (v2.1.0) | PARCIAL | Catálogo `tag_type='professional'` (`backend/migrations/0008_tags.sql:6`); `backend/src/contact-tags.ts` aplica só o tipo `contact`. | Aplicação ao cartão Profissional ausente; permissão por tipo pendente (BL-01; TRACKING "permissão por tipo"). |
| CTT-29 | Tags do contato no card (após Relacionamento) e no cabeçalho em Conversas | Aplicado (v2.1.0) | PRONTO | Ver CTT-17 (mesmo código). | Cabeçalho em Conversas NÃO VERIFICADO. |
| CTT-30 | Agendar serviço no card do contato | Aplicado (v2.1.0) | AUSENTE | Sem Agenda nem rota. | F9/Agenda (PENDENTE na fonte; ver 3.12). |

### 3.3 Produtos e Serviços (PRD) · REC §1 · todos Validado

Produtos e Serviços têm implementação local conectada: CRUD, busca, filtros, arquivos limitados, ciclo de vida, regras de pagamento/desconto e simulador. Isso não completa os requisitos nem representa validação de produção; permissões e integrações continuam parciais ou gated. PRD-07 permanece PARCIAL; a rodada 4 de F-12 e validação de alerta vazio versus zero recebeu aceite focal independente. Ver QA `docs/qa/PRODUCTS-SERVICES-QA.md`, artefatos `artifacts/qa/` e roteiro de produção.

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| PRD-01 | Listar produtos e serviços (abas, indicadores) | Validado | PARCIAL | Listagem local validada em `docs/qa/PRODUCTS-SERVICES-QA.md` e no QA PRD-07. | Valores de estoque dependem de `products.stock.view`; cobertura integral de acesso e prontidão continuam pendentes. |
| PRD-02 | Buscar por nome ou SKU; filtros | Validado | PARCIAL | Busca, SKU e filtros locais; QA focal registrado em `PRODUCTS-SERVICES-QA.md`. | Não é aceite de produção; conferir limitações do módulo e acesso por perfil. |
| PRD-03 | Cadastrar e editar produto (SKU único) | Validado | PARCIAL | CRUD local e foto opcional no cadastro; POST do produto precede upload com ID, retry sem criar duplicata; integração navegador→API→PostgreSQL descartável→storage temporário passou 2/2. Evidência `artifacts/qa/products-prd03-create-photo-followup-20261210/REPORT.md`. | Cobertura global de acesso/produção parcial; storage de produção, antimalware, backup e retenção continuam gates. Sem integração de storage externa. |
| PRD-04 | Cadastrar e editar serviço (vagas ou ilimitado) | Validado | PARCIAL | CRUD local e capacidade/ilimitado cobertos no QA de Produtos; rodadas 2–4 verificaram escrita autorizada sem expor a capacidade a quem não tem `products.stock.view`. | Cobertura de produção permanece parcial; baixa automática/ERP continuam abertos. |
| PRD-05 | Arquivos do item (fotos, vídeos, manuais, apresentação) | Validado | PARCIAL | Upload/leitura privada local de tipos limitados em `backend/src/products.ts` e no contrato `MVP-LOCAL-HTTP.md` §Produtos. | Não cobre todos os tipos do requisito nem antimalware, backup e storage de produção; BL-07. |
| PRD-06 | Cross-selling (itens sugeridos junto) | Validado | PARCIAL | Relações de cross-sell e UI local validadas em `PRODUCTS-SERVICES-QA.md`. | Uso por Copilot continua gated (BL-09). |
| PRD-07 | Controle de estoque e vagas; alerta de estoque baixo | Validado | PARCIAL | Rodada 4 corrige F-12 (ajuste sem leitura não revela saldo) e vazio distinto de zero explícito; revisão independente aceitou o escopo focal local. Evidência em `artifacts/qa/products-stock-settings-prd07-20261210/round-4/REPORT.md` e `INDEPENDENT-REVIEW.md`; 37/37 APIs fresh e upgrade, 270/270 regressões focais, 23/23 E2E, 18/18 migrations, builds/typechecks com sucesso reportado. | Baixa automática por pedido e ERP/estoque permanecem ausentes/gated. Suíte backend global não foi executada nesta rodada; PRD-07 e produção continuam parciais. |
| PRD-08 | Descontinuar, reativar, excluir | Validado | PARCIAL | Ciclo de vida local registrado em `artifacts/qa/products-lifecycle-prd08-20261210/REPORT.md`, com follow-up visual de filtros/estado. | Não existe histórico de pedidos/orçamentos no runtime; módulo segue parcial. |
| PRD-09 | Regras de formas de pagamento | Validado | PARCIAL | Regras locais cobertas pelo QA de Produtos e `products-rules.test.ts`. | Não há integração de pagamento externo; PROP C-11 permanece aprovada. |
| PRD-10 | Políticas de desconto; teto por perfil; aprovação do supervisor | Validado | PARCIAL | Políticas e limites por perfil implementados/testados localmente. | Aprovação ligada a pedido/fluxo de supervisor permanece limitada; revisar para aplicação em pedidos reais. |
| PRD-11 | Combinação de descontos (maior ou soma, teto) | Validado | PARCIAL | Combinação local e teto cobertos no QA de regras. | Escopo local de simulador, sem aplicação em pedido persistido. |
| PRD-12 | Simulador de pedido | Validado | PARCIAL | Simulador local coberto no QA de regras de Produtos. | Não substitui fluxo persistido de orçamento/pedido (ORC). |

### 3.4 Flows (FLW) · REC §1 · implementação local parcial

O módulo tem núcleo backend (`backend/src/flows.ts`, migrações 0040 e 0045), UI integrada (`frontend/src/Flows.tsx`, navegação em `frontend/src/App.tsx` e `frontend/src/shell.tsx`) e fluxo local de automação para oportunidade ganha → processo. QA histórico: backend focal e suíte completa descritos em `artifacts/qa/flows-core-local-20261209/README.md` e `artifacts/qa/flows-opportunity-won-automation-20261210/REPORT.md`. A auditoria C-14 fez HTTP autenticado real de visibilidade Mine/Group/Global, Equipe ativa vs. grupo comum/inativo, isolamento de tenant, 403/404 e separação de `flow.assign`: 27/27 passaram; a revisão round1 em `artifacts/qa/flows-c14-scope-20261210/INDEPENDENT-REVIEW.md` aceitou com gaps. Round2 (`artifacts/qa/flows-c14-scope-20261210/round-2/REPORT.md`) repetiu 52/52 migrações e 27/27 HTTP, registrou transcript bruto, Docker sanitizado e hashes inalterados durante a execução; revisão independente está ativa em `task_c64b6bc98517`. O histórico round1 ainda não tem baseline Git rastreável para comprovar atribuição das alterações. A rodada de browser 7/7 continua sem cobrir autorização UI de todos os IDs/perfis; ver `artifacts/qa/flows-ui-browser-next-20261210/REPORT.md`. O contrato registra limites em `docs/contracts/LOCAL-FLOWS.md` §15. Nada aqui declara o módulo completo ou pronto para produção.

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| FLW-01 | Tela Flows (abas, botão Novo flow) | Validado | PARCIAL | UI local integrada; browser fixture 7/7 (`flows-ui-browser-next-20261210`). | Permissões do backend e cobertura integral de IDs não comprovadas pela rodada de UI. |
| FLW-02 | Kanban de oportunidades por funil; visão Minhas/Global | Validado | PARCIAL | API/UI locais; cenário de erro/retry coberto; C-14 exercitado via HTTP autenticado 27/27 para scopes/grupos Equipe, isolamento tenant, 403/404 e `flow.assign` separado. Rodada 1 `artifacts/qa/flows-c14-scope-20261210/REPORT.md`; revisão ACCEPT WITH GAPS. Round 2 `artifacts/qa/flows-c14-scope-20261210/round-2/REPORT.md` inclui transcript 52/52 migrations, TAP/exit, Docker inspect sanitizado e hashes fonte/teste iguais antes/depois; revisão independente está em andamento. | Ainda não cobre autorização E2E/browser de toda combinação/superfície. Baseline Git da rodada 1 permanece ausente porque fontes estão untracked; hashes da round 2 provam estabilidade só durante essa reexecução. |
| FLW-03 | Card da oportunidade | Validado | PARCIAL | Detalhe local do flow e campos condicionados a `flow.value.view`. | Ações por canal dependem de FLW-09/10/12; valor exige permissão. |
| FLW-04 | Mover oportunidade; trava de checklist; % de evolução | Validado | PARCIAL | Etapas e checklist têm implementação local e cobertura backend/UI focal. | D-02 não dirige atribuições, notificações ou tarefas por etapa; conferir limites em LOCAL-FLOWS §15. |
| FLW-05 | Kanban de processos | Validado | PARCIAL | Processos e etapas existem na API e interface local. | Parte do ciclo continua dependente de configuração e automações não implementadas. |
| FLW-06 | Avançar etapa e encerrar processo (com motivo de cancelamento) | Validado | PARCIAL | Transições locais e status terminal existem. | Revisar restrição de retrocesso e demais limites descritos no contrato §15. |
| FLW-07 | Card completo do flow | Validado | PARCIAL | Detalhe local com timeline, checklist, responsável e previsão. | Requisição/orçamento e anexos não integram esta fatia. |
| FLW-08 | Checklist por etapa (sem prazo por item; D-02) | Validado | PARCIAL | Concluir/reabrir item e bloquear avanço têm implementação local; UI S3 passou 5/5 asserts. | D-02: responsáveis de etapa são gravados, mas ainda não dirigem visibilidade, notificação ou Minhas tarefas. |
| FLW-09 | Incluir ou programar atividade no flow | Validado | GATED | Atividades (`activity_types`) existem, mas a execução por canal não (C-08 / TRACKING). | BL-08 (WhatsApp/Telegram/Direct), BL-10. |
| FLW-10 | Visualizar, concluir ou aprovar atividade | Validado | GATED | Idem FLW-09. | BL-08; "aprovar" exige permissão (BL-01). |
| FLW-11 | Linha do tempo do flow e origem | Validado | PARCIAL | Timeline append-only local com origem; QA backend em `flows-core-local-20261209`. | Não inclui fontes externas nem todas as fontes de negócio. |
| FLW-12 | Iniciar conversa a partir do flow | Validado | GATED | Rodadas 2–3 mantêm GET/POST bloqueados até aprovação da matriz; a rodada 3 removeu a ação enganosa do card e foi aceita focalmente após revisão independente. E2E 6/6 em três perfis e dois viewports, API 26/26; `artifacts/qa/flw12-start-conversation-20261210/round-3/REPORT.md` e `INDEPENDENT-REVIEW.md`. | BL-01 (matriz de permissão); BL-08, CONV-03/05 e integração de canal/template. Iniciar conversa segue gated e sem envio real, janela ou consentimento comprovados. |
| FLW-13 | Editar flow | Validado | PARCIAL | Edição local com `expectedVersion`; UI cobre conflito 409 e recuperação em cenário fixture. | Backend/UI de atualização permanecem locais; revisar permissões e testes reais por perfil. |
| FLW-14 | Novo flow pelo módulo | Validado | PARCIAL | Criação local de oportunidade/processo implementada. | Fluxo ainda não cobre integrações e origens gated. |
| FLW-15 | Minhas tarefas (Atribuídas, colunas de prazo, card) | Validado | PARCIAL | Minhas Tarefas existe como tela integrada e API local. | Datas, atribuição por etapa D-02 e sincronização com todos os módulos continuam limitadas. |
| FLW-16 | Nova tarefa (inclusive pessoal) | Validado | PARCIAL | Criar tarefa local, inclusive tarefa sem flow, está implementado. | Execuções e tarefas geradas por integrações não estão cobertas. |
| FLW-17 | Finalizar e reabrir tarefa | Validado | PARCIAL | Concluir/reabrir localmente e alternar filtros têm cobertura em UI fixture. | Tarefa originada por checklist não atualiza o checklist (contrato §15). |
| FLW-18 | Automações entre flows | Validado | PARCIAL | Somente oportunidade ganha → processo; backend 27/27 focal, suíte 496/496 e E2E 5/5 na fatia registrada. | CONV-32/33/34 e demais origens não implementadas. |
| FLW-19 | Configurações de Flows (funis, etapas, modelos, motivos, grupos) | Validado | PARCIAL | Configuração local de funis, etapas, modelos e automação integrada à UI. | Responsável padrão do modelo não implementado; D-02 não executa atribuição automática. |
| FLW-20 | Minhas agendas (seletor) | Em validação (mockup) | PENDENTE | Sem código. | Fora da meta até validação. |
| FLW-21 | Minhas tarefas em cards, lista e calendário | Aplicado (v2.1.0) | PARCIAL | Tela de tarefas local integrada. | O browser QA recente não percorreu todas as três apresentações nesta rodada; status de fonte continua Aplicado, não aprovado. |
| FLW-22 | Checklist: modal de conclusão, item personalizado | Em validação (mockup) | PENDENTE | Sem código. | Fora da meta até validação. |
| FLW-23 | Card do Flow: cabeçalho, status, previsão de fechamento | Aplicado (v2.3.1) | PARCIAL | Card e campos condicionais de valor/status em UI local; browser cobriu visibilidade de valor. | Estado de fonte continua Aplicado; não promove requisito aprovado. |
| FLW-24 | Checklist da etapa: editar com observações e anexos | Em validação (mockup) | PENDENTE | Sem código. | BL-07 para anexos. |
| FLW-25 | Card do Flow: Editar requisição e Editar orçamento | Em validação (mockup) | PENDENTE | Sem código. | CONV-44 (parcial), ORC (ausente). |
| FLW-26 | Tags do Flow (criadas em Configurações › Flows) | Aplicado (v2.3.1) | PARCIAL | Tags de flow aparecem na configuração e no núcleo local. | Estado de fonte continua Aplicado, não requisito Validado. |
| FLW-27 | % de evolução também em processos | Aplicado (v2.3.1) | PARCIAL | Percentuais de etapa existem para processos na implementação local. | Estado de fonte continua Aplicado, não requisito Validado. |

### 3.5 Módulos de apoio (CHT, COB)

| ID | Recurso | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| CHT-01 | Chat interno entre usuários (texto, áudio, arquivos, mídia) | Aplicado (v2.1.0) | PARCIAL | Texto 1:1 implementado; `backend/src/internal-chat.ts`, migration 0038, `frontend/src/InternalChat.tsx`; contrato e QA integrado local em `docs/contracts/LOCAL-INTERNAL-CHAT.md`, `docs/contracts/LOCAL-INTERNAL-CHAT-UI.md` e `artifacts/qa/chat-internal-integration-local-20261209/`. O rótulo da fonte continua se referindo ao mockup. | Áudio/anexos/imagens/vídeos seguem fora da autorização local delegada em 2026-12-09; sugestão ➕ de permissão não promovida. Gates locais de produção: retenção, conteúdo real, presença/tempo real e revisão visual. |
| COB-01 | Central de Cobranças | Aplicado (v2.2.0) | MOCKUP | Sem código. A fonte declara "apenas visual", sem requisitos, sem configurações e sem integração. | Fora da meta de prontidão. Não usar mockup como cobertura. |

### 3.6 Listas Inteligentes (LST) · REC §1 · todos Validado

Implementação local parcial (reconciliada em 2026-12-10; relatório `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-gap-map-reconciliation-20261210.md`): API de listas em `backend/src/dsp-lst.ts` (rotas `/api/lst/lists*`), migrações `0036`, `0039` e `0044`, tela "Listas Inteligentes" em `frontend/src/Dispatches.tsx` (`ListasInteligentes`), ligada em `frontend/src/App.tsx:187` e `frontend/src/shell.tsx:55` (`implemented: true`). Não há landpage, página pública, rota com token, PDF, chat público, pedido do cliente nem envio real. Código local não equivale a aceite funcional: o aceite focal de LST-05 e da paginação de listas está em `TRACKING.md`, e o módulo não está fechado. Dependências de Produtos (LST-03/04/15) e de canais reais (LST-06).

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| LST-01 | Listar listas (status, validade, métricas) | Validado | PARCIAL | `GET /api/lst/lists` (`backend/src/dsp-lst.ts:544`): filtros `status`, `channel` e `q` (literal), paginação com `hasMore` e contagem de itens (`dsp-lst.ts:571`). Tela com busca, filtro de canal e lista (`frontend/src/Dispatches.tsx:688`, `:704`). Testes: `backend/test/dsp-lst.test.ts:264`–`:341` e `tests/e2e/dispatches-pagination-ui.test.mjs` (2/2 em `artifacts/qa/lst05-company-audience-20261210/REPORT.md`). | Sem miniaturas, nº de cross-sell, status "Agendada", métricas de enviados, acessos e pedidos (LST-12), "Ver landpage" (LST-09) nem "Ver disparo" (DSP-12). |
| LST-02 | Criar e editar lista (dados da landpage) | Validado | PARCIAL | `POST /api/lst/lists` (`backend/src/dsp-lst.ts:583`) e `PUT /api/lst/lists/:id` com `expectedRevision` (`dsp-lst.ts:617`; 409 `version_conflict`). Campos `name` (2–120), `title` (1–120), `presentation` (até 500) e `validUntil` (`docs/contracts/LOCAL-DSP-LST.md` §3.1). Validação de rascunho na tela (`frontend/src/Dispatches.tsx:141`–`:142`); botão Cancelar (`:815`). Testes: `backend/test/dsp-lst.test.ts:203` (rascunhos e validação) e `:248`–`:257` (revisão). | Visualização da landpage ausente (LST-09). Confirmação de descarte ao cancelar NÃO VERIFICADA. |
| LST-03 | Itens da oferta (produtos, desconto, preço de/por) | Validado | PARCIAL | Tabela `lst_list_items` (`backend/migrations/0036_dsp_lst.sql:123`) com FK para `products`; consulta de produtos do tenant e de ativos (`backend/src/dsp-lst.ts:385`); item inativo recusado ao salvar (`backend/test/dsp-lst.test.ts:242`); desconto 0–90 e preço de/por `offerPriceCents = round(priceCents × (100 − discount) / 100)` (`dsp-lst.ts:268`, `:304`); teste `dsp-lst.test.ts:206`. | Aprovação do supervisor acima do teto do perfil (PRD-10) ausente: `dsp-lst.ts` não consulta teto. Saldo e aviso de estoque (PRD-07) ausentes. |
| LST-04 | Cross-selling na landpage | Validado | AUSENTE | Sem vínculo de cross-selling em `lst_list_items` nem em `backend/src/dsp-lst.ts` (busca por `cross` sem resultado). O cross-selling de produtos existe: `GET/POST /api/products/:sourceProductId/cross-selling` (`backend/src/products.ts:990`, `:1023`; PRD-06). | Fonte dos itens depende de PRD-06 (PARCIAL). Renderização depende de LST-09 (GATED). "Incluir todos" e busca de produto para cross-sell ausentes. |
| LST-05 | Público com filtros de contatos e empresas (consentimento) | Validado | PARCIAL | Prévia agregada `GET /api/lst/lists/:id/audience` (`dsp-lst.ts:648`) sem dados pessoais; consentimento exigido (último evento `granted` em `contact_marketing_consent_events`, `dsp-lst.ts:444`) e contagem de excluídos; filtros de empresa por relacionamento, porte e gerente (`backend/migrations/0044_lst_company_audience_filters.sql`; `frontend/src/Dispatches.tsx:297`). Aceite focal: `artifacts/qa/lst05-company-audience-20261210/REPORT.md` (focal 131/131 em banco fresh e upgrade; E2E 7/7). Hashes atuais conferem com `MANIFEST-ROOT.sha256`, exceto `frontend/src/styles.css`. | Filtros de contato por categoria, relacionamento, convênio, tags e situação profissional ausentes (`LOCAL-DSP-LST.md` §10.3). Sem envio real. |
| LST-06 | Canal e envio (WhatsApp, Telegram, e-mail; agendamento) | Validado | GATED | Campo `channel` (`whatsapp`, `telegram`, `email`). Telegram bloqueado (`channel_blocked`) e e-mail em massa recusado (`channel_not_available`, fase 2, C-03), com testes em `backend/test/dsp-lst.test.ts:570`–`:581`. Publicação não gera link nem token (`backend/src/dsp-lst.ts:14`, `:728`–`:730`). Agendamento de lista não existe; `scheduledAt` é só metadado de campanha. | Envio real: BL-08 (provedor, templates aprovados, consentimento por canal) e BL-10 (e-mail). Link público: decisão de hospedagem e rota com token (`docs/contracts/LOCAL-DSP-LST.md` §10.2). |
| LST-07 | Salvar rascunho e disparar (registro na Central de Disparos) | Validado | PARCIAL | Salvar rascunho exige só o nome (`frontend/src/Dispatches.tsx:141`); `POST /api/lst/lists` e `PUT` aceitam rascunho incompleto (`dsp-lst.ts:583`, `:617`). Disparo local: a lista vira campanha na tela (`frontend/src/Dispatches.tsx:1116`, `POST /api/dsp/campaigns` com `listId`); a simulação `POST /api/dsp/campaigns/:id/simulate` registra "não enviado" (`dsp-lst.ts:918`); `POST /api/dsp/launch` é idempotente (`dsp-lst.ts:935`; testes `backend/test/dsp-lst.test.ts:594`–`:647`). | Envio real GATED (BL-08, BL-10). Envio individual de lista a um contato (orçamento ou proposta a partir da conversa) ausente. Resumo de confirmação antes do disparo NÃO VERIFICADO. |
| LST-08 | Lista enviada: duplicar em vez de editar | Validado | PARCIAL | Lista publicada não é editada: `PUT` responde 409 `list_not_draft` e o gatilho `lst_lists_guard_published` (migração `0039`) impede alteração direta (`backend/test/dsp-lst.test.ts:404`, `:411`, `:424`, `:443`). Duplicação em rascunho `"<nome> (cópia)"`: `POST /api/lst/lists/:id/duplicate` (`dsp-lst.ts:661`; teste `:468`) e botão Duplicar (`frontend/src/Dispatches.tsx:850`). Encerramento: `POST /api/lst/lists/:id/end` (`dsp-lst.ts:756`; `Dispatches.tsx:854`). | Critério "Oferta encerrada" na landpage depende de LST-09 (GATED). Sem aceite funcional independente registrado para LST-08. É o candidato mais forte a PRONTO em revisão futura, mas não está classificado assim. |
| LST-09 | Landpage do cliente (PDF, responsiva) | Validado | GATED | Sem página, rota ou PDF. A publicação grava só snapshot privado e não devolve token (`backend/src/dsp-lst.ts:14`, `:728`–`:749`). | Decisão de hospedagem e de rota pública com token não enumerável (`docs/contracts/LOCAL-DSP-LST.md` §10.2); armazenamento de PDF (BL-07). |
| LST-10 | Chat da landpage | Validado | GATED | Sem landpage e sem chat público. O chat interno (CHT-01, `backend/src/internal-chat.ts`) não é canal de cliente. | Depende de LST-09 e de canal público de chat (BL-08). |
| LST-11 | Pedido "Quero esta oferta" (cria/atualiza card de oportunidade) | Validado | GATED | Sem ponto de entrada público. Não há vínculo entre lista e Flow: `flows` não tem `list_id` (`artifacts/coordination/production-loop-20261210/reviews/flows-dashboards-audit.md`, linha 93). Flows existem localmente (FLW-02 e FLW-14, PARCIAIS). | Ponto de entrada depende de LST-09 (rota pública; decisão de hospedagem). Roteamento a gerente ou fila: CONV-10 e BL-03. |
| LST-12 | Métricas e acompanhamento (enviados, acessos, pedidos, ver disparo) | Validado | AUSENTE | Métricas só por campanha: `GET /api/dsp/campaigns/:id/metrics` (`backend/src/dsp-lst.ts:984`) com `simulatedRuns` e `candidateStates`; entrega, leitura, clique, resposta, conversão, falha e custo são `null` (`LOCAL-DSP-LST.md` §4). Não há agregado por lista, nem enviados, acessos ou pedidos por lista, nem taxa de conversão, valor pedido ou itens mais escolhidos. | Acessos e pedidos dependem de LST-09 e LST-11 (GATED); envios reais dependem de BL-08. "Ver disparo" ausente (LST-01). |
| LST-13 | Listas no Copilot (CONV-28) | Validado | GATED | Sem Copilot (ver CONV-28; `frontend/src/App.tsx:333` marca "Copilot e IA" como "Em construção"). | BL-09 (provedor de IA e arquitetura). |
| LST-14 | Design da lista em 4 blocos | Validado | AUSENTE | Sem campos de cor, degradê ou tipografia em `lst_lists` (`backend/migrations/0036_dsp_lst.sql:97`) nem na tela de listas. | Depende de LST-09 (landpage que renderiza o design), que é GATED. |
| LST-15 | Forma de pagamento exibida na lista | Validado | AUSENTE | Sem campo de forma de pagamento em `lst_lists` ou `lst_list_items`, nem em `backend/src/dsp-lst.ts`. Regras de pagamento de Produtos existem localmente (PRD-09, PARCIAL). | Construção local possível a partir de PRD-09; exibição na landpage depende de LST-09 (GATED). |

### 3.7 Central de Disparos (DSP) · REC §1 · todos Validado

Implementação local parcial (reconciliada em 2026-12-10; relatório `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-gap-map-reconciliation-20261210.md`): tabelas `dsp_campaigns`, `dsp_campaign_candidates`, `dsp_campaign_events` e `dsp_launch_requests` (migrações `0036`, `0037` e `0039`); rotas `/api/dsp/campaigns*` e `/api/dsp/launch` em `backend/src/dsp-lst.ts`; tela "Central de Disparos" em `frontend/src/Dispatches.tsx` (`CentralDisparos`), ligada em `frontend/src/App.tsx:188` e `frontend/src/shell.tsx:60` (`implemented: true`). Toda simulação grava `notSent: true`; nenhuma rota envia mensagem. Ver `docs/contracts/LOCAL-DSP-LST.md` §0 e §10. Nota: `frontend/src/App.tsx:330` ainda lista "Central de Disparos" como "Em construção" (estado de progresso, fora do escopo desta reconciliação).

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| DSP-01 | Painel com filtros por canal e período | Validado | PARCIAL | Lista de campanhas `GET /api/dsp/campaigns` (`backend/src/dsp-lst.ts:777`) com `bucket`, `status`, `channel`, `q` e paginação. Tela com abas Ativas e Encerradas, seletor de status e de canal (`frontend/src/Dispatches.tsx:1255`–`:1282`). | Filtro por período (7, 30, 90 dias, de/até) ausente; cards (DSP-02) ausentes; filtros por categoria e responsável ausentes. |
| DSP-02 | Cards de métricas por canal | Validado | AUSENTE | Métricas só por campanha (`GET /api/dsp/campaigns/:id/metrics`, `dsp-lst.ts:984`); `delivered`, `read`, `clicks`, `responses`, `conversions`, `failures` e `costCents` são `null` (`LOCAL-DSP-LST.md` §4). Não há cards agregados por canal. | Cards de disparados por canal sem provedor são construíveis localmente. Entregues, lidas, cliques, respostas e custo dependem de BL-08 (eventos de provedor). |
| DSP-03 | Tabelas de campanhas ativas e encerradas | Validado | PARCIAL | `bucket=active\|ended` (`dsp-lst.ts:777`; `LOCAL-DSP-LST.md` §3.2); busca literal por nome, combinação de filtros e `hasMore` (`backend/test/dsp-lst.test.ts:1401`–`:1541`). Tela com abas, busca, paginação e estados de carregamento, erro e vazio (`frontend/src/Dispatches.tsx:1255`–`:1310`). Aceite focal registrado em `TRACKING.md` (2026-12-10), **com evidência de versão anterior dos arquivos** (`artifacts/qa/dsp03-closeout-20261210/REPORT.md`: focal 99/99, API 9/9, navegador 16/16; os hashes de `dsp-lst.ts` e `Dispatches.tsx` mudaram depois). | Categoria e tipo, fonte, responsável, status "Agendada" na tabela e ordenação por coluna ausentes (`LOCAL-DSP-LST.md` §10.3). |
| DSP-04 | Detalhe da campanha: funil, pausar/retomar, encerrar, duplicar, exportar | Validado | PARCIAL | Transições `pause`, `resume` e `end` com máquina de estados (`backend/src/dsp-lst.ts:1059`–`:1067`, `:1079`); duplicação `POST /api/dsp/campaigns/:id/duplicate` (`dsp-lst.ts:873`). Tela com "Pausar", "Retomar", "Encerrar campanha" e "Duplicar", com confirmação (`frontend/src/Dispatches.tsx:1407`–`:1424`). Permissões `dsp.pause` (➕ de PROP §13) e `dsp.end` (decisão delegada) mantêm seus rótulos. | Funil Disparados → Entregues → Lidas → Cliques → Respostas → Conversões ausente. Exportação CSV ausente: sem rota e sem permissão de exportar no catálogo (`backend/src/permissions.ts`); "Exportar" é ➕ da proposta e não foi promovido. |
| DSP-05 | Contatos da campanha: busca, filtro por situação e paginação | Validado | PARCIAL | `GET /api/dsp/campaigns/:id/recipients` com `state=simulated_not_sent`, `limit` e `offset` (`dsp-lst.ts:1019`); campos mínimos e mascarados (`LOCAL-DSP-LST.md` §6); exige `dsp.recipients.view` e `contact.read`. Paginação na tela (`frontend/src/Dispatches.tsx:1503`). | Busca por nome e filtro por situação além de "simulado" ausentes. Abrir o card do contato ou a conversa e "Reenviar para as falhas" ausentes. Telefone completo e relacionamento omitidos por contrato (§6). |
| DSP-06 | Criar campanha: modelos prontos e rascunhos | Validado | PARCIAL | Rascunho: `POST /api/dsp/campaigns` (`dsp-lst.ts:808`) com `listId`, canal e nome; `PUT` de rascunho (`dsp-lst.ts:837`); duplicação (`:873`). Tela com "Nova campanha" (`frontend/src/Dispatches.tsx:1250`). | Modelos prontos (reativação, cobrança, confirmação de agenda, NPS, avisos) ausentes. Dependem de modelos de Configurações §5 (Em construção) e, no WhatsApp, de templates aprovados (BL-08). |
| DSP-07 | Passo 1: canal e campanha | Validado | PARCIAL | Canal e nome na criação e na edição (`dsp-lst.ts`, rotas `POST`/`PUT` de campanhas; o canal deve igualar o da lista, `409 channel_mismatch`, teste `backend/test/dsp-lst.test.ts`); `telegram` e `email` com motivo de bloqueio (`LOCAL-DSP-LST.md` §1). Tipo pontual ou recorrente com frequência, editável em rascunho: migração `0057`, `backend/test/dsp07-campaign-schedule*.test.ts`, `tests/e2e/dispatches-campaign-type-ui.test.mjs` (`LOCAL-DSP-LST.md` §3.2.1). | Categoria e validade ausentes: catálogo e semântica não definidos nos documentos aprovados (`LOCAL-DSP-LST.md` §10.5). Permanente recusado localmente (só cobrança por integração). Selo de prontidão por canal ausente: depende de canal real (BL-08) e do conflito DV-12 (e-mail "domínio verificado" × C-03). E-mail em massa é fase 2 (C-03). |
| DSP-08 | Passo 2: público (exclusões automáticas) | Validado | PARCIAL | Público simulado da plataforma (status `Ativo`, consentimento vigente e fora da janela local de 7 dias por canal), com exclusões contadas (`backend/src/dsp-lst.ts:444`–`:470`; `LOCAL-DSP-LST.md` §5). Candidatos locais só para WhatsApp; Telegram e e-mail retornam bloqueio. | Fontes "contatos de Flows", planilha externa e integração (cobrança) ausentes. Janela de 7 dias real não comprovável sem provedor (§10.1). |
| DSP-09 | Passo 3: mensagem (e-mail Básico/Avançado) | Validado | GATED | Sem passo de mensagem, editor, modelos, variáveis ou prévia. A própria tela declara que "nenhuma tela desta área envia mensagem" (`frontend/src/Dispatches.tsx:8`). E-mail: fase 2 (PROP C-03; REC §11.7). | BL-10 (e-mail em massa, fase 2); DV-12 (SPF/DKIM/DMARC × C-03); templates de WhatsApp aprovados (BL-08). |
| DSP-10 | Passo 4: respostas e envio (fila ou agente de IA; horário comercial) | Validado | GATED | Sem respostas por fila ou agente, sem ações automáticas e sem envio. Agendamento existe só como metadado (`POST /api/dsp/campaigns/:id/schedule`, `dsp-lst.ts:890`; `automaticDispatch: false`). | BL-09 (agente de IA de campanha); BL-08 (envio). Horário comercial e feriados são ➕ de PROP §13, não promovidos. |
| DSP-11 | Passo 5: revisão, checklist, custo estimado e lançamento | Validado | PARCIAL | Revisão no detalhe e prévia de público; lançamento local "Simular disparo — não enviado" (`POST /api/dsp/campaigns/:id/simulate`, `dsp-lst.ts:918`; `frontend/src/Dispatches.tsx:1445`) e `POST /api/dsp/launch` idempotente (`LOCAL-DSP-LST.md` §3.3). Gate de volume `dsp.approve_volume` sem rota (§7). | Checklist, custo estimado (`costCents` nulo) e data planejada de encerramento ausentes. Lançamento real GATED (BL-08); limite de volume sem valor aprovado (decisão normativa). |
| DSP-12 | Campanhas vindas das Listas Inteligentes | Validado | PARCIAL | Campanha com `listId`, `kind` "Promoção" e `source` "Lista inteligente" (`backend/src/dsp-lst.ts:1191`–`:1213`); criação a partir de uma lista na tela (`frontend/src/Dispatches.tsx:1099`–`:1122`) e lançamento local em `POST /api/dsp/launch` (`dsp-lst.ts:935`). | "Ver lista" para voltar à origem ausente. Funil com acessos à landpage e pedidos depende de LST-09 e LST-11 (GATED). Envio real GATED (BL-08). |

### 3.8 E-mail na fila Meus E-mails (EML) · REC §1

Caixa de Correio removida (REC §6, 2026-11-27). Não há fila "Meus E-mails" nem canal de e-mail. `frontend/src/shell.tsx:53` marca "Meus E-mails" como `implemented: false`. Canal de e-mail depende de Zernio (C-03, C-04) e de decisão de limites/rastreamento ainda pendente de documentação oficial (REC §11.7).

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| EML-01 | Fila Meus E-mails (lidos e não lidos) | Validado | GATED | Shell "Em construção" (`shell.tsx:53`). | BL-10 (Zernio; autorização). |
| EML-02 | E-mail do remetente como chave do contato | Validado | GATED | Campo de e-mail existe (contatos), sem recebimento. | BL-10. |
| EML-03 | Remetente não cadastrado: perguntar se salva | Validado | GATED | Sem recebimento de e-mail. | BL-10. |
| EML-04 | Salvar contato validando dados existentes e unificando | Validado | PARCIAL | Preflight de similaridade (`POST /api/contacts/similar`, `app.ts:1085`; `backend/migrations/0014_contact_similarity.sql`; teste `contact-similarity.test.mjs`; QA `docs/qa/CONTACT-SIMILARITY-QA.md`). Fluxo "salvar e-mail no contato existente" NÃO VERIFICADO. | Fluxo de remetente (BL-10). |
| EML-05 | E-mail Individual ou Coletivo (único por contato) | Validado | PRONTO | `backend/migrations/0012_contact_email_type.sql` (Individual único por tenant, Coletivo repetível); teste `tests/e2e/contact-email-type.test.mjs`; registro em `TRACKING.md` (EML-05/CTT-06). Não há arquivo `docs/qa/` específico para este ID. | Tipo de e-mail na empresa (CTT-23): NÃO VERIFICADO. |
| EML-06 | Encerrar e-mail com motivo e tag | Validado | GATED | Sem fila de e-mail. | BL-10; tags de e-mail (EML-08). |
| EML-07 | Filtro para E-mails enviados e encerrados | Validado | GATED | Sem fila. | BL-10. |
| EML-08 | Tags de e-mail (fila, enviados, encerrados) | Validado | AUSENTE | Sem tabela de tags de e-mail em uso (tipo `email` existe no catálogo, `0008_tags.sql`). | Fila (EML-01). |
| EML-09 | Responder e compor e-mail na conversa | Validado | GATED | Sem canal de e-mail. | BL-10. |
| EML-10 | Anexos, Flows e Copilot no e-mail | Validado | GATED | Sem anexos (CONV-20) nem Flows. | BL-07, F8, BL-09. |
| EML-11 | Configurações do canal de e-mail (Zernio, contas individuais e coletivas) | Ajustado (v2.4.0) | GATED | `backend/src/channels.ts:13` lista `zernio` com estado `not_configured`. Sem conexão. | BL-10 (Zernio: credenciais e autorização; limites de envio pendentes de documentação oficial, REC §11.7). |
| EML-12 | Fluxo das contas coletivas e individuais | Validado | GATED | Sem código. | BL-10. |
| EML-13 | Botão Novo e-mail (De, Para, Cc, Cco; não cadastrado) | Validado | GATED | Sem código. | BL-10. |
| EML-14 | Busca por similaridade (ao receber/cadastrar) | Validado | PARCIAL | Preflight local com `pg_trgm` (`app.ts:1030` define `pg_trgm.similarity_threshold`; migration 0014; teste `contact-similarity.test.mjs`; QA `docs/qa/CONTACT-SIMILARITY-QA.md`). | Ao receber e-mail: GATED (BL-10). `pg_trgm` no banco-alvo: decisão de arquitetura (TRACKING). |
| EML-15 | Busca por texto nos e-mails | Validado | GATED | Sem fila de e-mails. | BL-10. |

### 3.9 Orçamento Inteligente e Orçamento PDF (ORC) · REC §1

Sem código (nenhuma tabela `budgets`, landpage ou PDF; `frontend/src/App.tsx:172` "Requisição e Orçamento · Em construção"). Dependências: Copilot (CPB-24/25), categorias de requisição (CPB-27), PDF/armazenamento (BL-07), landpage pública.

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| ORC-01 | Configurações (logotipo, validade padrão, contato que assina, chatbot) | Validado | AUSENTE | Sem tela de Orçamento Inteligente em Configurações. | BL-07 (logotipo). Local possível (F7). |
| ORC-02 | Categorias de orçamento (título, design, mensagem) | Validado | AUSENTE | Sem código. | ORC-01. |
| ORC-03 | Landpage do orçamento (itens, total, Quero esta oferta) | Validado | AUSENTE | Sem código. | ORC-02; landpage pública (BL-08). |
| ORC-04 | Quero esta oferta: avisa responsável e leva a Negociação | Validado | AUSENTE | Sem código. | ORC-03; Flows (F8). |
| ORC-05 | Rastreio de visualizações do link (data, hora, dispositivo) | Validado | AUSENTE | Sem código. | ORC-03. |
| ORC-06 | Onde se envia (Copilot, requisição Business, card de Flow) | Validado | GATED | Sem Copilot nem Flows. | BL-09; F8. |
| ORC-07 | Orçamento em PDF enviado direto ao contato | Validado | GATED | Sem geração de PDF; canal real para envio. | BL-07 e BL-08. |
| ORC-08 | Flow automático ao gerar orçamento | Validado | AUSENTE | Sem código. | F8 (Flows). |
| ORC-09 | Relatório de orçamentos | Sugestão ❓ | PENDENTE | Sem código. | Confirmar se entra (REC §3). Não é meta. |

### 3.10 Copilot Business (CPB) · REC §1 e §8

Nenhum código de Copilot. `frontend/src/App.tsx:180`: "Copilot e IA · Em construção". Sem rotas de IA, sem base de conhecimento, sem configuração de Copilot.

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| CPB-01 | Consultar catálogo (preço, descrição, arquivos) | Validado | GATED | Sem código. | PRD (3.3); BL-09. |
| CPB-02 | Estoque e vagas (só com posição ativa) | Validado | GATED | Sem código. | PRD-07; BL-09. |
| CPB-03 | Orçamento/Proposta | Consolidado | N/A | — | Substituído por CPB-24/25. |
| CPB-04 | Condições de pagamento (simulação) | Validado | GATED | Sem código. | PRD-09; BL-09. |
| CPB-05 | Comparar produtos | Validado | GATED | Sem código. | PRD; BL-09. |
| CPB-06 | Cross-sell e upsell (se habilitado) | Validado | GATED | Sem código. | PRD-06; BL-09. |
| CPB-07 | Disponibilidade e agendar pela Agenda Business | Validado | GATED | Sem Agenda. | AGD (3.12, PENDENTE); BL-09. |
| CPB-08 | Resumo do cliente | Validado | GATED | Sem código. | BL-09; Flows. |
| CPB-09 | Próximo passo: cria tarefa de follow-up (FLW-09) | Validado | GATED | Sem código. | FLW-09 (GATED). |
| CPB-10 | Requisição de oportunidade/pedido Business (preenchida pela IA) | Validado | GATED | Requisição de base existe (CONV-35, Saúde-like), sem modelo Business. | BL-09; F8; CPB-27. |
| CPB-11 | Indicadores visuais da requisição | Validado | GATED | Sem código. | CPB-10. |
| CPB-12 | Qualificação do lead (perguntas sugeridas) | Validado | GATED | Sem código. | BL-09. |
| CPB-13 | Atualizar cadastro a partir da conversa (similaridade EML-14) | Validado | GATED | Preflight de similaridade existe (EML-14, parcial). | BL-09. |
| CPB-14 | Lead quente e risco | Validado | GATED | Sem código. | BL-09. |
| CPB-15 | Tratamento de objeções pela base de conhecimento | Validado | GATED | Sem código. | BL-09. |
| CPB-16 | Resumo automático ao assumir ou receber transferência | Validado | GATED | Sem código. | BL-09. |
| CPB-17 | Encerramento assistido | Validado | GATED | Sem código. | BL-09; BL-05. |
| CPB-18 | Pedido de aprovação de desconto acima do teto | Validado | GATED | Sem código. | PRD-10; BL-02. |
| CPB-19 | Follow-up de oportunidades paradas | Validado | GATED | Sem código. | Flows (F8); BL-09. |
| CPB-20 | Status do pedido e 2ª via via ERP (evolução futura) | Validado (futuro) | GATED | Sem código. | Integração ERP (BL-08). |
| CPB-21 | Configurações do Copilot Business | Validado | GATED | Sem tela (Configurações §14, "Em construção"). | BL-09. |
| CPB-22 | Regras fixas (nunca envia sem o agente; preços só do catálogo) | Validado | GATED | Sem código. | BL-09. |
| CPB-23 | Métricas do Copilot | Validado | GATED | Sem código. | BL-09; DSB. |
| CPB-24 | Ação Orçamento Inteligente (cria Flow; validação do agente) | Validado (ajuste v2.3.0) | GATED | Sem código. | ORC (AUSENTE), Flows, BL-09. |
| CPB-25 | Ação Orçamento (PDF) | Validado (ajuste v2.3.0) | GATED | Sem código. | ORC-07, BL-09; texto do envio D-05. |
| CPB-26 | Fechar pedido | Removido | N/A | — | — |
| CPB-27 | Categorias de requisição (funil e categoria do orçamento) | Validado | AUSENTE | Sem tela em Configurações §10 ("Em construção"). | Local possível (F7); depende de Flows para o funil. |
| CPB-28 | Disponibilidade (mais rápida e mais vantajosa) | Validado (ajuste v2.3.1) | GATED | Sem código. | AGD (PENDENTE); BL-09. |
| CPB-29 | Agendar (com dados do contato; notifica profissional) | Validado (ajuste v2.3.0) | GATED | Sem código. | AGD (PENDENTE); BL-09. |
| CPB-30 | Sugestão de oferta pelo histórico | Validado (ajuste v2.3.1) | GATED | Sem código. | BL-09; PRD. |
| CPB-31 | Preferências de agenda na requisição Business | Em validação (mockup) | PENDENTE | Sem código. | Fora da meta até validação. |
| CPB-32 | Lista Inteligente (marcar e enviar) | Validado (ajuste v2.3.0) | GATED | Sem Copilot no código (ver LST-13). | LST: lista e publicação com implementação local parcial (3.6, LST-01..08); envio e landpage GATED (LST-06, LST-09); BL-09. |
| CPB-33 | Botão do Copilot no campo de resposta (Business) | Validado (ajuste v2.3.0) | GATED | Sem Copilot. | BL-09. |

### 3.11 Dashboards Business (DSB) · REC §1

Há fatias locais conectadas em `backend/src/dashboards.ts`, `frontend/src/Dashboards.tsx` e `dashboard.view` para DSB-01 a DSB-06; isso não completa o módulo. A UI Business DSB-01..04 tem QA de navegador e API, e DSB-05/06 têm evidência própria. A série de Atendimento de DSB-03 passou 78/78 testes focais tanto com sessão PostgreSQL `UTC` quanto `America/Sao_Paulo`; o resultado confirma o comportamento da árvore local nos dois fusos, sem definir fuso organizacional (`artifacts/qa/dsb-attendance-timezone-verification-20261210/REPORT.md`). Em 2026-12-11 esses focais e os de oportunidades foram reproduzidos no snapshot atual, com 0001–0058 (`artifacts/qa/dsb03-current-reconciliation-20261211/REPORT.md`). A suíte backend completa de dezembro após DSB-03 terminou historicamente com falhas em CONV-39; a execução global atual em PostgreSQL 16 descartável passou 663/663, zero falhas e zero skips (`artifacts/qa/backend-global-regression-20261210/REPORT.md`). O log primário da alegada falha anterior não está disponível, por isso a causa não foi atribuída retrospectivamente. O mapa classifica DSB-01..06 como PARCIAL e mantém as partes ausentes/gated abaixo. Referências: `docs/qa/DASHBOARDS-BUSINESS-BACKEND-QA.md`, `artifacts/qa/dashboards-ui-local-20261209/REPORT.md`, `artifacts/qa/dashboards-sales-dsb05-06-20261210/REPORT.md`, `artifacts/qa/dsb03-opportunity-series-20261210/REPORT.md` e `artifacts/qa/dsb-attendance-timezone-verification-20261210/REPORT.md`.

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| DSB-01 | Visão rápida · Atendimento (TME, TMR, TMA, encerrados) | Validado | PARCIAL | Indicadores base, filtros e estados locais em `Dashboards.tsx`; UI Business e API exercitadas em `dashboards-ui-local-20261209/REPORT.md` e `DASHBOARDS-BUSINESS-BACKEND-QA.md`. | TME/TMR/TMA e definições de inativos/e-mails permanecem indisponíveis ou dependem de fórmula/dados (`dashboard-business-gap-review.md`, G1); DSB-01 não é completo. |
| DSB-02 | Visão rápida · Conversão (leads, agendamentos, oportunidades, receita) | Validado | PARCIAL | Leads e fatia de oportunidades/receita na Visão rápida foram validados em `artifacts/qa/dsb03-opportunity-series-20261210/REPORT.md` (regressão DSB-02 9/9); gate financeiro omite campos sem `flow.value.view`. | Agendamentos aguardam AGD (PENDENTE); conversão/receita por Lista aguardam LST-11 e vínculo; preservar decisões sobre novos leads e receita (G4). |
| DSB-03 | Visão rápida · evolutivas por hora, dia e mês | Validado | PARCIAL | Série de Atendimento (`GET /api/dashboards/attendance/series`: entradas, atendidos e encerradas por bucket UTC) e série de oportunidades geradas/ganhas (`GET /api/dashboards/sales/series`, contrato §6.4.2) existem no código atual. Evidência de origem: série de oportunidades 21/21 backend e 10/10 E2E; Atendimento 78/78 em sessão `UTC` e 78/78 em `America/Sao_Paulo`, com fronteiras mensais (`artifacts/qa/dsb03-opportunity-series-20261210/REPORT.md`, `artifacts/qa/dsb-attendance-timezone-verification-20261210/REPORT.md`). Reprodução de 2026-12-11 no snapshot atual (migrações 0001–0058): 21/21, 10/10 E2E, 78/78 `UTC`, 78/78 `America/Sao_Paulo` e 21/21 de Vendas (`artifacts/qa/dsb03-current-reconciliation-20261211/REPORT.md`). | Limite local de 2000 buckets (aplicado em `backend/src/dashboards.ts`) permanece decisão local pendente, sem aprovação de produto. A fórmula do fuso da organização continua gate. O defeito de fuso da série de Atendimento citado em 2026-12-10 não se reproduz na árvore atual (ver REPORT de 2026-12-11). A verificação focal não certifica o módulo inteiro. |
| DSB-04 | Atendimento: ranking de agentes, motivos, tags de conversão | Validado | PARCIAL | Rankings e paginação "Ver todos" em `dashboards.ts`; API 73/73 e E2E 8/8 em `artifacts/qa/dsb03-opportunity-series-20261210/REPORT.md`; fatia de UI DSB-01..04 em `dashboards-ui-local-20261209/REPORT.md`. | Tag de conversão e vínculo motivo→tag continuam BL-05; métricas e critério de ordenação não se estendem além do contrato local verificado. |
| DSB-05 | Vendas: indicadores de oportunidades e receita | Validado | PARCIAL | `GET /api/dashboards/sales`; API e UI locais; segurança financeira com `flow.value.view`; DSB-05/06: backend 21/21 e E2E 9/9 em `artifacts/qa/dashboards-sales-dsb05-06-20261210/REPORT.md`. | Conversão/receita por Lista indisponíveis até LST-11 e vínculo flow→lista; não declarar o item completo. |
| DSB-06 | Vendas: ranking de fechamentos por agente | Validado | PARCIAL | Ranking local com ator histórico de fechamento, paginação "Ver todos" e valores omitidos sem `flow.value.view`; evidência compartilhada DSB-05/06 acima. | Flows e dados de Listas continuam parciais; regra de ordenação de ranking permanece sujeita à decisão G8 do contrato de Dashboards. |
| DSB-07 | Vendas: funil por quantidade (faixas de 10%) | Validado | PARCIAL | Funil local implementado em `backend/src/dashboards.ts` e `frontend/src/Dashboards.tsx`; API focal 29/29 e UI 6/6 após correção da semântica das faixas. Evidência `artifacts/qa/dashboards-funnel-dsb07-08-followup-20261210/REPORT.md`. | A semântica de fórmula/faixas permanece Proposta na REC; implementação é interpretação local e não promove a proposta. Módulo Dashboards continua parcial. |
| DSB-08 | Vendas: funil por valor (R$) | Validado | PARCIAL | Funil local por valor usa o gate `flow.value.view`; API focal 29/29 e UI 6/6 após correção da semântica das faixas. Evidência `artifacts/qa/dashboards-funnel-dsb07-08-followup-20261210/REPORT.md`. | Significado de valor/faixas permanece Proposta na REC; implementação local não aprova fórmula de produto. Módulo Dashboards continua parcial. |
| DSB-09 | Conversas: origem da conversa (ativa, orgânica, lista, automação, campanha) | Validado | GATED | Sem campo de origem em conversas. | DSP, LST, automação (BL-10); origem gravada na abertura (REC §1). |

### 3.12 Agenda de Serviços (AGD) · REC §1 · modelo Business "em construção"

Nenhum código de agenda (`frontend/src/App.tsx:176` "Agendas · Em construção"). Todos os itens não-removidos estão **Em validação (mockup)**, exceto AGD-04 (Removido). Pela fonte, o modelo Saúde está "a definir" (REC §3, §7.3). **Não há meta de prontidão para estes IDs** até validação.

| ID | Recurso (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| AGD-01 | Página central (filtros, painel, cards, Relatórios) | Em validação (mockup) | PENDENTE | Sem código. | Validação de mockup. |
| AGD-02 | Painel geral (agendas, ocupação, confirmados, receita) | Em validação (mockup) | PENDENTE | Sem código. | AGD-01. |
| AGD-03 | Card da agenda | Em validação (mockup) | PENDENTE | Sem código. | AGD-01. |
| AGD-04 | IA de Agendamento | Removido | N/A | — | Substituída por AGD-11. |
| AGD-05 | Visualizar agenda (dia, semana, mês) | Em validação (mockup) | PENDENTE | Sem código. | AGD-07. |
| AGD-06 | Ações na visualização (agendar, confirmar, cancelar, bloquear) | Em validação (mockup) | PENDENTE | Sem código. | AGD-07; permissão por ação (BL-01). |
| AGD-07 | Criar/configurar agenda (profissionais, grade, vigência) | Em validação (mockup) | PENDENTE | Sem código. | Validação de mockup; configuração §12 ausente. |
| AGD-08 | Confirmação e lembretes (WhatsApp, Telegram, e-mail) | Em validação (mockup) | PENDENTE | Sem código. | BL-08, BL-10 mesmo após validação. |
| AGD-09 | Fila Confirmações e Lembretes | Em validação (mockup) | PENDENTE | Sem código. | AGD-08; CONV (fila) AUSENTE. |
| AGD-10 | Notificações ao profissional | Em validação (mockup) | PENDENTE | Sem código. | AGD-07. |
| AGD-11 | Relatórios (ocupação, receita, histórico, confirmações) | Em validação (mockup) | PENDENTE | Sem código. | AGD-07. |
| AGD-12 | Acesso ao módulo por permissionamento | Em validação (mockup) | PENDENTE | Sem chave de permissão de agenda (BL-01). | Validação. |
| AGD-13 | Agenda com vários profissionais | Em validação (mockup) | PENDENTE | Sem código. | AGD-07. |
| AGD-14 | Conflito de agendas do mesmo profissional | Em validação (mockup) | PENDENTE | Sem código. | AGD-07. |

---

## 4. Configurações (REC §9, §4, §3) e Proposta (PROP §1–§2)

### 4.1 Estrutura de Configurações (REC §9)

Navegação real: `frontend/src/App.tsx` e `frontend/src/shell.tsx`. Esta linha de base não é atual: a tela local de Produtos e Serviços (incluindo estoque configurável) e Flows já estão conectadas, e o roteiro em `docs/architecture/PRODUCTION-READINESS-ROADMAP.md` registra o estado observado mais recente. As classificações abaixo continuam sendo as da leitura-base, exceto onde a seção 11 registra correção.

| # | Seção (REC §9) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| 0 | Usuário Master (passo inicial) | Estrutura (REC §9; PROP §1) | PARCIAL | Perfil Master fixo (`backend/migrations/0004_usuarios_acesso.sql:119`); regra "sempre 1 Master ativo" com lock (`tests/e2e/last-master-concurrency.test.mjs`; `docs/qa/ACESSO-USUARIOS-QA.md`). | Criação do Master por convite/credencial não definida (BL-02). |
| 1 | Sobre a Empresa (nome, tipo, unidades, departamentos) | Estrutura (REC §9; PROP ✔) | PARCIAL | `backend/src/company.ts` (`RESOURCES`: unidades e departamentos, `GET/PATCH /api/company` em `:83`, `:100`); `frontend/src/SobreEmpresa.tsx` (cabeçalho lista fora da fatia: CNPJ, logotipo, fuso, idioma, feriados, escopo por unidade); teste `tests/e2e/sobre-empresa.test.mjs`; QA `docs/qa/SOBRE-EMPRESA-QA.md`. | Logotipo, fuso, feriados ausentes (MK-122 "Aplicado" é mockup). Unidade de negócio: divergência DV-01 (BL-04). |
| 2 | Usuários e Acesso (GAP, grupos, usuários, prévia, regras) | Estrutura (REC §9; PROP ✔) | PARCIAL | Perfis (`/api/access/profiles`, `app.ts:1806-1866`), grupos com Equipe (`/api/access/groups`, `app.ts:1930-1958`), usuários (`/api/access/users`, `app.ts:1981-2004`), catálogo (`/api/access/catalog`, `app.ts:1797`), `frontend/src/Acesso.tsx`; testes `tests/e2e/acesso-usuarios.test.mjs`; QA `docs/qa/ACESSO-USUARIOS-QA.md`. | Convite e status Convidado, prévia "O que este usuário vê" (`Acesso.tsx:8`: "Não há prévia ... nem convite"), 2FA (inexistente), derrubar sessões (ver PRM-R8). BL-02. |
| 3 | Canais (WhatsApp Meta/Gupshup/Z-API, Zernio, voz, chatbot; "Quem tem acesso") | Estrutura (REC §9; PROP §2 item 3) | PARCIAL | `backend/src/channels.ts:13-14` (providers por chave; estado `not_configured`); `GET /api/settings/channels` (`:68`), `PATCH /api/settings/channels/:id` (`:141`); "Quem tem acesso" (`userIds`, `groupIds`, `:146`). Teste `tests/e2e/canais-atendimento.test.mjs`. | "Testar conexão" ausente (nenhuma rota); conexões reais GATED (BL-08, BL-10); aviso Z-API (C-16) NÃO VERIFICADO na UI. |
| 4 | Atendimento (filas, distribuição, horários, inatividade, pausas, encerramento, respostas rápidas) | Estrutura (REC §9; PROP §2 item 4) | PARCIAL | Filas e horário por fila (`PUT /api/settings/queues/:id`, `channels.ts:181`); distribuição (`channels.ts:123`); horários por canal e geral (`validateHoursConfig`, `channels.ts:31`); respostas rápidas (`company-quick-replies.ts`). | Inatividade (prazo, régua, prévia): ausente; pausas com motivos e tempo máximo: ausente; encerramento com pesquisa de satisfação: ausente; precedência canal > fila > geral (C-10) NÃO VERIFICADA no código. |
| 5 | Templates e mensagens automáticas | Estrutura (REC §9; PROP §2 item 5) | AUSENTE | `frontend/src/App.tsx:164` "Em construção". | Aprovação de templates por número (BL-08). |
| 6 | Tags (seis tipos) | Estrutura (REC §9; PROP §2 item 6) | PARCIAL | Catálogo de seis tipos (`backend/migrations/0008_tags.sql:6`; `backend/src/tags.ts:23-27`; `frontend/src/Tags.tsx`); teste `tests/e2e/contact-tags.test.mjs`; QA `docs/qa/TAGS-LOCAL-QA.md`. | Permissão por tipo (quem aplica) pendente (BL-01). Aplicação em conversas, e-mails e flows ausente. Tags de conversão: BL-05. |
| 7 | Contatos e Empresas (origem, categoria, relacionamento, status, porte, documentos, consentimento, duplicidade) | Estrutura (REC §9; PROP §2 item 7) | PARCIAL | Listas de qualificação (`0013`); porte de empresa (`companySize`, `contact-companies.ts`). | Tipos de documento e validade (CTT-22, ausente); consentimento "texto e canais" (CTT-14) ausente; regras de duplicidade: PARCIAL. |
| 8 | Produtos e Serviços (categorias, estoque, regras de pagamento, descontos) | Estrutura (REC §9; PROP §2 item 8) | PARCIAL | Interface/API locais e configuração de estoque/vagas entregues; PRD-07 rodada 4 corrigiu F-12 e vazio vs. zero com aceite focal independente. A suíte backend global atual passou 663/663 (`artifacts/qa/backend-global-regression-20261210/REPORT.md`). | Baixa automática e ERP continuam gated; validação integral de permissões/produção permanece aberta. C-11 segue aprovado. |
| 9 | Atividades (15 itens, comportamento) | Estrutura (REC §9; PROP C-08 Aprovado) | PARCIAL | Catálogo `0024` e integração local C-08 × CTT-21 em `0031` (vínculo tenant-scoped, backfill, aliases legados e `ever_used`); API/UI em `activity-types.ts`, `contact-activities.ts` e `ContactActivities.tsx`; E2E focal 22/22, modal alinhado ao HTML e verificado em 1440×900/760×900/390×844 (68/68), QA novo com `0001–0031`, db-checks 31/31 e revisão independente aceitou o código. QA `ACTIVITY-TYPES-QA.md` e `CONTACT-ACTIVITIES-QA.md`. | Execução externa por comportamento (mensagem, ligação, reunião) GATED (BL-08/BL-10); nenhuma integração de canal foi simulada como envio. Permissão própria para Configurações › Atividades segue sem decisão. |
| 10 | Requisição e Orçamento (categorias, logotipo, validade, chatbot, notificação; "Consultar IA") | Estrutura (REC §9) | AUSENTE | `frontend/src/App.tsx:172`, "Em construção". | Categorias locais possíveis (F7); "Consultar IA" GATED (BL-09). |
| 11 | Flows (funis, etapas, % de evolução, checklist, motivos, start automático) | Estrutura (REC §9; PROP §2 item 11) | PARCIAL | UI e núcleo backend locais; ver seção 3.4 e `docs/contracts/LOCAL-FLOWS.md`. | Gates e lacunas do contrato seguem em aberto; não converter Aplicado/Em validação em requisito aprovado. |
| 12 | Agendas (locais, campos obrigatórios, templates, antecedência) | Estrutura (REC §9; PROP §2 item 12) | PENDENTE | `frontend/src/App.tsx:176`, "Em construção". REC §4 e PROP §2 marcam D-08 como pendente. | AGD (PENDENTE). |
| 13 | Central de Disparos e Listas Inteligentes (categorias, canais, modelos, horário comercial) | Estrutura (REC §9; PROP ✔/➕) | PARCIAL | Funcionalidade local: telas `ListasInteligentes` e `CentralDisparos` em `frontend/src/Dispatches.tsx`, ligadas em `frontend/src/App.tsx:187`–`:188` e marcadas com `implemented: true` em `frontend/src/shell.tsx:55` e `:60`; API em `backend/src/dsp-lst.ts`; simulação local que não envia (`notSent`). Ver 3.6 e 3.7. QA focal (registros de execução anterior, não reexecutados): `artifacts/qa/lst05-company-audience-20261210/REPORT.md` e `artifacts/qa/dsp03-closeout-20261210/REPORT.md`. `frontend/src/App.tsx:330` ainda mostra "Central de Disparos" como "Em construção" (inconsistência registrada, não corrigida aqui). | Envio real GATED (BL-08, BL-10); landpage e rota pública com token GATED (LST-09; contrato §10.2); funções gated LST-06/10/11/13 e DSP-09/10; e-mail em massa na fase 2 (PROP C-03; REC §9). Categorias e modelos de disparo: lacunas locais em 3.7 (DSP-06..08), fatia F10. Horário comercial para disparos: NÃO VERIFICADO. |
| 14 | Copilot e IA (itens da §8.4) | Estrutura (REC §9; PROP ➕) | GATED | `App.tsx:180`, "Em construção". | BL-09. |
| 15 | Integrações (ERP, estoque, financeiro, calendário, SIP) | Estrutura (REC §9; PROP ➕) | GATED | `App.tsx:181`, "Em construção". | BL-08 (autorização). |
| 16 | Segurança e auditoria (2FA por perfil, senha, LGPD, auditoria, derrubar sessões) | Estrutura (REC §9; PROP ➕) | PARCIAL | Auditoria em backend: tabela `audit_events` (`0001_schema.sql`), chamadas `audit(` em rotas de acesso (6 em `app.ts:1797-2110`), `backend/src/audit.ts`. Sem UI de auditoria. Sessões: revogação apenas no próprio logout (`app.ts:340`). | 2FA inexistente (busca por 2fa, totp e mfa sem resultado); política de senha e LGPD em tela: ausentes; derrubar sessões de outros usuários: ausente (PRM-R8). BL-02. |

Regra de exclusão (C-07, Aprovado): item em uso só pode ser inativado. Evidência: `activity-types.ts:49` (409 para tipo usado) e tags sem exclusão (`tags.ts`). Classificação: PARCIAL (aplicada em catálogos existentes; demais catálogos ausentes; ver §5.5, C-07).

Itens "Sem configuração própria": Chat interno (permissão de uso) e Central de Cobranças (página de mockup) — MOCKUP/PENDENTE conforme 3.5.

### 4.2 Configurações relacionadas (REC §4)

REC §4 é uma tabela de origem→configuração. Cada linha herda a classificação do ID de origem nas seções 3.x e da seção 4.1. Não foi feita classificação separada para evitar duplicidade. Exemplos com status próprio: CONV-02 (PARCIAL), CONV-06 (AUSENTE), CONV-08 (PARCIAL), CONV-38 (PARCIAL), CTT-16 (PRONTO), CTT-22 (AUSENTE), PRD-07 (PARCIAL local; integração ERP/baixa automática gated), AGD-08..12 (PENDENTE), ORG-TIPO (leitura em `company.ts:94`, definição na ativação NÃO VERIFICADA).

### 4.3 Pendências (REC §3)

| Item | Status na fonte | Classificação | Observação |
|---|---|---|---|
| Relatório de orçamentos (ORC-09) | Pendente / sugestão ❓ | PENDENTE | Não é meta. |
| Agenda de Serviços Saúde (TUSS, coberturas, unidades) | Pendência para definir | GATED | Modelo Health "a definir" (AGD §3). |
| MK-21 (selo de nível de triagem + motivo do transbordo) | Sugestão — confirmar | PENDENTE | Não é meta. |
| Pergunta de integrações/publicação ao usuário (TRACKING) | Decisão de direção | GATED (BL-09/BL-10) | Sem autorização específica. |

### 4.4 Proposta (PROP §1 e §2): itens ✔ e ➕

PROP §1 (ordem) e §2 (conteúdo) repetem os blocos de REC §9. Os itens com ✔ são pedidos do usuário; os ➕ são sugestões, por definição da própria PROP ("➕ = sugestão minha"). A classificação de implementação é a mesma das seções 4.1 e 3.x. Itens ➕ **não viram requisito aprovado** por aparecerem em REC §9 ou §11 sem marcador. Ver DV-03.

---

## 5. Permissionamento (REC §11; PROP §3 e §5)

### 5.1 Três camadas, perfis e níveis de visão

| ID | Recurso | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| PERM-01 | Três camadas (GAP, escopo, visão) (REC §11.1; PROP C-01 Aprovado) | Definido 2026-12-02 | PARCIAL | GAP: `access_profiles` e `access_profile_permissions` (`0004_usuarios_acesso.sql:15, :30`). Escopo: canais e filas por usuário e grupo (`group_channels`, `group_queues`). Visão de conversas: `conversationView` (`backend/src/permissions.ts:46`: none, mine, group, scope, all). Visão em outros módulos: ausente. | Visão por módulo (Contatos, Flows, Agendas, Listas, Disparos, Relatórios) ausente (BL-01). |
| PERM-02 | Perfis padrão (REC §11.2; PROP §3.3 "modelos editáveis") | Definido | PARCIAL | Migration `0060_default_access_profiles.sql` completa os nove nomes em tenants novos e existentes. Perfis adicionados sem grants e com visão `none`; `Supervisor` renomeia somente o perfil identificado por `canonical_profile_kind=supervision`. Colisões com perfis customizados são preservadas. Em novas organizações, `Agente` não recebe `contact.sensitive.read`. Seed sintético mapeia o papel legado de supervisão para `Supervisor`. | Matriz de permissões dos novos perfis não foi aprovada nem inferida; o Master precisa configurar permissões explicitamente. Perfis existentes ambíguos e grants legados ficam intactos até revisão (DV-02/D-04); BL-01 continua aberto para cobertura do catálogo. |
| PERM-03 | Teto de desconto por perfil | Definido (REC §11.2) | PARCIAL | `discount_profile_ceilings` e rotas por perfil em `backend/src/products.ts`; teste em `backend/test/products-rules.test.ts`. | Aplicação em pedidos persistidos e aprovação de supervisor seguem limitadas por PRD-10/ORC; confirmar matriz completa BL-01. |
| PERM-04 | Níveis de visão (Sem acesso, Só os meus, Do meu grupo, Das minhas filas, Todos) | Definido (REC §11.1; PROP §3.2) | PARCIAL | Conversas: níveis em `permissions.ts:46-57`; "Do meu grupo" com Equipe (`backend/src/app.ts:166`, C-14 Aprovado). | Níveis em outros módulos: AUSENTE (BL-01). |

### 5.2 Regras PRM-R1 a PRM-R11

| ID | Regra (resumo) | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| PRM-R1 | Sem acesso ao canal, sem conversas dele (salvo "Ver todos os canais") | REC §11.3 definido; PROP ✔ | PRONTO | `visibility()` em `backend/src/app.ts:133-153` (canal e fila, com `channels.view_all` e `queues.view_all`); teste `tests/e2e/journey.test.mjs:123` ("isolamento de canal ... 404 (PRM-R1)"). | Para contatos, busca e timeline: PARCIAL (ver R4/R5). |
| PRM-R2 | Sem acesso à fila, sem conversas dela (salvo "Ver todas as filas") | REC §11.3; PROP ✔ | PRONTO | Idem; teste `journey.test.mjs:116` ("isolamento de fila"). | — |
| PRM-R3 | E-mails de outros usuários só com "Ver e-mails de outros usuários" | REC §11.3; PROP ✔ | AUSENTE | Sem fila de e-mail nem permissão correspondente. | BL-10. |
| PRM-R4 | Dado sem permissão não aparece no histórico (nem borrado) | REC §11.3; PROP ✔ | PARCIAL | Ocultação sensível: `tests/e2e/sensitive-hidden.test.mjs`; `app.ts:933` (`SENSITIVE_KEYS` removidos sem permissão); histórico de alterações filtra campos sensíveis (`contact-change-history.test.mjs`, QA `docs/qa/CONTACT-CHANGE-HISTORY-QA.md`). | Histórico de conversas e Flows: sem código. |
| PRM-R5 | R4 vale em todos os lugares (linha do tempo, busca, notificações, contadores, relatórios, exportações, Copilot) | REC §11.3; PROP ➕ | PARCIAL | Busca e timeline de contatos respeitam sensível (`app.ts:1177`); notificações por atribuição (`contact-activity-reminders.ts:86`). | Relatórios, contadores de dashboard, exportações e Copilot: AUSENTES. |
| PRM-R6 | Ninguém concede permissão que não possui; só Master altera Master | REC §11.3; PROP ➕ | PARCIAL | `last-master-concurrency.test.mjs`; regra de Master em `access_profiles.is_master` (`0004:15`). | Verificação completa de concessão (sem escalonamento) NÃO VERIFICADA; falta matriz (BL-01). |
| PRM-R7 | Alterações de GAP, grupo e escopo auditadas; uso de liberação especial auditado | REC §11.3; PROP ➕ | PARCIAL | `audit(` nas rotas de acesso (6 chamadas em `app.ts:1797-2110`) e `audit.ts`. Auditoria de uso de liberação especial: não encontrada. | BL-02 (quem audita); UI de auditoria ausente. |
| PRM-R8 | Mudança de permissão vale na hora; botão para derrubar sessões | REC §11.3; PROP ➕ | PARCIAL | Permissões carregadas a cada requisição (`loadUserAccess` em `app.ts:220` na visibilidade e `app.ts:1723` no transfer). Derrubar sessões de outros: AUSENTE (só logout próprio, `app.ts:340`). | Botão e rota de revogação (AUSENTE). |
| PRM-R9 | Usuário inativado perde acesso, mantém histórico; conversas e flows redistribuídos | REC §11.3; PROP ➕ | PARCIAL | Inativação de usuário e perfil (`/api/access/users/:id`, `app.ts:2004`; `profile_inactive`, `app.ts:2036`). Redistribuição: AUSENTE. | Redistribuição de conversas e flows (CONV-07, F8). |
| PRM-R10 | Dados sensíveis (CPF, documentos, clínicos, valores e margens) com permissão própria | REC §11.3; PROP ➕ (C-15 Aprovado) | PARCIAL | `contact.sensitive.read` (`permissions.ts:11`); CPF, convênio, plano, sexo, observações protegidos (`app.ts:933`, `1433`). | Documentos (CTT-22) e valores/margens (PRD): AUSENTES. |
| PRM-R11 | Após transferir, remetente perde visão, mantém "Transferida por" (opção A) | REC §11.3; PROP ⚠ e C-12 Aprovado (opção A) | PARCIAL | `conversation_hidden` inserido na transferência (`app.ts:1742`), contadores e busca filtrados por `visibility()`. Registro "Transferida por" NÃO VERIFICADO. | Ver DV-13. |

### 5.3 Catálogo de permissões (REC §11.4; PROP §3.5)

**Medida objetiva:** `backend/src/permissions.ts:7-21` tem **59 chaves no snapshot 2026-12-12**; os nomes e rótulos atuais estão em `backend/src/permissions.ts` e a enumeração não representa uma matriz completa por perfil.

| Módulo (REC §11.4) | Chaves ausentes (exemplos da fonte) | Classificação | Gate |
|---|---|---|---|
| Conversas e Atendimento | `conv.pabx`, encerrar na Entrada, encerrar em lote, alterar motivo e tag, alterar gerente, ver conversas de outros, assumir, usar template, ouvir gravações, baixar anexos, gerenciar respostas rápidas da empresa, chat interno, Copilot | PARCIAL (contagem aproximada: 6 chaves de conversa presentes, de cerca de 20 itens do grupo) | BL-01 |
| Contatos e Empresas | importar, exportar, ações em lote, mesclar, editar consentimento, aplicar tags, ver e-mails de outros | PARCIAL | BL-01 |
| E-mail | acessar caixa coletiva, enviar como coletiva, gerenciar contas e assinaturas | AUSENTE | BL-10 |
| Flows e Tarefas | ver Global, alterar responsável, mover etapa, marcar Fechado/Perdido/Cancelado, reabrir, editar valores, aplicar tags, criar tarefa para outros, Minhas agendas | PARCIAL | `flow.*` existe para a fatia local; matriz completa e permissões para todas as ações ainda precisam reconciliação (BL-01). |
| Produtos e Serviços | incluir, visualizar estoque, incluir regra de pagamento, editar e inativar, ajustar estoque, custo e margem, políticas, teto, aprovar acima do teto, importar e exportar | PARCIAL | Permissões locais para catálogo/estoque/regra; importação/exportação e cobertura integral de acesso continuam pendentes (BL-01). |
| Requisição e Orçamento | criar/editar (presente: `requisition.write`), enviar orçamento, ver de outros, relatório | PARCIAL | BL-01 |
| Listas Inteligentes | Presentes no catálogo: visualizar (`lst.view`, ✔), criar e disparar e encerrar oferta (`lst.publish`, ✔), editar e duplicar (`lst.manage`, rótulo ➕). Ausentes, sem chave: aprovar acima do limite (`dsp.approve_volume` é só da Central de Disparos), resultados e pedidos, exportar | PARCIAL (`backend/src/permissions.ts:19`, `:72`–`:74`; rotas em `docs/contracts/LOCAL-DSP-LST.md` §3.1) | BL-01; pedidos (LST-11) e envio real GATED (BL-08, BL-10) |
| Agendas | visualizar, criar, editar, relatórios, acessar, uma permissão por ação | AUSENTE | BL-01 |
| Central de Disparos | Presentes no catálogo: visualizar módulo e detalhes (`dsp.view`, ✔), criar (`dsp.manage`, ✔), pausar e retomar (`dsp.pause`, ➕), aprovar acima do limite (`dsp.approve_volume`, ➕; sem rota, ver contrato §7), ver destinatários (`dsp.recipients.view`, ➕). Ausentes, sem chave: exportar; cancelar como ação própria (`dsp.end` cobre apenas encerrar) | PARCIAL (`backend/src/permissions.ts:20`, `:75`–`:82`; rotas em `docs/contracts/LOCAL-DSP-LST.md` §3.2) | BL-01; aprovação acima do limite sem rota (contrato §7); envio real GATED (BL-08, BL-10) |
| Dashboards e Relatórios | acessar por página, exportar, ver valores financeiros | AUSENTE | BL-01 |
| Configurações | por seção (Sem acesso / Ver / Editar); credenciais sensíveis | PARCIAL (`access.view`, `access.manage`, `channels.manage`, `queues.manage`, `org.*`) | BL-01 |
| Usuários e Acesso | criar, editar, inativar, redefinir senha e 2FA, derrubar sessão, gerenciar grupos e GAP, alterar Master, ver auditoria | PARCIAL (`access.view`, `access.manage`) | BL-01, BL-02 |

Observação de fonte: REC §11.4 usa termos como "Ver Global", "Ver custo e margem" e "Ver valores financeiros", que dependem de decisão de visão e de dados financeiros ainda não modelados (BL-01).

### 5.4 Prévia "O que este usuário vê" (REC §11.5) e mockup v2.4.0 (REC §11.6)

| ID | Recurso | Status na fonte | Classificação | Evidência local | Dependência / gate |
|---|---|---|---|---|---|
| PERM-05 | Prévia "O que este usuário vê" | REC §11.5 (definido); PROP §4 | AUSENTE | `frontend/src/Acesso.tsx:8`: "Não há prévia ... nem convite nesta fatia". | Depende de PRM-R1..R11 completos (PERM-02 e BL-01). TRACKING: "prévia ... ambiguidades de visão permanecem pendentes". |
| MK-121..MK-136 | Backlog de mockup v2.4.0 (Primeiros passos; Sobre a Empresa; Usuários e Acesso; Canais; Atendimento; Templates e Tags; Contatos, Produtos e Atividades; Requisição, Flows e Agendas; Disparos, Copilot e Integrações; Segurança; painel PABX; Encerramento; Ramal; Permissão PABX) | "Aplicado (v2.4.0/v2.5.0/v2.6.0)" | MOCKUP (por item) | Ver seção 7. | Não são requisito. Itens reais correspondentes entram nas seções 4 e 5. |

### 5.5 Decisões de proposta (PROP §5, C-01 a C-16)

| ID | Decisão | Situação na fonte | Classificação | Evidência / observação |
|---|---|---|---|---|
| C-01 | Modelo em 3 camadas | Aprovado | PARCIAL | PERM-01. |
| C-02 | Usuários e Acesso no passo 2 | Aprovado | PRONTO | Ordem de Configurações (`frontend/src/App.tsx:157-159`: Sobre a Empresa, depois Usuários e Acesso). |
| C-03 | E-mail via Zernio; sem verificação de domínio; massa na fase 2 | Decidido | GATED | Ver EML-11, DSP-07/09; decisão posterior de manter limitações do MVP (REC §11.7). |
| C-04 | Telegram pela Zernio | Decidido | GATED | BL-10. |
| C-05 | Checklist sem prazo por item (D-02) | Mantido | AUSENTE | FLW-08. |
| C-06 | Perdido e Cancelado em oportunidade e processo | Aprovado | AUSENTE | FLW-19. |
| C-07 | Inativar se em uso; excluir só se nunca usado | Aprovado | PARCIAL | `activity-types.ts:49` e tags sem exclusão; faltam demais catálogos (produtos, flows). |
| C-08 | Lista de 15 atividades com comportamento | Aprovado | PARCIAL | Catálogo e `ever_used` integrados ao registro local e aceitos em QA; execução externa continua GATED. Ver §4.1 item 9. |
| C-09 | Sem limites de conversas por padrão (limite opcional global, exceção por usuário) | Aprovado | PARCIAL | Capacidade por usuário (`channels.ts:123`, `user_conversation_capacities`, `0006_channels_queues.sql:47`); exceção global: NÃO VERIFICADA. |
| C-10 | Precedência do horário: canal, depois fila, depois geral | Aprovado | PARCIAL | Horários por canal, fila e geral existem (`channels.ts:31`, `:147`, `:185`); ordem de precedência NÃO VERIFICADA. DV-14. |
| C-11 | Regra de pagamento criada em Configurações › Produtos | Aprovado | AUSENTE | PRD-09 (BL-01). |
| C-12 | Após transferir (opção A) | Aprovado | PARCIAL | PRM-R11. |
| C-13 | Uma só categoria de contato | Aprovado | PRONTO | Coluna única `contacts.category` (`backend/migrations/0010_contact_qualification.sql:7`) e lista configurável de categorias (`0013`). |
| C-14 | Grupo "Equipe" define a visão "Do meu grupo" | Aprovado | PRONTO | `access_groups.is_equipe` (`0004`); uso em `app.ts:166`; teste `acesso-usuarios.test.mjs`. |
| C-15 | Dados sensíveis com permissão própria | Aprovado | PARCIAL | `contact.sensitive.read` existe; cobertura por módulo incompleta (PRM-R10). |
| C-16 | Z-API: só alerta, com selo "Não oficial" | Aprovado | GATED | Provider `z_api` (`channels.ts:12`); selo na UI NÃO VERIFICADO. |

---

## 6. Divergências entre fontes e decisões bloqueadoras

### 6.1 Divergências registradas (não resolvidas aqui)

| ID | Divergência | Fontes | Efeito na prontidão |
|---|---|---|---|
| DV-01 | Unidade de negócio: "fora da primeira versão" versus "unidades de negócio" na configuração "Sobre a Empresa" | REC §1 (Unidade de negócio fora da primeira versão), REC §6 (2026-11-26), MK-40; REC §9 item 1; PROP §2 item 1 ✔ | Sobre a Empresa já grava unidades (`company.ts`, `org_business_units`). Escopo por unidade fica em aberto. BL-04. |
| DV-02 | Perfis padrão: REC §11.2 traz nove nomes; migration 0004 criava quatro. | REC §11.2; PROP §3.3; `0004_usuarios_acesso.sql:119-125` | Decisão local DV-02 documentada em 2026-12-12: aplicar os nove nomes em migration 0060, sem conceder capacidades pelos nomes. A matriz funcional de BL-01 permanece parcial. |
| DV-03 | Status de aprovação das regras PRM-R5 a R11: REC §11.3 apresenta sem marcador; PROP §3.4 marca ➕ (sugestão) | REC §11.3; PROP §3.4 | Não tratadas como aprovadas até confirmação. |
| DV-04 | Catálogo de permissões: REC §11.4 não marca ✔/➕; PROP §3.5 marca parte como ➕ | REC §11.4; PROP §3.5 | Chaves de permissão podem ser parcialmente sugestão. BL-01. |
| DV-05 | Checklist sem prazo por item (D-02) versus "prazo por item do checklist" (texto do usuário em PROP §2, item 11) | REC §10 D-02; PROP §2 item 11 ⚠ | Resolvida na fonte por C-05 (mantido D-02). Não é divergência aberta. |
| DV-06 | Tempo máximo de pausa e aprovação: validados em CONV-02 e marcados ➕ em PROP §2, item 4 | REC §1 CONV-02; PROP §2 item 4 | Mantida a divergência (TRACKING). |
| DV-07 | Nomes de variáveis em respostas rápidas: REC CONV-24 usa `{nome}` e `{protocolo}`; PROP §2 item 4 (➕) sugere `{primeiro_nome}` e `{agente}` | REC CONV-24 detalhe (linha 576); PROP §2 item 4 | Implementação usa `{nome}` (`company-quick-replies.ts`). Escolha de nomes não decidida. |
| DV-08 | Cards de mídia (CONV-23): "cadastrados em Configurações" sem seção correspondente em REC §9 | REC §1 CONV-23; REC §9 | Lacuna de fonte. |
| DV-09 | Unidade de "interação" para a tag de primeiro contato (CTT-15) não definida na fonte | REC CTT-15 detalhe (linha 796); TRACKING | Interpretação local (conversas inbound distintas) pendente de confirmação. |
| DV-10 | {protocolo} em respostas rápidas: aceito por CONV-24, sem significado definido | REC CONV-24 detalhe (linha 576); TRACKING | BL-11. |
| DV-11 | Zernio: limites de envio e rastreamento pendentes de documentação oficial; alternativa a ser definida antes da fase 2 | REC §9, §11.7; PROP C-03 | BL-10. |
| DV-12 | E-mail: DSP-07 e DSP-09 citam "domínio verificado" e SPF/DKIM/DMARC; C-03 retira a verificação de domínio do e-mail de atendimento | REC §1 DSP-07, DSP-09; PROP C-03 | Não é possível aplicar as duas regras ao mesmo tempo sem decisão. DSP fica GATED. |
| DV-13 | Registro "Transferida por…" após transferir: REC §11.3 (opção A) | REC §11.3; PROP C-12 | Verificar registro na linha do tempo (NÃO VERIFICADO). |
| DV-14 | Precedência de horário (C-10) entre canal, fila e geral | REC §9 item 4; PROP C-10 | Ordem no código não verificada. |
| DV-15 | Tags de conversão: não estão entre os seis tipos de tag de REC §9 (Conversa, Contato, Profissional, E-mail, Flow, IA) | REC detalhe CONV-38 (linha 1334), CPB-17 (320), DSB-04 (364), CONV-37 (692), MK-24/27 (1386/1389); REC §9 item 6; TRACKING | BL-05. |
| DV-16 | Peso e altura (CTT-10, Validado) pendentes por P-12 | REC §1 CTT-10; TRACKING | BL-11. |
| DV-17 | MK-21 e D-08 pendentes ("Sugestão — confirmar"; "Pendente para Configurações") | REC §3, §10 | PENDENTE. |
| DV-18 | CPB-10 descreve salvamento automático sem Editar/Salvar e, no mesmo detalhe, rodapé Editar/Salvar com bloqueio até editar | REC CPB-10 detalhe (linhas 353–354), CONV-43 (linha 1514), MK-76 (linha 1438) | Divergência interna da fonte; esclarecer antes de implementar o comportamento de edição/salvamento de requisição Business. |
| DV-19 | Proposta de Agendas diz que campos obrigatórios resolvem D-07; REC define D-07 como disponibilidade e D-08 como campos obrigatórios pendentes | PROP §2 item 12 (linha 91); REC D-07/D-08 (linhas 1633–1634) | Referência conflitante; manter D-08 pendente até corrigir/confirmar o ID na fonte, sem assumir que os campos estão decididos. |

### 6.2 Bloqueadores de decisão (BL)

| ID | Decisão necessária | Bloqueia | Quem decide (conforme fontes) |
|---|---|---|---|
| BL-01 | Matriz de permissões completa de REC §11.4 (inclui chaves para Produtos, Flows, Listas, Agendas, Disparos, Dashboards, e-mail, PABX, import/export, visões por módulo) | PRD, FLW, LST, AGD, DSP, DSB, CTT-27, CTT-28, CONV-39/40, PRM-R3, R5, R8, prévia | Direção e responsável técnico (TRACKING: "decisão para desbloquear Produtos"). |
| BL-02 | Identidade e credencial inicial (convite, status Convidado, 2FA, política de senha, identidade do "supervisor") | Usuário Master (criação), convite, 2FA (Config §16), aprovação de pausa (CONV-02), aprovação de desconto (PRD-10) | Direção; responsável técnico. |
| BL-03 | Modelo de roteamento fila × canal × preferência × gerente | CONV-09, CONV-10, CTT-18 (fila preferencial), CONV-08 completo | Responsável técnico e negócio (TRACKING). |
| BL-04 | Unidade de negócio (DV-01) | Escopo por unidade, Sobre a Empresa (unidades), Dashboards Business (sem filtro de unidade) | Direção. |
| BL-05 | Tipo de tag para "tag de conversão" (DV-15) | CONV-38, CONV-32, DSB-04, CPB-17 | Direção (catálogo de tipos). |
| BL-06 | Unidade de "interação" (CTT-15) | CTT-15, DSB-02 (novos leads) | Negócio. |
| BL-07 | Armazenamento de arquivos e mídia (anexos, fotos, documentos, PDF, logotipo) | CONV-20..23, CTT-13, CTT-22, PRD-05, FLW-24, ORC-01/07, LST-09 | Arquitetura (não aprovada; AGENTS.md). |
| BL-08 | Integrações reais: WhatsApp (Meta/Gupshup/Z-API), Telegram, Instagram, PABX/SIP, WhatsApp Call, URA | CONV-03, CONV-13 (validação), CONV-16..19, CONV-45/46, DSP, AGD-08, CTT-12/13 (automáticos), CTT-21 (automação), templates | Direção (autorização específica; "Integrações reais e deploy não autorizados", PROJECT_STATE). |
| BL-09 | Provedor de IA e arquitetura do Copilot (base de conhecimento, ERP) | Copilot inteiro (CONV-28..30, 34, 42), CPB-*, ORC-06, DSP-10, LST-13 | Direção e responsável técnico. |
| BL-10 | Zernio e canal de e-mail (credenciais, limites, rastreamento, fase 2 de massa) | EML-01..13, EML-15, DSP-07/09, CONV-41, CTT-21 (automação por e-mail), AGD-08 (e-mail) | Direção; documentação oficial da Zernio (REC §11.7). |
| BL-11 | Semântica de {protocolo}; peso e altura (P-12); MK-21; ORC-09 | CONV-24 completo, CTT-10 completo, TRIAGEM Saúde | Direção/negócio. |

---

## 7. Backlog de mockup (REC §5, MK-01 a MK-136)

Estes IDs são **referência de tela**, não requisito. A classificação dos requisitos correspondentes está nas seções 3 a 5. Não usar o mockup como cobertura.

| Faixa | Conteúdo resumido | Requisito real correspondente | Situação no código |
|---|---|---|---|
| MK-01..MK-07 | Status de agente, Iniciar em Filas, aceite, + em ligação, fila preferencial | CONV-02/03/04/05/09/16/19 | PARCIAL a AUSENTE (ver 3.1). |
| MK-08..MK-13 | Sino de ligação abandonada, gerente, e-mail no menu +, Ligar, encerramento de ligação, painel de ligação | CONV-09, CONV-10, CONV-16..18 | AUSENTE/GATED (BL-08). |
| MK-14..MK-19 | Painel do Copilot, rascunho, ações | CONV-28..30, CONV-42 | GATED (BL-09). |
| MK-20 | Indicadores da requisição Saúde | REQ-SAÚDE, CONV-35 | AUSENTE (Saúde). |
| MK-21 | Selo de nível de triagem | REC §3 | PENDENTE. |
| MK-22..MK-23 | Remover seletor Saúde/Negócios; Salvar e Editar | ORG-TIPO; CONV-35, CONV-44 | PARCIAL. |
| MK-24..MK-30 | Quebra de protocolo, busca no histórico, Encerrados, tag de conversão, modo seleção, Encerrar na Entrada, card da fila | CONV-37..40 | PARCIAL/AUSENTE. |
| MK-31..MK-38 | Contatos & Empresas (lista, redes, linha do tempo, Cadastrar empresa, documentos, atividades, estoque) | CTT-01/02/08/12/13/22/23/24, PRD-04/07 | PARCIAL; Produtos e estoque/vagas têm implementação local, enquanto documentos e itens restantes mantêm os gaps em 3.2/3.3. |
| MK-39 | Políticas de desconto e formas de pagamento | PRD-09/10/11 | PARCIAL local; revisar cobertura por regra em 3.3. |
| MK-40 | Remover unidade de negócio de conversas e filas | DV-01 / BL-04 | Não verificado na UI; decisão pendente. |
| MK-41..MK-44 | Flows (kanban, processos, card, Minhas tarefas) | FLW-02..07, FLW-15 | PARCIAL local; ver 3.4 e os limites do contrato. |
| MK-45..MK-50 | Listas Inteligentes (design, cancelar, status, envio) | LST-01..14 | PARCIAL local (LST-01, 02, 03, 05, 07, 08); AUSENTE (LST-04, 12, 14); GATED (LST-06, 09, 10, 11, 13). Ver 3.6. |
| MK-51..MK-53 | Central de Disparos (painel, e-mail, criação) e Meus E-mails | DSP-01..12, EML-01..15 | DSP: PARCIAL local (DSP-01, 03..08, 11, 12); AUSENTE (DSP-02); GATED (DSP-09, 10). Ver 3.7. E-mail: ver 3.8. |
| MK-54..MK-60 | E-mail (tipo, encerramento, novo e-mail, tags, filas) | EML-05..15 | PRONTO (EML-05) / GATED. |
| MK-61..MK-67 | Agenda de Serviços (painel, configuração, lembretes, relatórios, acesso) | AGD-01..14 | PENDENTE. |
| MK-68..MK-70 | Forma de pagamento e cross-selling em listas; porte de empresa | LST-15, LST-04, CTT-23 | AUSENTE; porte: PARCIAL. |
| MK-71..MK-77 | Copilot Business, Orçamento Inteligente, PDF, requisição Business, categorias | CPB-24..33, ORC-01..08, CPB-27 | GATED/AUSENTE. |
| MK-78..MK-82 | Copilot revisado, Dashboards Business | CPB-24..30, DSB-01..09 | GATED/AUSENTE. |
| MK-83 | Busca em Meus E-mails | EML-15 | GATED. |
| MK-84..MK-86 | Vários profissionais; Minhas agendas; conflito de horário | AGD-13, AGD-14, FLW-20 | PENDENTE. |
| MK-87..MK-90 | Seletor Saúde/Business removido; preferências; salvamento automático (sem chave); Valor Padrão | ORG-TIPO; CPB-31; CONV-43 (substituído); PRD-03/04 | PENDENTE/N/A/AUSENTE. |
| MK-91..MK-93 | Menu e marca; Minhas Tarefas; Cobranças (ilustrativa) | MENU; FLW-15; COB-01 | Flows e Minhas Tarefas têm implementação local parcial (`frontend/src/shell.tsx`); COB-01 continua MOCKUP e não requisitada. |
| MK-94 | Chat interno | CHT-01 | PARCIAL LOCAL; tela e navegação integradas para texto. Ver evidência CHT-01 acima. |
| MK-95..MK-98 | Tags Profissional/Contato no card e no cabeçalho | CTT-17, CTT-28, CTT-29 | PARCIAL/PRONTO. |
| MK-99..MK-107 | Campos do card; Agendar serviço; Minhas tarefas (cards, lista e calendário); requisição | CTT-30, FLW-21, CONV-35/44 | AUSENTE/PARCIAL. |
| MK-108..MK-109 | Nome do projeto; Cobranças | — | Sem requisito. |
| MK-110..MK-120 | Ajustes v2.3.0: seletor removido, Flows (tag, checklist, card), Copilot Business | FLW-22..26, CPB-24..33 | PENDENTE/PARCIAL/GATED; FLW-22/24 seguem em validação, componentes FLW locais têm cobertura parcial. |
| MK-121..MK-130 | Configurações v2.4.0: Primeiros passos, Sobre a Empresa, Usuários, Canais, Atendimento, Templates e Tags, Contatos/Produtos/Atividades, Requisição/Flows/Agendas, Disparos/Copilot/Integrações, Segurança | §4.1 e §5 | PARCIAL/AUSENTE. |
| MK-131..MK-136 | Painel do PABX, identificação, encerramento obrigatório, ramal, permissão PABX (v2.5.0/v2.6.0) | CONV-45/46, CONV-18 | GATED (BL-08). |

Itens do REC §5 com "Aplicado no mockup" e Validado correspondente foram classificados pelo requisito (seções 3 e 4), não pelo status do mockup.

---

## 8. Sequência recomendada de fatias

Regras: cada fatia precisa de ordem de trabalho específica antes de iniciar (AGENTS.md). Fatias com BL não resolvido ficam em espera. A ordem prioriza itens **Validado** sem bloqueio externo. Itens com Aplicado, Em validação ou Proposta entram só após confirmação.

| Fatia | Conteúdo (IDs) | Pré-requisito | Saída demonstrável |
|---|---|---|---|
| **F0 · Decisões** (sem código) | Fechar BL-01 (matriz de permissões), BL-02 (identidade e 2FA), BL-03 (roteamento), BL-04 (unidade), BL-05 (tipo de tag de conversão), BL-06 (interação) | Direção e responsável técnico | Registro das decisões em REC/PROP/TRACKING por quem decide. |
| **F1 · Permissionamento** | Catálogo completo (REC §11.4, `permissions.ts`), PERM-01..04, PRM-R3, R5..R9, R11 pendentes, PERM-05 prévia, PERM-02 perfis aprovados | F0 (BL-01, BL-02) | Matriz testada; prévia "O que este usuário vê"; E2E de visão. |
| **F2 · Encerramento e busca de conversas** | CONV-38 (sem tag de conversão até BL-05), CONV-39, CONV-40, CONV-36 (aplicação de tags de conversa), CONV-37 (busca por palavra; índice) | F1 (permissões de encerrar em lote e na Entrada) | Encerramento completo sem integração; testes de permissão. |
| **F3 · Estados e transferências** | CONV-06, CONV-07 (inatividade com tempo configurável), CONV-12 (Pendentes), CONV-11 (observação visível), CONV-13 (transferência por canal, simulada), CONV-14/15 (encaminhamento textual) | Modelo de estados (migration aprovada); F1 | Abas Inativos e Pendentes; histórico de transferências; E2E. |
| **F4 · Distribuição e gerente** | CONV-08 completo (prioridade, critério de empate), CONV-09 e CTT-18 (fila preferencial), CONV-10 (roteamento a gerente), CONV-02 (motivos, tempo máximo) | BL-03; BL-02 (supervisor) | Distribuição configurável; roteamento de conta nomeada. |
| **F5 · Contatos & Empresas remanescentes** | CTT-01/02 (ações rápidas sem integração, coluna 👁), CTT-08 (cabeçalho e seções Qualificação, Saúde, Profissional), CTT-23 (seção de contatos da empresa), CTT-27 (importar, exportar, lote; após BL-01), CTT-28 (aplicação de tag Profissional; após BL-01), CTT-12 manual, CTT-10 (peso e altura após BL-11) | F1 para CTT-27/28; BL-11 para CTT-10 | Card completo sem integrações; importação com permissão. |
| **F6 · Produtos e Serviços** | PRD-03/04 (cadastro), PRD-01/02 (lista e busca), PRD-08, PRD-07 (estoque local), PRD-09..12 (regras, descontos, simulador); PRD-05 após BL-07; PRD-06 | F1 (BL-01: permissões de Produtos); C-11 | Catálogo com regras; simulador. Base para F7. |
| **F7 · Configurações restantes locais** | Requisição e Orçamento (Config §10: CPB-27 categorias, ORC-01/02 configurações), Flows config (Config §11, FLW-19 após BL-01), Agendas config apenas após validação (não agora), Templates (Config §5) só após decisão de canal | F6 (Produtos para ORC), F8 (funil) | Telas de Configurações deixam de ser "Em construção". |
| **F8 · Flows** | FLW-01..08, FLW-11, FLW-13..19, FLW-23, FLW-26, FLW-27; CONV-31..33 (criação de Flow); CTT-19 | F1 (Global), F7 (config), F3 (estados) | Kanban, processo, checklist, tarefas, linha do tempo. |
| **F9 · Dashboards Business (local)** | DSB-01 (com dados atuais: TME, TMR, TMA, encerrados), DSB-03, DSB-04 (sem tag de conversão até BL-05) e, depois de F8, DSB-02, DSB-05..08 | F1 (acesso por página), F2, F8 para vendas | Painel Atendimento local; Vendas após Flows. |
| **F10 · Listas e Disparos locais (Proposta; sem ordem de trabalho)** | Fechar lacunas locais das linhas PARCIAL e AUSENTE de LST e DSP: LST-01/02 (listagem e edição), LST-03 e LST-15 (preço, estoque e forma de pagamento), LST-05 (filtros de contato, após decisão sobre categorias de Saúde, contrato §10.4), LST-07/08 (critério de oferta encerrada), LST-12 e DSP-02 (agregados sem provedor), LST-14 (design, após decisão de LST-09), DSP-01 (período e cards), DSP-03 (categoria, tipo, responsável, ordenação), DSP-04 (funil; exportação após BL-01), DSP-05 (busca), DSP-06 (modelos após decisão de Configurações §5), DSP-07/08 (categoria, validade, tipo), DSP-11 (checklist e custo, sem envio) | F1 (BL-01: permissões de exportação e de `dsp.approve_volume`); F6 (PRD-07, PRD-09 e PRD-10 para LST-03 e LST-15); BL-05 e BL-07 onde indicado | Lacunas locais fechadas com testes; sem envio real, sem landpage pública e sem aceite de módulo. Fora da ordem sugerida até haver ordem de trabalho. |
| **G · Gated (não iniciar sem decisão e autorização)** | Copilot (CONV-28..30, 34, 42; CPB-*; ORC-06); e-mail Meus E-mails (EML-01..15, CONV-41); telefonia e PABX (CONV-16..19, CONV-45/46, MK-131..136); canais reais e templates (CONV-03 janela, CTT-12/13 automáticos, CTT-21 automação, DSP-09/10, LST-06/09/10/11/13, AGD-08..10); Agenda de Serviços (AGD-01..14, após validação e modelo Saúde); envio real e funções gated de Central de Disparos e Listas (DSP-09/10, LST-06/09/10/11/13); a parte local de LST/DSP está na fatia F10 | BL-08, BL-09, BL-10, validação de AGD | Só com autorização específica e arquitetura aprovada. |
| **Fora de meta** | Cobranças (COB-01); ORC-09 até confirmar; Saúde (modelo a definir) | Decisão | Não entram na prontidão sem confirmação. Chat interno tem fatia local parcial; manter os limites e gates listados em CHT-01. |

Ordem sugerida entre fatias: **F0 → F1 → F2 → F3 → F4 → F5 → F6 → F7 → F8 → F9**. F5 e F6 podem seguir em paralelo depois de F1. Gated só após BL.

---

## 9. Itens NÃO VERIFICADOS

Não inspecionado nesta tarefa. Qualquer item abaixo que aparecer como PRONTO depende apenas de registro de QA e não foi reexecutado.

- **Testes e runtime:** nenhum teste, build ou runtime foi executado (proibido pela tarefa). Os números de QA são citados de `TRACKING.md`, `PROJECT_STATE.md` e `docs/qa/*.md`.
- **Compose e schema em produção:** não verificados. O `PROJECT_STATE.md` declara que o compose principal está no schema `0003`, sem as migrations `0004`–`0030`; não foi confirmado.
- **`backend/dist/`:** não comparado com `backend/src/`.
- **UI detalhada:** só `grep` e leitura de arquivos principais. Não verificados: estado do campo de resposta antes do aceite (CONV-04), aviso de saída da requisição (CONV-44), cabeçalho de tags em Conversas (CTT-29), coluna 👁 e ações rápidas (CTT-01), "Ver card" e "Voltar ao contato" (CTT-24), filtros completos de timeline (CTT-20), "Registro Transferida por" (PRM-R11), selo Z-API (C-16).
- **Precedência de horário** (C-10) e exceção global de limite (C-09): não verificadas no código.
- **Validação de dígitos do CNPJ** (CTT-07) e valores padrão da criação de contato (CTT-06): não verificados.
- **Regras de "Paciente potencial" e "Paciente"** (CTT-09): não verificadas.
- **Mensagens de erro e avisos de permissão:** não verificadas.
- **`docs/architecture/PRODUCTION-READINESS-ROADMAP.md`, `MVP-LOCAL-PLAN.md`, `MVP-LOCAL-DECISIONS.md` e `docs/contracts/MVP-LOCAL-HTTP.md`:** não lidos nesta tarefa (fora do escopo de leitura definido). Podem conter decisões que alteram a sequência da seção 8.
- **`scripts/verify-local.sh` e `tests/qa-independent/`:** não lidos.
- **Dados de seed:** `backend/src/seed.ts` lido apenas para perfis. Nenhum dado de paciente ou cliente foi usado ou copiado.
- **Mockup:** não comparado visualmente; a leitura foi limitada a `grep` por rótulos e à verificação de hash.
- **Documentos do `TRACKING.md` com numeração duplicada e subfatias:** referenciados, não reconciliados.
- **Estado do Orca e do GitHub:** não verificados nesta tarefa (sem comandos externos).

---

## 10. Índice de evidências e contagem

### 10.1 Principais arquivos e símbolos consultados

| Caminho | Uso |
|---|---|
| `backend/src/app.ts` | Rotas de auth, presença, conversas, aceite, transferência, encerramento, requisição, contatos, acesso, `visibility()` (133-153), similaridade (1085), busca (1177), `SENSITIVE_KEYS` (933), `pg_trgm` (1030) |
| `backend/src/permissions.ts` | 19 chaves (7-19), `CONVERSATION_VIEWS` (46) |
| `backend/src/contact-companies.ts` | Empresas: listagem (91), criação (117), timeline (128), filtros (85) |
| `backend/src/contact-tags.ts`, `tags.ts` | Tags de contato (20-26) e catálogo de seis tipos (23-27) |
| `backend/src/contact-activities.ts`, `contact-activity-reminders.ts`, `activity-types.ts` | Atividades, lembretes, notificações, catálogo de 15 tipos (49: `activity_type_in_use`) |
| `backend/src/contact-status-automation.ts`, `contact-timeline.ts`, `contact-qualification-options.ts` | CTT-16, CTT-20, CTT-09 |
| `backend/src/channels.ts`, `distribution.ts` | Canais e providers (11-16), distribuição (`distributeInbound`), horários, capacidade |
| `backend/src/company.ts` | Sobre a Empresa (`RESOURCES`, GET/PATCH `/api/company`) |
| `backend/src/company-quick-replies.ts`, `personal-quick-replies.ts` | CONV-24/25 |
| `backend/src/audit.ts` | Auditoria |
| `backend/migrations/0001`–`0030` | Schema e evolução (ver 3.x) |
| `frontend/src/shell.tsx:48-57` | Menu e flags `implemented` |
| `frontend/src/App.tsx:155-185` | Configurações e estados fixos |
| `frontend/src/Acesso.tsx:8` | Ausência de prévia e de convite |
| `frontend/src/SobreEmpresa.tsx:1-10` | Escopo fora da fatia |
| `frontend/src/Atendimento.tsx:490-583` | Requisição (Editar e Salvar) |
| `frontend/src/Contatos.tsx`, `Empresas.tsx`, `ContactTimeline.tsx`, `Tags.tsx`, `CanaisAtendimento.tsx`, `ActivityTypeSettings.tsx`, `ContactActivities.tsx`, `ActivityNotifications.tsx`, `ContactQualificationSettings.tsx` | Telas com itens classificados |

### 10.2 Testes e QA citados (não reexecutados)

- `tests/e2e/`: `journey`, `conversation-transfer-availability`, `conversation-message-replies`, `conversation-delivery-status`, `personal-quick-replies`, `company-quick-replies`, `canais-atendimento`, `activity-types`, `acesso-usuarios`, `last-master-concurrency`, `sobre-empresa`, `sensitive-hidden`, `scope-loss`, `security`, `persistence`, `contact-*` (search, filters, first-contact, birth-date, account-manager, activities, activity-reminders, change-history, email-type, health, marketing-consent, observations, qualification-options, results-views, search-pagination, search-views-api, similarity, status-automation, tags, ui-resilience), `company-*` (search, professional, list-pagination, quick-replies).
- `backend/test/`: `channels.test.ts`, `company.test.ts`, `security.test.ts`.
- `docs/qa/`: 30 arquivos, incluindo `INTEGRATED-E2E-QA.md`, `VERIFY-LOCAL-QA.md`, `MVP-LOCAL-ACCEPTANCE.md`, `CONV-11-AVAILABILITY-QA.md`, `CTT-02-LISTA-CARDS-QA.md`, `CONTACT-CHANGE-HISTORY-QA.md`.

### 10.3 Contagem por classificação

Método: contagem automática da coluna "Classificação" das tabelas deste arquivo (linhas cujo primeiro campo é um ID). Linhas MK (seção 7) ficam fora, por serem referência de tela. As seções 3.x somam 224 IDs de REC §1; a seção 5 soma 32 (PERM/PRM-R e C-01..C-16); a seção 4.1 soma 17 itens de REC §9 (por número de seção).

| Classificação | IDs de REC §1 (seção 3) | PERM/PRM-R e C-01..C-16 (seção 5) | Seções de REC §9 (seção 4.1) | Total |
|---|---:|---:|---:|---:|
| PRONTO | 14 | 5 | 0 | 19 |
| PARCIAL | 84 | 19 | 12 | 115 |
| AUSENTE | 32 | 5 | 2 | 39 |
| GATED | 69 | 3 | 2 | 74 |
| PENDENTE | 19 | 0 | 1 | 20 |
| N/A | 5 | 0 | 0 | 5 |
| MOCKUP | 1 | 0 | 0 | 1 |
| **Total** | **224** | **32** | **17** | **273** |

Leitura da tabela:
- A classificação atual das 224 linhas de REC §1 inclui **14 PRONTO**, **84 PARCIAL**, **32 AUSENTE**, **69 GATED**, **19 PENDENTE**, **5 N/A** e **1 MOCKUP**. PRONTO significa evidência local conforme o critério descrito em cada linha, não prontidão integral para produção.
- Dos 224 IDs de REC §1, **19 estão em PENDENTE** (Em validação, Sugestão ou Pendente), **5 são N/A** e **1 é MOCKUP** (COB-01). Restam **199 IDs com status Validado, Aplicado ou Ajustado** na fonte (sendo que só os "Validado" são aprovação de requisito; ver legenda).
- Após as reconciliações locais desta rodada, a contagem mecânica das linhas classificadas mostra **39 AUSENTE**, **74 GATED** e **115 PARCIAL** entre os grupos da tabela. Em 2026-12-11 a recontagem por script da seção 4.1 deu 12 PARCIAL e 2 GATED (linhas 14 e 15); a versão anterior registrava 11 e 3, e foi corrigida. Os demais totais não mudaram. Nas 27 linhas LST-01..15 e DSP-01..12, a reconciliação de 2026-12-10 deixou **15 PARCIAL**, **5 AUSENTE** e **7 GATED** (antes: 19 AUSENTE e 8 GATED, sem nenhuma PARCIAL); detalhes em `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-gap-map-reconciliation-20261210.md`. Estes totais descrevem a classificação registrada, não substituem validação de runtime e serão recalculados se a classificação das demais linhas mudar.
- O resumo de módulos abaixo é histórico e não deve ser usado como retrato atual até reconciliação de cada linha: a leitura-base atribuía lacunas altas a Flows e Produtos antes de suas implementações locais.

## 11. Reconciliação factual · 2026-12-10

Esta atualização corrige afirmações que ficaram desatualizadas após implementação local posterior à leitura-base. Ela **não altera** os rótulos de produto nem promove itens `Aplicado`, `Em validação`, `Pendente` ou derivados da proposta a requisitos aprovados.

- **Flows:** a seção 3.4 e a configuração §4.1.11 agora registram núcleo backend e interface local parciais. Evidência: `backend/src/flows.ts`, `frontend/src/Flows.tsx`, `artifacts/qa/flows-core-local-20261209/README.md`, `artifacts/qa/flows-opportunity-won-automation-20261210/REPORT.md` e `artifacts/qa/flows-ui-browser-next-20261210/REPORT.md`. A rodada de UI usa fixture em memória e não verifica autorização real de todos os escopos. FLW-18 continua limitado a oportunidade ganha → processo; FLW-09/10/12, D-02, responsável padrão e itens ainda em validação permanecem gaps/gates.
- **Produtos e Serviços:** PRD-07 rodada 4 corrigiu F-12 e o campo vazio de alerta; aceite focal independente em `artifacts/qa/products-stock-settings-prd07-20261210/round-4/INDEPENDENT-REVIEW.md`. Baixa automática/ERP permanecem abertos; suíte backend global não foi executada nesta rodada. PRD-07 continua PARCIAL.
- **Contatos ↔ Empresas (CTT-24):** correção focal de busca paginada, corrida na UI, retry e retorno foi aceita após revisão independente em `artifacts/qa/ctt24-inline-navigation-20261210/INDEPENDENT-REVIEW.md`. Mantém PARCIAL por limitações de concorrência entre sessões distintas, capturas transitórias e escopo somente local; não altera a contagem 10.3.
- **FLW-12:** o card agora comunica o gate sem oferecer ação. Revisão independente aceitou focalmente a rodada 3 em `artifacts/qa/flw12-start-conversation-20261210/round-3/INDEPENDENT-REVIEW.md`. FLW-12 segue GATED até decisão da matriz e integração de canal/template; não altera a contagem 10.3.
- **Dashboards Business:** DSB-01..06 refletem evidências locais posteriores à leitura-base: UI/API para Atendimento e DSB-02/04, vendas DSB-05/06, e séries em DSB-03. DSB-07/08 agora têm funis locais PARCIAIS, com semântica corrigida e a fórmula de faixas ainda marcada Proposta; a implementação local não a promove. A regressão backend opt-in mais recente passou 719/719, zero `not ok`, numa única execução descartável após correção do teardown CONV-10; a revisão é ACCEPT WITH GAPS e não prova repetibilidade. O cleanup backend não depende de RLS. O E2E usa purge tenant-scoped, com triggers ativos e sem `session_replication_role`, em Postgres descartável; usa superuser nas fixtures/limpeza e `doctorsale_app` na API. DSB-09 continua gated. Evidências em `docs/qa/` e `artifacts/qa/`.
- As contagens da seção 10.3 foram recalculadas para Flows, Produtos, Dashboards, permissões e, em 2026-12-10, para as 27 linhas LST-01..15 e DSP-01..12 (antes: 19 AUSENTE e 8 GATED; depois: 15 PARCIAL, 5 AUSENTE e 7 GATED). A contagem foi feita por script sobre a coluna Classificação e conferida com a tabela; detalhes e hashes em `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-gap-map-reconciliation-20261210.md`. Esse arquivo foi modificado em disco por outro processo às 13:27:17 (-0300), antes da edição de LST/DSP, e o conteúdo alterado não foi identificado; a próxima reconciliação deve conferir essa alteração. Outras classificações e o resumo antigo de módulos não foram auditados nesta atualização; conferir o estado atual antes de usá-los para priorização.

### Aditivo · evidência local de CONV-01, CONV-10, PRD-03 e DSB-07/08 · 2026-12-10

- CONV-01 segue PARCIAL: focais 13/13 fresh/upgrade, regressões 47/47, browser logout 9/9, timeline desktop/mobile com 403 sem conv.view, backend 719/719 limpo pós-expansão e cleanup CONV-10 corrigido. G4 reconciliado; G5 é limitação histórica; corrida logout/transferência sem ordem forçada. ERR_ABORTED ainda sem causa; acessibilidade assistiva não avaliada. Decisão local de actorName não promove REC/PROP. Sem 2FA/telefonia ou fechamento do módulo.
- CONV-10, PRD-03 e DSB-07/08 seguem PARCIAIS com as evidências atualizadas nas linhas acima. Para DSB-07/08, a fórmula não foi promovida: os status e o rótulo Proposta da fonte foram preservados.
- As duas novas classificações PARCIAL correspondem a DSB-07/08 movidos de AUSENTE; contagens da seção 10.3 foram ajustadas. Mockup intacto. Esta atualização não representa prontidão de produção nem reconciliação final do projeto.

### Aditivo · reconciliação factual DSB-03 · 2026-12-11

- DSB-03 segue PARCIAL (sem alteração de classificação). A série de oportunidades (`GET /api/dashboards/sales/series`) e a série de Atendimento existem no snapshot atual; a reprodução focal de 2026-12-11 passou em PostgreSQL 16 descartável com migrações 0001–0058: série de oportunidades 21/21, E2E 10/10, Atendimento 78/78 em `UTC` e 78/78 em `America/Sao_Paulo`, Vendas 21/21. Detalhes, hashes e limites em `artifacts/qa/dsb03-current-reconciliation-20261211/REPORT.md`.
- Não houve promoção: o limite de 2000 buckets e a fórmula do fuso organizacional permanecem decisões pendentes; DSB-07/08 seguem com fórmula Proposta; DSB-09 segue GATED.
- Correção de contagem: a seção 4.1 tinha 11 PARCIAL e 3 GATED na contagem de 10.3; a recontagem mecânica dá 12 PARCIAL e 2 GATED. Totais da seção 10.3 atualizados (PARCIAL 115, GATED 74).
- O REPORT de 2026-12-10 ainda descreve o defeito de fuso da série de Atendimento (§4), contrariando a árvore atual. O REPORT histórico não foi alterado. O contrato `LOCAL-DASHBOARDS.md` não descreve esse defeito (§6.4.2 já registra 78/78 nos dois fusos); sua revisão de G2 e F-D2 foi feita em 2026-12-11 com a mesma data.

**Fim do mapa.** O mockup continua preservado; conferir seu hash na seção 1.


### Aditivo · perfis padrão e CI · 2026-12-12

- Migration `0060_default_access_profiles.sql` implementa os nove nomes de REC §11.2 para organizações existentes e novas. Cinco perfis adicionais são criados sem grants e com `conversation_view=none`; `Supervisor` é renomeado somente quando o identificador estável `canonical_profile_kind='supervision'` permite identificar o perfil. Colisões e perfis ambíguos são preservados.
- Para novas organizações, `Agente` não recebe `contact.sensitive.read`. Grants em organizações existentes são mantidos porque não é possível distinguir uma concessão padrão de uma decisão administrativa explícita; revisão por organização é necessária antes de dados reais.
- CI `49014285024` aprovado no código `a29683fc8258947af8bb0254a2983acf0866511f`: backend 846/853 testes aprovados (7 skips, 0 falhas), frontend, secret scan, Compose e imagens OCI/SBOM verdes.
- DV-02 está resolvida como interpretação de implementação, sem alteração do rótulo da fonte. BL-01 e PERM-02 continuam **PARCIAIS**: o catálogo tem 59 chaves implementadas, mas a matriz para todos os papéis/módulos e regras de visão não está completa. Os cinco perfis novos ficam fechados até Master configurar grants explicitamente. Contagens da seção 10.3 são a linha-base anterior e não foram recalculadas para todas as mudanças posteriores.
- O produto não está certificado para dados reais nem pronto para primeiro cliente. Privacidade/base legal/finalidade, aceite empresarial, contratos/custos/credenciais e observabilidade continuam pendentes; deploy/servidor não foram tocados. Mockup preservado.
