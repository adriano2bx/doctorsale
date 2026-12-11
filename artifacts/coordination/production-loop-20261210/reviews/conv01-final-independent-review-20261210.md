# Revisão independente final · CONV-01 · fatia local (devolução à fila na linha do tempo após logout)

- Data: 2026-12-10 (horário de Brasília, UTC-3)
- Task: `task_5b385bf9fda4` · Dispatch: `ctx_877e43d596c1`
- Revisor: worker de revisão final, somente leitura. Nenhum código, teste, migração, documento, manifesto, banco, contêiner, permissão ou mensagem foi tocado. Este é o único arquivo criado.
- Parecer inicial preservado, sem edição: `artifacts/coordination/production-loop-20261210/reviews/conv01-timeline-independent-review-20261210.md`

## Veredito

**ACCEPT WITH GAPS**, para a fatia local do CONV-01 (migração 0053, rota `POST /api/auth/logout` com `devolver_fila`, timeline e exibição visual). Os 13 casos focais passam nos dois bancos, o código não mudou desde 12:37, e os hashes e manifestos conferem comigo.

Duas ressalvas precisam ser corrigidas antes de citar as evidências:

1. **Regressão backend "719/719, 0 falhas" não se sustenta como está.** O TAP de aceite contém `not ok 104` (suíte CONV-10, `hookFailed`, `permission denied to set parameter "session_replication_role"`), e o relatório diz "0 falhas, sem skips". Isso não invalida os 13 casos do CONV-01, mas o relatório de regressão precisa ser corrigido antes de ser citado como limpo.
2. **O status do G4 está divergente entre documentos.** O relatório de gaps (12:54) ainda diz "Aberto". O relatório de navegador (12:45), o `cleanup.txt` dele, o `TRACKING.md` e o `PROJECT_STATE.md` dizem que o contêiner foi identificado e removido. Os dados que eu li sustentam o fechamento (ver G4 abaixo).

Não declaro o módulo Conversas nem a produção global prontos. O `TRACKING.md` e o `PROJECT_STATE.md` mantêm CONV-01 como PARCIAL, e este parecer concorda com isso.

## O que foi executado por mim e o que é alegado

**Executado por mim, só leitura:**
- Recalculei SHA-256 e bytes dos 31 arquivos de `conv01-logout-disposition-followup-20261210/manifest.json`, a partir da raiz do repositório: **31/31 OK**, schema 2.
- Recalculei SHA-256 de `backend/src/app.ts` (`d59af677…`), `backend/test/conv01-logout-disposition.test.ts` (`525280cb…`), `backend/migrations/0053_…sql` (`b6a64ee9…`), do mockup (`beaf9f87…`) e de `tests/e2e/conv01-logout-disposition-ui.test.mjs` (`2db7cd99…`). Todos batem com `hashes-post-rodada-gaps.txt`.
- Validei `manifest.json` de `conv01-logout-disposition-browser-followup-20261210` (16 arquivos) e de `conv01-timeline-browser-display-20261210` (13 arquivos): **29/29 OK**.
- Validei `MANIFEST.sha256` de `conv01-backend-after-review-tests-20261210` com `sha256sum -c`: **exit 0**, todas as entradas OK.
- Li o `cleanup.txt` de cada pacote, o `logs/12-manifest-validation.txt` do pacote principal (`validacao sha256sum exit=0`), e os logs 00, 05, 06, 07, 10 e 11 do pacote principal.
- Li o TAP do aceite (`logs/backend-test-optin.tap`) e o de controle (`logs/backend-test-noopt.tap`): contagens do rodapé, linhas de `not ok`, e os 13 subtestes do CONV-01 (`logs/backend-test-optin.tap:618–699`).
- Li o código de rota de logout (`app.ts:494–549`), timeline (`app.ts:945–958`), transferência (`app.ts:2014` em diante), `db.ts:22–40`, `migrate.ts:70–77`, `server.ts:24`.
- Verifiquei contêineres com `docker ps -a` (somente leitura): **nenhum contêiner `conv01` existe mais**.
- Vi quatro capturas de tela (`desktop-master-timeline.png`, `mobile-master-timeline-scrolled.png` e outras) e os JSON de resultado.

**Alegado pelo pacote e não reexecutado por mim:** 13/13 e 47/47 nos bancos; typecheck e build exit 0; 719/719; os 9 casos de navegador; a timeline em desktop e mobile; a corrida em 10 rodadas por banco. Os logs que eu li são compatíveis com essas alegações, exceto onde indicado abaixo.

## Atomicidade, RLS/tenant, idempotência e concorrência

**Atomicidade: sólida (código lido).**
- Devolução, evento por conversa, auditoria por conversa, revogação da sessão e auditoria final de `logout` ficam no mesmo `withTenant` (`app.ts:503–545`). `withTenant` faz `BEGIN`, `set_config`, `COMMIT`, e `ROLLBACK` em erro (`db.ts:27–38`).
- A migração roda em `BEGIN`/`COMMIT` por migração, com `ROLLBACK` em erro (`migrate.ts:70–77`). `DROP`/`ADD` da constraint são atômicos.
- O teste de falha injetada (teste linhas 296–320, agora caso 8) força rollback depois de os eventos já estarem inseridos, porque o trigger só dispara no `INSERT` de `action='logout'`, que é a última escrita antes do commit.

**RLS e tenant: sólida, sem mudança desde o parecer inicial.**
- `conversation_events` tem `tenant_isolation` (`0002_security.sql:25–33`), e `doctorsale_app` tem só `SELECT, INSERT` (`0002:54`). A 0053 não altera grant nem política.
- O `INSERT` usa `p.orgId` da sessão (`app.ts:527–528`). A timeline exige `conv.view` e `visibility(...)` antes de listar (`app.ts:945–958`). Cross-tenant retorna 404 (teste, linha 226 e caso 7).
- Caso novo, o 403 sem `conv.view` (caso 11), confirma que a timeline não vaza itens para quem não tem a permissão, mesmo com o evento já gravado.

**Idempotência: sólida para os casos testados.**
- Advisory lock por usuário (`app.ts:503`), revalidação da sessão sob lock (`app.ts:504`) e `FOR UPDATE` ordenado por `id` nas conversas abertas (`app.ts:509`).
- Repetição sequencial (caso 4), concorrência com a mesma sessão (caso 5) e duas sessões válidas simultâneas (caso 12) geram um evento e uma trilha por conversa.

**Corrida logout × transferência: correta pela leitura do código, mas a ordem não é forçada.**
- A transferência faz `SELECT ... FOR UPDATE` na conversa (`app.ts:2020` aproximadamente) e checa `assigned_user_id === p.userId`. Não toma o advisory lock do usuário. A serialização entre as duas rotas depende só do lock de linha.
- Em `READ COMMITTED`, quem espera o `FOR UPDATE` reavalia o `WHERE` na versão nova da linha. Por isso, se a transferência commitar primeiro, o logout não encontra a conversa; se o logout commitar primeiro, a transferência vê `fila` e retorna 409. Esse é o raciocínio; o teste só verifica os estados finais.
- Ordem observada nas rodadas, somando os três pacotes: fresh 10/10 transferência primeiro (gaps); upgrade 9/10 transferência e 1 devolução (gaps); backend-after 9 transferidas e 1 devolvida. Ou seja, o ramo "devolvida primeiro" apareceu 2 vezes em 30 rodadas.
- Risco: um defeito específico do ramo "devolvida primeiro" passa com probabilidade não desprezível. Se a chance por rodada for cerca de 1/10, a chance de nenhum desses ramos em 10 rodadas é cerca de 35%. Por isso a cobertura desse ramo é probabilística, não garantida.
- Risco de deadlock: o logout trava as conversas em ordem de `id`, e a transferência trava uma conversa só. Não encontrei ciclo no código. Não verificado com teste de carga.

## Status por gap (G1–G8 do parecer inicial)

| Gap | Assunto | Status | Evidência e limite |
|---|---|---|---|
| G1 | REPORT divergente do manifesto | **Fechado** | Manifesto 31/31 OK, validado por mim. REPORT (5470 bytes em 12:55) e manifesto (12:55) batem. |
| G2 | Logs de typecheck e build vazios | **Fechado** | `logs/10` e `logs/11` têm comando e `exit=0`. A saída está vazia por design, não sem exit. Lido. |
| G3 | Logs de banco sem alvo | **Fechado** | Logs 01, 02, 03, 05, 06, 07 começam com `alvo: host=127.0.0.1 port=32792 db=…`, sem senha. Verificado. |
| G4 | Contêiner de proveniência incerta | **Fechado** (ver seção G4) | Browser `cleanup.txt`, timestamps e `docker ps` concordam. Relatório de gaps ainda diz "Aberto": precisa ser reconciliado. |
| G5 | Baseline Git de `app.ts` | **Aberto** (limita só proveniência) | Ver seção G5. |
| G6 | Teste de zero evento no 409 e de timeline sem `conv.view` | **Fechado nos testes** | Casos 10 e 11 passam nos dois bancos (`05`, `06`, backend-after `ok 10`, `ok 11`). |
| G6b | Renderização da timeline na interface | **Fechado por evidência de navegador, fora do repositório** | Capturas desktop e mobile, e JSON com `inViewport: true`. O roteiro oficial `tests/e2e/…ui.test.mjs` não cobre a timeline; o script de captura não está no repositório. |
| G7 | Duas sessões e corrida | **Parcial** | Caso 12 fechado. Corrida com invariantes, sem ordem forçada (ver acima). |
| G8 | Manifesto não cobre fontes | **Fechado** | Manifesto inclui `app.ts`, teste e migração, pelo caminho relativo; validado por mim. |

## G4 · proveniência do contêiner

- O contêiner `doctorsale-test-conv01-followup-20261210` foi criado às **12:42:55 (-03)**, porta `127.0.0.1:32790`, rótulo `com.doctorsale.test=true`. Esse é o dado que eu vi antes.
- O servidor de API do navegador (`logs/02-api-server.log` do pacote de navegador) subiu com pid 1728232 às **12:43:04 (-03)**, com o mesmo nome de contêiner em `DOCTORSALE_TEST_DB_CONTAINER`. A diferença de 9 segundos é compatível com a criação do contêiner antes do servidor.
- O `cleanup.txt` do navegador registra remoção com `docker rm -f` e "criado nesta execução; confirmado como próprio".
- Agora, `docker ps -a` não lista nenhum contêiner `conv01`. Portanto o contêiner não existe mais.
- Limite: a prova de "dono" vem do próprio relatório do worker de navegador. Eu não tenho acesso ao histórico de eventos do Docker para confirmar a criação de forma independente. Os horários batem, mas isso é corroboração, não prova de origem.

## G5 · baseline Git de `backend/`

- `backend/` é untracked (`git status` mostra `?? backend/`). Não há como provar, a partir de Git, como era `app.ts` antes de 12:37.
- Impacto: **limita a proveniência**, não o aceite técnico. O aceite técnico depende do código atual, que tem hash fixo (`d59af677…`), e dos testes executados contra ele. A alegação de que só `app.ts` e o teste mudaram depende do relato dos autores. Isso precisa ficar explícito como "não verificado" no fechamento.

## Cobertura visual

- Desktop (1440×900): timeline com três itens, "Devolvida à fila ao sair" com nome do ator e data. Capturas `desktop-master-timeline.png`. Verifiquei visualmente.
- Mobile (390×844): cinco itens, rolagem necessária. `uiRect.inViewport = true` depois de rolar. Capturas `mobile-master-timeline-scrolled.png` e `mobile-master-timeline.png`.
- Sem permissão: API 403 em `GET /api/conversations/:id/timeline` e em `GET /api/conversations`, e UI com "Permissão insuficiente" e zero itens. Captura `desktop-sem-conv-view.png`.
- Limites: uma só engine (Chrome headless), duas viewports, sem leitor de tela, sem teste de contraste. Usuário sem `conv.view` foi criado por SQL direto no banco descartável, não por fluxo de produto (declarado no relatório).
- Observação: a tela mostra a "Entrada" com "Canal simulado" e o nome "Agente Demonstrativa A". São dados sintéticos.

## Privacidade e `actorName`

- A timeline já expunha `actorName` (`app.ts:955–958`), e o contrato `docs/contracts/MVP-LOCAL-HTTP.md:110` já documenta `actorName` para `conv.view`. O que é novo é o kind `logout_returned_to_queue`, que passa a registrar quem devolveu a conversa.
- O nome é de funcionário, não de paciente nem de contato. O rótulo é fixo. Sem texto de mensagem.
- **Ponto de atenção:** a decisão "manter `actorName` como atribuição auditável dentro do `conv.view`" aparece em `TRACKING.md:5` e `PROJECT_STATE.md:29` como **"decisão local de implementação"**. Não encontrei essa decisão em `docs/product/`. O `AGENTS.md` pede que propostas não sejam convertidas em requisitos aprovados. Por isso, a decisão deve ser lida como proposta até aprovação do responsável de produto. Não verifiquei um "gap map" separado; se ele existir, não o li.
- Logs: busca por `password`, `cookie`, `secret`, `token` nos logs de API e preview retornou zero (relatório de navegador). Não reexecutei essa busca.

## Riscos específicos pedidos

**`ERR_ABORTED` (não determinado).**
- Ocorrências: 3 `POST` no observador (`console-network-observer.json`, `failedRequests`) e 2 `POST /api/auth/logout` no navegador de timeline (`timeline-browser-results.json`).
- O log do servidor registra resposta `204` ou `409` para os logouts. Ou seja, o servidor respondeu e o cancelamento foi do lado do cliente.
- A causa não foi identificada. Hipóteses plausíveis (navegação após logout) não foram testadas, e não consigo correlacionar cada `ERR_ABORTED` a um logout específico no log do servidor.
- Impacto: o estado no banco foi verificado após cada fluxo, então o risco de estado inconsistente é baixo. O risco que resta é de experiência ou de telemetria: a interface pode não ter recebido a confirmação de devolução. Classifico como **não verificado**, não como defeito.

## Limitações remanescentes e itens não verificados

1. **Regressão backend com CONV-10 em `not ok`.** Não verifiquei a causa. Pelo TAP, a falha é no `before`/`after` da suíte CONV-10 (`conv10-account-manager-routing.test.ts:52`, `SET LOCAL session_replication_role = replica`), que exige privilégio que o papel de teste não tem. Os 14 subtestes de CONV-10 aparecem como `ok`. O exit 0 do `npm test` não é explicado pelo TAP. Não verificado se o problema é do ambiente ou do teste.
2. **Ordem da corrida não forçada.** Recomendo uma forma determinística de forçar cada ordem (por exemplo, segurar um `FOR UPDATE` numa transação de administração e liberar no momento certo).
3. **API exposta na rede local durante as execuções de navegador.** `server.ts:24` faz `app.listen({ host: '0.0.0.0' })`, e o log mostra o endereço `192.168.18.240:3000` (`logs/02-api-server.log` e `logs/01-api-server.log`). As execuções usaram credenciais sintéticas e `SIMULATED_CHANNEL=1`. Isso não é dado real, mas é exposição de serviço. Os relatórios disclosam, mas não corrigiram. Recomendo rodar QA com bind em `127.0.0.1`.
4. **Frontend não lido** por mim. A alegação de "sem alteração de frontend" não é verificável, porque `frontend/` é untracked.
5. **Suíte completa do backend com opt-ins**: exit 0 alegado, mas com o `not ok` acima. Não reexecutei.
6. **Typecheck não cobre o teste.** O relatório diz que `tsconfig.json` cobre só `src/**/*.ts`. Não verifiquei o `tsconfig.json`.
7. **Sete testes do login-throttle** ficam `skipped` sem as variáveis de opt-in (controle). Não é problema do aceite, mas o relatório do controle precisa dizer isso.
8. **Visual fora do repositório.** Os scripts de captura estão em `scripts/` dentro dos pacotes de QA, não no repositório. Não é reproduzível a partir do repositório.
9. **Sem teste de deadlock nem de carga.**

## Status final

- **Fatia local CONV-01:** ACCEPT WITH GAPS. Os gaps que restam são 2 (ressalvas de evidência) mais 5 (limites de cobertura e de proveniência), listados acima.
- **Módulo Conversas:** não pronto. Este parecer não o declara pronto.
- **Produção global:** não pronta. Este parecer não a declara pronta.
- **CONV-01 completo:** não. Continua PARCIAL, como em `TRACKING.md`.
- **Nenhum commit, push, deploy, permissão, credencial ou mensagem externa.** Nenhum recurso de outro worker foi tocado.
