# Auditoria local · Produtos, E-mail e Chat Interno

Data: 2026-12-10 · Task `task_77f9b90146ac` · Spec: `artifacts/coordination/production-loop-20261210/specs/audit-products-email-chat-20261210.md`

## 0. Escopo e método

- **Leitura estática apenas.** Nenhum teste, runtime, migration, instalação ou comando de aplicação foi executado. Os resultados de QA citados abaixo são os registrados nos relatórios e manifestos do repositório, não reexecutados aqui.
- **Read-only.** Único arquivo criado: este relatório. Código, testes, contratos, documentos normativos e o mockup não foram alterados.
- **Fontes normativas:** `docs/product/recursos-e-configuracoes.md` (REC), `docs/product/proposta-configuracoes-e-permissoes.md` (PROP).
- **Reconciliação:** `TRACKING.md`, `PROJECT_STATE.md`, `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, contratos `docs/contracts/LOCAL-PRODUCTS-LIFECYCLE.md`, `LOCAL-EMAIL-QUEUE.md`, `LOCAL-INTERNAL-CHAT.md`, `LOCAL-INTERNAL-CHAT-UI.md`, e `docs/readiness/2026-12-09-production-gates-reconciliation/report.md`.
- **Linhas:** citadas como `arquivo:linha` a partir da leitura atual dos arquivos.

### Legenda de classificação

| Rótulo | Significado neste relatório |
|---|---|
| **Implementado local** | Código presente e QA focal local registrado. Não é prontidão de produção. |
| **Parcial** | Parte do requisito existe; a outra parte falta ou depende de gate. |
| **Não implementado** | Sem rota, tela ou modelo de dados correspondente no código lido. |
| **Gate** | Depende de decisão, integração real, storage, retenção ou antimalware ainda não aprovados. |
| **Aplicado / Ajustado / Em validação / Proposta / ➕** | Rótulo da fonte, mantido como está. Não é requisito Validado. |

## 1. Resumo executivo

1. **Requisitos Validados em escopo:** PRD-01 a PRD-12 (12 itens) e EML-01 a EML-15 com status Validado (14 itens: EML-01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 12, 13, 14, 15). **CHT não tem nenhum requisito Validado no REC.** O único item de chat é CHT-01, com status fonte **Aplicado (v2.1.0)** (REC:221).
2. **Nenhum módulo está resolvido.** Os três módulos seguem parciais. As fatias aceitas são focais e locais, e não encerram o módulo. A própria REC marca "Produtos e Serviços concluído" (REC:21) e "Canal e-mail concluído" (REC:27), o que contradiz TRACKING e o mapa de lacunas. Essas duas linhas precisam de correção pelo dono da fonte; este relatório não as altera.
3. **Produtos:** PRD-07 rodada 4 está aceita apenas no escopo focal. PRD-08 tem ciclo de vida implementado. Lacunas reproduzíveis: PRD-05 sem vídeo nem apresentação comercial (gate de mídia), PRD-03 sem foto no formulário de criação, PRD-11 sem teto combinado próprio, PRD-10 sem solicitação pendente de aprovação, e PRD-07 sem baixa automática (não há entidade de pedido).
4. **E-mail:** existe uma fila local alimentada apenas por fixture de teste (`provider` aceita só `local_fixture`, `backend/migrations/0043_email_queue.sql:21-22`). EML-15 (busca) está coberto no escopo textual do MK-83 com aceite focal. Não há recebimento real, envio, resposta, criação de e-mail, contas coletivas, nem tags em item aberto. Seis itens Validados não têm código (EML-02, 03, 09, 10, 12, 13), e EML-04/14 só existem para contatos, fora do fluxo de e-mail.
5. **Chat:** texto 1:1 persistente com UI integrada ao menu lateral e QA sintético. Áudio, arquivos, fotos, imagens e vídeos (texto de CHT-01) **não existem** no código nem no contrato local, que os exclui. Tempo real, presença, não lidas e retenção também faltam. A permissão `conv.chat` que controla o acesso está rotulada "➕" em `backend/src/permissions.ts:42`.

## 2. Reconciliação do histórico

### 2.1 Estado das três entregas citadas

| Entrega | Fonte de aceite | O que foi aceito | Limites explícitos |
|---|---|---|---|
| **PRD-07 rodada 4** (`task_0677a0a0ef11`) | `TRACKING.md` (bloco 2026-12-10 08:47); `artifacts/qa/products-stock-settings-prd07-20261210/round-4/INDEPENDENT-REVIEW.md`; `PROJECT_STATE.md:30` | F-12 corrigido (ajuste sem leitura não expõe saldo) e campo de alerta vazio distinto de zero. Parecer independente aceitou o escopo focal. | Baixa automática em pedido e integração ERP/estoque seguem pendentes. A suíte backend global não foi executada nesta rodada (o bloco registra 663/663 em `artifacts/qa/backend-global-regression-20261210/REPORT.md`). PRD-07 segue **PARCIAL**. |
| **EML-15 / MK-83** (`task_a34e8522922d`) | `TRACKING.md` (bloco 2026-12-09 21:56); `artifacts/coordination/production-loop-20261209/reviews/eml15-mk83-coordinator-review-20261210.md`; `docs/contracts/LOCAL-EMAIL-QUEUE.md` §4.1 | Busca nos seis campos do MK-83 (assunto, remetente, texto, respostas, nome das tags, nome do contato com `contact.read`). Migration 0047 fresh e upgrade. | Respostas só existem por fixture até EML-09. Busca sem índice de texto. Retenção não definida. Contrato indica que o módulo Meus E-mails segue parcial. |
| **QA do Chat** | `artifacts/qa/internal-chat-b18-b23-20261209/REPORT.md` (browser 18/18); `artifacts/qa/chat-internal-integration-local-20261209/README.md` (jornada 36/36); `TRACKING.md:794` | Estados de erro de UI com dados sintéticos: 401, 403, 500, rede, retry, 409 e histórico. Integração ao shell validada contra API e PostgreSQL descartáveis. | Backend real, persistência, concorrência, sessão real e mídia **não atestados** (`TRACKING.md:794`). Chat segue **parcial**. Não há QA de chat datado de 2026-12-10. |

### 2.2 Divergências entre fontes (não corrigidas aqui)

| # | Onde | Divergência | Situação verificada |
|---|---|---|---|
| D1 | `docs/product/recursos-e-configuracoes.md:21` e `:27` | Diz "Módulo Produtos e Serviços concluído" e "Canal e-mail **concluído** (EML-01 a EML-11)". | Contradito por TRACKING (Produtos e e-mail parciais) e pelo mapa de lacunas (PRD e EML em PARCIAL ou GATED). Dono da fonte deve corrigir. |
| D2 | `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, linhas 256–270 (EML) | Diz "Shell 'Em construção'" (EML-01), "Sem fila de e-mails" (EML-15), "Sem código" (EML-12, 13). | Desatualizado. `frontend/src/shell.tsx:58` marca `emails` como `implemented: true`; `frontend/src/App.tsx:82` renderiza `MeusEmails`; existem `backend/src/email-queue.ts` e `frontend/src/EmailQueue.tsx`. EML-12 e 13 seguem sem código. |
| D3 | `docs/contracts/LOCAL-PRODUCTS-LIFECYCLE.md` §1 | Diz que a UI não aplica esmaecimento nem filtro "Descontinuados". | Corrigido pela fatia `artifacts/qa/products-discontinued-filter-ui-20261210/REPORT.md` §2: `styles.css:782` aplica `opacity: .62`, e o filtro existe com rótulo "Descontinuados" (`Products.tsx:1093`). Contrato não atualizado. |
| D4 | `docs/contracts/LOCAL-INTERNAL-CHAT.md`, linha 3 | Diz "Não há interface". | Desatualizado frente a `docs/contracts/LOCAL-INTERNAL-CHAT-UI.md` e `frontend/src/InternalChat.tsx`. |
| D5 | `TRACKING.md` (bloco EML-15, 2026-12-09) | Diz que EML-15 "permanece incompleto" e cita REC §1.8. | Superado pelo aceite MK-83. A referência correta é REC §1.7, como indica o contrato LOCAL-EMAIL-QUEUE. |
| D6 | REC:221 (CHT-01) | Lista áudio, arquivos, fotos, imagens e vídeos. | O contrato local (`LOCAL-INTERNAL-CHAT.md`, linha 3) exclui mídia. Conflito já registrado como gate em `TRACKING.md:724` e `:732`. |

## 3. Matriz · Produtos e Serviços (PRD-01 a PRD-12, todos Validado)

Caminhos de backend: `backend/src/products.ts`. Frontend: `frontend/src/Products.tsx`. Migrations: `backend/migrations/`.

| ID | Requisito (resumo da REC) | Estado verificado | Evidência de código | Evidência de QA e limites | Gap reproduzível (leitura estática) | Classificação |
|---|---|---|---|---|---|---|
| **PRD-01** | Listar produtos e serviços, indicadores (ativos, categorias, estoque baixo, descontinuados); colunas incluindo arquivos por tipo e cross-selling | Abas Produtos, Serviços, Categorias, Pagamento, Descontos e Simulador (`Products.tsx:1030–1035`). Indicadores em `Products.tsx:990` e `:1053`. Listagem: `GET /api/products` em `products.ts:609`. | Colunas da tabela (`Products.tsx:1112–1121`): foto, SKU, nome, categoria, família, descrição, valor padrão, estoque, status, ações. **Não há coluna de arquivos por tipo nem de cross-selling.** | `artifacts/qa/products-discontinued-filter-ui-20261210` (API mockada, não é prova de backend). Não verifiquei linha a linha a aba de políticas. | Colunas "arquivos por tipo" e "cross-selling" da REC ausentes na listagem (`Products.tsx:1112–1121`). | **Parcial** |
| **PRD-02** | Busca por nome ou SKU; filtros por categoria, família e status | Filtro de família e categoria (`Products.tsx:975`, `:1068–1078`). Status Todos, Ativos, Descontinuados (`:1089–1093`). | `products.ts:609` (listagem). | Teste UI `tests/e2e/products-discontinued-filter-ui.test.mjs`, desktop e mobile, com API mockada. | Nenhum identificado na leitura. | **Implementado local** |
| **PRD-03** | Cadastrar e editar produto: SKU, nome, categoria, família, descrição, valor padrão, estoque, **foto**. SKU único. | Criação `POST /api/products` (`products.ts:647`); edição em `:688`. SKU único por índice parcial (`backend/migrations/0032_products_services.sql:76`). | Foto só é anexada depois de salvar: `Products.tsx:1232` ("Anexe arquivos depois de salvar o item"). | `artifacts/qa/products-module-prd-fix-20261209`, `products-drawer-ui-20261209` (registrados; não reexecutados). | **REC pede foto no formulário de novo produto (REC PRD-03, linha 853 e seguintes). O formulário só oferece anexo após salvar.** | **Parcial** |
| **PRD-04** | Cadastrar e editar serviço: valor padrão; vagas ou ilimitado; posição de estoque opcional | Configuração `useServiceCapacity` (`products.ts:82`, default `true`). Capacidade em `PRODUCT_COLUMNS` (`products.ts:345`). | `products.ts:569` e `:575` (stock-settings). | `products-stock-settings-prd07-20261210` round 4. | Nenhum identificado na leitura. | **Implementado local** |
| **PRD-05** | Arquivos do item: **fotos, vídeos, manuais técnicos, apresentação comercial**, com contagem por tipo | Upload em `products.ts:368`. Tipos aceitos por extensão em `FILE_TYPES` (`products.ts:16–22`): `.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`. `fileType` só pode ser `photo` ou `manual` (`products.ts:24`). Validação por assinatura (`products.ts:31–36`). Limite 20 MiB (`products.ts:15`). Armazenamento em disco local (`app.ts:384`, padrão `/var/lib/doctorsale/product-files`). | Seletor e listagem sem categorias (`Products.tsx:1215–1232`). Contrato `docs/contracts/MVP-LOCAL-HTTP.md:519–522` declara só PDF, PNG, JPEG e WebP. | `products-files-storage-qa`, `products-files-browser` (registrados). A migration `0032:194` **já permite** `video`, `presentation` e `other`, mas nenhuma rota os produz. | **Vídeo e apresentação comercial não são aceitos** (`products.ts:30`: extensão `.mp4` retorna 415 `unsupported_file_type`). Sem seleção de categoria. Sem contagem por tipo. Validação só por assinatura, sem varredura antimalware no trecho lido. | **Parcial · Gate de mídia e storage (BL-07)** |
| **PRD-06** | Cross-selling: buscar por SKU ou nome e vincular itens sugeridos | Rotas `products.ts:990`, `:1023`, `:1066`, `:1090`. Lista de vínculos em `Products.tsx:1500`. | `artifacts/qa/products-cross-sell-drawer-20261209`, `PRODUCTS-SERVICES-QA.md`. | Uso pelo Copilot e nas listas (LST-04) continua gated (BL-09). | Nenhum no escopo de produtos. | **Implementado local** |
| **PRD-07** | Controle de estoque e vagas, configurável para produtos e serviços separadamente, com alerta de estoque baixo (padrão 10, por item). **Baixa automática quando pedido confirmado.** | Configuração em `products.ts:75–93` (flags independentes, padrão 10 em `:81`). Ajuste em `products.ts:819`. Limite por item em `thresholdField` (`products.ts:231`). Settings em `:569` e `:575`. | Não há entidade de pedido no código; nenhum gancho de baixa em `products.ts`. | Round 4 aceito focal (ver seção 2.1). Suíte backend 663/663 registrada. | **Baixa automática não implementada (sem pedido). Integração ERP ausente.** | **Parcial (aceite focal)** |
| **PRD-08** | Descontinuar, reativar e excluir (só item nunca usado) | Status em `products.ts:760`; exclusão `DELETE` em `products.ts:783`, permissão `products.delete` (`permissions.ts:18`). Migration `0050_products_lifecycle_delete.sql`, trigger de `ever_used`. Esmaecimento `styles.css:782`. | `backend/test/products-lifecycle.test.ts` (13 casos, não reexecutado). `tests/e2e/products-lifecycle-ui.test.mjs` (fixture, não é prova de backend). | `artifacts/qa/products-lifecycle-prd08-20261210/REPORT.md`; `products-discontinued-filter-ui-20261210`. Contrato §3 exige extensão quando houver orçamento ou pedido. | Checagem de uso cobre só `product_stock_movements`, `product_cross_selling` e `lst_list_items` (contrato §3). Quando orçamentos e pedidos existirem, a checagem precisa ser estendida. | **Implementado local** (produção depende de ORC e pedidos) |
| **PRD-09** | Regras de formas de pagamento: Pix, boleto, cartão de crédito, cartão de débito; faixa de valor; parcelas com e sem juros; taxa; parcela mínima; categoria | Rotas `products.ts:875`, `:888`, `:1161`, `:1193`, `:1213`. Métodos aceitos em `products.ts:893`: `credit_card`, `debit`, `pix`, `boleto`, **`bank_transfer`, `cash`**. Cálculo de parcelas em `products.ts:160`. | `products-rules.test.ts`, `products-validation.test.ts` (registrados). | Sem integração de pagamento externo (PROP C-11 aprovada, não implementada). | **Métodos `bank_transfer` e `cash` não constam da REC PRD-09 (linha 880–881). Confirmar com o dono da fonte.** | **Implementado local** (método a confirmar) |
| **PRD-10** | Políticas de desconto por valor ou por categoria/família; validade; ativa/inativa; desconto manual com teto por perfil; **acima do teto, aprovação do supervisor** | Políticas em `products.ts:917`, `:930`, `:1231`, `:1266`, `:1286`. Tetos por perfil em `products.ts:1110` e `:1129`. Aprovação em `products.ts:1304`. | **`products.ts:1322–1323` grava a aprovação já como `approval_status = 'approved'`, pelo próprio usuário com `products.discount.approve`.** Não há estado de solicitação pendente. Simulador marca `approvalRequired` (`products.ts:1392–1455`), sem registro persistido. | `products-rules.test.ts`. Identidade do supervisor depende de BL-02. | **Não existe fluxo de solicitação e aprovação separado. A aprovação se concede sem passar por outro usuário.** | **Parcial · Gate de identidade (BL-02)** |
| **PRD-11** | Combinação de descontos: aplicar o maior ou somar **até um teto configurável** (15% no mockup) | `apply_rule` `max_only` ou `sum` (`products.ts:943`, `:1241`; simulador `:1389–1431`). | Limites presentes: teto por política (`limit_per_profile_percent`, `products.ts:1440–1446`) e teto por perfil (`:1449–1451`). **Não encontrei teto de combinação configurável separado.** | `products-rules.test.ts` (registrado). | **Falta o teto configurável para a soma de descontos. O teto aplicado é o do perfil. Onde o teto é configurado (global, por política ou por perfil) não está definido na REC.** | **Parcial · Decisão de local de configuração** |
| **PRD-12** | Simulador de pedido: descontos, valor final e formas de pagamento | Simulador de preço e pagamento: `products.ts:969` e `:1333`. Perfil vem da sessão, não do corpo (`products.ts:1377`). UI em `Products.tsx:1906`. | `products-rules.test.ts`; `PRODUCTS-SERVICES-QA.md`. | "O Copilot e o orçamento usam as mesmas regras" depende de ORC e BL-09, ainda não implementados. | Nenhum no simulador isolado. | **Implementado local** (ORC gated) |

## 4. Matriz · E-mail na fila Meus E-mails (EML, todos Validado)

Caminhos de backend: `backend/src/email-queue.ts`. Frontend: `frontend/src/EmailQueue.tsx`. Migrations: `0043_email_queue.sql`, `0047_eml_search_thread_messages.sql`.

Rotas existentes (`email-queue.ts`): `GET /api/email/close-reasons` (129), `GET /api/email/tags` (139), `GET /api/email/queue` (149), `GET /api/email/items/:id` (214), `PATCH /api/email/items/:id/read` (236), `POST /api/email/items/:id/close` (260). **Não existe rota para criar e-mail, responder, tagear item aberto, anexar ou gerir contas.**

| ID | Requisito (resumo da REC) | Estado verificado | Evidência de código | Evidência de QA e limites | Gap reproduzível (leitura estática) | Classificação |
|---|---|---|---|---|---|---|
| **EML-01** | Fila Meus E-mails: e-mails recebidos entram automaticamente; filtro lidos e não lidos; **botões Tags, Conta e Buscar** | Fila e filtros Todos, Não lidos, Lidos (`EmailQueue.tsx:192–196`). Tags em `:204–205`. Buscar em `:210`. Marcar lido em `email-queue.ts:236`. Fila alimentada só por fixture (`email-queue.ts:328–344`, `insertEmailFixture`). | Provedor e estado de conexão só aceitam `local_fixture` e `not_configured` (`0043:21–22`). | `artifacts/qa/email-queue-local-20261210/report.md`; `email-queue-browser-post-acl-20261210`; `email-queue-mobile-layout-20261210`. Teste `backend/test/email-queue.test.ts`, `tests/e2e/email-queue.test.mjs` (não reexecutados). | **Sem entrada automática de e-mail real.** **Botão Conta ausente** (`EmailQueue.tsx` não tem rótulo "Conta"). | **Parcial · Gate de integração real (BL-10)** |
| **EML-02** | E-mail do remetente como chave do contato, exibido em Detalhes do contato | Sem recebimento de e-mail real. Campo de e-mail do contato existe (`contacts.email_norm`, usado em `email-queue.ts` na busca, §4.1 do contrato). | Não há lógica de identificação do remetente no fluxo de recebimento. | `docs/qa/CONTACT-SIMILARITY-QA.md:24`: "O fluxo de recebimento e identificação de remetente no módulo real Meus E-mails não existe ainda." | **Não implementado no fluxo de e-mail.** | **Não implementado · Gate BL-10** |
| **EML-03** | Remetente não cadastrado: perguntar se deseja salvar; se não, fica no histórico | Inexistente. | Nenhuma rota ou tela. | Nenhuma. | **Não implementado.** | **Não implementado · Gate BL-10** |
| **EML-04** | Salvar contato validando dados já existentes (sem e-mail) e unificando | Pré-verificação de similaridade para contatos em `POST /api/contacts/similar` (`app.ts:1085`, citado no mapa de lacunas). Fora do fluxo de e-mail. | `backend/migrations/0014_contact_similarity.sql`. | `docs/qa/CONTACT-SIMILARITY-QA.md` (20/20 focais, cadastro de contatos). | **Não integrado ao salvamento a partir de e-mail.** | **Parcial (contatos) · Gate BL-10** |
| **EML-05** | E-mail Individual (único por contato) ou Coletivo (vários contatos) | Tipo do e-mail no contato. Migration `0012_contact_email_type.sql`. | Individual único por organização; Coletivo repetível (mapa de lacunas, "PRONTO"). | `tests/e2e/contact-email-type.test.mjs` (registrado). Vínculo de coletivo por e-mail recebido depende de EML-12. | Tipo do e-mail na empresa não verificado nesta leitura. | **Implementado local (contato)** |
| **EML-06** | Encerrar com motivo e tag; vai para Encerrados | Rota `POST /api/email/items/:id/close` (`email-queue.ts:260`). Motivos e tags do canal (`0043`). Popup de encerramento em `EmailQueue.tsx` (foco, linhas 81–89 e 357). Evento append-only (`0043`). | Permissão `conv.close` (contrato §3). | `email-queue.test.ts`, `email-queue.test.mjs`. Contrato §6.4: administração de motivos e tags não existe. | **Motivos e tags não podem ser geridos no canal** (contrato §6.4). | **Implementado local (catálogo por fixture)** |
| **EML-07** | Filtro para ver E-mails enviados e encerrados | Visões `enviados` e `encerrados` em `EmailQueue.tsx:7`, `:187`. Rota `email-queue.ts:149` (`view=enviados`). | **Enviados só existe como dado de fixture**: não há envio (contrato §1, nota sobre EML-07). | Idem EML-01. | **Sem envio real. Enviados vazio fora de fixture.** | **Parcial · Gate BL-10** |
| **EML-08** | Tags de e-mail para taguear e buscar na fila, enviados e encerrados; botão de tag no cabeçalho | Listagem de tags `email-queue.ts:139`; filtro por tag `tagId` em `:149`; gatilho no banco exige tag tipo `email` (`0043`). | **Tag só é aplicada no encerramento** (contrato §6.1). **Não há rota para tagear item aberto** (lista de rotas, seção 4). | Idem EML-01. | **Tagear item aberto não existe. Permissão para isso não aprovada** (contrato §6.1; tag ➕ de e-mail não promovida). | **Parcial · Decisão de permissão (BL-01 / ➕)** |
| **EML-09** | Responder e compor e-mail na conversa (editor Básico, Para, Cc, Cco, assinatura, anexos; sai pela mesma conta) | Sem rota de resposta. Tabela `email_thread_messages` (`0047`) é somente leitura no runtime e populada só por fixture. | Nenhuma rota de envio. | Contrato §6.7. | **Não implementado.** | **Não implementado · Gate BL-10** |
| **EML-10** | Anexos, Flows e Copilot no e-mail | Inexistente. | Sem anexos (CONV-20 não implementado), sem Flows e sem Copilot no canal. | Mapa de lacunas: GATED (BL-07, F8, BL-09). | **Não implementado.** | **Não implementado · Gate (BL-07, BL-09)** |
| **EML-12** | Contas coletivas (Entrada → Meus E-mails) e individuais (Recebidos até encerrar) | Inexistente. Modelo `email_accounts` é individual e só com fixture (`0043`). | Sem caixa coletiva, aceite nem distribuição (contrato §6.5). | Mapa de lacunas: "Sem código". | **Não implementado.** | **Não implementado · Gate BL-10** |
| **EML-13** | Botão Novo e-mail: De, Para com contatos, Cc, Cco e cadastro de e-mail não encontrado | Inexistente. Nenhum botão "Novo e-mail" em `EmailQueue.tsx`. | — | Mapa de lacunas: "Sem código". | **Não implementado.** | **Não implementado · Gate BL-10** |
| **EML-14** | Busca por similaridade para evitar contatos duplicados (ao receber ou cadastrar e-mail) | Pré-verificação para contatos (`0014`, `app.ts:1085`). Sem recebimento, o disparo por e-mail não existe. | — | `CONTACT-SIMILARITY-QA.md:12–13`, `:24`. | **Parte de recebimento e cadastro a partir de e-mail não existe.** | **Parcial · Gate BL-10** |
| **EML-15** | Busca por texto nos e-mails (assunto, remetente, texto, respostas, tags, nome do contato; ícone ao lado de Tags) | Parser e limite de 200 caracteres (`email-queue.ts:33`, `:68`). Padrão `ILIKE` escapado (`:79`). Cláusula de seis campos (`:94`). Contato só com `contact.read` (`:173`). Rota `GET /api/email/queue?q=` (`:149`). UI: dica (`EmailQueue.tsx:50–55`), formulário (`:210–223`). | Respostas só existem por fixture até EML-09. Busca varre só a caixa do próprio usuário, sem índice. | `artifacts/qa/email-queue-search-mk83-20261210/report.md`; `coordinator-review` de MK-83 (seção 2.1). Contrato §4.1. | Desempenho não medido. Retenção não definida. Ícone "Conta" não aplicado (ver EML-01). | **Implementado local no escopo MK-83 (aceite focal) · módulo parcial** |

Itens **Validados** com código não localizado nesta leitura: EML-02, EML-03, EML-09, EML-10, EML-12, EML-13. Itens com código só para contatos e não para o fluxo de e-mail: EML-04, EML-14.

Itens fora da lista Validada, citados por dependência: EML-11 (rótulo fonte **Ajustado (v2.4.0)**) e permissões ➕ de e-mail (ver seção 6). Não são requisitos Validados.

## 5. Matriz · Chat interno (CHT, sem requisito Validado)

Nenhum requisito CHT está com status Validado no REC. Abaixo, o único item do módulo, **CHT-01 · Aplicado (v2.1.0)** (REC:221), com seus componentes.

| Componente de CHT-01 | Estado verificado | Evidência de código | Evidência de QA e limites | Gap reproduzível (leitura estática) | Classificação |
|---|---|---|---|---|---|
| **Texto 1:1 entre usuários cadastrados** | Implementado. Participantes em `GET /api/chat/participants` (`backend/src/internal-chat.ts:181`); mensagens em `:190` (GET) e `:227` (POST). Tamanho 1–2000 caracteres (`internal-chat.ts:26`, `:116`). Elegibilidade e tenant em `requireEligiblePeer` (`:138–170`). Permissão `conv.chat` em `:183`, `:192`, `:229`. Migration `0038_internal_chat.sql`. | `internal-chat.test.ts` (não reexecutado). Banco com RLS e checks de grants (`backend/src/db-checks.ts`, contrato LOCAL-INTERNAL-CHAT.md, linha 93). | `chat-internal-integration-local-20261209` (jornada 36/36); `internal-chat-b18-b23-20261209` (browser 18/18, estados de erro sintéticos). Contrato UI §8: integração com API e PostgreSQL descartáveis. | Sem tempo real, presença, não lidas ou notificação (contrato UI, linhas 100 e 114). Participantes sem paginação (linha 115). Rascunho só em memória. | **Implementado local (texto) · Parcial** |
| **Áudio, arquivos, fotos, imagens e vídeos** | **Não implementado.** `frontend/src/InternalChat.tsx` não contém upload, gravação ou visualização de arquivo (busca por áudio, arquivo, imagem, vídeo e upload sem resultado). Contrato backend exclui mídia (LOCAL-INTERNAL-CHAT.md, linha 3). | — | `TRACKING.md:724` e `:732` registram o conflito como gate. `TRACKING.md:794`: "mídia não foi atestada". | **Não há rota de mídia e o contrato a exclui.** | **Gate · Mídia e storage (BL-07)** |
| **Retenção, exclusão e auditoria de leitura** | Ausentes, por contrato (contrato UI, linha 118). | — | Gate de produção (gate report, P-05). | — | **Gate · Retenção** |
| **Menu lateral e integração** | Item "Chat interno" no shell, com `conv.chat`. `frontend/src/App.tsx:16`, `:133`. | `docs/contracts/LOCAL-INTERNAL-CHAT-UI.md` §7 (integração e QA). | QA de integração registrado (ver acima). | Sem estado sem `conv.chat` (sem requisição, contrato UI linha 49). | **Implementado local** |
| **Permissão de acesso `conv.chat`** | Concedida por perfil. Rótulo "Usar chat interno ➕" em `backend/src/permissions.ts:42`. | — | Decisão local registrada em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (aditivo 2026-12-09), segundo o contrato UI linha 5. | **O controle de acesso do chat usa uma permissão que ainda é sugestão (➕), não aprovada.** | **Proposta (➕) · Decisão de permissão (BL-01)** |

**Limites da evidência de chat:** o QA é sintético. Não há teste com backend real, sessão real, concorrência ou mídia. O item B09 depende de recarga e cinco cenários da rodada anterior não rodaram (`TRACKING.md:639`). Não há QA de chat datado de 2026-12-10.

## 6. Gates e itens ainda não decididos (separados)

| Categoria | Itens | Base | Observação |
|---|---|---|---|
| **Integração real** | Recebimento e envio de e-mail (Google, Microsoft, IMAP, SMTP, Zernio); contas individuais e coletivas; EML-01 real, EML-02/03/09/12/13 | BL-10; REC EML-11 (rótulo "Ajustado") | `provider` só aceita `local_fixture` (`0043:21`). Nenhuma credencial, token ou conexão. |
| **Retenção** | Retenção e eliminação de e-mails (endereços, corpos, respostas) e de mensagens do chat; trilha de leitura | Contrato EML §6.2 ("Retenção ... não foram definidas"); contrato CHT linha 118; gate report P-05 | Nenhum job de purga existe. |
| **Storage e antimalware** | Armazenamento de arquivos de produto em disco local (`/var/lib/doctorsale/product-files`); validação só por assinatura; sem varredura antimalware no trecho de upload lido | BL-07 (arquitetura não aprovada) | Decisão de arquitetura de storage e de varredura pendente. |
| **Mídia** | Vídeo e apresentação comercial em PRD-05; áudio, arquivos, imagens e vídeos em CHT-01 | BL-07; conflito de escopo CHT-01 (TRACKING:724, :732) | Não implementar sem decisão de formatos, limites, storage e retenção. |
| **Permissões ➕ e propostas** | `conv.chat` ("Usar chat interno ➕"); PRM-R3 "Ver e-mails de outros usuários" (➕); permissão de aplicar tag a item aberto (ausente); permissão de caixa coletiva e de gestão de contas (➕) | BL-01; `docs/product/proposta-configuracoes-e-permissoes.md` | Nenhuma promovida. Não tratar como aprovadas. |
| **Identidade do supervisor** | Aprovação de desconto acima do teto (PRD-10) com solicitação pendente e aprovador distinto | BL-02 | Hoje a aprovação se concede diretamente (`products.ts:1322–1323`). |
| **Decisão de configuração** | Teto configurável da combinação de descontos (PRD-11): onde é configurado | Decisão de produto (REC PRD-11 não define o local) | Ver Task recomendada 2. |
| **Decisão de método de pagamento** | `bank_transfer` e `cash` aceitos em PRD-09, fora da lista da REC | Dono da fonte | Confirmar se entram no catálogo ou se são remover. |
| **Pedido e baixa automática** | Baixa de estoque em pedido confirmado (PRD-07); ORC, pedidos e propostas | BL-09; ORC gated | Sem entidade de pedido no runtime. |
| **Gates já registrados fora deste escopo** | Login distribuído, origem pública, TLS e hash de senha (gate report GATE-02/03/04) | `docs/readiness/2026-12-09-production-gates-reconciliation/report.md` | Não avaliados aqui. |

## 7. Próximas Tasks recomendadas

### Task recomendada 1 · PRD-03: foto no cadastro de novo produto (local)

- **Objetivo:** permitir escolher a foto no formulário de novo produto, como a REC pede, sem mudar backend nem permissões.
- **Escopo de arquivos:** `frontend/src/Products.tsx` (gaveta de cadastro), testes em `tests/e2e/products-drawer-ui.test.mjs` ou arquivo novo `tests/e2e/products-create-photo-ui.test.mjs`, pasta própria em `artifacts/qa/`.
- **Abordagem sugerida (a confirmar):** guardar a foto selecionada no formulário e enviá-la pelo endpoint existente (`products.ts:368`) logo após a criação, na mesma ação. Sem alterar `FILE_TYPES`.
- **Entregáveis:** alteração de UI, teste E2E desktop e mobile com API mockada e um teste de backend já existente sem mudança, manifesto com hashes, relatório.
- **Aceite:** (1) "Novo produto" mostra o campo de foto antes de salvar; (2) com `products.files.manage`, a foto é enviada após a criação e aparece na lista; (3) sem essa permissão, o campo não aparece e nada é enviado; (4) falha de upload mostra erro sem desfazer o cadastro criado; (5) typecheck e build com exit 0; (6) capturas desktop e mobile inspecionadas.
- **Proibições:** sem migration, sem nova permissão, sem alterar `FILE_TYPES`, sem alterar `docs/product/` nem o mockup, sem dados reais.

### Task recomendada 2 · PRD-11: teto configurável da combinação de descontos (local, após decisão)

- **Pré-requisito:** o dono da REC deve dizer onde o teto é configurado (política de desconto, perfil ou tela de Descontos). Sem isso, não implementar.
- **Objetivo:** aplicar, no modo "somar", um teto configurável ao total de descontos combinados, separado do teto por perfil.
- **Escopo de arquivos:** `backend/src/products.ts` (cálculo do simulador e gravação de configuração), nova migration append-only `backend/migrations/0053_*.sql` (0052 é a última), `frontend/src/Products.tsx` (aba Descontos), testes em `backend/test/products-rules.test.ts`, teste E2E, pasta de QA.
- **Permissão:** usar `products.discount.manage` já existente. Sem chave nova.
- **Aceite:** (1) teto grava, lê e audita; (2) simulador limita a soma ao teto, e o modo "maior" não é afetado; (3) teto do perfil continua valendo; (4) migration fresh e upgrade reportados; (5) testes de backend e E2E com exit 0; (6) nenhum teto aplicado sem decisão registrada.
- **Proibições:** sem alterar permissões, sem alterar `docs/product/`, sem decidir o valor de 15% sem confirmação.

### Gates que não viram Task local agora

- **PRD-05 vídeo e apresentação comercial, e CHT-01 mídia:** só após decisão de BL-07 (formatos, limites, storage, antimalware e retenção).
- **EML-01 real, EML-02/03/09/12/13, EML-11:** só após BL-10 (credenciais, Zernio, limites, autorização).
- **EML-08 tagear item aberto:** só após decisão de permissão (BL-01 e ➕ de e-mail).
- **PRD-10 aprovação com supervisor distinto:** só após BL-02.
- **PRD-09 métodos `bank_transfer` e `cash`:** só após confirmação do dono da REC.

## 8. Limitações deste relatório

- Nenhuma execução: todas as afirmações de código são de leitura, e todas as de QA são de relatórios registrados.
- A leitura de `products.ts` foi por trechos (rotas, funções de validação, cálculo do simulador). Não li cada linha de cada rota.
- Não verifiquei a aba de Políticas nem a validação de cada campo de regra de pagamento (PRD-09) linha a linha.
- A identificação do contato por e-mail não foi testada com dado real, porque não há recebimento real. Não usei dados de pessoas.
- A existência de varredura antimalware foi verificada apenas no trecho de upload lido (`products.ts:24–38` e `:355–414`).
