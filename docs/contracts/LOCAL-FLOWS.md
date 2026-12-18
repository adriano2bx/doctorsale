# Contrato local · Flows e tarefas (núcleo backend e interface parcial)

**Escopo:** núcleo backend local do módulo Flows (FLW-01 a FLW-08, FLW-11, FLW-13 a FLW-19, FLW-21, FLW-23, FLW-26 e FLW-27), conforme o aditivo "Flows e tarefas · 2026-12-09" em `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`. Inclui FLW-18 **somente** na origem oportunidade ganha → processo (§16), conforme a decisão FLW-18 do mesmo documento.
**Não é** módulo completo nem produção pronta. A interface React está integrada localmente em `frontend/src/Flows.tsx`; esta especificação detalha principalmente o contrato backend. A evidência de browser mais recente é `artifacts/qa/flows-ui-browser-next-20261210/REPORT.md` e cobre apenas os cenários explicitados, com fixture em memória. Os rótulos de status das fontes (`Validado`, `Aplicado`, `Em validação`, `➕`) não foram alterados.
**Implementação:** `backend/src/flows.ts`, migrações `backend/migrations/0040_flows_core.sql` e `backend/migrations/0045_flow_automations.sql` (FLW-18, depende de 0044), permissões em `backend/src/permissions.ts`, registro em `backend/src/app.ts`, verificações em `backend/src/db-checks.ts`, testes em `backend/test/flows.test.ts`. Interface de automações: `frontend/src/Flows.tsx`, seção "Automações entre flows" em Configurações.
**Dados:** exclusivamente sintéticos. Nenhum dado real de paciente ou cliente.

## 1. Ordem de avaliação em toda rota

1. Sessão válida (`requireAuth`): 401.
2. Permissão da rota (`need`), antes de qualquer leitura de negócio: 403.
3. Validação de parâmetros e corpo (chaves desconhecidas são 400): 400.
4. Tenant e visibilidade: um flow inexistente, de outra organização, fora do escopo ou com identificador malformado responde **404 com a mesma mensagem**.
5. Regra de negócio e estado: 409.

Escritas usam transação com `app.org_id` (`withTenant`) e bloqueio `FOR UPDATE` do flow ou da tarefa.

## 2. Permissões (aditivo, negadas por padrão)

| Chave | Uso |
|---|---|
| `flow.view` | Ver flows e tarefas da visão Minhas; pré-requisito de todas as leituras de Flows. |
| `flow.view_group` | Ver flows do grupo Equipe (escopo `group`), conforme C-14. |
| `flow.view_global` | Ver todos os flows do tenant (escopo `global`). |
| `flow.create` | Criar flow. |
| `flow.edit` | Editar campos do flow e aplicar tags do flow. |
| `flow.assign` | Definir responsável e atribuições (também exigida para atribuir a outro ao criar). |
| `flow.move` | Mover etapa; concluir e reabrir itens do checklist. |
| `flow.close` | Mover para estado terminal (Ganho, Perdido, Cancelado, Finalizado). |
| `flow.config.manage` | Configurar funis, modelos de processo, etapas, checklists e motivos. |
| `flow.task.manage` | Criar, concluir e reabrir tarefas. |
| `flow.task.assign` | Atribuir tarefa a outra pessoa. |
| `flow.value.view` | Ler e informar valor de oportunidade; ver soma financeira em agregados. |

- Migração 0040: somente o perfil **Master** recebe as 12 chaves, nas organizações existentes (backfill) e nas novas (função `access_create_default_profiles`). Agente, Agente (consulta) e Supervisão recebem zero (verificado em banco atualizado de 0039 para 0040).
- Revogação vale na próxima requisição: as permissões são recarregadas a cada chamada (teste de revogação de `flow.view`).
- Concessão de perfil continua sob PRM-R6 e o aditivo de segurança de 2026-12-09 (herdado do catálogo de permissões; não testado de forma específica para as chaves `flow.*`).
- Outras permissões consultadas: `contact.read` (nome de contato e empresa no card e ao vincular), `contact.sensitive.read` (não usada: nenhum campo sensível é lido ou devolvido por Flows).

## 3. Escopos de visibilidade

| Escopo | Quem enxerga | Exigência |
|---|---|---|
| `mine` (padrão) | Flow cujo **responsável** é o ator, ou que está atribuído diretamente ao ator. | `flow.view` |
| `group` | `mine`, mais flow atribuído a grupo **Equipe ativo** (`is_equipe = true`, `active = true`) do qual o ator é membro, ou cujo responsável compartilha com o ator um grupo **Equipe ativo**. | `flow.view_group` (ou `flow.view_global`) |
| `global` | Todos os flows do tenant. | `flow.view_global` |

- Pedir escopo acima do permitido: **403**. Flow fora do escopo: **404**.
- Conforme C-14 (`docs/product/proposta-configuracoes-e-permissoes.md`), só o grupo marcado como Equipe define a visão `group`. Grupo não marcado como Equipe e grupo Equipe inativo nunca ampliam a visão. Atribuição direta ao ator e responsável continuam cobrindo `mine`. A regra de grupos atribuíveis não muda: C-14 governa visibilidade, não o ato de atribuir.
- Tarefas: visíveis ao criador ou ao atribuído. Tarefa ligada a flow exige também que o flow esteja visível na maior visão do perfil.

## 4. Rotas de configuração (FLW-19)

| Método e rota | Permissão | Corpo | Resposta |
|---|---|---|---|
| `GET /api/flows/config` | `flow.view` | — | `definitions[]` (com etapas, checklist, atribuições por id e `defaultResponsibleUserId`/`defaultResponsibleName`) e `closeReasons[]`. |
| `POST /api/flow-definitions` | `flow.config.manage` | `kind` (`opportunity`\|`process`), `name` (3–80) | 201. **Nasce inativa** (rascunho). |
| `PATCH /api/flow-definitions/:id` | `flow.config.manage` | `name?`, `active?`, `defaultResponsibleUserId?` (UUID de usuário ativo no tenant ou `null` para limpar) | Só modelos de processo aceitam responsável padrão. Ativar exige estados obrigatórios e percentuais válidos. Alterar o padrão afeta apenas novos flows; existentes não são reatribuídos. |
| `POST /api/flow-definitions/:id/stages` | `flow.config.manage` | `name` (3–80), `percent` (inteiro 0–100), `role?` (padrão `open`), `position?` (1–1000) | 201. Papel precisa ser válido para o tipo do modelo. |
| `PATCH /api/flow-definitions/:id/stages/:stageId` | `flow.config.manage` | `name?`, `percent?`, `position?`, `active?`, `userIds?` (≤50), `groupIds?` (≤50) | Substitui atribuições da etapa; usuários e grupos precisam estar ativos e no tenant. |
| `POST /api/flow-definitions/:id/stages/:stageId/checklist-items` | `flow.config.manage` | `label` (3–120) | 201. Somente em etapa aberta. Sem responsável nem prazo por item. |
| `PATCH /api/flow-definitions/:id/stages/:stageId/checklist-items/:itemId` | `flow.config.manage` | `label?`, `active?` | Inativar em vez de excluir. |
| `POST /api/flow-close-reasons` | `flow.config.manage` | `kind` (`loss`\|`cancel`), `name` (3–80) | 201. |
| `PATCH /api/flow-close-reasons/:id` | `flow.config.manage` | `name?`, `active?` | Inativar em vez de excluir. |

**Não há rota de exclusão** de definição, etapa, item ou motivo (`DELETE` responde 404 do roteador).

**Invariantes da configuração**
- Percentuais inteiros de 0 a 100, **não decrescentes** pela ordem das etapas ativas (validado a cada alteração, mesmo em rascunho).
- Modelo **ativo** exige ao menos uma etapa aberta e um estado ativo de cada papel obrigatório:
  - oportunidade: `won` (Ganho), `lost` (Perdido), `cancelled` (Cancelado);
  - processo: `finished` (Finalizado), `lost` (Perdido), `cancelled` (Cancelado).
- Papéis permitidos: oportunidade → `open`, `won`, `lost`, `cancelled`; processo → `open`, `finished`, `lost`, `cancelled`.
- Um único estado terminal ativo de cada papel por modelo (índice único parcial no banco).
- Posição única por modelo (restrição adiável, verificada no commit).
- Inativar etapa em uso por flow aberto: 409 `stage_in_use`. Inativar estado obrigatório de modelo ativo: 409 `required_stage_missing`.

## 5. Rotas de flows (FLW-01 a FLW-08, FLW-11, FLW-13, FLW-14, FLW-23, FLW-26, FLW-27)

| Método e rota | Permissão adicional | Notas |
|---|---|---|
| `GET /api/flows` | `flow.view`; mais `contact.read` quando `contactId` ou `companyId` é informado | Filtros: `kind`, `definitionId`, `stageId`, `status`, `tagId`, `contactId`, `companyId`, `scope`. IDs são UUIDs do tenant; combinação de filtros é AND. A consulta continua sujeita ao escopo de visibilidade do Flow e nunca amplia acesso por filtrar contato ou empresa. `limit` 1–100 (padrão 50). Resposta com `hasMore`. |
| `GET /api/flows/summary` | `flow.view` | Contagens por etapa (`count`, `late`). `valueCents` por etapa **somente** com `flow.value.view`. `scope` como na listagem. |
| `POST /api/flows` | `flow.create` | Nasce em `responsibleUserId` (padrão: ator), na etapa aberta de menor posição. Atribuir a outro ou a grupo: `flow.assign`. `valueCents`: `flow.value.view` e somente oportunidade. `contactId`/`companyId`: `contact.read` e tenant. 201. |
| `GET /api/flows/:id` | `flow.view` | Card completo: checklist da etapa atual, atribuições (apenas ids), observação (somente leitura), tags. |
| `PATCH /api/flows/:id` | `flow.edit` | Campos: `title`, `contactId`, `companyId`, `valueCents`, `expectedCloseOn`, `observations`, `expectedVersion`. Sem troca de etapa (usar `move`). Flow encerrado: 409. |
| `PUT /api/flows/:id/assignment` | `flow.assign` | `responsibleUserId`, `userIds` (≤50), `groupIds` (≤50), `expectedVersion`. Destinos ativos e do tenant. |
| `PUT /api/flows/:id/tags` | `flow.edit` | `tagIds` (≤20). Somente tags do tipo `flow`, ativas, do tenant. Criação de tags continua no catálogo existente. |
| `POST /api/flows/:id/move` | `flow.move`; **`flow.close`** para destino terminal | `stageId`, `closeReasonId?`, `closeWithPending?`, `expectedVersion`. Ver §6 e §7. |
| `POST /api/flows/:id/checklist/:itemId/complete` | Sessão autenticada + atribuição D-02 atual | `note?` (1–500). Só permite alterar o item ativo da etapa atual que está atribuído ao ator; não concede visão ou movimentação do flow. 409 se já concluído. |
| `POST /api/flows/:id/checklist/:itemId/reopen` | Sessão autenticada + atribuição D-02 atual | Só permite reabrir o item atual atribuído ao ator. Limpa observação e autor. 409 se não concluído. |
| `GET /api/flows/:id/timeline` | `flow.view` | `limit` 1–100 (padrão 50), ordem do mais recente. Ver §8. |

- Atualizações e movimentações exigem `expectedVersion`. Divergência: 409 `version_conflict`.
- Flow encerrado não é editado, reatribuído nem movido: 409 `flow_closed` (e o banco também recusa alteração de estado, ver §9).
- Movimentação para etapa de **outro modelo** ou inativa: 409 `stage_unavailable`. Não há troca de modelo pela etapa.

## 6. Trava do checklist (FLW-04, FLW-05, FLW-08; aditivo D-02 e C-05)

- Ao entrar em uma etapa aberta, são gerados os itens **padrão ativos** dela. Cada item tem somente estado (concluído ou não), observação opcional, data e ator. **Sem responsável e sem prazo por item.**
- Sair da etapa exige que todos os itens padrão ativos estejam concluídos, **exceto** nas exceções aprovadas:

| Tipo | Destino | Trava dispensada |
|---|---|---|
| Oportunidade | Ganho (`won`) ou Perdido (`lost`) | sim |
| Processo | Cancelado (`cancelled`) | sim |
| Processo | Finalizado com pendência (`finished` com `closeWithPending: true`) | sim |

- Trava sem exceção: 409 `checklist_pending`.
- Quando a trava é dispensada com pendência, a linha do tempo registra `checklist_bypassed`.
- Conforme o aditivo local de 2026-12-09 (`docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`): oportunidade **Cancelada** e processo **Perdido** não têm bypass e exigem o checklist concluído (testado: bloqueio com `checklist_pending`, e sucesso só após concluir os itens).
- Item personalizado (FLW-22) **não** existe nesta fatia.

## 7. Terminalidade e motivos (FLW-04, FLW-06, FLW-19)

| Destino | Estado do flow | Exige |
|---|---|---|
| Etapa aberta | `open` | `flow.move` |
| Ganho (`won`) | `won` | `flow.close` |
| Perdido (`lost`) | `lost` | `flow.close` e `closeReasonId` de motivo **ativo** de perda |
| Cancelado (`cancelled`) | `cancelled` | `flow.close` e `closeReasonId` de motivo **ativo** de cancelamento |
| Finalizado (`finished`) | `finished`, ou `finished_pending` com `closeWithPending` | `flow.close`; `closeWithPending` só em processo |

- Motivo errado (tipo trocado) ou inativo: 400 `validation_error`.
- Estado terminal é imutável no banco: estado, etapa e motivo não mudam após o encerramento (gatilho `flows_lock_closed`). Não há reabertura nesta fatia.
- Ganho ou Perdido encerram o card e saem do cálculo de atraso (regra de atraso abaixo).

## 8. Linha do tempo (FLW-11)

- Tabela **append-only** (sem `UPDATE`, `DELETE` ou `TRUNCATE` para o runtime; gatilho bloqueia também os demais papéis).
- Tipos: `created`, `edited`, `assigned`, `stage_changed`, `checklist_completed`, `checklist_reopened`, `checklist_bypassed`, `closed`, `tag_changed`, `task_created`, `task_completed`, `task_reopened`.
- Campos guardados: ids (etapa de origem e destino, item, motivo, tarefa), estado, ator e **nomes** de campos alterados (`title`, `contact`, `company`, `value`, `expectedCloseOn`, `observations`, `responsible`, `tags`). Nunca valor, título, observação, nota de checklist ou observação de tarefa.
- Origem: `manual`, ou `automation` somente nos eventos da automação FLW-18 (§16), sempre com identificador interno da regra. Origem por IA não existe nesta fatia.
- Evento `automation_run` (no flow de origem): resultado `created` ou `skipped`, com código (`no_contact`, `target_inactive`, `no_open_stage`). Evento `created` do processo criado pela automação tem origem `automation`.

## 9. Tarefas internas (FLW-15 a FLW-17)

| Método e rota | Permissão | Corpo e regras |
|---|---|---|
| `GET /api/flow-tasks` | Sessão autenticada; tarefas normais exigem `flow.view` | `assignment` (`assigned`\|`created`, padrão `assigned`); `status` (`open`\|`done`\|`all`, padrão `open`); `bucket` (`all`\|`overdue`\|`today`\|`week`\|`next_week`\|`month`\|`later`, padrão `all`); `limit` 1–100 (padrão 50). Sem `flow.view`, retorna somente itens de checklist atribuídos ao ator. Itens D-02 aparecem em `assigned` + `all`, sem data individual, e usam os endpoints de checklist para concluir/reabrir. |
| `POST /api/flow-tasks` | `flow.task.manage`; `flow.task.assign` se `assigneeUserId` ≠ ator | `title` (3–120), `activityType` (11 tipos da FLW-09 por rótulo), `dueAt` (ISO 8601 **com fuso**), `details?` (1–1000), `flowId?` (flow visível), `assigneeUserId?` (ativo, do tenant). 201. Sem contato próprio. |
| `POST /api/flow-tasks/:id/complete` | `flow.task.manage` | Criador ou atribuído. `note?` (1–500). 409 `already_done`. Tarefa ligada a flow gera `task_completed`. |
| `POST /api/flow-tasks/:id/reopen` | `flow.task.manage` | Criador ou atribuído. 409 `not_done`. Gera `task_reopened`. |
| `GET /api/flow-checklist-notifications` | Sessão autenticada | Até 50 notificações do próprio destinatário; título do flow é ocultado quando a visão do usuário não alcança esse flow. |
| `POST /api/flow-checklist-notifications/:id/read` | Sessão autenticada | Marca como lida a notificação do próprio destinatário. |

- **Classificação por janela, em UTC** (não há fuso configurado na organização nesta fatia). Limites calculados no momento da consulta, com semana iniciando na segunda-feira:
  - `overdue`: vencimento antes de hoje (00:00 UTC);
  - `today`: hoje;
  - `week`: de amanhã até a próxima segunda (resto da semana);
  - `next_week`: a semana seguinte;
  - `month`: depois da semana seguinte, até o dia 1 do mês seguinte;
  - `later`: após o mês corrente.
- A janela só classifica tarefas **abertas** no filtro padrão; a lista de concluídas não tem janela útil.
- **Pendente:** fuso horário da organização (`Sobre a Empresa`) não é usado.

## 10. Privacidade

- **Valor:** oportunidade com `valueCents` só aparece para quem tem `flow.value.view`. O resumo sem essa permissão contém somente contagens. Agregados sem permissão nunca contêm soma financeira (teste de resumo).
- **Contato e empresa:** nome só com `contact.read`; sem a permissão o campo não é lido nem devolvido. Não há cópia de convênio, documento, telefone ou e-mail no flow.
- **Campos sensíveis:** nenhum. `contact.sensitive.read` não é necessária porque Flows não expõe convênio nem documento (critério de "estritamente necessários").
- **Observações e notas** (texto livre do flow, do checklist e da tarefa): ficam somente no registro próprio (card, item ou tarefa), nunca em linha do tempo, auditoria ou logs (testado com texto sentinela).
- **Logs da API:** método, padrão de rota e status. Sem corpo, query ou cabeçalho.
- **Auditoria:** somente ação, objeto, ator e detalhes com chaves permitidas (contagens, versão, estado, motivo por id). Sem título, observação ou valor.

## 11. Limites de consulta e corpo

- Corpo JSON: limite global da API de 16 KB.
- `limit` em listagens e linha do tempo: 1–100; padrão 50. Valor fora da faixa: 400.
- Listas de ids (`userIds`, `groupIds`): até 50 itens, sem repetição. `tagIds`: até 20.
- Textos: observação do flow até 1000; nota de checklist e de conclusão de tarefa até 500; detalhes da tarefa até 1000; título de flow até 120; nome de modelo/etapa/motivo até 80; rótulo de item até 120.
- Parâmetro repetido ou de tipo errado: 400.
- Paginação por cursor **não** foi implementada: somente `limit` e `hasMore`.

## 12. Erros

| HTTP | Código | Quando |
|---|---|---|
| 400 | `validation_error` | Campo, corpo, parâmetro, data ou faixa inválidos; motivo errado ou inativo; `closeWithPending` fora de processo finalizado. |
| 401 | `unauthenticated` | Sessão ausente, expirada ou revogada. |
| 403 | `forbidden` | Permissão ausente, ou escopo `group`/`global` sem a permissão. |
| 404 | `not_found` | Recurso inexistente, de outra organização, fora do escopo ou com identificador malformado (mesma resposta). |
| 409 | `version_conflict` | `expectedVersion` diferente do atual. |
| 409 | `flow_closed` | Flow encerrado: editar, reatribuir, mover ou alterar checklist. |
| 409 | `checklist_pending` | Trava do checklist sem exceção aprovada. |
| 409 | `stage_unavailable` | Etapa inativa ou de outro modelo. |
| 409 | `definition_inactive` / `definition_not_ready` | Modelo em rascunho ou sem etapa aberta ativa. |
| 409 | `required_stage_missing` / `invalid_stage_config` / `duplicate_role` / `position_taken` | Invariantes de configuração. |
| 409 | `stage_in_use` / `not_open_stage` | Inativação de etapa em uso; checklist em etapa que não é aberta. |
| 409 | `already_done` / `not_done` | Concluir item ou tarefa já concluída; reabrir item ou tarefa não concluída. |
| 409 | `duplicate` | Violação de unicidade (nome repetido, por exemplo). |
| 409 | `invalid_state` | Violação de regra do banco (estado inconsistente). |
| 409 | `review_stale` | Automação: ativação com prévia que não corresponde à configuração atual (§16). |
| 409 | `rule_active` | Automação: troca de destino com regra ativa (§16). |

Mensagens são genéricas e não ecoam valores enviados.

## 13. Dados, retenção e integridade no banco

- Tabelas novas (todas com RLS por `app.org_id`, FKs compostas com `organization_id`): `flow_definitions`, `flow_stages`, `flow_stage_checklist_items`, `flow_stage_assignments`, `flow_close_reasons`, `flows`, `flow_assignments`, `flow_tags`, `flow_checklist_states`, `flow_tasks`, `flow_timeline_events`.
- Coluna `tags.(id, organization_id, tag_type)` recebeu chave única em 0040, para que `flow_tags` aceite somente tags do tipo `flow`.
- Consistência no banco:
  - estágio pertence ao modelo do flow (chave composta);
  - tipo do flow igual ao do modelo (chave composta);
  - papel do estágio igual ao estado do flow (gatilho);
  - estado terminal imutável (gatilho);
  - timeline imutável (privilégio e gatilho).
- Privilégios do runtime: configuração, flows, checklist e tarefas sem `DELETE` nem `TRUNCATE`; timeline apenas `SELECT` e `INSERT`; atribuições e tags substituíveis (`DELETE`, sem `TRUNCATE`).
- **Retenção:** somente dados sintéticos, em banco descartável. Não há política de retenção, expurgo nem exportação. Esses itens são gates de produção (LGPD e retenção não decididas).

## 14. Verificações e evidência

- `db-checks`: 46/46, incluindo RLS das tabelas novas, privilégios por tabela, timeline append-only, gatilhos, controle sem contexto (zero linhas) e controle de tenant. Controle negativo (RLS desligado e `UPDATE` concedido) reprova três verificações, como esperado.
- Testes focais: `backend/test/flows.test.ts`, 14 cenários (matriz de permissões, escopos incluindo o escopo Equipe C-14, atribuição, revogação, edição, tags, checklist, checklist sem bypass, terminalidade, timeline, tarefas, privacidade e migração).
- Pacote de evidência: `artifacts/qa/flows-core-local-20261209/`.

## 15. Limites conhecidos e gaps (não implementados nesta fatia)

Fora de escopo, ausentes ou gated, sem simulação de sucesso:

- **FLW-09 e FLW-10:** atividades por canal (WhatsApp, Telegram, Direct, Facebook, e-mail, chamada), aprovação, template e texto por IA; envio e reunião externa. Gated por BL-08/BL-10 e C-08. Tarefas locais existem; execução por canal não.
- **FLW-12:** iniciar conversa a partir do flow (gated por canal e CONV-03).
- **FLW-18:** parcial. Somente oportunidade ganha → processo (§16). Origens de motivo de encerramento (CONV-32), requisição (CONV-33) e Copilot/agente de IA (CONV-34), além de outras automações, continuam ausentes e não são simuladas.
- **FLW-20:** Minhas agendas (em validação; agendas fora do escopo).
- **FLW-22 e FLW-24:** item personalizado de checklist, modal de conclusão com anexos e edição de observações (em validação; anexos gated por BL-07).
- **FLW-25:** editar requisição e orçamento no card (depende de CONV-44 e ORC).
- **Anexos:** fora desta fatia (BL-07).
- **Copiloto e IA:** texto sugerido, origem por agente de IA e pergunta à IA. Não há chamada a modelo.
- **Requisição, orçamento e integrações:** fora desta fatia.
- **CONV-10 / conta nomeada:** responsável fixo do gerente de contas não existe; `flow.assign` e permissão `contact.manager.edit` não são aplicadas aqui.
- **CONV-31 (aviso de duplicidade) e CONV-32/33/34 (criação por motivo, requisição ou Copilot):** ausentes.
- **FLW-17:** itens de checklist atribuídos aparecem em Minhas Tarefas como itens virtuais e concluem/reabrem pelo endpoint do checklist, atualizando estado e timeline (`flows.ts`, consulta `GET /api/flow-tasks` e rotas `/api/flows/:id/checklist/:itemId/*`; `Flows.tsx`). A execução técnica local tem cobertura em `backend/test/flows.test.ts` e `docs/qa/FLW-D02-CHECKLIST-ASSIGNMENT-QA-20261213.md`. FLW-17 permanece PARCIAL até aceite visual/funcional do cliente no módulo completo.
- **D-02, atribuição por etapa:** a configuração da etapa materializa destinatários por item (responsável atual do flow, usuários atribuídos à etapa e membros ativos dos grupos atribuídos). A lista Minhas tarefas e as notificações internas usam essa associação. O destinatário atribuído pode ver/concluir o item mesmo quando a visão geral não alcança o flow; nesse caso, o título é ocultado. Checklist não ganha prazo individual: prazo e alerta continuam no nível do flow/etapa. A troca de etapa, mudança de responsável, edição de atribuições/checklist e mudança de membros ou status de grupo atualizam a associação; a migration 0080 preenche flows já abertos.
- **FLW-19, responsável padrão do modelo:** configurável apenas em modelos de processo; criação sem responsável explícito herda o padrão. Alterar/limpar o padrão não reatribui flows existentes. A API valida usuário ativo no mesmo tenant; se o padrão se tornar inativo, criação falha com 409 até a configuração ser corrigida.
- **Atraso (FLW-03/07):** `late` = flow aberto com previsão de fechamento no passado (UTC). Não há prazo por etapa nem alerta por etapa.
- **Movimentação para trás em processo:** qualquer etapa aberta do mesmo modelo é aceita; o "voltar uma etapa" da FLW-06 não é restringido.
- **Reabertura de flow encerrado:** não implementada.
- **Fuso horário:** UTC. Organização sem fuso configurado nesta fatia.
- **Paginação por cursor:** não implementada; somente `limit`.
- **Permissão de concessão de `flow.*` a perfis:** herda o controle de PRM-R6 e do aditivo de segurança, sem teste específico nesta fatia.
- **Interface:** parcial e integrada, sem equivaler ao módulo completo. A rodada recente de browser é limitada a 7 cenários de UI com fixture; não prova endpoints protegidos reais nem todos os requisitos. Módulo permanece parcial; este contrato não declara produção pronta.

## 16. Automações entre flows (FLW-18) · oportunidade ganha → processo

**Escopo desta fatia:** somente origem oportunidade ganha (`won`) e destino processo. Não existem nesta fatia: motivo de encerramento (CONV-32), requisição (CONV-33), Copilot ou agente de IA (CONV-34), outras automações, comunicações, anexos, descontos, cancelamentos automáticos e ações clínicas. Nada disso é simulado como funcional.
**Permissão:** todas as rotas exigem `flow.config.manage`. Nenhuma permissão nova. A execução acontece no fechamento para Ganho, que já exige `flow.close`.
**Migração:** `0045_flow_automations.sql`, depois de `0044`; endurecimento de grants do runtime em `0048_flow_automation_runtime_grants.sql`, depois de `0047`. Sem alteração de migrações anteriores.
**Dados:** sintéticos apenas. Nenhuma chamada a IA, mensagem, agenda, cobrança, serviço externo ou rede.

### 16.1 Regra

- Uma regra liga um modelo **oportunidade** a um modelo **processo**. Uma combinação origem/destino é única por organização.
- Regra nasce **inativa**. Ativar exige origem e destino ativos (gatilho no banco).
- Com regra **ativa**, origem e destino não podem ser trocados (gatilho). Com regra inativa, a troca de destino é permitida e incrementa `configRevision`.
- Não há exclusão: a regra é inativada. O histórico de execuções permanece.

### 16.2 Rotas

| Método e rota | Corpo | Resposta e regras |
|---|---|---|
| `GET /api/flow-automations` | — | `items[]` com id, `active`, `configRevision`, origem e destino (id, nome, tipo, ativo). |
| `POST /api/flow-automations` | `sourceDefinitionId`, `targetDefinitionId` | 201, **inativa**. Modelo inexistente, de outra organização ou de tipo incompatível: 400 `validation_error` com a mesma mensagem. Par repetido: 409 `duplicate`. |
| `PATCH /api/flow-automations/:id` | `targetDefinitionId` | Somente com regra inativa (409 `rule_active`). Destino precisa ser processo do tenant (400 caso contrário). |
| `GET /api/flow-automations/:id/preview` | — | **Somente leitura** (nenhuma escrita, nenhuma auditoria). Ver §16.3. |
| `POST /api/flow-automations/:id/activate` | `reviewToken` (64 hex) | Ver §16.3. Já ativa: 200 sem alteração. |
| `POST /api/flow-automations/:id/deactivate` | — | 200, idempotente. |
| `GET /api/flow-automations/:id/executions` | `limit` 1–100 (padrão 50) | `items[]` com `status` (`created` ou `skipped`), `reasonCode`, `sourceFlowId`, `createdFlowId`, `createdAt`. Sem título, contato ou valor. |

Ordem de avaliação e 404 uniforme seguem §1. Identificador de regra malformado, inexistente ou de outra organização responde 404 com a mesma mensagem.

### 16.3 Prévia e ativação

- A prévia devolve: destino (nome, ativo, primeira etapa aberta ativa), `ready`, `counts` (`wonOpportunities`, `wouldCreate`, `skippedNoContact`, `alreadyProcessed`), `effect` com `appliesTo: 'future_wins'` e `retroactive: false`, e `reviewToken`.
- **Não devolve pessoas.** As contagens partem das oportunidades ganhas do modelo de origem: com contato e sem execução desta regra (`wouldCreate`), sem contato (`skippedNoContact`) e já processadas por esta regra (`alreadyProcessed`).
- `reviewToken` é SHA-256 de: id da regra, `configRevision`, ids de origem e destino, estado ativo de ambos e id da primeira etapa aberta. Não contém dados pessoais. As contagens não entram no token, porque mudam com o uso normal.
- Ativar recalcula o token. Diferente: 409 `review_stale` (regra ou destino mudou desde a prévia). Origem ou destino inativo: 409 `definition_inactive`. Destino sem etapa aberta ativa: 409 `definition_not_ready`.
- Ativar **não** cria processos para oportunidades já ganhas.

### 16.4 Execução no fechamento para Ganho

Ao mover oportunidade para Ganho, na **mesma transação** do fechamento, para cada regra ativa do modelo de origem (ordem de criação):

1. Se já existe resultado para o par regra/oportunidade, nada acontece (idempotência).
2. Sem contato na origem: resultado `skipped`, código `no_contact`.
3. Destino inativo: `skipped`, código `target_inactive`.
4. Destino sem etapa aberta ativa: `skipped`, código `no_open_stage`.
5. Caso contrário, cria **um** processo com `contact_id`, `company_id` e responsável da origem; primeira etapa aberta ativa; estado aberto; sem valor; checklist da etapa; título `<nome do modelo> · <id da origem>`. Resultado `created`.

- Os casos 2 a 4 **não bloqueiam** o fechamento e não criam processo parcial.
- Falha técnica em qualquer ponto desfaz o fechamento inteiro (transação única). Nenhum processo parcial fica no banco.
- Corrida: dois ganhos simultâneos do mesmo flow resultam em um sucesso e um 409 `flow_closed`; um único processo.
- O `move` responde `automations: [{ ruleId, status, reasonCode }]`, sem identificador de processo criado.
- `createdBy` do processo é o usuário que fechou a oportunidade.

### 16.5 Integridade, auditoria e privacidade

- **Banco (0045):** RLS por `app.org_id`; FKs compostas com `organization_id`; execuções append-only (sem UPDATE, DELETE ou TRUNCATE para o runtime); regra sem DELETE; gatilho de execução confere origem ganha no modelo da regra e, para `created`, processo do destino, aberto, na primeira etapa aberta ativa, com mesmos contato, empresa e responsável, e sem valor.
- **Grants do runtime (0048):** 0045 concedia UPDATE e INSERT de tabela inteira em regras e INSERT de tabela inteira em execuções. A 0048 revoga essas concessões e concede por coluna, somente o que a API escreve: `flow_automation_rules` aceita INSERT em `organization_id`, `source_definition_id`, `target_definition_id`, `created_by_user_id` e UPDATE em `target_definition_id` e `active`; `flow_automation_executions` aceita INSERT em `organization_id`, `rule_id`, `source_flow_id`, `source_kind`, `status`, `reason_code`, `created_flow_id`, `actor_user_id`. Leitura de tabela permanece; sem UPDATE, DELETE ou TRUNCATE em execuções e sem DELETE ou TRUNCATE em regras. Configuração, revisão, datas e identidade de regra não são graváveis pelo runtime. Verificado em `backend/test/flow-automation-grants.test.ts` (privilégios permitidos e negados no papel `doctorsale_app`).
- **Timeline:** evento `automation_run` no flow de origem e evento `created` (origem `automation`) no processo. Ambos guardam só `automation_rule_id`, resultado e código.
- **Auditoria:** `flow_automation_created`, `flow_automation_updated`, `flow_automation_activated`, `flow_automation_deactivated` e `flow_automation_executed`, com detalhes `status` e `reason` (código). Nenhum nome, título, valor ou observação.
- **Logs e UI:** prévia, resultado e mensagens usam códigos e contagens. Nenhum nome de contato aparece nas respostas de automação, nas execuções ou nos logs (testado).

### 16.6 Verificação e limites

- Verificação: `backend/test/flows.test.ts` (matriz FLW-18: configuração, prévia read-only, revisão, sucesso, concorrência, sem contato, destino inativo, sem etapa, rollback, tenant cruzado, permissão, integridade no banco, desativação e auditoria) e `tests/e2e/flows-opportunity-won-automation.test.mjs` (API e Chrome real).
- **Sem retroatividade:** ativar a regra não executa para oportunidades já ganhas.
- **Responsável:** o processo herda o responsável da origem. Responsável padrão do modelo aplica-se à criação manual de novos processos (FLW-19); esta automação mantém a herança do responsável da origem.
- **`no_open_stage`:** a API não deixa um modelo ativo sem etapa aberta ativa; o código existe como defesa para configuração alterada fora da API.
- **Execuções:** sem paginação por cursor (somente `limit`).
- **Origens ausentes:** CONV-32, CONV-33, CONV-34 e demais automações.

## 17. Iniciar conversa a partir do flow (FLW-12)

**Fontes:** FLW-12, CONV-03 e CONV-05 permanecem Validados no REC. “Iniciar conversa e ligação ativa” permanece ➕ (sugestão) na proposta de configurações e permissões §3.5. A decisão da matriz de acesso para FLW-12 está pendente. `conv.accept` autoriza aceitar conversa da fila. A combinação dessa chave com `flow.view`, `conv.view` e `contact.read` também mantém o início bloqueado.

### 17.1 Rotas e bloqueio

| Método | Rota | Sessão válida |
|---|---|---|
| GET | `/api/flows/:id/conversation-start` | `403 conversation_start_blocked` para todos os perfis. |
| POST | `/api/flows/:id/conversation-start` | `403 conversation_start_blocked` para todos os perfis, inclusive em retry. |

O erro é `{"error":{"code":"conversation_start_blocked","message":"Iniciar conversa aguarda uma definição aprovada de permissão."}}`. Com os controles HTTP comuns satisfeitos (incluindo origem e parsing JSON no POST), o handler exige sessão (401 se ausente ou inválida) e responde 403 antes de validar identificador ou campos de negócio e antes de consultar Flow, contato, canal, fila ou conversa. A resposta é a mesma para identificadores existentes, inexistentes, malformados ou de outro tenant. As rotas não criam nem recuperam protocolos, não retornam opções e não fazem gravações de negócio. Nenhuma chave, perfil ou concessão é acrescentada.

### 17.2 Interface

O detalhe do Flow mostra na seção “Conversa” o status “Iniciar conversa aguarda aprovação da permissão. A criação de protocolos por esta ação está indisponível.” O status é igual para todos os perfis com acesso ao card, inclusive Master. O card fica sem botão de início, não monta o diálogo e não chama GET nem POST de FLW-12. A leitura de conversas existentes em Atendimento e a volta para o Flow de origem continuam disponíveis conforme a visibilidade.

A rodada 2 registrou a recuperação de resultado incerto no diálogo quando ainda era acessível pelo card de teste. A transação exercitada diretamente no PostgreSQL repete o mesmo protocolo para a mesma organização, Flow, ator e chave após o commit. Reutilização por outro ator ou outro Flow gera conflito na transação interna. As duas rotas públicas mantêm o bloqueio até a decisão aprovada da matriz.

### 17.3 Canal local e limites

A lógica interna de protocolo local, sem ligação às rotas, usa um canal apenas se o ambiente for de desenvolvimento, `SIMULATED_CHANNEL=1`, `provider=local_simulated` e `connection_state=simulated`. A disponibilidade se chama `local_simulated`; o estado isolado de uma linha não significa conexão real. Com a flag desligada ou em produção, esse canal fica indisponível para um novo início. O carregador de configuração também rejeita `SIMULATED_CHANNEL=1` em produção. A lógica de protocolo local não grava mensagens nem marca envio, entrega ou leitura.

Provedor, template aprovado, janela de 24 horas e consentimento seguem pendentes para esta ação. A migração 0052 permanece preservada. `GET /api/conversations/:id` mantém a leitura da origem dos protocolos existentes, usando a visibilidade do Flow para expor seu ID e título.

**Verificação:** `backend/test/flow-conversation-start.test.ts` e `tests/e2e/flw12-start-conversation-ui.test.mjs`. Evidência do bloqueio HTTP e da recuperação interna em `artifacts/qa/flw12-start-conversation-20261210/round-2/` e do card em `artifacts/qa/flw12-start-conversation-20261210/round-3/`.
