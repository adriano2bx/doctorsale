# QA · Configurações › Usuários e Acesso (fatia local)

Escopo: REC §9 item 2 e §11; PROP C-01, C-02, C-12, C-14, C-15; PRM-R1, R2, R4 e C-15 (permissão sensível). Dados sintéticos apenas.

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

Falhas não relacionadas a esta fatia, todas de ambiente:
- `dados persistem após reinício de db e api`: exige reinício de containers via Compose; não executado.
- `perder a fila ou o canal remove a conversa atribuída`: executa SQL via `docker compose exec db` no stack existente. Mesma lógica passou no banco descartável (1/1).
- `a interface é servida na mesma origem com CSP`: depende do proxy web da porta 18080, que não foi reconstruído.
- `perder a fila ou o canal remove a conversa atribuída`: a rodada posterior do coordenador apontou que o teste antigo usava `docker compose exec db` independentemente de `BASE_URL`; as chamadas da API ficaram no banco descartável, mas o SQL atingiu o Compose principal. O `finally` restaurou o vínculo da fila e do canal esperados, confirmado por consulta de contagem `1|1`. O teste agora recusa executar sem um container descartável explicitamente rotulado e sem persistência.
- `a interface é servida na mesma origem com CSP`: não entra na validação isolada de API, porque depende do proxy web. A rodada do worker confirmou navegação no browser sem erro; revisão visual independente em viewport móvel segue pendente.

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
- PRM-R5 a R9: propostas, não promovidas. Busca de contatos por nome e telefone não passa pela visão (comportamento anterior, sem alteração). Derrubada de sessão (R8) não existe; a mudança vale na próxima requisição, sem revogar sessão aberta. Redistribuição na inativação (R9) não existe. Delegação geral de R6 não é imposta, só as regras de Master. **Consequência:** um perfil com `access.manage` pode conceder permissões do catálogo que seu ator não possui; resolver R6 é gate obrigatório antes de operação real, sem tratar a regra como aprovada por este relatório.
- Auditoria (R7): `access_user_updated`, `access_profile_*`, `access_group_*` e `conversation_transferred` são gravadas em `audit_events`; não há tela de auditoria.
- O caminho positivo de `transfer-targets` ainda não está coberto (exige um agente com `conv.transfer`). A API agora serializa atualizações de acesso com advisory transaction lock por organização. A regressão `tests/e2e/last-master-concurrency.test.mjs` passou em banco temporário descartável: duas remoções simultâneas retornaram uma atualização e um `409 last_master`, mantendo um Master ativo. Evidência: execução independente do coordenador, 2026-12-04, junto com `sobre-empresa`, `acesso-usuarios` e `scope-loss` (28/28).
- Verificação adicional do coordenador em 2026-12-04: `backend/npm test` 17/17 e `npm run typecheck` aprovados após endurecer a validação do formato do hash scrypt. Essa alteração não escolhe o algoritmo de senha de produção; a decisão local continua provisória e o gate P0 de produção permanece.

## Incidente de ambiente (registrado)
Durante a depuração, scripts de diagnóstico sem `BASE_URL` atingiram o stack existente (porta 18080) em vez do banco descartável. Efeito: três conversas sintéticas foram criadas (uma aceita) na organização de demonstração do stack existente, e algumas chamadas de transferência retornaram 404. Nenhum volume, container ou configuração foi alterado. As conversas sintéticas não foram removidas, por não serem de propriedade desta tarefa.

## Ambiente descartável
Container `ds-acesso-test` (imagem `postgres:16-alpine`, sem volume, porta 127.0.0.1:55432), bancos `doctorsale_e2e` e `doctorsale_up`, API de teste em 18181, Vite e proxy de scratchpad. Removidos ao fim da tarefa.
