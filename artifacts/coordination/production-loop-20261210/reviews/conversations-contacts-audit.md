# Auditoria local: Conversas (CONV) e Contatos & Empresas (CTT)

- Data: 2026-12-10
- Task: `task_f9cc7f5effd4` · Dispatch `ctx_0d1c03717b4a` · Run `run_8c06d8510992`
- Spec: `artifacts/coordination/production-loop-20261210/specs/audit-conversations-contacts-20261210.md`
- Modo: somente leitura. Nenhum teste foi executado, nenhum runtime foi iniciado, nenhum arquivo de aplicação, contrato ou documento normativo foi alterado, nada foi commitado.

## Como ler este relatório

- **Fato**: observado diretamente em arquivo, linha ou busca textual nesta sessão. Caminhos são relativos à raiz do repositório.
- **Inferência**: conclusão minha a partir dos fatos, marcada como tal.
- **Reproduzível (estático)**: a ausência ou o comportamento aparece na leitura do código. Não houve execução; por isso nenhuma reprodução em runtime é alegada.
- **Rótulos**: REC = `docs/product/recursos-e-configuracoes.md`; PROP = `docs/product/proposta-configuracoes-e-permissoes.md`. Status de origem copiado como está (Validado, Aplicado, Consolidado).
- **Classe de bloqueio**: `local` (implementável sem decisão nem integração externa), `BL-xx` (decisão em `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` §6/BL), `GATED` (integração real: canal, PABX, IA, armazenamento, e-mail), `N/A`.
- Esta auditoria não alega prontidão de produção integral. O próprio `TRACKING.md` e `PROJECT_STATE.md` registram que a produção global permanece parcial.

## 1. Estado Orca verificado antes da recomendação

- Caixa de entrada desta task: sem mensagens (`orca orchestration check`).
- Run `run_8c06d8510992` (`task-list --run`, somente leitura):
  - Tarefas de CONV/CTT concluídas que fecham lacunas antigas: CONV-11 disponibilidade (`task_ceaddfacb962`, QA `task_802061c63dd5`), CTT-01 paginação e ordenação de contatos e empresas (`task_cea6498b034a`, `task_daf2e125394b`), CTT-02 Lista e Cards (`task_f8408eb9f9c6`), CTT-23 contatos vinculados (`task_94220b140309`), CONV-37 busca no histórico e MK-25 (`task_710c1f5aad8b`, `task_d9612d0234b4`), CTT-26 histórico (`task_c06a31217cb0`, `task_3345e9ee552f`), revisão visual de Contatos e Empresas (`task_f0cd841d12ec`).
  - Falhas anteriores de QA CTT-01 (`task_37ba4f8d9c70`, `task_e70849dec641`, `task_345025c9cbc7`) foram seguidas por `task_b617ab131c46` (concluída, "Executar QA CTT-01 com runner na rede interna"). Não reabrir como lacuna sem nova evidência.
  - Em andamento: `task_8759e2aad1b5` (Flows, Tarefas e Dashboards), `task_77f9b90146ac` (Produtos, E-mail e Chat) e esta task. Não há outra task ativa de CONV/CTT nesta run.
- CONV-39 (encerrar na Entrada): a task de origem `task_79266428007c` foi entregue com a ressalva de MK-29 (`TRACKING.md:86`). Um follow-up, `task_707c8beb2459`, é citado em `TRACKING.md:67` e `:88`, mas **não aparece** na run `run_8c06d8510992`. Estado atual não verificado nesta auditoria; o código que existe está descrito na seção 3.
- Bloqueio de decisão existente: `TRACKING.md:501` (CONV-11 observação) e `PROJECT_STATE.md:139` (CONV-09 fila preferencial) registram decisões humanas pendentes.

## 2. Jornadas aprovadas revisadas

| Jornada | Requisitos | Resultado desta auditoria |
|---|---|---|
| Autenticação e sessão | CONV-01, CONV-02 | Lacuna reproduzível em logout (CONV-01) e ausência de ramal no login. Pausa com motivo livre (CONV-02). |
| Atendimento | CONV-03 a CONV-15, CONV-36, CONV-38 a CONV-40 | Maior concentração de lacunas. Ver seção 3. |
| Contatos e Empresas | CTT-01 a CTT-27 | Lacunas de lote, importação, exportação, gerente e fila preferencial. Demais itens batem com o mapa de lacunas. |
| Busca | CTT-03, CTT-04, CTT-05, CONV-37 | Sem lacuna reproduzível nova. CPF só com `contact.sensitive.read`. |
| Atividades | CTT-21 | Sem lacuna nova. Lembretes internos existem; automação por canal segue GATED. |
| Permissões | PRM, BL-01 | Chaves de permissão de conversa existem, mas não há chave para iniciar conversa, encaminhar, operar em lote, importar ou exportar. |

## 3. Requisitos CONV com status Validado

Legenda: "Gap" = lacuna reproduzível por leitura estática.

| REC | Status origem | Comportamento observado (fato) | Prova QA existente | Gap | Classe | Prioridade |
|---|---|---|---|---|---|---|
| CONV-01 Logar/deslogar | Validado | Login pede código da organização, e-mail e senha; não há campo de ramal nem 2FA (`frontend/src/App.tsx:296-303`; busca sem resultado para `ramal`/`2fa`/`totp` em `frontend/src/App.tsx` e `backend/src/app.ts`). Logout chama `POST /api/auth/logout` direto, sem pergunta de destino (`frontend/src/App.tsx:56-68`). A API revoga a sessão e só muda presença para offline; não toca em conversas abertas (`backend/src/app.ts:488-506`). | `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`, `docs/qa/LEAST-PRIVILEGE-USERS-SESSIONS-QA.md`, `backend/test/auth-hardening.test.ts`, `tests/e2e/auth-invalid-cookie.test.mjs`. Não cobrem o destino de conversas no logout. | **Sim**: REC exige pergunta de destino (manter / devolver à fila / pendentes) quando há conversas abertas. | Parcial `local` (manter e devolver à fila). Pendentes → CONV-12. Ramal → GATED (BL-08). | **Alta** |
| CONV-02 Pausa | Validado | Pausa com motivo livre de 3 a 80 caracteres (`frontend/src/App.tsx:176`; `PUT /api/me/presence`, `backend/src/app.ts:521`). Cronômetro existe. Sem motivos configuráveis, tempo máximo ou aprovação. | Gap map (`docs/qa/PRODUCTION-READINESS-GAP-MAP.md:68`). | Sim (parcial, conforme mapa) | Parcial `local` para motivos e tempo máximo. Aprovação e tempo máximo divergentes em PROP (DV-06 em aberto). | Média |
| CONV-03 Iniciar conversa | Validado | Não há rota de início de conversa. Só entrada simulada: `POST /api/channels/simulated/inbound`. O botão de iniciar conversa no cadastro está desabilitado (`frontend/src/Contatos.tsx:95` e `:539`, "indisponível no MVP local"). Ação de Flow (`FlowConversationStart.tsx:45`) é bloqueada: "aguarda uma definição aprovada de permissão". Não existe chave `conv.start` em `backend/src/permissions.ts:8` e `:33-42`. | Gap map linha 69. `backend/test/flow-conversation-start.test.ts` cobre o caminho de Flow. | **Sim** | Bloqueado: permissão (BL-01) e canais reais (BL-08). Canal simulado: inferência de que é implementável sem decisão nova, a confirmar. | **Alta** (pré-requisito de CONV-05 e de ações rápidas do contato) |
| CONV-04 Aceitar | Validado | Rota de aceite existe (`backend/src/app.ts:679`). | Gap map marca PRONTO com testes em `tests/e2e/journey.test.mjs`. | Não | — | — |
| CONV-05 Contato já em atendimento | Validado | Inbound reutiliza conversa aberta sem aviso (`backend/src/app.ts:988-996`, `reused`). Não encontrei na UI do Atendimento aviso "já está em atendimento com [agente]" nem opções abrir / solicitar transferência / assumir (busca em `frontend/src/Atendimento.tsx`). Chave de supervisor para assumir ausente (BL-01). | `tests/e2e/journey.test.mjs:90` (reuso). | **Sim** (UI e opções) | `local` para aviso e "abrir existente". "Solicitar transferência" é mecanismo novo (inferência). "Assumir" → BL-01. | Média (depende de CONV-03) |
| CONV-06 Contato inativo / aba Inativos | Validado | `conversations.status` aceita só `fila`, `em_atendimento`, `encerrada` (`backend/migrations/0001_schema.sql:111`). Atendimento tem abas Entrada, Minhas Conversas e Encerrados (`frontend/src/Atendimento.tsx:5-6`). Não há aba Inativos nem timer de inatividade. Status automático de **contato** (CTT-16) existe e é diferente. | Gap map linha 72. | **Sim** | Bloqueado: prazo em Configurações §5 e régua GATED (canal). | Média |
| CONV-07 Agente inativo | Validado | Presença existe (`backend/migrations/0007_auto_distribution.sql`). Não há alerta ao supervisor nem redistribuição por tempo. | Gap map linha 73. | **Sim** | Bloqueado: tempo limite em Configurações §4 (decisão). | Média |
| CONV-08 Distribuição automática | Validado | `distributeInbound` existe (`backend/src/distribution.ts:8`), com capacidade e canal/fila distribuídos. Sem regra de prioridade com operadores (`TRACKING.md:353`). | Gap map linha 74; `tests/e2e/canais-atendimento.test.mjs`. | Parcial (prioridade) | Bloqueado: operadores de prioridade não especificados. | Média |
| CONV-09 Fila preferencial | Validado | Campo aparece como "Indisponível no MVP local" (`frontend/src/Contatos.tsx:945`). Não há coluna de fila preferencial em `contacts`. | Gap map linha 75; `PROJECT_STATE.md:139` ("pendente por indefinição de canal/fila"). | **Sim** | Bloqueado: BL-03 (modelo fila × canal × preferência). | Bloqueada por decisão |
| CONV-10 Gerente de contas (conta nomeada) | Validado | Gerente é armazenado e editável no contato (`backend/src/app.ts:1176`, `:1210`; `PATCH /api/contacts/:id`). **Inbound não considera o gerente**: a chamada `distributeInbound` em `backend/src/app.ts:1031` não recebe gerente, e `backend/src/distribution.ts` não contém lógica de gerente de contas (busca sem resultado). | `tests/e2e/contact-account-manager.test.mjs` (cadastro). | **Sim** (direcionamento) | `local` para caso "gerente disponível → conversa direto para ele, sem bot". Política offline/ocupado ("definido em configuração") → BL-03. | **Alta** |
| CONV-11 Transferir (agente ou fila) | Validado | API aceita só `to` = `user` ou `queue` (`backend/src/app.ts:1975-1976`). Não há campo de observação no corpo nem na gravação (busca no bloco 1970-2030). Modal tem só "Para agente" / "Para fila" e um select (`frontend/src/Atendimento.tsx:545-557`). Disponibilidade por agente foi entregue (`task_ceaddfacb962`). | `docs/qa/CONV-11-AVAILABILITY-QA.md`; `tests/e2e/conversation-transfer-availability.test.mjs`. | **Sim**: observação e opção Canal ausentes | Observação: parte bloqueada por decisão em `TRACKING.md:501` (destinatário, visibilidade, tabela, limite, local no histórico). Canal → CONV-13. | Média |
| CONV-12 Transferir para pendente | Validado | Sem estado `pendente` (CHECK em `backend/migrations/0001_schema.sql:111`). Sem aba Pendentes (`Atendimento.tsx:5-6`). Sem "Lembrar em". | Gap map linha 78. | **Sim** | Extensão do modelo de estado (F3); exige ordem de trabalho com migration. Não implementar sem autorização. | Média-alta (bloqueia parte de CONV-01) |
| CONV-13 Transferir de canal | Validado | `transfer` aceita só usuário ou fila; fila de destino precisa estar no mesmo canal (`backend/src/app.ts:2005`, mensagem "A fila de destino precisa estar no mesmo canal"). Não há destino "Canal" nem identificador de contato por canal. | Gap map linha 79. | **Sim** | Parcial `local` com canais simulados (inferência). Validação real → BL-08. Reutilizaria `conv.transfer` (existe em `permissions.ts:40`). | Média-alta |
| CONV-14 Encaminhar contato | Validado | Sem rota nem tipo de mensagem de contato. Busca de "encaminhar"/"Enviar contato" no front e back: só um motivo de encerramento "Encaminhado a outro canal" em `backend/src/seed.ts:43`. | Gap map linha 80. | **Sim** | Depende de tipos de mensagem (BL-07) ou de card textual (F3). Inferência: card textual é local. | Média-baixa |
| CONV-15 Encaminhar mensagem | Validado | Sem rota de encaminhamento entre conversas. | Gap map linha 81. | **Sim** | Parcial `local` com canal simulado; regra de janela do destino (CONV-03). Permissão própria não definida (BL-01). | Média |
| CONV-16 a CONV-19 (ligação, URA, mensagem durante ligação) | Validado | Sem telefonia; `sip` só como chave `not_configured` (`backend/src/channels.ts:14-16`). | Gap map linhas 82-85. | Sim | GATED (BL-08). | Fora do escopo local |
| CONV-20 a CONV-23 (anexos, foto, áudio, card de mídia) | Validado | Sem rota de upload/anexo. | Gap map linhas 86-89. | Sim | GATED (BL-07). DV-08 para card de mídia. | Fora do escopo local |
| CONV-24 Resposta rápida | Validado | Rotas de respostas da empresa (`backend/src/company-quick-replies.ts`), `{nome}` interpolado. `{protocolo}` sem semântica (DV-10). | `tests/e2e/company-quick-replies.test.mjs`. | Parcial (conforme mapa) | BL-11 para `{protocolo}`. | Baixa |
| CONV-25 Respostas rápidas pessoais | Validado | CRUD em `backend/src/personal-quick-replies.ts`. | `tests/e2e/personal-quick-replies.test.mjs`, `docs/qa/PERSONAL-QUICK-REPLIES-QA.md`. | Não | — | — |
| CONV-26 / CONV-27 Responder item marcado; status de leitura e entrega | Validado | Resposta marcada (migration 0018); status simulado (migration 0019, `app.ts` ~580-614). | `tests/e2e/conversation-message-replies.test.mjs`; `tests/e2e/conversation-delivery-status.test.mjs`. | Só canal simulado | GATED (BL-08) para provedor real. | Fora do escopo local |
| CONV-28 a CONV-30, CONV-34, CONV-42 (Copilot) | Validado | Sem código de Copilot (`frontend/src/App.tsx:180`: "Em construção"). | Gap map. | Sim | GATED (BL-09). | Fora do escopo local |
| CONV-31 a CONV-33 (iniciar Flow) | Validado | Fora desta auditoria; depende de Flows (F8). FLW-12 segue GATED. | Gap map linhas 97-99; `docs/qa/` de Flows. | Sim | Auditoria de Flows (`task_8759e2aad1b5`). | Fora do escopo |
| CONV-35 Requisição | Validado | `GET/PUT /api/conversations/:id/requisition` (`backend/src/app.ts:1050`, `:1084`). | Gap map linha 101. | Parcial (conforme mapa) | Indicadores Saúde ausentes (MK-20). | Média |
| CONV-36 Taguear conversa | Validado | Catálogo `tag_type='conversation'` (`backend/src/tags.ts:9-27`). **Sem rota para aplicar tag a conversa** (busca: `/api/conversations/:id` + tags sem resultado). | Gap map linha 102. | **Sim** | `local` (tabela de vínculo + rota + UI). Tag de conversão → BL-05 (DV-15). | Média |
| CONV-37 Histórico do contato | Validado | Busca e janela `aroundMessageId` entregues (`task_710c1f5aad8b`, `task_d9612d0234b4`, `task_370c767175c2`). Limite de 50 protocolos, sem filtros, timeline não unificada com Flows/Documentos (`TRACKING.md:500`). | `tests/e2e/conv37-history-search.test.mjs`, `tests/e2e/conv37-history-search-ui.test.mjs`. | Parcial (já documentado) | Filtros e timeline unificada: local, sem decisão declarada. Privacidade: `TRACKING.md:378` pede análise. | Média |
| CONV-38 Encerrar conversa | Validado | `POST /api/conversations/:id/close` exige motivo ativo e agente atribuído (`backend/src/app.ts:825`). Tag de conversão ausente. | `tests/e2e/journey.test.mjs` (encerramento). | Parcial | BL-05 (tag de conversão). | Média |
| CONV-39 Encerrar na Entrada | Validado | **Implementado**: rota `POST /api/conversations/:id/close-in-queue` (`backend/src/app.ts:858-870`), permissão `conv.close_in_queue` (`backend/src/permissions.ts:38`), lista própria `QUEUE_CLOSE_REASONS` (`backend/src/app.ts:173-179`), migrations `0046_conv_close_in_queue.sql` e `0049_conv_close_in_queue_followup.sql`. | `tests/e2e/conversation-close-in-queue.test.mjs`; `backend/test/conversation-close-in-queue.test.ts`. | **Não** como lacuna de código. **Sim** como documentação: `docs/qa/PRODUCTION-READINESS-GAP-MAP.md:105` diz "AUSENTE" e cita `app.ts:654`, linha anterior à implementação. | Reconciliação documental | Baixa |
| CONV-40 Encerrar em lote | Validado | Sem rota em lote. Permissão existente é só unitária (`conv.close_in_queue`). | Gap map linha 106. | **Sim** | Bloqueado: permissão de lote (BL-01) e texto da mensagem de lote não definido. | Bloqueada por decisão |
| CONV-41 E-mail a partir da conversa | Validado | Sem canal de e-mail. | Gap map linha 107. | Sim | GATED (BL-10). | Fora do escopo local |
| CONV-44 Requisição Editar/Salvar | Aplicado (v2.1.0) | Botões Editar e Salvar existem (`frontend/src/Atendimento.tsx:557`, `:583`). Aviso ao sair sem salvar: não verificado nesta auditoria (busca sem resultado para `beforeunload`/"sem salvar" em `Atendimento.tsx`). | Gap map linha 110. | Não verificado | — | Baixa |
| CONV-45, CONV-46 (PABX) | Aplicado (v2.6.0) | Sem PABX; `conv.pabx` ausente em `permissions.ts`. | Gap map linhas 111-112. | Sim | GATED (BL-08). | Fora do escopo local |

## 4. Requisitos CTT com status Validado

| REC | Status origem | Comportamento observado (fato) | Prova QA existente | Gap | Classe | Prioridade |
|---|---|---|---|---|---|---|
| CTT-01 Listar contatos e empresas | Validado | Alternância e paginação/ordenação entregues (tasks concluídas listadas na seção 1). Gap map mantém PARCIAL por ações diretas e outros itens. | `task_b617ab131c46` (QA concluída); `tests/e2e/contact-list-pagination` e relacionados. | Parcial (conforme mapa) | Local, já em andamento em outras tasks. | Não reabrir sem evidência nova |
| CTT-02 Lista ou cards | Validado | Lista/Cards entregues. Foto (CTT-13) e selo Telegram (CTT-12) ausentes. | `docs/qa/CTT-02-LISTA-CARDS-QA.md`; `tests/e2e/contact-results-views.test.mjs`. | Parcial | CTT-13 → BL-07; CTT-12 → BL-08. | — |
| CTT-03 Buscar contato e empresa | Validado | Modos `phone`, `cpf`, `name`, `email`, `term` (`backend/src/contact-search-input.ts:7`). CPF só com `contact.sensitive.read` (`backend/src/app.ts:1174`). Empresa por nome, razão social e CNPJ (gap map). | `docs/qa/CONTACT-SEARCH-QA.md`; `tests/e2e/contact-search.test.mjs`. | Não | — | — |
| CTT-04 Filtrar contatos | Validado | `CONTACT_SEARCH_QUERY_KEYS` (`backend/src/app.ts:103`). | `docs/qa/CONTACT-FILTERS-QA.md`; `tests/e2e/contact-filters.test.mjs`. | Não | — | — |
| CTT-05 Filtrar empresas | Validado | `COMPANY_FILTER` com status, relacionamento e gerente (`backend/src/contact-companies.ts:85`). | Gap map linha 122 (PRONTO). | Não | — | — |
| CTT-06 / CTT-07 Adicionar contato e empresa | Validado | `POST /api/contacts` (`backend/src/app.ts:1539`), `POST /api/contacts/similar` (`:1315`), `POST /api/companies` (`backend/src/contact-companies.ts:144`). | `tests/e2e/contact-similarity.test.mjs`; `docs/qa/COMPANIES-PROFESSIONAL-QA.md`. | Não | — | — |
| CTT-08 Card completo do contato | Validado | Seções de nascimento, gerente, observações e consentimento existem. Fila preferencial e ações (Iniciar conversa, Ligar) não (`Contatos.tsx:95`, `:539`, `:945`). | Gap map linha 125. | Sim | CONV-03 e CONV-09. | Ver CONV-03/09 |
| CTT-09 Qualificação | Validado | Listas configuráveis (`backend/migrations/0013_contact_qualification_options.sql`). | Gap map linha 126. | Não | — | — |
| CTT-10 Dados de saúde | Validado | Sexo, convênio e idade calculada existem. Peso e altura pendentes (P-12). | Gap map linha 127; `tests/e2e/contact-health.test.mjs`. | Sim (peso e altura) | BL-11 (decisão P-12). | Bloqueada por decisão |
| CTT-11 Dados profissionais | Validado | `contact_professional` com as 8 atividades (`backend/migrations/0021_companies_professional_contacts.sql:43`). | Gap map linha 128. | Não | — | — |
| CTT-12 Redes sociais e canais | Validado | Sem campos de redes no contato. Selo Telegram sem fonte. | Gap map linha 129. | Sim | BL-08. | GATED |
| CTT-13 Foto | Validado | Sem campo de foto nem upload. Task de auditoria `task_711119d77d35` foi iniciada para propor upload local (`PROJECT_STATE.md`, reconciliação 21:35). | Gap map linha 130. | Sim | Upload → BL-07 (armazenamento não aprovado). Foto de canal → BL-08. | Bloqueada |
| CTT-14 Consentimento LGPD | Validado | Eventos append-only e `PUT /api/contacts/:id/marketing-consent` (`backend/src/app.ts:1713`). Captura automática de consentimento pelo canal fora do escopo (`TRACKING.md:358`). | `tests/e2e/contact-marketing-consent.test.mjs`; `docs/qa/CONTACT-MARKETING-CONSENT-QA.md`. | Parcial | Captura automática → BL-08. | GATED |
| CTT-15 Tag de primeiro contato | Validado | Implementada com eventos `registered` e `second_interaction_removed` no fluxo de inbound (`backend/src/app.ts:1014` e `:1021`). Unidade de "interação" não confirmada (DV-09). | `tests/e2e/contact-first-contact.test.mjs`. | Parcial | BL-06 (decisão). | Bloqueada por decisão |
| CTT-16 Status automático | Validado | `backend/src/contact-status-automation.ts` com sweep e reativação. Atividades agendadas não entram no cálculo (`TRACKING.md:337`, `:433`). | `docs/qa/CONTACT-STATUS-AUTOMATION-QA.md`; `tests/e2e/contact-status-automation.test.mjs`. | Parcial (limite registrado) | Local, se a regra de atividades agendadas for decidida. | Baixa |
| CTT-17 Tags do contato | Validado | `PUT /api/contacts/:id/tags` (`backend/src/contact-tags.ts:21`); exige `contact.write` e `contact.sensitive.read`. | `tests/e2e/contact-tags.test.mjs`. | Não | — | — |
| CTT-18 Gerente e fila preferencial no cadastro | Validado | Gerente existe. Fila preferencial ausente (BL-03). | Gap map linha 135. | Sim | BL-03. | Bloqueada por decisão |
| CTT-19 Flows vinculados | Validado | Sem Flows no contato (F8). | Gap map linha 136. | Sim | Auditoria de Flows. | Fora do escopo |
| CTT-20 Linha do tempo | Validado | `backend/src/contact-timeline.ts` junta conversas, status, primeiro contato e atividades. E-mails, Flows e Agenda sem eventos (`TRACKING.md:442`, `:511`). Protocolo sem semântica aprovada. | `docs/qa/CONTACT-TIMELINE-QA.md`; `tests/e2e/contact-timeline-filters.test.mjs`. | Parcial | E-mail → BL-10; Flows → F8; protocolo → BL-11. | Parcial, fora do local |
| CTT-21 Atividade realizada ou programada | Validado | Realizadas e programadas com lembrete interno (`backend/src/contact-activities.ts`, `backend/src/contact-activity-reminders.ts`). Automação por canal sem envio. | `docs/qa/CONTACT-ACTIVITIES-QA.md`; `docs/qa/CONTACT-ACTIVITY-REMINDERS-QA.md`. | Parcial (conforme mapa) | Automação → BL-08/BL-10. | GATED |
| CTT-22 Documentos com OCR | Validado | Nenhuma tabela, rota ou tela de documentos. Observações (`docs/qa/CONTACT-OBSERVATIONS-QA.md`) **não** são documentos. | Gap map linha 139. | Sim | BL-07 e BL-09. | GATED |
| CTT-23 Card da empresa | Validado | Linha do tempo e contatos vinculados (com cursor) entregues. Flows, documentos e eventos de e-mail e agenda ausentes (`TRACKING.md:451`, `:489`). | Gap map linha 140; `task_94220b140309` (concluída). | Parcial | BL-07, BL-10, F8. | Parcial, fora do local |
| CTT-24 Navegar contato ↔ empresa | Validado | Aceite focal independente registrado (`PROJECT_STATE.md`, reconciliação 08:47). Permanece PARCIAL. | `artifacts/qa/ctt24-inline-navigation-20261210/INDEPENDENT-REVIEW.md` (citado). | Não reabrir | — | — |
| CTT-26 Editar e salvar; histórico | Validado | `PATCH /api/contacts/:id` (`backend/src/app.ts:1770`), histórico de alterações (`:1647`). Limite: só alterações efetivas via PATCH; históricos específicos não combinados (`TRACKING.md:468`). | `docs/qa/CONTACT-CHANGE-HISTORY-QA.md`; `task_3345e9ee552f`. | Parcial (limite registrado) | Local, sem decisão declarada. | Baixa |
| CTT-27 Ações em lote, importar e exportar | Validado | Sem rota de lote, importação ou exportação. Chaves de contato em `backend/src/permissions.ts` são só `contact.read`, `contact.write`, `contact.sensitive.read`: não há chave para importar, exportar ou lote. | Gap map linha 144. | **Sim** | Bloqueado: BL-01 (permissões de importar e exportar). | **Alta** para decisão de BL-01; implementação bloqueada |

## 5. Lacunas reproduzíveis, ordenadas

Ordem: prioridade, depois classe. "Local" significa sem dependência externa e sem decisão pendente registrada.

1. **CONV-10 direcionamento ao gerente de contas (local, Alta).** Fato: `distributeInbound` (`backend/src/app.ts:1031`) não recebe gerente, e `backend/src/distribution.ts` não tem regra de gerente. Recorte local: conversa de contato com gerente cujo gerente está disponível vai para o gerente, sem bot. Não implementar política offline/ocupado (BL-03).
2. **CONV-01 pergunta de destino no logout (local parcial, Alta).** Fato: `frontend/src/App.tsx:56-68` e `backend/src/app.ts:488-506`. Recorte local: quando há conversas `em_atendimento` do agente, perguntar entre manter e devolver à fila (estado `fila`, `assigned_user_id = NULL`, mantendo `queue_id`; respeita o CHECK de `0001_schema.sql:120`). A opção pendentes fica desabilitada até CONV-12.
3. **CONV-03 início de conversa a partir do contato, em canal simulado (local, Alta, com decisão de permissão).** Fato: ausência de rota e de botão ativo; ausência de `conv.start`. Recorte: somente canal simulado e fila escolhida, sem template e sem janela real. Exige decisão de permissão antes da implementação (ver seção 6).
4. **CTT-27 e CONV-40 lote, importação e exportação (bloqueados por BL-01, Alta para decidir).** Fato: sem rota e sem chave. Recomenda-se levar BL-01 à direção antes de qualquer implementação.
5. **CONV-13 transferência de canal (local com canais simulados, Média-alta).** Fato: `backend/src/app.ts:1970-2030` só trata agente e fila. Reutiliza `conv.transfer`. Validação real → BL-08.
6. **CONV-12 pendentes (local, mas exige migration de estado, Média-alta).** Fato: CHECK em `0001_schema.sql:111`. Exige ordem de trabalho com migration; não iniciar sem autorização.
7. **CONV-11 observação na transferência (parcialmente bloqueado, Média).** Fato: ausência de campo em API e modal. Só a parte de texto livre sem decisão de visibilidade pode avançar; o restante depende de `TRACKING.md:501`.
8. **CONV-36 tag em conversa (local, Média).** Fato: catálogo em `backend/src/tags.ts`, sem rota de aplicação. Tag de conversão → BL-05.
9. **CONV-15 encaminhar mensagem (local com canal simulado, Média).** Fato: sem rota. Permissão própria não definida.
10. **CONV-05 aviso de conversa existente (local, Média, depende de 3).** Fato: reuso silencioso em `backend/src/app.ts:988-996`.
11. **Reconciliar documentação de CONV-39 (Baixa).** Fato: `docs/qa/PRODUCTION-READINESS-GAP-MAP.md:105` está desatualizado frente a `backend/src/app.ts:858-870` e migrations 0046/0049. Confirmar estado de `task_707c8beb2459` antes de alterar o mapa.

Fora de escopo local, sem recomendação de implementação: CONV-16 a 23, 28 a 30, 34, 41, 42, 45, 46 (BL-07 a BL-10); CTT-12, 13, 22 (BL-07/BL-08); CTT-19, 23 (Flows e e-mail).

## 6. Próxima Task recomendada

**Recomendação de recorte**: a Task seguinte deveria ser a 1 (CONV-10 direcionamento ao gerente) ou a 2 (CONV-01 destino no logout). Ambas são locais e cobrem jornadas aprovadas (autenticação e atendimento). A 3 (CONV-03) depende de uma decisão de permissão que não está registrada. Nenhuma das três deve começar antes de ordem de trabalho específica, conforme `AGENTS.md`.

### Task proposta A: CONV-10 direcionamento ao gerente de contas (preferida)

- **Objetivo**: quando uma conversa de contato com gerente de contas entra por canal distribuído, atribuí-la ao gerente se ele estiver disponível e tiver acesso ao canal e à fila; caso contrário, manter o caminho atual de distribuição.
- **Arquivos (escopo)**: `backend/src/distribution.ts`, `backend/src/app.ts` (ponto de chamada de `distributeInbound`, ~linha 1031), `backend/test/` (novo teste focal), `tests/e2e/` (novo teste focal com canal simulado), `docs/qa/` (novo QA dedicado, sem alterar QA existente).
- **Entregáveis**: regra em `distribution.ts`; teste focal de backend com PostgreSQL descartável; E2E focal com canal simulado; QA em `docs/qa/CONV-10-ACCOUNT-MANAGER-ROUTING-QA.md`; atualização de `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` apenas na linha CONV-10.
- **Aceite**: conta nomeada com gerente disponível → conversa atribuída ao gerente sem passar por fila; gerente indisponível → comportamento atual, sem regra inventada; sem vazamento de dados entre tenants; `conv.view` e escopo de canal e fila respeitados.
- **Proibições**: não implementar política offline ou em pausa (BL-03); não alterar permissões nem criar chaves; não alterar migrations existentes; não usar canal real, dados reais ou credenciais; não alterar mockup (`docs/references/DoctorSale_v2.6.1.html`); não fazer commit, push, PR ou deploy sem autorização específica; não executar fora do ambiente descartável.
- **Limites locais**: REC CONV-10 segue com rótulo Validado; a política de contingência permanece sem decisão.

### Task proposta B: CONV-01 destino de conversas no logout

- **Objetivo**: ao sair com conversas abertas do agente, perguntar entre manter com o agente e devolver à fila; pendentes ficam indisponíveis até CONV-12.
- **Arquivos**: `frontend/src/App.tsx` (fluxo de logout, ~linhas 56-68), `backend/src/app.ts` (rota de logout ou nova rota de liberação, ~linhas 488-506), testes em `backend/test/` e `tests/e2e/`, QA em `docs/qa/`.
- **Aceite**: logout sem conversas abertas segue igual; com conversas abertas, a escolha é obrigatória e registrada na auditoria; devolver à fila respeita o CHECK de `conversations`; falha de rede não encerra a sessão silenciosamente (o estado atual já trata isso em `App.tsx:67`).
- **Proibições**: não alterar o fluxo de login nem incluir ramal (depende de BL-08); não criar estado `pendente` (CONV-12); não alterar permissões; mesmas proibições da Task A.

## 7. Decisões que o coordenador precisa tomar (fora desta auditoria)

- **BL-01**: chaves de permissão para iniciar conversa, encaminhar, operar em lote, importar e exportar contatos, e supervisor "assumir". Sem isso, CONV-03, CONV-15, CONV-40 e CTT-27 ficam bloqueados.
- **BL-03**: política de roteamento de gerente quando offline ou em pausa (CONV-10) e modelo fila × canal × preferência (CONV-09, CTT-18).
- **TRACKING.md:501**: observação da transferência (CONV-11).
- **Reconciliação**: `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` linha 105 (CONV-39). Não alterei este arquivo.

## 8. Limites desta auditoria

- Nenhum teste foi executado e nenhum runtime foi iniciado. Todas as lacunas são de leitura estática; a reprodução em runtime fica para a Task que implementar a correção.
- Itens marcados "não verificado" não foram confirmados.
- Os rótulos de status de origem foram preservados. Divergências entre REC (Validado) e status interno (PARCIAL, AUSENTE, PENDENTE) estão registradas, não resolvidas.
- Nenhum dado real, de paciente ou de cliente, foi usado.
- O mockup `docs/references/DoctorSale_v2.6.1.html` não foi alterado.
- Este relatório não alega prontidão de produção integral.
