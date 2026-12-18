# QA · Configurações › Usuários e Acesso (fatia local)

Escopo: REC §9 item 2 e §11; PROP C-01, C-02, C-12, C-14, C-15; PRM-R1, R2, R4, R6, R8, R9 e C-15 (permissão sensível). Dados sintéticos apenas.

## Evidência executada

| Verificação | Resultado |
|---|---|
| `backend` typecheck e testes unitários | aprovado (9/9) |
| `frontend` typecheck e build | aprovado; build gerada só no scratchpad, `frontend/dist` mantido como estava |
| Migração em banco novo (0001–0004) e seed sintético | aprovado |
| Migração sobre dados no formato anterior (0001–0003 + usuários e conversas sintéticos) | aprovado; backfill: Master, Agente, Agente (consulta) e Supervisão recebem as permissões efetivas anteriores; 1 conversa, 1 mensagem, 6 vínculos de canal e 6 de fila preservados |
| `tests/e2e/acesso-usuarios.test.mjs` (novo) | 17/17 |
| Suíte E2E inteira no banco descartável | 43/46 |
| Navegador (Chrome, Playwright de outro projeto usado só para leitura): login, grupo criado e salvo, recarga e persistência, lista de usuários | aprovado; sem erros de página |
| Validação independente posterior (coordenador): backend unitário 9/9, build/typecheck e frontend build | aprovado |
| Revisão de segurança posterior (2026-12-04): senha scrypt aceita somente parâmetros, salt e hash no formato fixo gerado pela aplicação; rejeita custos arbitrários antes de chamar scrypt | typecheck aprovado; suíte backend atual 17/17 |
| Validação independente posterior: `acesso-usuarios`, jornada, dados sensíveis e perda de escopo em Postgres temporário com API isolada | 38/38; inclui guarda contra perder `access.view` mantendo `access.manage` |
| Proteção do teste de perda de escopo | exige `DOCTORSALE_TEST_DB_CONTAINER` com prefixo `doctorsale-test-`, rótulo `com.doctorsale.test=true`, DB em tmpfs e apenas secrets em bind somente leitura; sem configuração, o teste é ignorado e nunca usa o Compose principal |

## Atualização PRM-R6/R8/R9 · 2026-12-12

- `backend` typecheck aprovado; `backend/test/access-routes.test.ts`: 28/28. Integração `backend/test/access-session-revocation-integration.test.ts`: 9/9 em PostgreSQL 16 descartável, com migrations `0001`–`0061`, executada com Node 22.23.4 e papel runtime `doctorsale_app`.
- PRM-R9: destino ausente ou inelegível não altera status nem dono do Flow; destino válido devolve conversas em atendimento/pendentes à fila, resolve pendência sem conservar a nota, redistribui Flows e tarefas abertas, grava timeline/auditoria e faz a sessão do usuário inativo receber 401 na próxima chamada.
- Perfil: desativação ou remoção de `conv.view`/`flow.view` é recusada com 409 se usuários ativos daquele perfil ainda tiverem conversas, Flows ou tarefas abertas (`profile_work_reassignment_required`). A orientação é inativar usuários individualmente pela rota que executa o handoff. Integração confirmou ausência de alteração ao receber esse 409.
- Frontend: typecheck e build Vite aprovados em diretório temporário, usando dependências já existentes de outro checkout cujo `package-lock.json` tem SHA-256 idêntico; `frontend/dist` não foi alterado. Permanece aviso de chunk JavaScript maior que 500 kB.
- Os bancos descartáveis e segredos temporários foram removidos ao fim da execução. Não foram acessados nem alterados serviços/contêineres da avaliação ou produção. Esta rodada não testa integração real, uso de dados reais, aceite do cliente nem prontidão global.
- Verificação integrada em projeto Compose exclusivo `doctorsale-firstclient-20261212`: 69/69 db-checks; E2E selecionado 81 pass, 0 fail, 2 skips; persistência 1/1; readiness 503/200; varredura sensível 0. Evidência bruta sanitizada: `artifacts/qa/20261212T212313Z/`. Contêineres, redes, volumes e segredos temporários foram removidos. A verificação não incluiu browser visual nesta rodada.

Falhas não relacionadas a esta fatia, todas de ambiente:
- `dados persistem após reinício de db e api`: exige reinício de containers via Compose; não executado.
- `perder a fila ou o canal remove a conversa atribuída`: executa SQL via `docker compose exec db` no stack existente. Mesma lógica passou no banco descartável (1/1).
- `a interface é servida na mesma origem com CSP`: depende do proxy web da porta 18080, que não foi reconstruído.
- `perder a fila ou o canal remove a conversa atribuída`: a rodada posterior do coordenador apontou que o teste antigo usava `docker compose exec db` independentemente de `BASE_URL`; as chamadas da API ficaram no banco descartável, mas o SQL atingiu o Compose principal. O `finally` restaurou o vínculo da fila e do canal esperados, confirmado por consulta de contagem `1|1`. O teste agora recusa executar sem um container descartável explicitamente rotulado e sem persistência.
- `a interface é servida na mesma origem com CSP`: não entra na validação isolada de API, porque depende do proxy web. A rodada do worker confirmou navegação no browser sem erro; revisão visual independente em viewport móvel segue pendente.

## Atualização CONV-25 · permissão independente · 2026-12-12

- Migration `0063_personal_quick_reply_permission.sql` adiciona `conv.personal_quick_replies.manage`, aprovada em PROP §3.5. Gestão de respostas é separada de `conv.message`; inserir no composer ainda exige `conv.message`. Master pode conceder a chave e nenhum outro perfil recebe grant automático.
- E2E integrado: usuário com a chave consegue CRUD pessoal sem `conv.message`; `conv.message` sozinho recebe 403; isolamento por usuário/tenant e concessão Master cobertos. O smoke Chrome confirmou também a UI de perfil sem `contact.read` nem `conv.message`, botão/modal visíveis e “Inserir” ausente.
- O mesmo smoke descobriu e a mudança corrigiu uma promessa não tratada ao receber 403 do endpoint de contato; a interface agora mostra estado neutro. Resultado final do browser: zero exceções. Ver `docs/qa/CONV25-PERSONAL-QUICK-REPLY-PERMISSION-20261212.md`.
- Stack isolado após migrations `0001`–`0063`: db-checks 75/75; E2E 81 pass, 0 fail, 2 skips; persistência 1/1; readiness 503/200; log scan 0. Build API/web aprovado. Todos os recursos temporários foram removidos; nenhum serviço preexistente alterado.

## Bugs encontrados e corrigidos nesta rodada
- GRANT ausente: `conversation_hidden` sem `DELETE`; a transferência para agente falhava. Corrigido na 0004 e validado.
- Transferência de Master: a permissão `conv.transfer` não era concedida por padrão em 0004. 0055 concede a Master existente e, prospectivamente, aos perfis padrão Master, Agente e Supervisão de novas organizações. 0056 identifica perfis canônicos novos com chave estável; por segurança, Agente e Supervisão de organizações existentes permanecem sem concessão automática quando sua identidade é ambígua. A concessão deve ser explícita após revisão do perfil.
- Auto-bloqueio: a API agora recusa trocar o próprio perfil por outro que tenha `access.manage` sem `access.view`; teste E2E confirma que a sessão mantém ambas as permissões.

## Decisões e divergências (sem default silencioso)

Aplicadas, com base aprovada:
- C-01 (três camadas), C-14 (Equipe define "Do meu grupo"), C-12 decisão A, C-15 (permissão sensível separada), PRM-R1, R2 e R4.
- REC §9 item 0: perfil Master fixo; só o Master concede ou retira o perfil Master; sempre resta um Master ativo (`last_master` implementado, não exercitado).

Interpretações que precisam de confirmação:
- "Todos (da organização)" foi implementado como "Todos dentro dos canais e filas do escopo, salvo as exceções `channels.view_all` e `queues.view_all`". O texto aprovado não resolve a colisão com PRM-R1 e R2.
- Decisão A aplica-se mesmo a quem tem exceções de escopo (ex.: Supervisão). O texto não diz se a exceção prevalece.
- "Do meu grupo" inclui também itens de fila dentro do escopo.
- Master existente e perfis padrão criados em organizações novas recebem `conv.transfer` conforme 0055/0056. Agente e Supervisão de organizações já existentes permanecem fail-closed quando não puderem ser identificados com segurança; o administrador pode conceder a permissão explicitamente após revisão. `channels.view_all` e `queues.view_all` continuam concedidos apenas ao Master e só via trigger de inserção de Master. A concessão de `conv.transfer` a perfis customizados é decisão da organização.
- Perfil inativo não concede permissão (campo `active`). C-07 diz "inativar", e a implementação segue esse termo.

Pendentes (não implementados):
- Permissão sensível (`contact.sensitive.read`): mantida para Master e Agente, como no MVP anterior. Não há matriz aprovada de quem a recebe; perfis novos não a recebem por padrão. A decisão de produto segue pendente.
- Cadastro de usuário e convite por e-mail: fora desta fatia (proibido enviar e-mail; senha inicial não decidida).
- Perfis sem matriz aprovada (Administrador, Gerente, Profissional de agenda, Analista, Financeiro): não criados.
- Nome "Supervisão" mantido (o texto de proposta usa "Supervisor").
- Prévia "O que este usuário vê" (§11.5): não implementada.
- Visão de Contatos, Flows, Agendas e demais módulos: não implementada; só a visão de Conversas tem efeito.
- PRM-R5 e R10 seguem incompletos. R6 continua sem matriz completa por papel/módulo. PRM-R8 (revogação administrativa) e R9 (handoff de trabalho ao inativar usuário) receberam implementação local e evidência acima, mas continuam derivados de proposta na fonte e não são publicados. Busca de contatos por nome/telefone não passa pela visão.
- Auditoria (R7): `access_user_updated`, `access_profile_*`, `access_group_*` e `conversation_transferred` são gravadas em `audit_events`; não há tela de auditoria.
- O caminho positivo de `transfer-targets` ainda não está coberto (exige um agente com `conv.transfer`). A API agora serializa atualizações de acesso com advisory transaction lock por organização. A regressão `tests/e2e/last-master-concurrency.test.mjs` passou em banco temporário descartável: duas remoções simultâneas retornaram uma atualização e um `409 last_master`, mantendo um Master ativo. Evidência: execução independente do coordenador, 2026-12-04, junto com `sobre-empresa`, `acesso-usuarios` e `scope-loss` (28/28).
- Verificação adicional do coordenador em 2026-12-04: `backend/npm test` 17/17 e `npm run typecheck` aprovados após endurecer a validação do formato do hash scrypt. Essa alteração não escolhe o algoritmo de senha de produção; a decisão local continua provisória e o gate P0 de produção permanece.

## Incidente de ambiente (registrado)
Durante a depuração, scripts de diagnóstico sem `BASE_URL` atingiram o stack existente (porta 18080) em vez do banco descartável. Efeito: três conversas sintéticas foram criadas (uma aceita) na organização de demonstração do stack existente, e algumas chamadas de transferência retornaram 404. Nenhum volume, container ou configuração foi alterado. As conversas sintéticas não foram removidas, por não serem de propriedade desta tarefa.

## Ambiente descartável
Container `ds-acesso-test` (imagem `postgres:16-alpine`, sem volume, porta 127.0.0.1:55432), bancos `doctorsale_e2e` e `doctorsale_up`, API de teste em 18181, Vite e proxy de scratchpad. Removidos ao fim da tarefa.

## PRM-R8 · revogação administrativa de sessões · 2026-12-12

Implementação local nesta branch: `POST /api/access/users/:id/revoke-sessions`, sem corpo, revoga as sessões ativas do alvo somente na organização do ator e retorna a contagem. Requer `access.manage`; somente Master pode revogar sessões de outro Master; autoalvo retorna 409 para preservar a sessão do operador. A UI confirma a ação e só a oferece para outros usuários dentro do escopo permitido. Um evento de auditoria registra ator, usuário-alvo e quantidade, sem nome, e-mail ou token. A migration aditiva `0061_admin_session_revocation.sql` fornece `session_revoke_user_sessions` como função `SECURITY DEFINER`, restringe a chamada ao `app.org_id` transacional e concede somente `EXECUTE` ao runtime. O papel `doctorsale_app` continua sem `UPDATE` na tabela `sessions`.

**Verificação local:** `backend/test/access-routes.test.ts` passou 28/28 via Fastify inject e pool PostgreSQL sintético. A cadeia de migrations `0001`–`0061` foi aplicada em PostgreSQL 16 descartável/tmpfs; `backend/test/access-session-revocation-integration.test.ts` passou 7/7 com o papel real `doctorsale_app`: sessões ativas revogadas, expiradas preservadas, tokens negados, auditoria mínima, repetição idempotente, grants restritos, perda imediata de permissão na sessão aberta, isolamento entre tenants, bloqueio de escalada de permissões/visão e proteção do usuário Master. `db-checks` passou 69/69. `scripts/verify-local.sh`, em Compose, volumes e porta exclusivos, passou E2E com 81 aprovados, 0 falhas e 2 skips declarados; persistência 1/1, readiness 503/200 e varredura de logs 0; evidências em `artifacts/qa/20261212T201155Z/`. A conta Agente da organização sintética `clinica-demo` recebe grant explícito de `contact.sensitive.read` apenas para cobrir jornadas positivas de QA; tenants novos continuam negando por padrão. QA visual com Chrome/Playwright confirmou a ação no fluxo da interface e verificou 401 para a sessão sintética encerrada; captura `artifacts/qa/prm-r8-browser-20261212/revocation-success.png`. Backend/frontend typecheck e builds passaram; o bundle final permanece acima de 500 kB. `backend/dist` e `frontend/dist` não foram tocados. Regressão backend total com Node 22.23.4 e PostgreSQL 16 descartável: 843/850, sete skips declarados, zero falhas; o teste separado de bootstrap/recuperação passou 15/15 em outro cluster descartável. O SIGSEGV anterior ocorreu sob Node 20, incompatível com `engines.node >=22`. Contêineres e volumes temporários foram removidos. Nenhuma sessão real foi alterada; código ainda não publicado.


## PRM-R9 e convites locais · atualização 2026-12-12

- PRM-R9: inativação devolve conversas abertas/pendentes à fila e transfere Flows e tarefas abertas para usuário ativo autorizado; as mudanças são transacionais, auditadas e registradas no histórico. Perfil que perderia acesso operacional não pode ser alterado com trabalho aberto. Integração PostgreSQL 16 descartável: 9/9 na primeira rodada; incorporada à repetição combinada 10/10.
- Onboarding técnico: `POST /api/access/invitations`, `GET /api/access/invitations`, `POST /api/access/invitations/:id/revoke` e `POST /api/auth/invitations/redeem`; token de uso único/24h, hash apenas no banco, Master proibido como perfil convidado, senha definida pela pessoa, limites 20 convites/hora por administrador, 100 pendentes por organização e cinco tentativas de resgate por convite. A interface mostra o link uma vez e permite copiá-lo.
- Integração final em banco PostgreSQL 16 descartável, `doctorsale_app`: **10/10** incluindo handoff, convites, ausência de token na listagem, ativação, replay e revogação. Typecheck de backend/frontend e `git diff --check` passaram. Migration aplicada: `0062_user_invitations.sql`.
- **Limites:** o sistema não envia e-mail nem comprova por conta própria o endereço. Administrador deve entregar o link somente ao endereço indicado por canal corporativo aprovado e confirmar a identidade pelo processo da organização. Não houve teste de browser nesta atualização. Funcionalidade local não representa aceite de produto nem prontidão para dados reais; nenhuma publicação/deploy foi feita.
