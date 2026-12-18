# Contrato local · Enviar conversa para pendentes (CONV-12)

> Contrato **apenas local** (backend e interface, dados sintéticos). Estado de pendência sem envio externo: nenhuma mensagem, template, janela de provedor ou canal real é criado ou enviado. O lembrete opcional gera aviso interno no sino para quem o configurou. Logout com opção “Enviar para pendentes” cria pendência privada “Do agente”, sem observação nem lembrete.
>
> Fontes: `docs/product/recursos-e-configuracoes.md` (CONV-12, rótulo **Validado**; §1.4 e §11.4); `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (aditivo CONV-12, 2026-12-09: usar `conv.transfer`, `DSB-01` conta só `status='fila'`, visibilidade "Do agente" restrita ao remetente, observação limitada e nunca em logs ou auditoria). Referência visual somente leitura: `docs/references/DoctorSale_v2.6.1.html` (modal "Enviar para pendentes" e aba Pendentes).
>
> Implementação: `backend/src/conv-pending.ts` e `backend/src/pending-reminder-time.ts` (rotas/validação); `backend/src/app.ts` (regra de visibilidade `levelSql`, bloco `pendency` do detalhe, registro das rotas); `backend/migrations/0054_conv_pending.sql` e `0067_conv_pending_reminders.sql`; `backend/src/db-checks.ts` (checks `conv_pending_*`); `frontend/src/ConvPendentes.tsx` e `frontend/src/conv-pendentes.css`; `frontend/src/Atendimento.tsx`. Testes: `backend/test/conv12-pending.test.ts`, `tests/e2e/conv12-pendentes-ui.test.mjs`, fixtures `tests/e2e/conv12-pendentes.fixtures.sql`.

## 1. Modelo

- `conversations.status` ganha o valor `pendente` (protocolo continua aberto; conta em `conversations_one_open_per_contact`, CONV-05).
- `conversations.pending_visibility` ∈ {`agente`, `publica`}; é `NULL` fora de `pendente` (CHECK `conversations_pending_state_check`).
- Em `pendente` o responsável (`assigned_user_id`) é quem enviou e `accepted_at` é preservado.
- `conversation_pendencies`: histórico com `visibility`, `note` (opcional, até **300** caracteres, CHECK no banco), `created_by_user_id`, `remind_at`, `reminder_read_at`, `resolved_at`, `resolved_by_user_id`. Uma pendência ativa por conversa (índice parcial). Na retomada a `note` é apagada (`NULL`) e a linha recebe a resolução.
- RLS por tenant; runtime sem `DELETE`; `UPDATE` só em `resolved_at`, `resolved_by_user_id`, `note` e `reminder_read_at`. O horário `remind_at` é imutável depois de criado.
- `conversation_events.kind` ganha `pendente` (rótulo fixo "Enviada para pendentes") e `retomada` (rótulo fixo "Retomada da pendência").
- **DSB-01** (`GET /api/dashboards/attendance` → `metrics.pending`) continua contando somente `status='fila'`.

## 2. Rotas

Todas exigem sessão (`401`), permissão (`403`), validação (`400`), tenant e visibilidade (`404` genérico), e estado (`409`). Mutações passam pelos hooks globais de origem e de JSON.

| Método | Caminho | Permissão | Entrada | Sucesso |
|---|---|---|---|---|
| GET | `/api/conversations/pendentes?scope=todos\|meus&kind=todas\|agente\|publicas` | `conv.view` | — | `200 {items: [{id, status:'pendente', version, visibility, note, pendingSince, remindAt, updatedAt, windowOpen, queue, channel, contact, assignedTo, assignedToMe}]}` (até 100, por `updatedAt` desc; `remindAt` só para quem criou) |
| POST | `/api/conversations/:id/pending` | `conv.transfer` | `{visibility: 'agente'\|'publica', note?: string, remindAt?: ISO datetime with timezone}` | `200 {id, status:'pendente', version, visibility, assignedToMe:true}` |
| POST | `/api/auth/logout` | sessão autenticada; opção `pendentes` exige `conv.transfer` | `{disposition:'pendentes'}` | `204`; cria pendências privadas sem conteúdo e revoga a sessão atomicamente |
| POST | `/api/conversations/:id/resume` | `conv.transfer` | — | `200 {id, status:'em_atendimento', version, assignedToMe:true}` |
| GET | `/api/conversations/pending-reminders` | `conv.view` | — | `200 {unreadCount, items}`; due reminders created by the actor only |
| POST | `/api/conversations/pending-reminders/:id/read` | `conv.view` | — | Mark own due reminder as read |

- `GET /api/conversations/:id` ganha o campo `pendency`: `null` fora de pendentes; em pendentes, `{visibility, note, pendingSince, remindAt, windowOpen}`. A observação só chega a quem já vê a conversa; `remindAt` só chega ao agente que criou a pendência.
- `scope=meus` filtra por `assigned_user_id` (pendências enviadas pelo próprio ator). `kind=agente` e `kind=publicas` filtram por `pending_visibility`.
- `note` é aparada; vazia vira ausência; acima de 300 caracteres → `400 validation_error` sem ecoar o texto.

## 3. Erros

| Código HTTP | `error.code` | Quando |
|---|---|---|
| 400 | `validation_error` | visibilidade fora de `agente`/`publica`; observação não textual ou acima de 300; data/hora do lembrete sem fuso, inválida ou passada; `scope`/`kind` inválidos |
| 403 | `forbidden` | sem `conv.view` (leitura) ou sem `conv.transfer` (envio e retomada) |
| 404 | `not_found` | conversa inexistente, de outro tenant, fora do canal/fila, fora da visão, ou pendência "Do agente" de outro agente |
| 409 | `conversation_not_available` | envio fora de `em_atendimento` ou por quem não é o responsável; retomada de conversa que já não está em pendentes (inclui perdedor de corrida) |
| 409 | `window_closed` | retomada com janela de 24 h fechada (sem mensagem de entrada nas últimas 24 h). Mensagem: "Janela de 24 h fechada: a retomada fica bloqueada. Nenhuma mensagem ou template foi criado." |

## 4. Regras de visibilidade

- Canal, fila, tenant e ocultação (`conversation_hidden`) valem como nas demais listas.
- **Do agente** (`agente`): visível e retomável só pelo remetente, em qualquer visão exceto `none`. Master, visão `all` e equipe **não** veem nem retomam a pendência de outro agente (404).
- **Pública** (`publica`): visível segundo a visão de fila: `all` e `scope`/`group` veem; `mine` vê só a própria. Visão `none` não vê. Canal e tenant continuam valendo.
- Enquanto pendente, a conversa não aparece em Entrada (`fila`) nem em Minhas Conversas (`em_atendimento`).

## 5. Retomada e concorrência

- Antes do bloqueio a visibilidade é conferida; depois, `SELECT … FOR UPDATE` pelo id. Quem perde a corrida recebe `409 conversation_not_available`, nunca 404 por reavaliação de visibilidade.
- Ordem em que a retomada vencedora já commitou antes da leitura de autorização do perdedor: a visibilidade atual não inclui mais a conversa. Quem enxergava o protocolo enquanto pendente (estado da última pendência resolvida: responsável = quem enviou, visibilidade da pendência) recebe `409 conversation_not_available`; quem não enxergava recebe `404`. A checagem só vale para conversas que não estão pendentes de novo, para não revelar uma pendência atual.
- Cobertura: `backend/test/conv12-pending.test.ts` (testes B2) força as duas ordens de forma determinística (perdedor bloqueado no `FOR UPDATE` e vencedor commitando por SQL equivalente à rota, e vencedor pela rota real antes do perdedor).
- Uma única retomada grava `em_atendimento`, troca o responsável pelo retomador, mantém `accepted_at`, apaga a observação e cria um evento `retomada` sem conteúdo.
- Janela: existe mensagem `direction='entrada'` com `created_at` nas últimas 24 h. Caso contrário `409 window_closed`, sem alterar a pendência e sem criar mensagem.

## 6. Auditoria e logs

- `conversation_pending` e `conversation_resumed`: `detail` contém só `visibility` (enumeração) e `version`. `conversation_pending_reminder_read` contém apenas uma contagem; nenhuma data selecionada ou conteúdo do contato é auditado.
- A observação nunca entra em `audit_events`, `conversation_events`, logs da API ou mensagens de erro. Testes e E2E verificam a ausência.

## 7. Limites conhecidos desta fatia

- Enviar para pendentes e retomar exigem `conv.transfer` (decisão do aditivo); não há permissão própria. O perfil Master padrão **agora tem** `conv.transfer` via migration 0055 (2026-12-10). Em organizações criadas após 0056, Agente e Supervisão padrão também recebem; Agente (consulta) não. Em organizações existentes, Agente e Supervisão ficam sem `canonical_profile_kind` e sem grant (fail-closed, aditivo de 2026-12-10, que prevalece sobre a tabela de 2026-12-08): não há concessão por nome nem por heurística, e o Master pode conceder explicitamente via `PUT /api/access/profiles/:id` com a lista de permissões completa; a alteração é auditada. Perfis customizados recebem apenas por concessão explícita.
- Pendente não encerra: o encerramento de conversa exige `em_atendimento`. Retornar pendência à fila não existe.
- Mensagem de entrada que chega a uma conversa pendente é anexada à mesma conversa e não altera o estado (sem retorno automático).
- A simulação de entrada (`conv.simulate`) responde 409 quando o contato tem pendência que o ator não vê, como já ocorria com atendimento em andamento; isso confirma a existência do protocolo aberto a esse ator.
- O lembrete opcional gera alerta interno no sino após o horário escolhido; só o criador o vê e marca como lido. Logout para pendentes não configura lembrete, mantém a atribuição ao agente e registra evento/auditoria sem texto. Sem envio externo nem template. A janela 24 h é regra local por mensagem de entrada: não existe canal com janela real (único tipo de canal: `simulado`).
- Observação em texto claro fica na pendência enquanto ela existe (dado sensível, visível só a quem vê a conversa).
