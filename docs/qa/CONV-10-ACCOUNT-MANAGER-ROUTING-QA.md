# CONV-10 · roteamento local ao gerente de contas (entrada simulada)

**Status:** fatia local implementada e validada em ambiente descartável. Não é aceite de módulo nem de produção global.
**Data:** 2026-12-10. **Task:** `task_e769610e70c3`. **Artefatos:** `artifacts/qa/conv10-manager-routing-20261210/`.

## Regra implementada

Na entrada simulada (`POST /api/channels/simulated/inbound`, distribuição em `backend/src/distribution.ts`):

- Se o contato tem gerente de contas e esse gerente cumpre **todos** os critérios abaixo, a conversa vai ao gerente: usuário ativo do mesmo tenant; presença `available`; perfil ativo com visão de conversas e `conv.view` + `conv.message`; acesso ao canal e à fila (mesma regra de visibilidade da conversa); grupo de distribuição habilitado; dentro da capacidade.
- Caso contrário, executa exatamente a distribuição atual (CONV-08), na mesma consulta e ordenação. O controle sem gerente produz o mesmo resultado (testado).
- Gerente com linha bloqueada por outra transação não é aguardado: cai na distribuição atual (`SKIP LOCKED`).
- Auditoria `conversation_auto_assigned` registra `distribution: account_manager` ou `least_open`.
- `app.ts` não foi alterado: o ponto de chamada existente já passa `conversationId`, da qual a função lê o contato.

Decisões tomadas nesta fatia (para revisão):
- A checagem de canal e fila de distribuição (`channels.distribution_enabled`, `queues.distribution_enabled`, `queues.active`) continua valendo antes do gerente. Sem distribuição habilitada, a conversa permanece na fila, como hoje.
- Nenhuma permissão nova foi criada. `contact.read` não foi acrescentado como critério de roteamento, porque a regra desta fatia é a elegibilidade já usada por CONV-08.

## Fora desta fatia (permanecem abertos)

- **Contingência de gerente offline/pausado/ocupado** (supervisor/fila, mensagem automática, Minhas Conversas): depende de **BL-03**. Nesses casos aplica-se apenas a distribuição atual, sem contingência própria.
- **Produção global** permanece aberta; nenhum deploy, PR, commit ou push.
- Permissão `contact.manager.edit` (CONV-10) não foi implementada; a alteração de gerente segue bloqueada.
- Ligação/PABX e alerta de chamada abandonada não foram tocados.

## Testes

Ambiente: PostgreSQL 16 descartável (`doctorsale-test-conv10-pg`, tmpfs, rótulo `task`), API Node 22 descartável em `127.0.0.1:18290` com canal simulado, rede privada própria. Não houve uso do banco principal, do Compose principal nem de dados reais. O script `artifacts/qa/conv10-manager-routing-20261210/reproduzir.sh` recria tudo.

| Verificação | Resultado | Exit code | Log |
|---|---|---|---|
| Migrações 0001–0052 (runner oficial, sem seed) | aplicadas | 0 | `logs/01-migrate.log` |
| Typecheck backend | ok | 0 | `logs/03-typecheck-backend.log` |
| Build backend (compilado em diretório temporário; `backend/dist` não foi alterado) | ok | 0 | `logs/04-build-backend-tmp.log` |
| Focal CONV-10 (backend, 14 cenários) | 14/14 | 0 | `logs/05-focal-conv10.log` |
| Suíte completa do backend (`npm test`, sem seed) | 706/706, 0 skips | 0 | `logs/06-backend-full.log` |
| E2E CONV-10 contra API e canal simulado (7 casos) | 7/7 | 0 | `logs/07-e2e-conv10.log` |
| Seed sintético (somente para a regressão adjacente) | aplicado | 0 | `logs/10-seed-regressao.log` |
| Regressão CONV-11 transferência (E2E) | 12/12 | 0 | `logs/08-e2e-regressao-conv11.log` |
| Regressão demais (contato-gerente, canais, journey, encerramento na fila) | 23/23 | 0 | `logs/09-e2e-regressao-demais.log` |
| `git diff --check` | ok | 0 | `evidence/git-diff-check.txt` |

### Cenários cobertos

Focal (backend, transações revertidas; cada caso compara com o controle sem gerente):
- gerente elegível e disponível recebe a conversa, mesmo com mais carga que o outro agente (`account_manager`);
- controle sem gerente escolhe o agente de menor carga (`least_open`);
- não elegíveis, cada um idêntico ao controle: offline; sem presença; em pausa; sem acesso ao canal/fila (agente de outro canal); sem grupo habilitado; sem `conv.message`; capacidade esgotada; usuário inativo; linha bloqueada por outra transação; canal sem distribuição;
- o banco recusa gerente de outro tenant (FK composta, `23503`);
- usuário de outro tenant nunca recebe a conversa.

E2E (API real, login por papel de runtime `doctorsale_app`, RLS ativo):
- gerente elegível recebe; sem gerente segue o oráculo CONV-08 calculado no banco antes da entrada;
- offline, pausado, agente sem acesso e agente sem grupo: atribuição igual ao oráculo, nunca ao gerente;
- criação de contato com gerente de outro tenant recusada (4xx) e sem contato criado.

Independência: o focal e o E2E criam duas organizações sintéticas com sufixo aleatório, usuários com senha gerada na execução e dados próprios; não leem o seed. Ao final, removem todas as linhas dessas organizações.

Sensibilidade: antes da reescrita independente do seed, dois mutantes foram rodados no focal. Sem a regra do gerente, falhou 1 caso (o positivo). Sem a checagem de presença, falharam 2 casos (offline e sem presença). Os mesmos cenários estão na versão atual.

### Limite de QA

- A regressão CONV-11 falhou quando executada depois de `canais-atendimento` no mesmo banco: a lista de filas de destino trouxe filas de outro teste ("Fila QA Alfa/Beta"). Não é relacionada ao roteamento; por isso o script executa CONV-11 num banco com seed recém-criado, e passa 12/12.
- Fixtures e cleanup dos dois testes são distintos (seção abaixo). Nenhum deles prova isolamento por RLS no cleanup: as tabelas pertencem ao dono de migração e o schema não usa `FORCE ROW LEVEL SECURITY`.

### Fixtures e cleanup: teste backend × E2E

| Aspecto | Teste backend (`backend/test/conv10-account-manager-routing.test.ts`) | E2E (`tests/e2e/conv10-account-manager-routing.test.mjs`) |
|---|---|---|
| Papel das fixtures | `doctorsale_migrator` (`DATABASE_URL`), dono das tabelas | superusuário `postgres` do contêiner descartável, via `docker exec psql` |
| Papel de runtime | não usado pelo focal | a API sobe com `doctorsale_app`; é o caminho das requisições, com RLS ativo |
| Isolamento do cleanup | slug com sufixo aleatório (`TAG`) e filtro `organization_id` em cada `DELETE` | slug com sufixo aleatório (`TAG`) e `DELETE ... WHERE organization_id IN (organizações do teste)` |
| `session_replication_role` | não usado | **não usado** (removido nesta rodada) |
| Triggers e constraints na limpeza | ativos; tabelas com trigger de imutabilidade não recebem linhas deste teste | ativos; se um `DELETE` for bloqueado por trigger, a limpeza falha com erro explícito |
| Ordem de FK | passadas repetidas só para `23503` | passadas repetidas só para `23503`, dentro de uma única transação |
| Evidência | `artifacts/qa/conv10-test-cleanup-followup-20261210/REPORT.md` | `artifacts/qa/conv10-test-cleanup-followup-20261210/evidence/e2e-cleanup/` |

**Limpeza do E2E, como ficou.** `purge()` executa um bloco `DO` em uma transação. Para cada tabela com coluna `organization_id` (exceto `organizations`), apaga as linhas das duas organizações sintéticas. Violação de FK (`23503`) adia a tabela para uma nova passada; qualquer outro erro, inclusive bloqueio de trigger, interrompe a transação. Ao final, remove as organizações e verifica que nenhuma com os slugs do teste restou.

**Por que não há `session_replication_role`.** Desativar triggers na limpeza faria o teste apagar dados sem passar pelas regras de integridade do schema, e isso não é verificado pelo próprio teste. O purge agora roda com triggers e FKs ativos. A remoção de tudo o que o E2E cria fica dentro do escopo do purge (tabelas com `organization_id`); linhas sem essa coluna dependem de FK para as organizações, e uma falha aparece como erro.

**Descarte do banco como garantia.** O Postgres do E2E roda em tmpfs, com rótulo `com.doctorsale.test=true`, nome `doctorsale-test-*` e sem volume persistente; o runner o remove ao final, junto com a API. Por isso o resultado do teste não deixa dados no ambiente principal, mesmo que o purge não remova algo que o teste não previu.

**Limites declarados.** Se um caminho do E2E escrever em tabela com trigger de imutabilidade, o purge falha de forma explícita. Esse comportamento foi inferido do código; não há teste negativo dedicado. O provisionamento (`before`) é uma única transação, então falha antes do `COMMIT` não deixa linhas; se os logins falharem depois do `COMMIT`, o `after` ainda executa a limpeza.

## Cleanup e evidência

- Follow-up do cleanup (2026-12-10): o E2E foi reexecutado em PostgreSQL 16 descartável com limpeza tenant-scoped, sem `session_replication_role`. Resultado: `e2e_conv10` exit 0, TAP 7/7 (`not ok` = 0), `orgs_conv10=0` e `users_conv10=0` após a execução, triggers 36 antes e depois (sem diferença), e API e PostgreSQL removidos. Evidências em `artifacts/qa/conv10-test-cleanup-followup-20261210/evidence/e2e-cleanup/` (script `reproduzir-e2e-cleanup.sh`).

- `evidence/cleanup-after-containers.txt` e `cleanup-after-network.txt`: vazios; contêineres e rede com o rótulo da tarefa removidos.
- `evidence/after-conv10-synthetic-orgs.txt`: `organizations_after_conv10=0` (limpeza das organizações sintéticas confirmada).
- Segredos ficaram fora do repositório, em diretório temporário; nenhuma senha foi impressa. Logs sanitizados (`"hostname"` substituído).
- Não foi encontrado nenhum contêiner `doctorsale-mvp` em execução ao final da verificação; não operei sobre contêineres de outros trabalhos (há contêineres de outros trabalhos ativos, que foram deixados intactos).

## Manifesto SHA-256

- `MANIFEST-PRE.sha256`: 497 arquivos da árvore, antes de qualquer alteração desta tarefa.
- `MANIFEST-POST-RUN.sha256`: mesma lista, após a execução.
- Diferenças entre pré e pós: `backend/src/distribution.ts` (alterado por esta tarefa) e sete arquivos de outros módulos (`backend/src/dashboards.ts`, `frontend/src/Dashboards.tsx`, `frontend/src/Products.tsx`, `frontend/src/styles.css`, `tests/e2e/products-drawer-ui.test.mjs`, `tests/e2e/products-visual-review.test.mjs`, `tests/e2e/ui-harness.mjs`). Esses sete foram modificados entre 12:08 e 12:19 por outros trabalhos concorrentes no mesmo repositório; esta tarefa não os editou.
- Hashes de referência: `backend/src/app.ts` inalterado (`e71a87dc…b91eab`); mockup `docs/references/DoctorSale_v2.6.1.html` inalterado (`beaf9f87…51de`).
- `MANIFEST-FINAL.sha256`: lista final de arquivos desta tarefa (distribuição, testes, QA e artefatos).

## Arquivos desta tarefa

- `backend/src/distribution.ts` (alterado)
- `backend/test/conv10-account-manager-routing.test.ts` (novo)
- `tests/e2e/conv10-account-manager-routing.test.mjs` (novo)
- `docs/qa/CONV-10-ACCOUNT-MANAGER-ROUTING-QA.md` (novo)
- `artifacts/qa/conv10-manager-routing-20261210/` (novo: script, logs, evidências, manifestos)

## Aditivo C-09 · capacidade global e exceção individual · 2026-12-14

No mesmo engine de distribuição, acrescentei um cenário de integração PostgreSQL que estabelece teto global 1 e exceção individual 2, confirma duas atribuições ao usuário com exceção, mantém a seguinte conversa na fila quando todos atingem os respectivos tetos e retoma as atribuições depois de remover o teto global e o override. Resultado 1/1 em PostgreSQL 16/schema 0085, runner Node 22; typecheck backend passou. Evidência com SHA-256 em `artifacts/qa/20261214T103000Z-c09-capacity/`. Teste usa somente organizações e dados sintéticos e roda dentro de transação com rollback; o banco QA dedicado foi parado e a senha temporária foi restaurada. C-09 muda de PARCIAL para PRONTO local; isso não representa aceite de cliente nem readiness de provedor/produção.
