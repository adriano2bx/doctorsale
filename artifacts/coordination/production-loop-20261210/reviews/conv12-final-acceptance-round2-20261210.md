# CONV-12 · Revisão final de aceite, rodada 2 · 2026-12-10

**Tarefa Orca:** `task_9bc538af9187` · **Dispatch:** `ctx_5c60f2b5924f`
**Escopo:** revisão independente read-only do resultado `task_240ff0b799ad` e do snapshot atual de CONV-12.
**Restrições respeitadas:** nenhum teste executado, nenhum serviço, banco ou browser usado, nenhuma fonte alterada, nenhum dado real, commit, push ou deploy.
**Horário da revisão:** 2026-12-10 19:29 (-03).

---

## 1. Veredito

# REJECT

Motivos bloqueantes, com evidência nas seções 3 e 4:

1. **Snapshot divergente do manifesto da rodada 4.** `sha256sum -c` no cwd `/media/adriano/Projetos/Doctorsale` retornou exit 1: `backend/test/conv12-pending.test.ts` e `backend/test/conv-transfer-default-grants.test.ts` mudaram após a execução de 16:16–16:42. As duas mudanças têm mtime `18:49:08`, depois do `MANIFEST.txt` (16:42:57). A suíte de 766/766 não cobre o conteúdo atual desses dois arquivos.
2. **Correção B2 não garante 409 na corrida.** Com visão `scope`, o perdedor pode receber 404 em vez de 409 quando a retomada vencedora commita antes da leitura de autorização. O teste de concorrência não força ordem. Isso contraria o contrato §3.
3. **Fail-closed ambíguo sem asserção.** O teste de grants calcula `legacyComGrant` e não faz nenhum `assert` sobre ele. O comportamento de Agente e Supervisão antigos fica sem prova automatizada.

Não há evidência de vazamento de dados, de bypass de visibilidade nem de dado real. O problema é de rastreabilidade do snapshot, de determinismo de um teste de concorrência e de cobertura.

---

## 2. Procedência e dependência

- **`task_240ff0b799ad`:** não encontrei mensagem de conclusão no inbox (`orca orchestration inbox --full`, sem ocorrência do id). O coordenador não enviou mail a esta tarefa (`orca orchestration check`: "No messages."). Revisei o artefato mais recente de validação: `artifacts/qa/conv12-final-validation-round4/` (MANIFEST 16:42:57). A pasta `conv12-final-validation-round2-20261210/` contém só `HASH-VERIFICATION-ROUND2.md`, com testes marcados como pendentes. Ela está superada.
- **Rejeição anterior lida:** `reviews/conv12-final-acceptance-review-20261210.md` (REJECT por BLOCKER-HASH-01, 0055 divergente).
- **Contrato, REC e decisão lidos:** `docs/contracts/LOCAL-CONV-PENDING.md`, `docs/product/recursos-e-configuracoes.md:479-485` (REC CONV-12), `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (linhas de CONV-12 e de `conv.transfer` · perfis padrão, e o aditivo de 2026-12-10), `docs/qa/CONV-12-PENDENTES-QA.md`.

---

## 3. Verificação de hashes e manifesto

### 3.1 Hashes atuais (`sha256sum`, cwd do repositório)

| Arquivo | Hash atual | Referência | Resultado |
|---|---|---|---|
| `backend/migrations/0054_conv_pending.sql` | `bc5282383230…5b25` | QA §0 e round4 | OK |
| `backend/migrations/0055_conv_transfer_default_grants.sql` | `b91a4f8b4e96…8d62` | MANIFEST linha 1 | OK |
| `backend/migrations/0056_canonical_profile_identifier.sql` | `864c94041a84…b104` | MANIFEST linha 2 | OK |
| `backend/src/app.ts` | `c7a404fa8efd…9f16` | MANIFEST linha 3 | OK |
| `backend/src/conv-pending.ts` | `22dafa28dd14…037a` | round2 (B2) | Sem entrada no MANIFEST da round4 |
| `backend/test/conv-transfer-default-grants.test.ts` | `9008155b143b…1e81` | MANIFEST linha 5: `6bb02a135ac5…eab9` | **DIVERGENTE** |
| `backend/test/conv12-pending.test.ts` | `75a565d4e160…1c9f` (completo: `75a565d4e1603eb39bfafe01af00e6813affc4708a52b3fc686cc3eeb20fc9e1`) | MANIFEST linha 8: `506b2d53e0c8…cdf4` | **DIVERGENTE** |
| `docs/contracts/LOCAL-CONV-PENDING.md` | `a881dbaa586f…0952` | round2 | Sem entrada no MANIFEST da round4 |
| `docs/references/DoctorSale_v2.6.1.html` | `beaf9f87514b…51de` | QA §1 | OK (mockup preservado) |

Os dois testes divergentes são os únicos arquivos do manifesto com hash diferente. Nenhum dos dois hashes atuais aparece nas evidências de execução.

### 3.2 Manifesto da round4 executado

Comando: `sha256sum -c artifacts/qa/conv12-final-validation-round4/MANIFEST.txt` (cwd `/media/adriano/Projetos/Doctorsale`), **exit 1**.

- 11 de 13 entradas OK.
- **FALHOU:** `backend/test/conv-transfer-default-grants.test.ts`.
- **FALHOU:** `backend/test/conv12-pending.test.ts`.
- Aviso do próprio `sha256sum`: "checksums 2 calculados NÃO correspondem".

O `FINAL_REPORT.md` afirma "`sha256sum -c` exit 0, 13 entradas". Essa afirmação não se sustenta no estado atual.

### 3.3 Manifesto 0054-0056 da round3 (`hashes/migrations-0054-0056.txt`)

Conferido: 0054 e 0055 batem com o estado atual. 0056 bate. A rodada 3 usava 0055 `b91a4f8b…` e não cobre os testes.

### 3.4 Logs e saídas

- `artifacts/qa/conv12-final-validation-round4/closeout/run-summary.txt`: `exit=0`, `tests 766 pass 766 fail 0 cancelled 0 skipped 0 todo 0`, `db-checks passed=68 total=68`, typecheck/build backend e build frontend `exit=0`.
- `closeout/full-suite-final.tap`: `# tests 766`, `# pass 766`, `# fail 0`, `# cancelled 0`, `# skipped 0`, `# todo 0`.
- O TAP não reflete o estado atual dos dois testes divergentes. Só prova a execução de 16:16–16:42.

**Conclusão:** o snapshot da rodada 4 não é o snapshot atual. Pela regra de aceite, isso é suficiente para REJECT.

---

## 4. Correções B1-B3 e concorrência

| Item | Código | Teste | Status |
|---|---|---|---|
| B1 · testes novos | `backend/test/conv12-pending.test.ts:439`, `:455`, `:475`, `:484` | TAP round4 `ok 12` a `ok 15` | GATED por divergência de snapshot (seção 3) |
| B2 · concorrência → 409 | `backend/src/conv-pending.ts:185-188` (authCheck antes do lock), `:191-192` (FOR UPDATE), `:195` (409) | `conv12-pending.test.ts:439-453` | **BLOCKER** (ver 4.1) |
| B3 · entrada em pendente | `backend/src/app.ts:778-783` (aceita `fila`, `em_atendimento`, `pendente`) | `conv12-pending.test.ts:455-473` | OK, com snapshot divergente no arquivo de teste |
| A1 · recusa de entrada privada | `backend/src/app.ts:765-775` responde 409 e não grava a mensagem | `conv12-pending.test.ts:475` | GATED (ver 5) |

### 4.1 BLOCKER: B2 não garante 409 sob corrida

- `backend/src/conv-pending.ts:185-188` faz a leitura de autorização com `vis.sql`.
- Para visão `scope`, `backend/src/app.ts:185-186` e a linha de `scope` (`app.ts`, função `levelSql`) só incluem a pendência pública se `c.status = 'pendente'`.
- Se a retomada vencedora commita antes da leitura de autorização do perdedor, o `authCheck` não retorna linha e o perdedor recebe **404**, não 409.
- O contrato `docs/contracts/LOCAL-CONV-PENDING.md` §3 (linha 40) define 409 `conversation_not_available` para "retomada de conversa que já não está em pendentes (inclui perdedor de corrida)".
- O teste `conv12-pending.test.ts:439-453` usa `Promise.all` sem barreira. Ele aceita a ordem em que o perdedor chega antes do commit. Passou uma vez na round4 (`ok 12`), mas não prova o comportamento para a outra ordem.
- Impacto: não há vazamento de dados, porque 404 não revela conteúdo. Há desvio de contrato e teste não determinístico. Como o briefing exige "concorrência 409 sem vazamento", o item não fecha.
- Para fechar: forçar a ordem da corrida no teste (barreira ou lock explícito) para as duas ordens, ou ajustar a leitura para que o perdedor sempre caia em 409.

---

## 5. Grants fail-closed

| Cenário | Evidência | Status |
|---|---|---|
| Master por `is_master` | `0055` linhas de `is_master = true`; `0056` backfill `canonical_profile_kind = 'master'` | OK |
| Criação futura (novas organizações) | `0056` seção 5 (`access_create_default_profiles` marca `master`, `agent`, `supervision`) | OK por leitura; teste `conv-transfer-canonical-identifier.test.ts` existe e não é objeto desta rodada |
| Customizado com nome canônico não recebe grant | `conv-transfer-default-grants.test.ts` (perfil sem grant por nome) | OK |
| Grant explícito (opt-in) | `conv-transfer-default-grants.test.ts:275` | OK |
| Agente (consulta) nunca recebe | `conv-transfer-default-grants.test.ts:231-258`, asserção final `consultaComGrant` | OK |
| **Agente e Supervisão antigos (ambíguos)** | `conv-transfer-default-grants.test.ts:247-250`: `legacyComGrant` é calculado e **não há `assert`** | **GAP** |
| **Agente e Supervisão de organizações existentes** | `0056` seção 3: ficam `canonical_profile_kind = NULL`, sem grant; `DECISIONS-DELEGATED-2026-12-08.md` (linha de `conv.transfer` · perfis padrão) manda "atualização aditiva e auditável para organizações existentes" | **GAP**: fail-closed correto em segurança, mas não cumpre a decisão. Precisa de decisão do coordenador e de ação manual de administração |

Observação: `canonical_profile_kind` não aparece em `backend/src` (grep vazio). A coluna não é escrita por API, então não há escalada por cliente. Essa ausência é positiva.

Risco de autorização: não identifiquei concessão indevida. O risco identificado é de negação operacional para Agente e Supervisão antigos, não de ampliação.

---

## 6. Itens A1-A9 e requisitos REC CONV-12

Requisitos da REC (`docs/product/recursos-e-configuracoes.md:479-485`):

| Requisito REC | Evidência atual | Status |
|---|---|---|
| Botão "Enviar para pendentes" | `frontend/src/ConvPendentes.tsx:144` | OK |
| Modal "A pendência é de quem?" com Do agente / Pública e observação | `ConvPendentes.tsx:148-168` | OK |
| Campo "Lembrar em" (data/hora) | Ausente. Fora de escopo do contrato §7 e de `ConvPendentes.tsx:4-5` | **GATED** (decisão de produto/integração de notificações, `MVP-LOCAL-PLAN.md` P-13) |
| Alerta no sino | Ausente, sem ocorrência em `frontend/src` nem `backend/src` | **GATED** (mesma decisão; depende de Central de Notificações) |
| Aba Pendentes com Todas / Do agente / Públicas e Todos / Meus | `ConvPendentes.tsx:39-40`, `conv-pending.ts:86-110` | OK |
| Retomada pelo ✓ verde | `ConvPendentes.tsx:216` ("✓ Retomar conversa") | OK |
| Janela 24 h fechada: retomada exige template | Retomada bloqueada com 409 `window_closed`, sem mensagem e sem template (`conv-pending.ts:198-201`), conforme decisão local | **GATED** para o template (não há canal real nem template aprovado). O bloqueio local está OK |

Itens A1-A9 (`reviews/conv12-independent-review-20261210.md`, seção 4):

| Item | Situação atual | Status |
|---|---|---|
| A1 · entrada privada de outro agente recusada (perda de mensagem em canal real) | `app.ts:765-775` responde 409 e não grava. Teste `ok 14` documenta o risco. Só afeta canal simulado | **GATED** (vale para canal real futuro; precisa virar limitação registrada no contrato) |
| A2 · pendência pública com janela fechada sem saída | Limitação documentada (contrato §7, QA §5). Sem decisão de produto | **GATED** |
| A3 · pendência "Do agente" de usuário desativado | Sem rota e sem teste. Limitação não registrada no contrato §7 | **GAP** |
| A4 · copy do modal | `ConvPendentes.tsx:157` agora diz "Agentes com permissão de transferência da fila {queueName} podem retomar." A copy melhorou, mas não menciona canal nem visão "Só minhas" | **GAP** menor |
| A5 · observação pública visível a toda a fila | Documentado como decisão de produto (QA §5) | **GATED** |
| A6 · cobertura de testes | Adicionados: `scope=meus` (`conv12-pending.test.ts:300`), B2, B3, A1. Continuam sem teste: logout com pendente, transferência de pendente (409), visão `group`, retomada pela visão `mine` | **GAP** |
| A7 · fixture E2E altera perfis de usuários-seed | `tests/e2e/conv12-pendentes.fixtures.sql:1-4` ainda só tem comentário como guarda. Nenhuma checagem de nome de banco | **GAP** |
| A8 · capacidade de distribuição ignora pendências | `backend/src/distribution.ts:70-75` continua contando só `fila` e `em_atendimento`. Não há decisão registrada | **GATED** (decisão pendente; registrar) |
| A9 · constantes de teste | Literais sintéticos (`qa-only`, chave de 32 bytes) | OK |

---

## 7. E2E de navegador, suíte e checks

- **E2E de navegador (11/11):** a evidência é `artifacts/qa/conv12-pendentes-20261210/logs/e2e-browser-run.txt` (`{"total":11,"failed":0}`). Ela é anterior à round4 e não cobre a alteração de `conv12-pending.test.ts` nem de `conv-transfer-default-grants.test.ts`. A rodada 4 não reexecutou E2E. **GAP** de evidência. Não reexecutei (proibido nesta tarefa).
- **Suíte backend:** a round4 (`closeout/full-suite-final.tap`) reporta 766/766, `exit=0`, sem skip. Está **superada** pelo snapshot de 18:49 e não cobre os dois arquivos divergentes. Observação: `backend-full-suite.txt` em `conv12-pendentes-20261210/logs/` tem 730/730 com `SUITE_EXIT=0`, anterior às correções; não usar como prova atual.
- **db-checks:** 68/68 na round4 (`closeout/db-checks.json`, `run-summary.txt`). Exit 0.
- **Build e typecheck:** backend `tsc --noEmit` e build exit 0; frontend build exit 0 (`closeout/build-frontend.log`). `build-backend.log` está vazio (0 bytes); a informação de exit vem do `run-summary.txt`.
- **Sinais de divergência:** `MANIFEST.txt` falha (seção 3.2); `FINAL_REPORT.md` afirma `sha256sum -c exit 0`, o que contradiz o estado atual.
- **Diagnósticos removidos:** `test-http-login-minimal.test.ts`, `test-auth-flow.js`, `test-auth-flow-fixed.js` e `test-sql-functions-deep.js` não existem mais. OK.
- **Skips:** round4 com 0 skip. Nota: a evidência antiga (730) registrava 0 skip; a execução de login-throttle foi habilitada na round4 com `LOGIN_THROTTLE_TEST_*` apontando para o mesmo banco efêmero.

---

## 8. Dados reais, segredos, privacidade e fluxo local × integração real

| Verificação | Resultado |
|---|---|
| CPF (padrão `000.000.000-00`) em artefatos da round4 e nos testes CONV-12 | Nenhum |
| URL de conexão com credencial (`postgres://usuario:senha@`) em artefatos e `backend/test` | Nenhum |
| E-mail de provedor comum em testes e artefatos da round4 | Nenhum |
| Dados sintéticos | `clinica-demo`, `Contato Sintético E2E …`, domínios `.example.test` |
| Observação de pendência em `audit_events`, `conversation_events` e logs | Verificado na evidência antiga (QA §2): 0 ocorrências. Teste `conv12-pending.test.ts:413` (privacidade) passou na round4 |
| Observação apagada na retomada | `conv-pending.ts` (UPDATE `note = NULL`, linhas 216-220 aproximadamente) |
| Fluxo local × integração real | Local apenas. Canal `simulado`. Nenhuma janela real de provedor. Nenhum template enviado. Consistente com a decisão |
| Dados reais no briefing e nas evidências | Nenhum identificado |

**Ressalva:** a observação de pendência pública fica em texto claro enquanto a pendência existir, visível a toda a fila (A5). É decisão de produto e retenção, não de QA. Registrada como GATED.

---

## 9. Matriz final

- **OK:** 0054, 0056, `app.ts`, HTML de referência, grants de Master por `is_master`, Agente (consulta) sem grant, grant opt-in, privacidade sem observação em logs, aba Pendentes, modal, retomada ✓, A9.
- **GAP:** Agente e Supervisão antigos sem asserção de teste; Agente e Supervisão de organizações existentes sem grant (contra a decisão); A3 sem teste e sem registro; A4 copy parcial; A6 cobertura; A7 guarda de fixture; evidência E2E não reexecutada após as mudanças.
- **BLOCKER:** snapshot divergente (0055 OK; dois arquivos de teste divergentes, manifesto exit 1); B2 não determinístico e não garante 409.
- **GATED:** "Lembrar em", alerta no sino, template e envio externo na janela de 24 h, A1 em canal real, A2, A5, A8.

---

## 10. Decisão

# REJECT

**Para reverter a decisão, é preciso:**

1. Reconciliar o snapshot. Decidir se a versão atual de `conv12-pending.test.ts` e `conv-transfer-default-grants.test.ts` é a aprovada. Se for, gerar novo `MANIFEST.txt` no cwd, com exit 0 de `sha256sum -c`.
2. Tornar o teste B2 determinístico para as duas ordens de corrida, ou ajustar `conv-pending.ts` para devolver 409 ao perdedor com visão `scope`. Atualizar o contrato se a decisão for outra.
3. Adicionar `assert` para o comportamento de Agente e Supervisão antigos (fail-closed) no teste de grants.
4. Decidir, e registrar, o destino de Agente e Supervisão de organizações existentes (conceder por ação manual, ou manter fail-closed e atualizar a decisão). Hoje a decisão e a migração divergem.
5. Reexecutar, com exit 0 e sem skip: focal CONV-12 (fresh e upgrade), focal `conv-transfer-default-grants` (fresh e upgrade), suíte backend completa, `db-checks` 68/68, e E2E de navegador (11/11) para o snapshot final. Esta revisão não executou nada disso.
6. Registrar A3, A6, A7 e A8 como gap ou decisão, e registrar A1 como limitação do canal simulado no contrato.

Com as correções 1 a 3 e a reexecução da 5, a classificação esperada é ACCEPT WITH GAPS: `Lembrar em`, sino e template ficam GATED, conforme REC §1 e decisão.

---

## 11. Comandos executados nesta revisão

| Comando | Resultado |
|---|---|
| `orca orchestration check --terminal term_3e9ef90a-9c23-464b-8e01-e004c20efc7e` | "No messages." |
| `orca orchestration inbox --full` (busca por `240ff0b799ad`) | Sem ocorrência |
| `sha256sum` dos arquivos de migração, código, testes, contrato e HTML | Valores da seção 3.1 |
| `sha256sum -c artifacts/qa/conv12-final-validation-round4/MANIFEST.txt` (cwd do repositório) | **exit 1**, 2 divergências |
| `sha256sum -c artifacts/qa/conv12-pendentes-20261210/MANIFEST.sha256` (cwd errado) | Falha de caminho, ignorada: manifesto antigo com caminhos relativos |
| `stat` de mtime dos arquivos | `conv-transfer-default-grants.test.ts` e `conv12-pending.test.ts` em 18:49:08 |
| Leitura de TAP, logs, `run-summary.txt`, `FINAL_REPORT.md`, `REPORT.md` e `HASH-VERIFICATION-ROUND2.md` | Conforme seções 3 a 7 |
| `grep`/`sed` de código, testes, contrato, REC, decisão e QA | Conforme seções 4 a 6 |
| Varredura por CPF, URL com credencial e e-mail em artefatos e testes | Nenhum achado |

**Não executado (proibido ou fora do escopo):** testes unitários, suíte backend, focal, E2E de navegador, `db-checks`, build, typecheck, banco, container, browser.

---

## 12. Reconciliação pendente (não feita aqui)

Esta revisão não altera `PROJECT_STATE.md`, `TRACKING.md`, catálogo do portfólio nem GitHub. Esses itens ficam para o coordenador, conforme o briefing. Jira dispensado por decisão da direção.
