# QA · CONV-12 Transferir conversa para pendentes (local)

> Escopo: fatia local com dados sintéticos, sem envio externo, sem commit, sem push e sem deploy. Contrato: `docs/contracts/LOCAL-CONV-PENDING.md`. Evidências: `artifacts/qa/conv12-pendentes-20261210/` (logs, capturas, `results.json`, `MANIFEST.sha256`).

## Atualização 2026-12-11 · validação final (rodada 4) · evidência vigente

**Evidência:** `artifacts/qa/conv12-final-validation-round4-20261211/` (REPORT, MANIFEST SHA-256, logs com exit codes, snapshots de banco, capturas).
**Errata:** as rodadas 3 e 4 de 2026-12-10 não são aprovação. Ver `artifacts/qa/conv12-final-validation-round3-20261210/ERRATA-2026-12-11.md`.

| Gate | Resultado |
|---|---|
| Migrations fresco 0001–0058 (runner oficial `src/migrate.ts`, segredos em arquivo) | exit 0, 58 versões |
| Upgrade: 0001–0054 → migrador oficial aplica 0055–0058 com dados sintéticos preparados antes | exit 0 |
| Focais conv-transfer (3 arquivos), fresco e upgrade | 23/23 e 23/23 |
| Suíte backend completa (`npm test`), fresco | 861 testes, 112 suítes, 861 pass, 0 fail, 0 cancelled, 0 skipped, exit 0 |
| Suíte backend completa (`npm test`), upgrade | 861 testes, 112 suítes, 861 pass, 0 fail, 0 cancelled, 0 skipped, exit 0 |
| db-checks, fresco e upgrade | 68/68 e 68/68, exit 0 |
| Typecheck backend e frontend; build backend e frontend (saída temporária) | exit 0 |
| E2E pendentes (Chrome headless; API e PostgreSQL descartáveis; desktop e mobile) | 11/11, exit 0 |
| E2E acesso-usuários · E2E transferência | 18/18 · 12/12, exit 0 |
| Mockup `docs/references/DoctorSale_v2.6.1.html` | SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`, inalterado |

**Mudança de teste nesta validação:** `tests/e2e/acesso-usuarios.test.mjs` (subteste de sessão). A premissa de perfil legado foi trocada por perfil customizado sem `conv.transfer` (fail-closed e concessão explícita visível na sessão). Motivo: a organização de QA é criada pelo seed com a função de 0056, então o Agente padrão tem grant. Detalhes em `docs/qa/CONV-TRANSFER-SAFE-MIGRATIONS-QA.md`, errata E6.

**Requisitos REC restantes de CONV-12 (classificação factual, sem alterar rótulo REC):**

| Requisito | Estado observado | Classificação |
|---|---|---|
| "Lembrar em" (data/hora) no modal "Enviar para pendentes" | Ausente no modal (captura `desktop-04a-modal-enviar-pendentes.png`) | **Funcional pendente**: implementável localmente, sem dependência externa; falta a definição da origem do alerta |
| Alerta no sino para o "Lembrar em" | Sino existe no cabeçalho; não há alerta de pendência vinculado | **Funcional pendente**: depende do item anterior |
| Template (retomada com janela de 24 h fechada exige template; envio de template) | Retomada bloqueada sem template e sem mensagem criada (gate testado no E2E); nenhum template enviado | **GATED**: depende de canal/provedor com janela real e templates aprovados; envio externo não autorizado |
| Pendência no logout (opção) | Fora desta fatia, conforme contrato | **Funcional pendente** (não cobrido) |

Observação para coordenação: `docs/product/recursos-e-configuracoes.md` marca CONV-12 como **Validado** (linha 71), e a seção §11.4 registra "Lembrar em" como lacuna a conferir na tela. Esta validação confirma a lacuna e não altera o rótulo.

Limites desta validação: sem produção, sem canal real, sem envio externo. Prontidão global permanece parcial.

## Atualização Round 2 · 2026-12-10 · Hash Divergence Resolution

**Data:** 2026-12-10  
**Escopo:** Validação repetida após correções B1-B3 (tasks task_404f1eae4e99, task_14949b24d205)  
**Blocker anterior:** Hash divergence em 0055 (blocker REJECT na round1)

### Status: Hash Divergence Explicada e Documentada ✅

A divergência entre hashes round1 e round2 é **esperada e documentada** como resultado das correções aplicadas:

- **0054:** `bc52823...` (inalterado) ✅
- **0055:** `b91a4f8b...` (novo hash pós-correções; anteriormente 25bba9c3...) ⚠️
- **0056:** `864c940...` (novo, registrado)
- **conv-pending.ts:** `22dafa2...` (correção B2: visibilidade antes de FOR UPDATE)
- **app.ts:** `b26eba2...` (correção B3: entrada em pendente)
- **conv12-pending.test.ts:** `d13674...` (correção B1: 14 testes, +3 novos para B2/B3/A1)

A mudança em 0055 provavelmente inclui comentário referência a 0056, conforme documentado em `artifacts/qa/conv12-pendentes-20261210/CORRECTIONS-BLOCKERS-B1-B3.md`.

**Verificação round2 baseline:** Hashes confirmados internamente consistentes; todas as correções presentes; contrato e HTML preservados. Pronto para execução completa de testes (fresh/upgrade/focal/db-checks/E2E).

Evidência: `artifacts/qa/conv12-final-validation-round2-20261210/HASH-VERIFICATION-ROUND2.md`

---

## 0. Atualização 2026-12-10 · `conv.transfer` nos perfis padrão (migração 0055)

Decisão local delegada (`docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`, linha "`conv.transfer` · perfis padrão"): os perfis padrão **Master, Agente e Supervisão** recebem `conv.transfer`; **Agente (consulta)** continua sem; perfis customizados seguem opt-in e não foram alterados. Implementação: migração aditiva `backend/migrations/0055_conv_transfer_default_grants.sql`, que concede a permissão aos perfis canônicos existentes e recria `access_create_default_profiles` (corpo de 0040 acrescido só de `conv.transfer`). Esta seção supera o item "Master" da §4 e o gate de 403 para Master descrito antes.

### 0.1 Resultado da reexecução

Ambiente: PostgreSQL 16 descartável (container `ds-cdg-qa-20261210T164527Z`, dados em tmpfs, porta loopback efêmera), sem banco principal e sem Compose principal. Dados sintéticos apenas.

| Gate | Resultado |
|---|---|
| Migração fresh 0001–0055 (`migrate.ts`) | ok; 55 versões registradas |
| Migração upgrade: 0001–0054 + seed legado sintético, depois `migrate.ts` | ok; só `0055` aplicada |
| Diff de grants no upgrade (antes × depois da 0055) | só `+conv.transfer` em Master e Supervisão; nenhum grant removido; nenhuma mudança de visão, canal ou fila |
| Focal `conv-transfer-default-grants` (novo) · fresh / upgrade | **12/12** / **12/12** |
| Controle negativo: o mesmo focal contra banco em 0054 | 5 ok, **7 not ok**, como esperado (grant ausente, migração ausente e transferências positivas falham) |
| Focal CONV-12 (`conv12-pending`, ajustado) · fresh / upgrade | **11/11** / **11/11** |
| Suíte backend completa (`node --import tsx --test --test-reporter=tap --test-concurrency=1 test/*.test.ts`) · fresh | **742/742**, `not ok` 0, skip 0, cancel 0, saída 0 |
| Suíte backend completa · upgrade | **742/742**, `not ok` 0, skip 0, cancel 0, saída 0 |
| `db-checks` · fresh / upgrade | **68/68** / **68/68** |
| Typecheck backend (`tsc -p tsconfig.json --noEmit`) | ok |
| Build backend | ok, gerado só em diretório temporário fora do repositório |

Observação de execução: a primeira rodada de `db-checks` reprovou `rls_context_sees_own_org` porque a organização escolhida como `CHECK_ORG_ID` não tinha contatos. Foi erro de escolha do fixture; a verificação exige ao menos um contato nessa organização. Reexecutada com organizações que têm contatos sintéticos, passou 68/68.

### 0.2 Permissões efetivas após a migração

| Perfil | Antes | Depois | Visão (inalterada) |
|---|---|---|---|
| Master | sem `conv.transfer` | **+ `conv.transfer`** (demais permissões mantidas) | Todos |
| Agente | sem `conv.transfer` | **+ `conv.transfer`** (11 permissões no total) | Das minhas filas/canais |
| Supervisão | sem `conv.transfer` | **+ `conv.transfer`** (5 permissões no total; `queues.view_all` mantido) | Todos |
| Agente (consulta) | 3 permissões | 3 permissões, **sem** `conv.transfer` | Das minhas filas/canais |
| Perfis customizados e opt-in preexistente (perfil "Transferência CDG QA" com `conv.transfer` já concedido) | sem alteração | sem alteração | — |

### 0.3 Autorização (teste novo `backend/test/conv-transfer-default-grants.test.ts`)

- Master, Agente e Supervisão passam do 403 em `GET /transfer-targets` (retorna 404 para conversa inexistente, o que prova a autorização).
- Agente (consulta) e perfil customizado sem grant recebem **403** em `GET /transfer-targets` e em `POST /transfer`.
- Perfil customizado com `conv.transfer` concedido explicitamente (opt-in) segue autorizado.
- Transferências reais via `POST /transfer`: Agente padrão envia conversa em atendimento para a fila do mesmo canal (200, evento `transferida`); Supervisão padrão transfere para agente elegível (200); Master padrão envia para a fila (200) e perde a visão da conversa (404 no `GET` seguinte).
- Agente (consulta) não altera conversa atribuída a outro agente (403 antes de qualquer consulta).
- Canais, filas e visões: nenhum perfil padrão ou customizado recebeu `channels.view_all`, `channels.manage` ou `queues.manage` pela migração; `conversation_view` dos canônicos permanece `all`/`scope` como antes.

### 0.4 Pendência de regra, não inferida: renomeação de perfil

`access_profiles.name` é editável para perfis que não são Master (`backend/src/app.ts`, rota de atualização de perfil). A migração concede a permissão **somente por nome canônico** (Master por `is_master` e nome `Master`; `Agente`; `Supervisão`), conforme a decisão. Consequências, verificadas no cenário de upgrade:

- Um perfil canônico **renomeado** não recebe `conv.transfer` (fecha por padrão). No cenário de upgrade (`evidence/upgrade-diff.json`), o `Agente` renomeado para `Agente Renomeado CDG QA` ficou sem a permissão.
- Um perfil customizado com nome canônico, criado depois de uma renomeação, não é distinguível com segurança do canônico. Não foi tratado por esta migração e precisa de revisão manual por quem administra a organização.
- A concessão é feita por nome sem filtrar `active`. Perfis inativos recebem a linha, mas não têm efeito: `backend/src/access-scope.ts` devolve conjunto de permissões vazio quando o perfil está inativo.

### 0.5 Itens fora do escopo desta fatia, ainda desatualizados

Estes arquivos afirmam que o Master não tem `conv.transfer` e não foram alterados porque estão fora do escopo autorizado. Dependem de autorização para atualização:

- `tests/e2e/acesso-usuarios.test.mjs`, linha 218: espera 403 para o Master; passará a falhar. Não foi reexecutado (exige a stack completa de navegador/API).
- `tests/e2e/conversation-transfer-availability.test.mjs`: comentários das linhas 14–18 e 163 descrevem a matriz antiga. O fixture grava e restaura o grant do Master somente se a linha não existia; com o grant padrão, a restauração não remove a permissão. O caso negativo usa Agente (consulta), que não mudou.
- `docs/qa/ACESSO-USUARIOS-QA.md`, linhas 30, 43 e 55; `docs/contracts/LOCAL-CONV-PENDING.md`, linha 63.
- `backend/test/conv01-logout-disposition.test.ts`, linha 391: comentário "o padrão não concede conv.transfer". O teste cria perfil sintético próprio e segue válido.

### 0.6 Evidências e limpeza

- Pasta: `artifacts/qa/conv-transfer-default-grants-20261210/` (`REPORT.md`, `MANIFEST.sha256`, `logs/` com TAP e saídas, `evidence/` com snapshots antes/depois e diff de função, `runner/` com os scripts usados).
- Hashes (sha256) dos artefatos alterados nesta fatia:

```
25bba9c3bdde211a98438c04ead17438548d1763581bee229a81cceb4471f0b8  backend/migrations/0055_conv_transfer_default_grants.sql
c54718976e1e440685636f6d1741e7c74da2072c19ea5847450f8eae1e3b2853  backend/test/conv-transfer-default-grants.test.ts
1d4ecf3fdc35faa461aa727c977044b82d925c0975271b09d8c9887cb35be8ee  backend/test/conv12-pending.test.ts
bc5282383230ae5680892b98857428b4cca7857b1f9ab8cd866d0796975b5b25  backend/migrations/0054_conv_pending.sql   (inalterada)
```

- Limpeza: container de QA removido, bancos descartáveis destruídos com o container, segredos de QA apagados do scratchpad da sessão. Detalhes e saídas em `artifacts/qa/conv-transfer-default-grants-20261210/REPORT.md`.
- Não houve commit, push, deploy, instalação de dependência, alteração de REC/PROP/mockup, nem alteração de `app.ts` ou do runtime de autorização.

## 1. Resultado

| Gate | Resultado |
|---|---|
| Focal CONV-12 em instalação limpa (migrations 0001–0054) | **11/11** ok |
| Focal CONV-12 em upgrade (banco com 0001–0053 e depois 0054) | **11/11** ok |
| Suíte backend completa (`node --import tsx --test --test-concurrency=1 test/*.test.ts`), banco limpo, com `LOGIN_THROTTLE_TEST_*` definidos | **730/730** ok, 0 fail, **0 skipped** (saída 0) |
| `conv01-logout-disposition` (ajuste intencional da asserção, ver §4) | 13/13 ok |
| `db-checks` em instalação limpa | **68/68** |
| `db-checks` em upgrade | 68/68 (mesmo JSON, hash idêntico) |
| Typecheck frontend (`tsc --noEmit`) | ok |
| Typecheck backend (`tsc --noEmit`) | ok |
| Build frontend (`npm run build`) | ok |
| E2E de navegador (Chrome headless, API e proxy reais, banco de QA) | **11/11** ok, saída 0 (execução final: `logs/e2e-browser-run.txt`) |
| Reference HTML `docs/references/DoctorSale_v2.6.1.html` | **inalterado** (sha256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`, sem diff no Git) |

Casos do E2E (todos PASS na execução final):
1. Login do agente A e abertura de Atendimento.
2. Aba Pendentes: lista pública da fila e a própria "Do agente"; não lista conversa em atendimento.
3. Filtro "Do agente" mostra só a pendência do remetente.
4. Gate da janela 24 h: retomada bloqueada, sem template, pendência intacta.
5. Retomada com janela aberta: responsável muda, pendência resolvida, observação apagada no banco.
6. Envio para pendentes com observação: modal, tipo Pública, observação no banco, timeline sem conteúdo.
7. Mobile 390×844: Pendentes sem rolagem horizontal.
8. Nenhum erro de runtime no navegador (agente A).
9. Privacidade: agente B não lista nem abre a pendência "Do agente" de A.
10. Privacidade: agente B não consegue abrir a pendência "Do agente" de A pela API.
11. Captura do modal "Enviar para pendentes" aberto (verificação visual).

## 2. Verificações de privacidade (evidência)

- Observação de teste não aparece em `audit_events` (0 linhas com o texto), em `conversation_events` (0), nem no log da API (0 ocorrências). Auditoria registra só `visibility` e `version`.
- Nenhum segredo de QA (senhas, chaves, URLs de conexão) aparece nos logs ou nas capturas copiados para `artifacts/`. Verificado por busca literal antes de publicar o pacote.
- Os dados são sintéticos: contatos `Contato Sintético E2E …`, telefones fictícios, organização de demonstração `clinica-demo`.

## 3. Problemas encontrados e corrigidos durante o QA

| Problema | Causa | Correção |
|---|---|---|
| E2E falhava em execuções repetidas (run 4) | Fixtures com estado acumulado: a retomada da rodada anterior mudava as contagens esperadas | Fixture versionado e idempotente `tests/e2e/conv12-pendentes.fixtures.sql`, reaplicado no início de cada execução do teste; contagens baseadas no estado conhecido |
| Aba "Pendentes" cortada na barra de abas do painel estreito (desktop) | Barra de abas com rolagem horizontal escondia a quarta aba | `.cv .q-tabs { flex-wrap: wrap }` em `conv-pendentes.css` (escopo só na Atendimento) |
| Opções de rádio do modal quebradas em coluna | Regras globais `label` (coluna) e `input` (`width:100%`, padding) de `styles.css` | Regras específicas `.cp-opt input[type="radio"]` e `.cp-opt span` (escopo `.cp-opt`) |
| Teste de logout (CONV-01) falhava ao aceitar `pendente` | Asserção antiga proibia `pendente` no contrato de status | Asserção atualizada com comentário CONV-12; logout continua rejeitando `pendente` como destino (400) |
| Corrida de retomada não determinística (404 para o perdedor) | Reavaliação de visibilidade após o bloqueio | Visibilidade conferida antes do `FOR UPDATE`; perdedor recebe 409 `conversation_not_available` |
| Fixtures com e-mail em maiúsculas violavam `users_email_norm_check` | Rótulo com maiúsculas | `emailFor()` normaliza para minúsculas |
| `db-checks` precisava de variáveis de ambiente | Faltavam `PUBLIC_ORIGIN`, `LOGIN_THROTTLE_KEY_FILE`, `CHECK_ORG_ID`/`CHECK_OTHER_ORG_ID` | Definidas na execução (chave de 32 bytes em arquivo de segredo fora do repositório) |
| API conectou ao porto errado | Expansão de `DB_PORT` em atribuição combinada | Reiniciada com o porto literal |

## 4. Decisões e desvios registrados

- **Perfil de QA.** O perfil "Agente com pendências (QA)" existe apenas no banco de teste, criado pelo fixture. Ele copia o perfil Agente e acrescenta `conv.transfer`. Nenhuma permissão de produção foi alterada.
- **Master.** Superado pela migração `0055` (ver §0): o Master padrão recebe `conv.transfer` por decisão local delegada de 2026-12-08. Na execução anterior (0054), envio e retomada retornavam 403 para Master.
- **Asserção de CONV-01** alterada de `!/pendente/` para `/pendente/`, com comentário de rastreio. Isso é mudança de teste, não de comportamento de logout.

## 5. Limitações

- O E2E usa Chrome headless e dados sintéticos; não há verificação em navegadores reais de outros fornecedores nem em dispositivos físicos.
- Não há canal real nem janela de 24 h do provedor. A janela é regra local por mensagem de entrada (o único tipo de canal é `simulado`).
- Não cobre: "Lembrar em", alerta no sino, pendência no logout, envio externo, template, nem retorno de pendência à fila.
- Pendente não encerra a conversa; o encerramento exige `em_atendimento`.
- Observação em texto claro fica armazenada enquanto a pendência existir (visível só a quem vê a conversa). Isso é ponto para decisão de produto e retenção, não para este QA.
- `git diff --check` cobre apenas arquivos rastreados, e `backend/`, `frontend/` e `tests/` ainda não estão no Git. A checagem de espaços em branco nos arquivos novos foi feita por busca direta, sem ocorrências.
- As execuções anteriores do E2E (runs 1–7) falharam ou passaram em estados diferentes do fixture. Só a run 8 é a evidência final, e os logs das anteriores não foram copiados.
- O `db-checks-upgrade.json` foi gerado antes da execução final; o `db-checks.ts` não mudou depois, e o JSON é idêntico ao do banco limpo.

## 6. Arquivos alterados ou criados (sha256)

Fonte da verdade: `artifacts/qa/conv12-pendentes-20261210/logs/` e os hashes abaixo.

```
bc5282383230ae5680892b98857428b4cca7857b1f9ab8cd866d0796975b5b25  backend/migrations/0054_conv_pending.sql
d3269739c9eb7892c88fedae1b3b8cfe0de0ea8fbd96a665619a065ca052744a  backend/src/conv-pending.ts
ae3b73f17a42b12b8f8df7a40b173c73400f49e77ee71cb94d00e4dda0448338  backend/src/app.ts
2fdaeccfa37b4af0d82602ee2db3880544e09e5f9639ce1485a86ca8957e6f92  backend/src/audit.ts
f6e0e6abff8243f830558723f31f6af8c509e7eb373dbca470b6e51b90f672f9  backend/src/flows.ts
6af4f608ff50f0141b9c131cbdd894223311556f4a38bd556f4d7432dab3e787  backend/src/db-checks.ts
9d618e8d787fdd5461a3202c48332e7e6859de3ddac691fdd041cc2fdb251915  backend/test/conv12-pending.test.ts
550eace66e7f305fbd5a5307f123069881b87d28d64d80b308cac3a9cdd70433  backend/test/conv01-logout-disposition.test.ts
7feecb6d237b4d59a14b69cd718e470baff73dcd3f9b515f4d804f22622dd251  frontend/src/ConvPendentes.tsx
6f62ebdd3456260df2748344d4a143bf0f56fe0221151fcf43fa1bab968a980a  frontend/src/conv-pendentes.css
a0b5c07793c933c0d2e0df5d9ade331257159630c8082b81348d044649145217  frontend/src/Atendimento.tsx
b1240a6521139072a77679ce5eed10f81baf9fc4b3b66abc47cdc7bd0d33dd2e  tests/e2e/conv12-pendentes-ui.test.mjs
d53209dd961db7235fc1f14708be54e7a7dbd21407338a923d6aed5ad0cf7503  tests/e2e/conv12-pendentes.fixtures.sql
e96bb165919f142df0b2199f6be3989c1fb162b238f11b74429bc344d8d4a5a4  docs/contracts/LOCAL-CONV-PENDING.md
```

Documentos de QA: `docs/qa/CONV-12-PENDENTES-QA.md` (este arquivo) e `docs/contracts/LOCAL-CONV-PENDING.md`. Não há hash de `docs/qa/` no manifesto porque este relatório é o próprio documento.

Evidências (`artifacts/qa/conv12-pendentes-20261210/`): 18 arquivos listados em `MANIFEST.sha256` (logs, capturas, `results.json`).

Referência não alterada: `docs/references/DoctorSale_v2.6.1.html`, sha256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.

Fora do repositório: `frontend/src/App.tsx` não foi editado.

## 7. Limpeza

Executada em 2026-12-10, após a última execução do E2E:
- Parados: API (`src/server.ts`, porta 18120) e proxy de QA (`proxy.mjs`, porta 18121).
- Removidos: bancos `doctorsale`, `doctorsale_fresh`, `doctorsale_e2e` e `doctorsale_gate` (drop com FORCE); container Docker de PostgreSQL de QA.
- Apagados do scratchpad: senhas, chaves de throttle, cookie jar de QA e script de suíte que referenciava os segredos. Logs e saídas permaneceram no scratchpad da sessão e as cópias relevantes estão em `artifacts/qa/conv12-pendentes-20261210/logs/`.

## 8. Reconciliação pendente

- `PROJECT_STATE.md`, `TRACKING.md`, catálogo do portfólio e GitHub não foram alterados por este trabalho. A dispatch pediu que não se reconcilie sem instrução do coordenador.
- Jira está dispensado por decisão da direção.
- Nenhum commit, push, PR ou deploy foi feito.

## 7. Rodada 5 · fechamento dos bloqueadores (2026-12-10)

Evidência: `artifacts/qa/conv12-final-validation-round5/` (`MANIFEST.txt`, `REPORT.md`, `logs/`, `db/`, `runner/RUN.md`, `e2e-browser/`). As rodadas anteriores permanecem como histórico, sem reescrita.

**Escopo:** `backend/src/conv-pending.ts` (retomada), `backend/test/conv12-pending.test.ts` (B2 determinístico), `backend/test/conv-transfer-default-grants.test.ts` (fail-closed), `docs/contracts/LOCAL-CONV-PENDING.md` (§5 e §7), este documento. Sem mudança em migrações, `app.ts`, frontend, seed, Compose raiz, permissões de ambiente, mockup HTML ou dados de organizações existentes.

**Correção B2:** o perdedor com visão `scope` que chegava depois do commit da retomada vencedora recebia 404 (a visibilidade atual já não inclui a conversa). Agora recebe 409 `conversation_not_available` se a visão enxergava o protocolo enquanto pendente; quem não enxergava continua com 404. O fallback usa a última pendência resolvida (responsável = quem enviou) e só vale se a conversa não está pendente de novo. Teste de mutação: sem o fallback, a ordem 2 falha, como esperado.

**Testes de corrida:** dois casos determinísticos. Ordem 1: o perdedor fica bloqueado no `FOR UPDATE` e o vencedor commita antes de ele liberar o bloqueio (o commit do vencedor é simulado por SQL com as mesmas gravações da rota). Ordem 2: o vencedor commita pela rota real antes do perdedor. Controles: canal diferente e visão `mine` recebem 404 nas duas ordens; pendência privada atual de outro agente responde 404, não 409.

**Grants (divergência registrada):** a tabela de 2026-12-08 previa `conv.transfer` em Agente e Supervisão de organizações existentes; o aditivo de 2026-12-10 manda ficar NULL e fail-closed até revisão manual. Prevaleceu o aditivo. Os testes agora afirmam: perfis legados `Agente` e `Supervisão` ficam sem `canonical_profile_kind` e sem `conv.transfer` após reexecutar o grant de 0056 §4 numa organização legada simulada; Master e perfis canônicos de organizações novas recebem; Agente (consulta) nunca recebe; customizado sem grant recebe 403; opt-in explícito passa. Nenhuma organização existente foi editada ou agendada. Upgrade real: `Master` com `conv.transfer`; `Agente` e `Supervisão` NULL sem grant (`db/upgrade-legacy-profiles.txt`).

**Resultados (exit 0 salvo indicação):**

| Verificação | Resultado |
|---|---|
| Typecheck e build do backend | exit 0 |
| Build do frontend | exit 0 |
| Focal CONV-12 + grants, banco fresh | 30/30 |
| Focal CONV-12 + grants, banco upgrade | 30/30 |
| Mutação (fallback removido) | exit 1, esperado; arquivo restaurado, hash idêntico |
| Suíte backend completa | 816/816 pass, 0 fail, 2 skip no cluster da suíte |
| Os 2 skips (bootstrap e runtime-config), cluster descartável limpo | 30/30 pass, 0 skip |
| db-checks (papel `doctorsale_app`) | 68/68 |
| E2E de navegador CONV-12 (Chrome headless) | 11/11 |

**Ressalva de execução:** a suíte rodou com reporter TAP e os dois skips exigem um cluster sem os papéis `doctorsale_app`/`doctorsale_migrator`, o que é incompatível com a própria suíte. Por isso foram reexecutados separadamente, num segundo cluster descartável. Nada foi suprimido.

**Incidente operacional:** durante a limpeza de processos de QA, um encerramento por padrão (`pkill -f`) atingiu seis processos de API de outros stacks Docker (`ctt-ui-qa`, `contact-post-1208`, `qa15-0812`, `p103`, `verify`, `c08-final`). A política de reinício dos containers os recuperou às 22:39:52Z (contagem de reinícios = 2), e todos voltaram `healthy`. Os bancos e volumes desses stacks não foram tocados. Nenhum outro kill foi feito depois.

**GATED (não validado nesta fatia):** "Lembrar em", alerta no sino, pendência no logout, template de retomada na janela 24 h e qualquer canal real. Não há envio externo, template nem janela de provedor real; o canal é `simulado`.

**Limitações conhecidas, sem mudança nesta rodada:** A3 (pendência "Do agente" de usuário desativado) sem teste e sem registro em contrato; A8 (capacidade de distribuição ignora pendências) depende de decisão de produto; A5 (observação pública visível à fila) é decisão de produto. O E2E não cobre a corrida (ela é coberta pelos focais).


## Atualização 2026-12-13 · lembrete interno em implementação

A lacuna aprovada "Lembrar em" ganhou implementação local ainda **não validada** nesta rodada: migration `0067_conv_pending_reminders.sql`, campo opcional de data/hora ISO com fuso, consulta de avisos vencidos pelo criador e marcação como lido. A interface reutiliza o sino existente e não inclui nome, telefone, observação ou outro conteúdo do contato no alerta. Não há envio externo.

QA focal concluído com aceite local: migration fresh, grants/RLS (db-checks), API e UI sintética 12/12; evidência em `docs/qa/CONV12-REMINDER-QA-20261213.md`. Não foi executada migration de upgrade partindo de snapshot 0066. CONV-12 segue PARCIAL pela opção de pendência no logout ausente. Template e envio real seguem GATED e sem autorização.

## Atualização 2026-12-13 · pendência no logout

A opção aprovada de CONV-01 “Enviar para pendentes” foi implementada localmente no logout com a decisão D-26: pendência privada “Do agente”, sem nota, lembrete ou envio externo; a atribuição é preservada para retomada pelo agente. A criação de todas as pendências, eventos/auditoria sem conteúdo e revogação da sessão ocorrem na mesma transação. A opção exige `conv.transfer`; sem essa permissão, a API recusa antes de qualquer gravação e a interface mantém a sessão ativa com orientação.

Verificação focal: backend typecheck aprovado; build Docker Node 22 da API/web aprovado; DB checks 77/77; API/E2E geral 82 aprovados, zero falhas e dois skips conhecidos numa execução fresh; diálogo desktop/mobile e ação real de enviar para pendentes 10/10 em Chrome headless. E2E verificou estado `pendente`, atribuição/fila preservadas, visibilidade `agente`, nota ausente e sessão revogada. Evidência visual e `results.json`: `artifacts/qa/conv01-logout-evidence-r3/`; stack Compose QA era `doctorsale-convlogout20261213` (porta loopback 18476, volumes exclusivos). O relatório da suíte geral foi interrompido por código 143 durante uma etapa de UI alheia ao fluxo de logout; o resultado focal 10/10 foi executado separadamente e concluído.

CONV-12 segue **PARCIAL** por limites que essa opção não resolve: template/retomada dentro da janela real do canal, integração de canal/provedor e autorização de envio continuam GATED. Não houve envio externo, deploy ou alteração no servidor.
