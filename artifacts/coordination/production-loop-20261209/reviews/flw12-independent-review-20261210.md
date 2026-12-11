# Revisão independente · FLW-12 · iniciar conversa a partir do flow (fatia local)

Data da revisão: 2026-12-09 (evidência de 2026-12-10). Task de revisão: `task_7ba0deef2332`.
Escopo: auditoria estática da árvore atual e das evidências existentes. Nenhum teste, build, stack, container ou integração externa foi executado. Nenhum código, migração, contrato, fonte de produto, mockup, permissão ou seed foi alterado.

**Esta revisão não equivale a aceite global de FLW-12, Flows ou CONV.** O parecer cobre somente a fatia local de protocolo.

---

## 1. Decisão

**CORRIGIR**

A fatia local é tecnicamente sólida no núcleo: validação em ordem, isolamento por tenant, transação única, idempotência com lock, RLS, e evidências que batem com a árvore atual. Antes de aceitar, precisam ser resolvidos:

1. **Gate de permissão (decisão do coordenador):** a rota usa uma combinação inferida (`flow.view` + `conv.view` + `conv.accept` + `contact.read`) que a matriz aprovada não autoriza de forma clara. A especificação manda bloquear nesse caso. Hoje a rota não bloqueia.
2. **Copy falsa após erro genérico:** o diálogo afirma "Nada foi registrado" também para erros não confirmados.
3. **Guarda do canal `simulated`:** o início aceita qualquer canal com `connection_state = 'simulated'`, que é o default de toda linha de `channels`, sem respeitar `SIMULATED_CHANNEL` nem o bloqueio de produção.
4. **Cobertura negativa incompleta** nos testes de permissão e de idempotência por outro ator.
5. **Delta de `frontend/src/App.tsx` não demonstrado** pela evidência (ver achado 6).

Se o coordenador não aprovar a combinação de permissões (item 1) como decisão escrita, a rota `POST` deve ficar bloqueada até decisão, em vez de ser aceita como está.

---

## 2. Resumo

- **Autenticação e visibilidade (pergunta 1):** comprovado no código e nos testes. A ordem é 401 → 403 (`needStart`) → UUID de caminho (404) → corpo (400) → flow visível com `FOR UPDATE` (404 idêntico). Flow de outra organização, inexistente, malformado ou fora do escopo recebe a mesma resposta. Ressalva: o GET e o POST revelam, a qualquer ator com as quatro permissões, que o contato tem conversa aberta (ver achado 5).
- **Permissões (pergunta 2):** não autorizado de forma clara pela matriz. A chave `conv.accept` significa "Aceitar conversa da fila" e não "iniciar conversa". "Iniciar conversa" aparece na proposta só como ➕ (`docs/product/proposta-configuracoes-e-permissoes.md:144`). Trate como achado de inferência, conforme a própria brief.
- **Atomicidade (pergunta 3):** comprovado por código e por teste de falha forçada. A transação em `withTenant` faz `ROLLBACK` em erro (`backend/src/db.ts:34-36`). Conversa, eventos, registro, timeline e auditoria estão na mesma transação. O índice único de conversa aberta protege corrida entre flows do mesmo contato. A chave `UNIQUE (organization_id, idempotency_key)` e o lock do flow protegem duplo clique.
- **Canal, template, janela e consentimento (pergunta 4):** a interface não alega envio, entrega, janela ou consentimento. Ressalva: "Nada foi registrado" no erro genérico (achado 2) é uma afirmação não sustentada.
- **Flow encerrado e canal `simulated` (pergunta 5):** são decisões locais. Nenhuma fonte aprovada das consultadas (`recursos-e-configuracoes.md`, `proposta-configuracoes-e-permissoes.md`, CONV-03/05) trata desses casos. Estão identificadas no relatório como decisões (`REPORT.md` §6, itens 3 e 4), mas o `simulated` tem a guarda incompleta (achado 3).
- **App.tsx (pergunta 6):** a mudança é pequena e plausível (três pontos de contato). Não é demonstrada: não há hash pré-FLW-12 de `App.tsx` e `frontend/` não está rastreado no git (achado 6).
- **Evidências (pergunta 7):** manifests conferem, mockup confere, logs batem com o relatório. Há lacunas de identificação (7 skips, falha registrada no log de regressão, typechecks sem saída) listadas abaixo.
- **Estado vazio, erro, retry, acessibilidade (pergunta 8):** estados e retry funcionam como descritos. Faltam foco preso no diálogo, navegação só por teclado e leitor de tela (não testados), e explicação para o botão desabilitado com canal sem conexão.

---

## 3. Achados por severidade

Severidade: **importante** = bug ou afirmação incorreta que a fatia adiciona, ou gate que bloqueia aceite; **médio** = lacuna relevante de teste ou de decisão; **baixo** = nit, evidência ou documentação.

### Importante

**I-1 · Combinação de permissões inferida; a rota não bloqueia (gate de decisão).**
- Arquivo: `backend/src/flows.ts:1669` (`START_PERMS = ['flow.view','conv.view','conv.accept','contact.read']`) e `:1671-1673` (`needStart`). Contrato: `docs/contracts/LOCAL-FLOWS.md` §17.1 (admite "lacuna").
- Evidência: `backend/src/permissions.ts:34` define `conv.accept` como "Aceitar conversa da fila". A proposta lista "Iniciar conversa e ligação ativa" apenas como ➕ (`docs/product/proposta-configuracoes-e-permissoes.md:144`). A especificação diz: "se a matriz não autorizar alguma ação claramente, bloquear e apresentar a lacuna para o coordenador, sem inventar/alterar grants" (`specs/flw12-start-conversation-from-flow-20261210.md`, seção Semântica). O `REPORT.md` §6.1 reconhece a lacuna, mas a rota foi entregue e aceita a combinação como se fosse autorização.
- Cenário: um ator com `conv.accept` por fila (não por "iniciar") cria conversas atribuídas a si, fora do fluxo de aceite da fila (CONV-04), e a matriz não diz que isso é permitido.
- Ação: decisão escrita do coordenador. Se não houver aprovação, bloquear o `POST` (manter o `GET` somente leitura ou ocultar) até existir chave aprovada. Não criar nem conceder chave nova nesta fatia.

**I-2 · "Nada foi registrado" afirmado após qualquer erro genérico.**
- Arquivo: `frontend/src/FlowConversationStart.tsx:113`: `'Não foi possível iniciar a conversa. Nada foi registrado; tente novamente.'`
- Problema: essa mensagem vale para qualquer erro não mapeado. Em timeout ou queda de rede depois do `COMMIT` no servidor, o protocolo existe e a interface afirma o contrário. A retentativa com a mesma chave é segura (o servidor devolve `replayed`), mas a afirmação ao agente é falsa nesse caso.
- Evidência de teste: `tests/e2e/flw12-start-conversation-ui.test.mjs:276-300` se chama "falha de rede não registra nada", mas o teste intercepta a requisição por CDP e devolve um HTTP 500 sintético (`responseCode: 500`, linha 285) sem chamar o backend. Ele prova a mensagem para um 500 fabricado, não para falha de rede real.
- Ação: trocar a copy por algo como "Não foi possível confirmar o início. Tente novamente; a repetição não cria protocolo duplicado." Renomear o teste para o que ele prova (500 sem protocolo) e, se o coordenador quiser cobrir rede, adicionar caso com `route.abort`/timeout e checagem no banco.

**I-3 · Canal `simulated` é tratado como conectado, sem a guarda da fonte.**
- Arquivos: `backend/src/flows.ts:1742` (`connected: ch.connection_state === 'simulated'`) e `:1808` (`if (ch.connection_state !== 'simulated') conflict('channel_unavailable', …)`).
- Evidência: `backend/migrations/0006_channels_queues.sql:32-33` define `connection_state DEFAULT 'simulated'` e `provider DEFAULT 'local_simulated'`. Nenhuma rota de criação de canal existe (`INSERT INTO public.channels` só aparece em `backend/src/seed.ts:85`). Logo, qualquer canal que não esteja `disconnected` ou `not_configured` é "conectado" por padrão, inclusive se o `provider` for de API real. Não há `CHECK` que relacione `provider` e `connection_state`.
- Guarda ausente: as rotas do canal simulado só existem com `cfg.simulatedChannel` (`backend/src/app.ts:754` e `:765`), e a configuração bloqueia `SIMULATED_CHANNEL=1` em produção (`backend/src/config.ts:84`). A rota de início não consulta essa flag. Em produção, o início de protocolo fica disponível enquanto o canal simulado está desligado. O teste usa `simulatedChannel: false` (`backend/test/flow-conversation-start.test.ts:21`) e continua passando, o que mostra que a rota não depende da flag.
- A especificação proíbe simular entrega, mas não diz se abrir protocolo em canal simulado é permitido. Por isso isto é decisão e também bug latente de guarda.
- Ação: decidir a regra por escrito (por exemplo, `connected` só para `provider='local_simulated' AND connection_state='simulated' AND cfg.simulatedChannel`, ou bloquear em produção). Até lá, não tratar `connection_state` padrão como conexão real. Cobrir com teste de produção/flag desligada.

### Médio

**M-1 · Conversa aberta do contato é revelada a atores fora do escopo.**
- Arquivos: `backend/src/flows.ts:1746` (`openConversationOfContact` em `startOptions`), `:1790-1797` (409 `conversation_in_progress` com `visible:false`), `frontend/src/FlowConversationStart.tsx:150-161`.
- Comportamento: um ator com as quatro permissões, mas sem escopo sobre a conversa aberta do contato, recebe `blockedReason: conversation_in_progress` e `visible:false`. Isso revela que existe atendimento aberto para o contato, embora não revele id, fila ou agente.
- Avaliação: pode ser o comportamento exigido pelo CONV-05 ("nunca dois protocolos abertos"). Mas o `REPORT.md` não o declara como concessão. Trate como decisão.

**M-2 · Opções de CONV-05 incompletas.**
- Arquivo: `frontend/src/FlowConversationStart.tsx:159`: "A conversa aberta está fora do seu escopo. Solicite transferência ou assunção a um supervisor." Não há ação correspondente. O backend devolve `options: ['request_transfer_or_supervisor']` (`flows.ts:1796`), que nenhum componente usa.
- A fonte CONV-05 (`docs/product/recursos-e-configuracoes.md:430-435`) lista abrir, solicitar transferência e assumir (assumir só para supervisor). A fatia oferece só "Abrir conversa existente" e somente quando visível. O texto promete um caminho que não existe.
- Ação: remover a frase do texto ou implementar o caminho existente. Não criar fluxo novo sem ordem.

**M-3 · Cobertura negativa de permissões incompleta.**
- Arquivo: `backend/test/flow-conversation-start.test.ts:235-240` cobre só a ausência de `conv.accept` (`NO_ACCEPT_PERMS`, linha 28).
- Não há teste isolado para a ausência de `flow.view`, `conv.view` ou `contact.read` no `GET` e no `POST`. O código exige todas (`START_PERMS`), mas a prova é parcial.

**M-4 · Idempotência e concorrência com lacunas de teste.**
- O teste de retry (`flow-conversation-start.test.ts:389-397`) usa o mesmo ator. Não há caso de chave repetida por **outro ator** no mesmo flow (o código retorna `idempotency_conflict` em `flows.ts:1780`).
- A corrida entre dois flows distintos do mesmo contato, que depende de `conversations_one_open_per_contact` e do mapeamento de `23505` (`flows.ts:1821`), não tem teste.
- O teste de duplo clique (linhas 399-410) cobre só um flow e uma chave.

**M-5 · Delta de `frontend/src/App.tsx` não demonstrado.**
- Mudanças declaradas: `App.tsx:32-33` (`flowToOpen`), `:79` (`onOpenFlow` em Atendimento) e `:90` (`initialFlowId`/`onInitialFlowOpened` em Flows). O trecho é coerente e não parece alterar outros fluxos.
- Problema de evidência: `frontend/` está inteiro não rastreado (`git status` mostra `?? frontend/`), então não há diff. O único hash anterior de `App.tsx` é `f63ea286…` (`artifacts/qa/flows-ui-validation-20261209/src-sha256-before.txt`), de 2026-12-09. Entre essa data e o FLW-12 houve CONV-39, PRD-08, PRD-07 e FLW-18. O hash atual é `74b8fc24…` (`MANIFEST-ROOT`). Sem hash intermediário, a afirmação "três linhas" do `REPORT.md` §2 não é comprovável.
- Ação: registrar o hash de `App.tsx` no início da task (ou reconstruir o diff a partir de um snapshot) e comparar. Até lá, classificar como "necessária, não comprovada como mínima".

### Baixo

**B-1 · Ordem de validação diverge do contrato.** `docs/contracts/LOCAL-FLOWS.md:336` põe 400 (corpo e UUIDs) antes de 404 (flow). O código faz `uuidParam` (404 para caminho malformado, `flows.ts:1380`) antes de `bodyOf` (400, `:1381`). O teste de 400 usa caminho válido (`flow-conversation-start.test.ts:255-262`), então a divergência não aparece. Ajustar contrato ou código.

**B-2 · Origem revelada a quem não tem `flow.view`.** `conversationOriginView` (`flows.ts:1870-1880`) devolve `{type:'flow', flowId:null, flowTitle:null}` quando o ator não tem `flow.view`. Atendimento mostra "Conversa iniciada a partir de um flow fora do seu escopo" (`frontend/src/Atendimento.tsx:337-338`). Isso revela que a conversa veio de um flow, sem identificá-lo. Baixo, mas é o mesmo tipo de revelação do M-1.

**B-3 · Título do flow copiado para o evento da conversa.** `flows.ts:1825` grava "Conversa iniciada a partir do flow {título}" em `conversation_events.label`. É snapshot: se o título mudar, o evento fica com o nome antigo. Também copia texto livre do operador para um registro permanente de atendimento (minimização). Avaliar.

**B-4 · Foco e teclado no diálogo.** `FlowConversationStart.tsx:125` declara `aria-modal="true"`, mas não há armadilha de foco: Tab pode sair para o fundo. Escape e foco inicial/retorno estão implementados. Navegação só por teclado e leitor de tela não foram testados (`REPORT.md` §6.6 admite).

**B-5 · Botão desabilitado sem explicação.** Quando o único canal disponível está sem conexão, o botão "Iniciar conversa" fica desabilitado (`FlowConversationStart.tsx:195`). A única explicação é o rótulo da opção (`:175`). Adicionar texto visível com o motivo.

**B-6 · Timeline do flow não leva ao protocolo.** `Flows.tsx:1091` mostra "Protocolo registrado em Minhas Conversas", mas não exibe o id nem um link, embora `conversationId` venha no payload (`Flows.tsx:66`).

**B-7 · Sete skips identificados de forma errada no relatório.** `logs/backend-full-suite.txt:4403-4439` mostra que os 7 skips são de `backend/test/login-throttle.test.ts` (condicionados a `LOGIN_THROTTLE_TEST_DATABASE_URL`), sem relação com FLW-12 ou Flows. O `REPORT.md` §4 diz só "7 skipped". O teste de FLW-12 passou (`backend-full-suite.txt:3937`, "ok 112").

**B-8 · Regressão com falha no log, ausente da tabela.** `logs/regressao-ui-existente.txt` registra `flows-opportunity-won-automation # fail 1` (por falta de `BASE_URL`). O `REPORT.md` §4 diz "Não executado" e explica o motivo, o que é honesto, mas o log não deve ficar sem menção na tabela.

**B-9 · Logs de typecheck sem saída.** `logs/backend-typecheck.txt` e `logs/frontend-typecheck.txt` têm uma linha ("exit 0") cada, sem comando nem saída. Aceitável como registro de código de saída, mas fraco como prova.

---

## 4. Respostas às perguntas obrigatórias

| # | Pergunta | Resposta | Base |
|---|---|---|---|
| 1 | Autenticação, permissões e visibilidade antes de revelar? Fora de escopo indistinguível? | **Sim para flow.** Ordem correta; 404 idêntico. Ressalva: existência de conversa aberta do contato é revelada (M-1). | `flows.ts:1367-1392, 1669-1698`; testes 1–5 |
| 2 | Combinação autoriza claramente iniciar? | **Não comprovado.** Inferência; a rota não bloqueia. | I-1; `permissions.ts:34`; proposta:144 |
| 3 | Protocolo, origem, registro, eventos e timeline atômicos, tenant-scoped, RLS, consistentes? | **Sim, com ressalvas de teste** (M-4). RLS e grants em 0052:41-47; rollback em `db.ts:34-36`; teste 18 de falha forçada. | 0052; `flows.ts:1810-1841`; testes 13–18 |
| 4 | Sem alegar envio, entrega, elegibilidade ou consentimento? | **Sim, exceto a copy de erro** ("Nada foi registrado"). Janela e consentimento aparecem como "não verificados". | I-2; `FlowConversationStart.tsx:191`; `flows.ts:1864-1865` |
| 5 | Flow encerrado e canal `simulated` consistentes com fonte aprovada? | **Decisões locais.** Não há fonte aprovada para nenhum dos dois. Guarda do `simulated` incompleta. | I-3; `REPORT.md` §6.3–6.4 |
| 6 | Mudança em `App.tsx` necessária, mínima, justificável? | **Necessária e aparentemente mínima; não comprovada como mínima.** | M-5 |
| 7 | Relatório confere com logs/manifests, typechecks/build, E2E, mockup? | **Sim, com as ressalvas B-7 a B-9.** Manifests conferem (13/13 da raiz; 28/28 do QA). Mockup `beaf9f87…` confere. | Seção 5 |
| 8 | Estado vazio/erro/retry, acessibilidade, limitações do canal | **Parcial.** Estados e retry funcionam; faltam teclado completo e leitor de tela; copy de erro é o problema (I-2). Diferenciação feita: bug (I-2, I-3), falta de requisito (I-1, M-2), gate de integração (envio, template, janela, consentimento). | B-4, B-5 |

---

## 5. Itens de aceite

### Comprovados (com evidência verificada nesta revisão)

- **Manifests:** `artifacts/qa/flw12-start-conversation-20261210/MANIFEST-ROOT.sha256` confere com a árvore atual (13 de 13, executado a partir da raiz do repositório, sem alterar arquivos). `MANIFEST.sha256` confere (28 de 28, a partir da pasta QA).
- **Mockup:** SHA-256 de `docs/references/DoctorSale_v2.6.1.html` = `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`, igual ao registrado em `logs/mockup-sha256.txt`.
- **Migração:** `logs/migrate-verify.txt` mostra fresh 0001–0052 e upgrade 0051→0052 com 10/10 checagens. Inspeção do SQL confirma que os tipos de `conversation_events` e de `flow_timeline_events` mantêm todos os valores das migrações anteriores (0004/0007 e 0045), acrescentando apenas os novos.
- **Testes de API:** `logs/backend-api-flw12.txt`: 19 de 19 casos, `# fail 0`. Cobre 401, 403 (`conv.accept`), 404 idêntico, 400, `flow_without_contact`, `flow_closed`, `route_unavailable`, `channel_unavailable`, CONV-05 (visível e fora de escopo), retry, duplo clique com 5 requisições (`[200,200,200,200,201]`, um protocolo), `idempotency_conflict`, rollback por falha forçada e escopo restrito. O teste de sucesso verifica `messages = 0` (linha 338).
- **Suíte completa:** `logs/backend-full-suite.txt`: `# tests 647`, `# pass 640`, `# fail 0`, `# skipped 7`, e o caso FLW-12 aparece como `ok 112`.
- **E2E:** `logs/e2e-flw12-ui.txt` e `results.json`: 14 de 14 entradas com `ok:true` (7 desktop 1440×900, 7 mobile 390×844).
- **Regressões:** `logs/regressao-ui-existente.txt`: flows-ui-validation 32/32, conversation-close-in-queue 7/7, conv37 1/1, shell 9/9, contact-drawer 6/6.
- **Typechecks e build:** backend e frontend com `exit 0`; `vite build` com `✓ built`, com aviso de chunk acima de 500 kB (não bloqueante).
- **Capturas inspecionadas:** `screenshots/desktop-01-modal-iniciar-conversa.png` mostra canal, fila, "Nenhum template aprovado neste ambiente", aviso de janela e consentimento "não verificados" e a linha "Aguardando canal conectado/envio". `screenshots/mobile-05-conv05-em-andamento.png` mostra o aviso de CONV-05 e "Abrir conversa existente" em 390 px.
- **Não envio:** `send.status = 'aguardando_canal'` (`flows.ts:1863`); nenhum `sent`, entrega ou leitura gravados.

### Não comprovados ou explicitamente abertos

- **Envio real, template aprovado, janela de 24 h e consentimento:** sem fonte persistida no runtime. Gate de integração, não bug. Não há prova de elegibilidade.
- **Matriz de permissões para "iniciar conversa":** não existe chave aprovada. Gate de decisão (I-1).
- **Delta de `App.tsx`:** não demonstrado (M-5).
- **Guarda do canal simulado em produção:** não testada (I-3).
- **Falha de rede real** (timeout ou queda após `COMMIT`): não testada; o E2E usa 500 sintético (I-2).
- **Teclado completo, foco preso e leitor de tela:** não testados (B-4).
- **E2E `flows-opportunity-won-automation`:** não executado; exige stack QA externa (`BASE_URL`). Sem evidência de regressão nesse caso.
- **Corrida entre flows distintos do mesmo contato:** sem teste direto (M-4).
- **Nenhuma execução nesta revisão:** os números acima são as evidências gravadas, não reexecução.

---

## 6. Recomendação objetiva ao coordenador

1. **Não aceitar a fatia ainda.** Status: CORRIGIR.
2. **Decidir por escrito a permissão (I-1).** Se aprovar a combinação atual, registrar isso como decisão de matriz (sem alterar grants nesta task). Se não aprovar, bloquear o `POST` até existir chave aprovada.
3. **Corrigir, em uma nova task local e pequena:**
   - I-2: trocar a copy de erro genérico e renomear o E2E que hoje diz "falha de rede".
   - I-3: definir a regra do canal simulado e incluir a guarda de flag/produção, com teste.
   - M-2: remover a promessa "Solicite transferência ou assunção" ou implementar o caminho existente.
   - M-3 e M-4: acrescentar os casos negativos e de idempotência por outro ator.
   - B-1: alinhar a ordem de validação entre contrato e código.
4. **Comprovar o delta de `App.tsx` (M-5)** com hash ou diff a partir de um snapshot anterior ao FLW-12.
5. **Ajustar o relatório** para identificar os 7 skips (B-7), registrar a falha do log de regressão (B-8) e reforçar que os typechecks têm só código de saída (B-9).
6. **Manter fora de qualquer aceite agora:** envio real, template, janela, consentimento e o estado global de FLW-12, Flows e CONV. Essas são lacunas de integração ou de requisito, não defeitos da fatia.
7. **Não reconciliar `PROJECT_STATE.md` nem `TRACKING.md` com base nesta revisão** além do que o coordenador já decidir: esta revisão não muda o estado de FLW-12.
