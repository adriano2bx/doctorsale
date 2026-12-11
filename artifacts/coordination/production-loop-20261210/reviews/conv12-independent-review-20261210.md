# Revisão independente · CONV-12 (Enviar conversa para pendentes)

- Data: 2026-12-10 (revisão read-only).
- Revisor: worker `task_d578d98ec746` (Orca), dispatch `ctx_4f891cc333a7`.
- Implementação revisada: `task_89a380076d81` / `ctx_34cb06067627`.
- Escopo: somente leitura. Nenhum código, teste, produto, QA, `PROJECT_STATE.md`, `TRACKING.md` ou catálogo foi alterado. Não houve execução de testes, banco, serviços, browser, instalação, deploy, commit ou push.
- Ferramentas usadas: leitura de arquivos, `grep`, `stat`, e `sha256sum` (somente cálculo de hash e conferência de manifesto).
- Diretório de trabalho do manifesto: `artifacts/qa/conv12-pendentes-20261210/`. Os caminhos do `MANIFEST.sha256` são relativos a esse diretório.

## 1. Veredito

**REJECT** para aceite da fatia CONV-12 como concluída, por três motivos bloqueantes:

1. **Snapshot divergente.** `backend/test/conv12-pending.test.ts` foi alterado às 13:47:18, depois das execuções de evidência (logs às 13:37–13:38). O hash atual (`1d4ecf3f…`) não é o registrado no QA (`9d618e8d…`). Logo, a evidência focal e a suíte completa não correspondem ao snapshot atual dos testes. Não encontrei registro desta alteração no QA.
2. **Divergência de contrato na concorrência.** Para quem perde a corrida ou tenta retomar uma pendência já retomada, o contrato (§3 e §5) exige `409 conversation_not_available`, "nunca 404". Na implementação, um agente com visão `scope`, `group` ou `mine` recebe `404`. O teste de corrida só cobre a visão `all`, o que esconde o problema.
3. **Gap de contrato na mensagem de entrada.** A rota `simulated-reply` recusa entrada em conversa pendente com `409`, mas o contrato (§7) diz que a entrada é anexada sem alterar o estado.

O código principal (migration, regra de visibilidade, rotas, gate de 24 h, DSB-01, logout, UI de transferência e encerramento) está coerente com o contrato. Os bloqueios são de evidência e de contrato, não de desenho geral. Não alego production readiness.

## 2. Execução declarada versus verificação feita

| Item | Declarado no QA (§1) | Verificado nesta revisão |
|---|---|---|
| Focal fresh 11/11 e upgrade 11/11 | Sim | Somente o log existe e tem hash conferido. O conteúdo não foi reexecutado. A contagem não foi reconciliada com os 9 blocos `it` do arquivo atual, que mudou depois. |
| Suíte backend 730/730, 0 skip, exit 0 | Sim | Log `backend-full-suite.txt` tem `# tests 730 / # pass 730 / # fail 0 / # skipped 0`. Exit `SUITE_EXIT=0`. Hash conferido. Esta execução é anterior à alteração de `conv12-pending.test.ts`. |
| db-checks fresh e upgrade 68/68, JSON idêntico | Sim | Os dois JSON têm o mesmo hash (`17b5e67c…`), conferido. |
| Migrate fresh e migrate gate | Não listado | Os dois JSON têm o mesmo hash (`2fb4b006…`), conferido. |
| E2E browser 11/11 | Sim | `e2e-browser-run.txt` tem `{"total":11,"failed":0}` e `results.json` com 11 casos PASS. Hash conferido. |
| Typecheck e build frontend/backend | Sim | Log `frontend-build.txt` com hash conferido. Typecheck backend não tem log próprio na lista de evidências. |
| Hash do HTML de referência inalterado | Sim (`beaf9f87…`) | Recalculado: `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Coincide. |
| Manifesto de evidências | 18 arquivos | `sha256sum -c` a partir do diretório da evidência: **todos SUCESSO** (18 entradas). Executado a partir da raiz do repositório, falha por caminho relativo (esperado). |
| Hashes das fontes (§6 do QA) | 14 entradas | 13 coincidem. **`backend/test/conv12-pending.test.ts` diverge** (ver §4, item B1). |

Nada disso foi reexecutado. A coluna da direita mostra apenas o que os arquivos de log e os hashes dizem.

## 3. Matriz item a item

Legenda: **OK** = verificado por leitura de código e coerente com o contrato; **GAP** = funciona, mas diverge do contrato ou tem lacuna; **BLOQ** = bloqueia o aceite.

| Área | Item | Situação | Evidência (arquivo:linha) |
|---|---|---|---|
| Estado/visibilidade | Migration adiciona `pendente`, `pending_visibility`, CHECK de estado | OK | `0054_conv_pending.sql:8–18` |
| Estado/visibilidade | Pendente exige responsável e `accepted_at`; CHECKs de `0001` continuam válidos | OK | `0054:24–31`; `0001_schema.sql:120–122` |
| Estado/visibilidade | Nomes de constraint derrubadas (`conversations_status_check`, `conversations_state_close_in_queue`, `conversation_events_kind_check`) existem nas migrations anteriores | OK | `0046:83`, `0049`, `0053:11–12` |
| Estado/visibilidade | Índice de protocolo aberto inclui `pendente` (CONV-05) | OK | `0054:43–45`; teste `conv12-pending.test.ts:388–398` |
| Estado/visibilidade | "Do agente" só para o remetente, em qualquer visão exceto `none` | OK | `app.ts:185`, `app.ts:188–191` (`outroAgente`) |
| Estado/visibilidade | "Pública" segue a visão de fila; `mine` não vê | OK | `app.ts:186`, `app.ts:191–194`; teste `conv12-pending.test.ts:306–319` |
| conv.view / conv.transfer | Leitura exige `conv.view`; envio e retomada exigem `conv.transfer` | OK | `conv-pending.ts:90`, `143`, `178`; teste `:262–266` |
| conv.view / conv.transfer | Sem permissão nova; Master padrão não tem `conv.transfer` (403) | OK, com decisão pendente do cliente | `conv12-pending.test.ts:295`; QA §4 |
| conv.view / conv.transfer | Transferência e encerramento de pendente bloqueados (exigem `em_atendimento`) | OK | `app.ts:2039`, `app.ts:890`; UI `Atendimento.tsx:362–366` |
| Tenant / canal / fila | `withTenant`, canal e fila via `visibility()` em todas as rotas novas | OK | `conv-pending.ts:96`, `148`, `180`; `app.ts:158–170` |
| Tenant / canal / fila | Outro canal e outro tenant recebem 404 | OK | teste `:306–313` |
| Tenant / canal / fila | Conversa oculta (`conversation_hidden`) continua excluída | OK | `app.ts:169` |
| Observação / privacidade | Observação limitada a 300 caracteres (aparada, vazia vira ausência, sem eco no erro) | OK | `conv-pending.ts:33`, `53–60`; CHECK em `0054:50` |
| Observação / privacidade | Observação fora de auditoria, timeline e logs (serializadores) | OK no código | `conv-pending.ts:168–170`, `app.ts` `LOG_SERIALIZERS`; teste `:400–415` |
| Observação / privacidade | Observação apagada na retomada | OK | `conv-pending.ts:204–206`; teste `:345–348` |
| Observação / privacidade | Observação aparece em `GET /pendentes` e no detalhe para **qualquer** agente que veja a pendência pública | GAP (decisão de produto) | `conv-pending.ts:127`; `app.ts:726`; QA §5 já registra como ponto de decisão |
| Observação / privacidade | Teste de logs cobre apenas requisições anteriores ao ponto da asserção | GAP (menor) | `conv12-pending.test.ts:409` |
| Janela 24 h | Gate com 409 `window_closed`, sem mensagem e sem alterar pendência | OK | `conv-pending.ts:192–197`; teste `:321–334` |
| Janela 24 h | Pendência pública com janela fechada fica presa sem caminho de retorno à fila | GAP (risco operacional, declarado como limite) | `conv-pending.ts:192`; contrato §7 |
| Janela 24 h | Entrada pelo canal simulado reabre a janela (anexa à mesma conversa) | OK, mas com ressalva (ver abaixo) | `app.ts:1076–1081` |
| Janela 24 h | Entrada via `simulated-reply` em pendente é recusada | **GAP de contrato** (§7 diz "anexada") | `app.ts:758–766` (`appendMessage` exige `em_atendimento`); `app.ts:805–813` |
| Janela 24 h | Entrada via canal simulado para contato cuja pendência "Do agente" é de outro agente retorna 409 e a mensagem **não é gravada** | GAP de risco (aceitável só no simulado) | `app.ts:1040–1046` (anyOpen + `visible`) |
| Concorrência | Visibilidade pré-checada, depois `FOR UPDATE`; perdedor recebe 409 | **BLOQ** para visões `scope`, `group`, `mine` | `conv-pending.ts:184–191` |
| Concorrência | Perdedor com visão `scope`/`group`/`mine` recebe 404 (a conversa deixa de estar visível após o commit do vencedor) | **BLOQ** (contrato §3/§5) | `app.ts:185–194` (`pendPublica` exige `status='pendente'`; após retomada, `assigned` ≠ perdedor) |
| Concorrência | Teste de corrida usa só visão `all` (`visaoTotal`, `visaoTotal2`), onde o perdedor sempre vê a linha | GAP de cobertura | `conv12-pending.test.ts:358–372` |
| Concorrência | Retomar de novo pelo próprio vencedor retorna 409; pelo perdedor `scope` retorna 404 | Coberto só para o vencedor | `conv12-pending.test.ts:355` |
| Concorrência | Um só evento `retomada` | OK | teste `:371` |
| Timeline / auditoria | Rótulos fixos `Enviada para pendentes` e `Retomada da pendência`; sem conteúdo | OK | `conv-pending.ts:167`, `209`; teste `:349–352`, `:413–414` |
| Timeline / auditoria | Auditoria `conversation_pending` e `conversation_resumed` com `visibility` e `version` | OK | `conv-pending.ts:169–170`, `210–211`; `audit.ts:12` |
| DSB-01 | `metrics.pending` conta só `status='fila'` | OK | `dashboards.ts:358–363`; teste `:374–386` |
| DSB-01 | Capacidade de distribuição ignora pendentes (não conta como carga) | Decisão não registrada | `distribution.ts:70`, `75` |
| Logout / transferência | Logout devolve só `em_atendimento`; pendente permanece com o usuário | OK (pendência no logout está fora do escopo) | `app.ts:512–515`, `527–528` |
| Logout / transferência | Pendência "Do agente" de usuário desativado fica sem retomador possível | GAP (risco, não coberto por teste) | sem rota de retorno; contrato §7 |
| Logout / transferência | Não há teste de logout com pendente existente | GAP de cobertura | ausente em `conv12-pending.test.ts` e no E2E |
| Migration fresh / upgrade | Fresh e upgrade declarados 11/11; logs com hash conferido | OK no registro; não reexecutado | `artifacts/qa/…/logs/focal-*.txt` |
| Migration fresh / upgrade | `db-checks` tem 4 verificações (RLS, DELETE negado, UPDATE de visibilidade negado, status no contrato) | GAP (cobertura) | `db-checks.ts:245–251` |
| Migration fresh / upgrade | Grant de `UPDATE` em `note` não verificado em db-checks | GAP (menor) | `0054:61–62` |
| UI desktop / mobile | Modal "Enviar para pendentes" com radio, observação com `maxLength=300` | OK | `ConvPendentes.tsx:144–168` |
| UI desktop / mobile | Copy do modal diz "Qualquer agente da fila … pode retomar", mas `mine` não vê e agentes sem acesso ao canal também não | **GAP de copy** (item enviado pelo coordenador) | `ConvPendentes.tsx:157` |
| UI desktop / mobile | Barra de retomada desabilitada com janela fechada e texto de gate | OK | `ConvPendentes.tsx:206–215` |
| UI desktop / mobile | Mobile 390×844 sem rolagem horizontal | Declarado; evidência `results.json` `overflowPx: -15` | não reexecutado |
| Evidências | Pacote com manifesto válido | OK | §2 |
| Evidências | Fontes com hash conferido | **BLOQ**: 1 de 14 diverge | §4, B1 |

## 4. Riscos reproduzíveis e priorizados

### B1 · Bloqueante · Snapshot de teste sem evidência correspondente
- Arquivo: `backend/test/conv12-pending.test.ts` (hash atual `1d4ecf3fdc35faa461aa727c977044b82d925c0975271b09d8c9887cb35be8ee`; QA §6 registra `9d618e8d787fdd5461a3202c48332e7e6859de3ddac691fdd041cc2fdb251915`).
- Mtime 2026-12-10 13:47:18; logs de execução em 13:37–13:38.
- Consequência: não é possível afirmar que a focal 11/11 e a suíte 730/730 cobrem o teste atual.
- Ação recomendada: reexecutar focal fresh/upgrade e suíte com o snapshot atual, ou reverter a alteração e registrar o motivo no QA. Quem executa deve registrar os novos hashes.

### B2 · Bloqueante · Perdedor de corrida ou retomada repetida recebe 404 em visões não `all`
- Reprodução por leitura: pendência pública atribuída a A. B (visão `scope`) e C (visão `all`) enviam `POST /resume` quase ao mesmo tempo, ou C vence e depois B repete o pedido.
- Após o commit do vencedor, `status='em_atendimento'` e `assigned_user_id` é o vencedor. Em `levelSql`, `scope` exige `status='fila' OR assigned=uid OR pendPublica`, e `pendPublica` exige `status='pendente'`. Logo, B não vê a linha, e `conv-pending.ts:185` devolve **404**.
- Contrato (`LOCAL-CONV-PENDING.md` §3: "retomada de conversa que já não está em pendentes (inclui perdedor de corrida) → 409"; §5: "nunca 404 por reavaliação").
- Correção sugerida (para a task de correção, não feita aqui): decidir a ordem de checagem. Uma opção é verificar existência e visibilidade anterior ao estado (por exemplo, consultar a conversa sem o filtro de status antes de responder 409) ou ajustar o contrato e o texto do código. A escolha é de produto e precisa ser registrada.
- Teste a adicionar: corrida e repetição com visão `scope` e `group`.

### B3 · Alto · Entrada em pendente recusada na rota `simulated-reply`
- `app.ts:758–766` (`appendMessage`) exige `em_atendimento` mesmo para `direction='entrada'`. A rota `simulated-reply` (`app.ts:805–813`) então devolve 409 "Aceite a conversa antes de responder" em pendente.
- O canal simulado (`app.ts:1076–1081`) anexa sem mudar o estado. Há, portanto, duas rotas de entrada com comportamentos diferentes.
- Contrato §7: "Mensagem de entrada que chega a uma conversa pendente é anexada à mesma conversa e não altera o estado". A rota `simulated-reply` contraria o texto.
- Correção sugerida: alinhar a rota ao contrato ou corrigir o contrato, com teste.

### A1 · Alto (produção futura) · Entrada de contato com pendência privada de outro agente é recusada
- `app.ts:1040–1046`: se a conversa existe e não é visível para o ator, o canal responde 409 e a mensagem **não é gravada**.
- Hoje é só simulado, mas a regra gera perda de mensagem de contato quando houver canal real. Deve ficar explícito como limitação até a fatia de canal real.

### A2 · Médio · Pendência com janela fechada sem caminho de saída
- Pendência pública com janela de 24 h fechada não pode ser retomada. Não existe retorno à fila (contrato §7). Como o contato ainda tem protocolo aberto (CONV-05, `0054:43–45`), ele não ganha conversa nova até alguém retomar ou fechar, e encerrar exige `em_atendimento`.
- Consequência operacional: pendência pode ficar parada indefinidamente. Precisa de decisão de produto antes de uso real.

### A3 · Médio · Pendência "Do agente" de usuário desativado
- Sem rota de transferência ou retorno para pendentes. A pendência só é visível ao remetente. Se o usuário for desativado, a pendência fica invisível e não retomável. Não há teste.

### A4 · Médio · Copy da UI ultrapassa o comportamento
- `ConvPendentes.tsx:157`: "Qualquer agente da fila {queueName} pode retomar." O comportamento real exclui quem tem visão `mine` e quem não tem acesso ao canal. Correção de texto, sem mudança de regra. Não alterei o arquivo, conforme pedido.

### A5 · Médio · Observação de pendência pública visível a toda a fila
- `conv-pending.ts:127` e `app.ts:726`. É coerente com o contrato, mas significa que texto livre fica exposto a todos que veem a fila. Já listado no QA §5 como decisão de produto e retenção. Deve permanecer como pendência de decisão.

### A6 · Baixo · Cobertura de testes
- Sem teste para: logout com pendente; transferência e encerramento de pendente (409); `simulated-reply` em pendente; `GET /pendentes?scope=meus` para pública; visão `group`; retomada pela visão `mine`.
- Teste de logs (`conv12-pending.test.ts:409`) só vê logs já gerados nesse ponto.
- `db-checks` não confere `UPDATE` em `note` (migration `0054:61–62`).

### A7 · Baixo · Fixture E2E altera perfis de usuários-seed
- `tests/e2e/conv12-pendentes.fixtures.sql:17–21` muda `profile_id` de `agente.a` e `agente.b` e cria perfil "Agente com pendências (QA)" com `conv.transfer`. O guard é só um comentário ("nunca executar em banco com dados reais"). Não há verificação de nome do banco no próprio SQL. Recomendo guard explícito.

### A8 · Baixo · Capacidade de distribuição
- `distribution.ts:70`, `75` contam só `fila` e `em_atendimento`. Um agente com muitas pendências continua recebendo novas conversas. Decisão a registrar.

### A9 · Baixo · Constantes de teste
- `conv12-pending.test.ts:24–30` tem senha e chave fixas de teste (`qa-only`, `Buffer.alloc(32, 12)`). São sintéticas e não são dados reais. Registro apenas para conferência.

## 5. Itens enviados pelo coordenador (mensagem `msg_34e3e3629490`)

1. **Copy do modal.** Confirmado: `ConvPendentes.tsx:157` promete mais do que a regra entrega (ver A4). Recomendo texto como "Qualquer agente com acesso a esta fila e canal, exceto quem vê só as próprias conversas, pode retomar." Não alterado.
2. **Matriz de Master/Agente/Supervisão e `conv.transfer`.** Registrado como follow-up separado, conforme pedido: `task_d3b2d029dcf5`. Não é defeito do CONV-12 atual. O comportamento atual (Master sem `conv.transfer` recebe 403) segue o contrato e o QA §4.

## 6. Blockers restantes, por prioridade

1. **B1**: reexecutar focal e suíte com o snapshot atual, ou explicar e reverter a alteração de `conv12-pending.test.ts`. Registrar hashes.
2. **B2**: corrigir o 404 de perdedor em visões não `all` (ou alterar o contrato, com decisão registrada) e cobrir com teste de corrida em `scope`/`group`.
3. **B3**: alinhar `simulated-reply` em pendente ao contrato §7, ou corrigir o contrato.
4. **A2 e A3**: decisão de produto sobre saída de pendência com janela fechada e de usuário desativado.
5. **A4**: ajustar a copy do modal.
6. **A1, A5, A8**: registrar como decisões ou limitações.
7. **A6, A7**: cobertura e guard de fixture.

## 7. Limitações desta revisão

- Não reexecutei nada. Os resultados de teste são os declarados nos logs, e a validade deles depende de B1.
- Não avaliei a suíte inteira linha a linha. A revisão cobriu os arquivos da CONV-12 e os pontos de integração (`app.ts`, `dashboards.ts`, `distribution.ts`, `Atendimento.tsx`, `ConvPendentes.tsx`).
- A UI foi lida pelo código, não pelo navegador. Os screenshots não foram abertos.
- Lida a REC §1 CONV-12 (`docs/product/recursos-e-configuracoes.md:479–485`). O aditivo de decisões (`DECISIONS-DELEGATED-2026-12-08.md`) não foi lido diretamente; usei o contrato local, que o cita, como referência.

## 8. Aderência à REC §1 CONV-12 (lacunas declaradas)

A REC pede: botão "Enviar para pendentes"; "A pendência é de quem?" com Do agente ou Pública mais observação; campo opcional **Lembrar em** com alerta no sino; aba Pendentes com filtros Todas/Do agente/Públicas e escopo Todos/Meus; retomada pelo ✓; e, com janela de 24 h fechada, **retomada exige template**.

- Atendido: botão, escolha de tipo, observação, aba com filtros e escopo, retomada.
- **Não atendido, declarado como fora do escopo desta fatia:** "Lembrar em" e alerta no sino. O contrato §7 registra a exclusão.
- **Não atendido, declarado como fora do escopo:** template com janela fechada. A implementação bloqueia a retomada com gate (`window_closed`), sem template. O contrato §7 registra a exclusão.
- Como a REC marca CONV-12 como **Validado**, essas exclusões precisam de aceite explícito do coordenador ou de decisão de produto. Não é defeito de código, mas é lacuna de aderência à REC.
- Copy "Pública (qualquer agente da fila retoma)" está alinhada à REC, mas o comportamento real é mais restrito (ver A4).
- Nenhuma conclusão sobre production readiness. A fatia é local, com dados sintéticos e sem canal real.
