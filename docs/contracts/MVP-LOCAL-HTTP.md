# Contrato HTTP local · MVP DoctorSale (Saúde, dados sintéticos)

**Status:** contrato **de implementação local** para o MVP sintético. Não é contrato de produção nem API aprovada. Não substitui as decisões pendentes de `docs/architecture/MVP-LOCAL-PLAN.md` (P-01 a P-20) nem as fontes de `docs/product/`.
**Base pública:** `http://127.0.0.1:18080` (serviço `web`, nginx). O navegador chama `/api/...` na **mesma origem**; o proxy encaminha para a API interna (`api:3000`). A API não é publicada no host.
**Formato:** JSON UTF-8. Datas em ISO 8601 UTC. Identificadores são UUID v4.

## 1. Erros

Todas as respostas de erro têm este formato; `details` é opcional e só aparece quando necessário para uma ação segura da interface:

```json
{ "error": { "code": "snake_case", "message": "texto em português, sem dado pessoal", "details": {} } }
```

| HTTP | `code` | Quando |
|---|---|---|
| 400 | `validation_error` | Campo ausente, tipo ou limite inválido |
| 400 | `reason_required` | Encerramento sem motivo |
| 401 | `invalid_credentials` | Login inválido (mensagem genérica, sem distinguir usuário/organização) |
| 401 | `unauthenticated` | Sem sessão válida, expirada ou revogada |
| 403 | `forbidden` | Sessão válida sem a permissão necessária |
| 403 | `sensitive_forbidden` | Leitura ou escrita de dado sensível sem `contact.sensitive.read` |
| 403 | `origin_denied` | Mutação com `Origin` diferente da origem pública, ou `Sec-Fetch-Site` cross-site |
| 404 | `not_found` | Recurso inexistente **ou fora do escopo do usuário** (não diferencia, para não revelar existência) |
| 409 | `conversation_not_available` | Aceite ou ação em conversa que já não está no estado esperado |
| 409 | `version_conflict` | `expectedVersion` diferente da versão atual (requisição) |
| 409 | `duplicate_contact` | Telefone, CPF ou e-mail Individual repetido na organização, em criação ou edição de contato; no cadastro, quando há `contact.read`, `error.details` contém `contactId`, `fullName` e `matchField` para abrir o registro existente |
| 415 | `unsupported_media_type` | Mutação sem `Content-Type: application/json` |
| 429 | `too_many_attempts` | Tentativa de login ocupada ou limite atingido; resposta e código não distinguem existência de conta |
| 503 | `unavailable` | Readiness, storage do limite de login ou saturação de chaves indisponível |
| 503 | `channel_not_configured` | `POST /api/conversations/:id/messages` sem canal de envio configurado (fail-closed): nada é gravado nem confirmado. Ver §4, Filas e conversas |

## 2. Sessão e segurança de requisição

- **Login** cria um token opaco de 32 bytes aleatórios. No banco fica apenas o SHA-256 do token.
- Cookie: `ds_session=<token>; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`. Inclui `Secure` quando `NODE_ENV=production`. Local em HTTP, `Secure` fica ausente por design.
- **Origem pública (`PUBLIC_ORIGIN`)**: `loadAppConfig` valida a origem na forma exata do cabeçalho `Origin` e não normaliza entrada inválida; a API não inicia com valor inválido.
  - `NODE_ENV=production`: aceita somente `https://host` ou `https://host:porta`. Recusa HTTP (inclusive `localhost` e loopback), credenciais, caminho, query, fragmento, espaços, barra final, host em maiúsculas e porta padrão explícita (`:443`).
  - `NODE_ENV=development`: aceita `https://` nas mesmas regras de forma e HTTP somente em `localhost`, `127.0.0.1` ou `[::1]`.
  - O erro é constante e não ecoa o valor recebido; `PUBLIC_ORIGIN` não é logada.
  - Esta validação evita configuração insegura. Não cria nem verifica TLS, HSTS, proxy ou cookie `__Host-`; `trustProxy` segue `false`. Não encerra GATE-04 (`artifacts/qa/2026-12-08-production-gates/production-gates-report.md`).

### Convites locais de usuário (implementação técnica; canal de entrega não integrado)

- `GET /api/access/invitations` exige `access.view` e lista apenas metadados dos últimos 200 convites da organização atual. Nunca retorna token nem hash.
- `POST /api/access/invitations` exige `access.manage`; recebe `{fullName,email,profileId}`. O perfil deve estar ativo, ser da organização e não ser Master. Gestores não Master só podem atribuir permissões e visão contidas nas próprias.
- Resposta `201` contém o token aleatório de uso único, apresentado uma única vez pela interface como `/convite#<token>`. Só SHA-256 é armazenado. O fragmento não é enviado ao servidor web na requisição GET; a tela o remove do histórico e envia o token no corpo JSON para resgate.
- `POST /api/auth/invitations/redeem` não exige sessão e recebe `{token,password}`; senha de 16–200 caracteres. Resgate cria usuário e sessão atomicamente no banco; token inválido, expirado, revogado ou usado retorna `400 invitation_invalid`. Convite expira em 24 horas. O resgate pode ocorrer uma única vez e o custo Argon2id é reservado a no máximo cinco tentativas por convite; após isso, solicite ao administrador outro convite. Erros de token permanecem genéricos.
- `POST /api/access/invitations/:id/revoke` exige `access.manage`; só revoga convite pendente da própria organização. O criador pode emitir até 20 convites por hora, com limite de 100 pendentes por organização; limite retorna `429 invitation_limit`.
- **Limite operacional:** o sistema não envia e-mail e não prova entrega ao endereço. O administrador precisa enviar o link exclusivamente ao endereço indicado, por canal corporativo aprovado, e confirmar a identidade segundo o processo da organização. Sem canal aprovado, não emitir/compartilhar convite. Esse fluxo local não constitui aprovação de tratamento de dados reais ou de onboarding em produção.
- **Configuração de startup da API (fail-closed, A-02/A-03):**
  - `NODE_ENV` é obrigatório e explícito: `development` ou `production`. Ausente, vazio ou com outro valor (inclusive maiúsculas ou espaços) recusa a inicialização. Não há valor padrão.
  - `DB_APP_USER` deve ser exatamente `doctorsale_app`. Outro valor recusa a inicialização antes de qualquer conexão.
  - Antes de escutar porta, a API verifica o papel efetivo da conexão (`server.ts` → `assertRuntimeDatabaseRole`): deve ser `doctorsale_app`, sem superusuário, sem `BYPASSRLS` (direto ou por membership em papel que tenha esses atributos) e sem ser dono de tabela do schema `public`. Falha de conexão ou de consulta também recusa.
  - Recusa gera uma linha JSON `startup_failed` com `stage` (`config`, `runtime_role` ou `login_throttle`) e mensagem constante. Mensagens não contêm senha, host, caminho de arquivo, chave ou nome de papel.
  - O processo `migrate` (papel `doctorsale_migrator`, `src/migrate.ts`) não importa `loadAppConfig` nem esta checagem. Migrações e seed mantêm as regras próprias.
- TTL: 8 horas. Logout revoga a sessão no banco.
- **Proteção a mutações de outra origem** (todo método `POST`, `PUT`, `PATCH`, `DELETE`):
  1. se `Origin` estiver presente e diferente de `PUBLIC_ORIGIN`, retorna `403 origin_denied`;
  2. se `Sec-Fetch-Site` estiver presente e não for `same-origin` ou `none`, retorna `403 origin_denied`;
  3. sem `Content-Type: application/json`, retorna `415`.
- Login local: PostgreSQL coordena cinco falhas confirmadas por `(organização, e-mail normalizado)` em janela deslizante de 900 s. A sexta tentativa fica bloqueada; `Retry-After` corresponde ao lease ou à falha que primeiro expira. Uma verificação simultânea da mesma chave recebe `429 too_many_attempts` genérico e não conta falha. O teto de 10.000 chaves retorna `503 unavailable`; indisponibilidade de função, banco ou renovação também falha fechado antes de sessão.
- A API exige `LOGIN_THROTTLE_KEY_FILE` em development e production; o arquivo contém exatamente 32 bytes codificados em 64 caracteres hexadecimais, é gerado por `scripts/local-secrets.sh`, fica fora do Git e é montado somente na API. O digest HMAC é compartilhado entre instâncias; a configuração não é recebida do cliente.
- Limites locais: no máximo quatro verificações de senha simultâneas por processo, uma por chave no banco, lease de 60 s renovado a cada 5 s, tolerância de limpeza de 5 s e varredura em lotes a cada minuto. Parâmetros operacionais de hosting permanecem fora deste aceite.
- O aceite é local e não resolve hosting, limite por IP, GATE-02/04, P-05, owner técnico ou operação real.

## 3. Permissões

| Permissão | master | agente | consulta |
|---|:-:|:-:|:-:|
| `conv.view` | ✔ | ✔ | ✔ |
| `conv.accept` | ✔ | ✔ | — |
| `conv.message` | ✔ | ✔ | — |
| `conv.close` | ✔ | ✔ | — |
| `conv.close_in_queue` (CONV-39, negada por padrão; só Master na migração 0046) | ✔ | — | — |
| `conv.simulate` (canal simulado) | ✔ | ✔ | — |
| `contact.read` | ✔ | ✔ | ✔ |
| `contact.write` | ✔ | ✔ | — |
| `contact.sensitive.read` (CPF, convênio, plano e dados de Saúde em organizações Saúde) | ✔ | ✔ | — |
| `requisition.read` | ✔ | ✔ | ✔ |
| `requisition.write` | ✔ | ✔ | — |
| `queues.view_all` | ✔ | — | — |

Perfil **Supervisão** (`supervisao`, previsto na proposta de configurações como sugestão ➕): `conv.view`, `contact.read`, `requisition.read` e `queues.view_all`; **sem** permissão sensível e **sem** escrita. É o perfil que exercita a ocultação de convênio, plano e itens em atendimento visível. `consulta` não ganha essa visão.

Escopo (além do perfil): o usuário só vê conversas de **canais** e **filas** atribuídos (tabelas `user_channels`, `user_queues`).

**Precedência do escopo (única, sem exceção por atribuição):**
1. **Canal** é sempre obrigatório (PRM-R1), inclusive para conversa já atribuída ao usuário.
2. **Fila** é obrigatória (PRM-R2), inclusive para conversa já atribuída. Perder a fila torna a conversa invisível, mesmo que esteja atribuída. A única exceção é `queues.view_all`, que dispensa a fila e nunca o canal.
3. Dentro do escopo, a conversa é visível se estiver em `fila`, atribuída ao usuário, ou se o usuário tiver `queues.view_all` (visão "Todos").

Em resumo: `visível = canal atribuído AND (fila atribuída OR queues.view_all) AND (fila OR atribuída OR view_all)`.

Lista, detalhe, mensagens, timeline, requisição e histórico do contato aplicam essa mesma regra. Conversa fora do escopo retorna `404`. Há teste de perda de escopo: remover a fila ou o canal de um agente com conversa atribuída faz a conversa sumir do agente.

**Dados sensíveis** (PRM-R10): CPF, convênio e plano, dados de Saúde (sexo e idade calculada em organização Saúde), **e também procedimentos e códigos TUSS da requisição** só aparecem com `contact.sensitive.read`. Sem essa permissão (ex.: perfil Supervisão): o CPF é omitido, a busca por CPF retorna lista vazia (sem sinalizar existência), o cartão retorna `health:null`, e a requisição devolve `sensitiveHidden: true` sem itens, convênio ou plano. Isso vale também para o histórico e a timeline, que nunca expõem texto de item. Telefone aparece mascarado em listas (somente os dois últimos dígitos, ex.: `*********01`); o cartão do contato mostra o número completo, pois o agente precisa dele para o atendimento.

## 4. Recursos

### Saúde e metadados
| Método | Caminho | Permissão | Resposta |
|---|---|---|---|
| GET | `/api/health/live` | — | `200 {"status":"ok"}` |
| GET | `/api/health/ready` | — | `200 {"status":"ready","schema":"<versão>"}` ou `503 {"error":{"code":"unavailable","message":"Serviço indisponível"}}` |

`/api/health/ready` responde `503` com o corpo acima quando o banco não aceita conexão, não responde a consulta em até 3 s (prazo menor que o timeout de 15 s do proxy, para que o cliente receba 503 e não 504) ou o schema difere da última migração. A resposta nunca traz SQL, mensagem de erro do banco, versão encontrada ou credenciais. `/api/health/live` responde `200 {"status":"ok"}` sem consultar o banco.

### Configurações · Tags (catálogo local)
| Método | Caminho | Permissão | Resposta |
|---|---|---|---|
| GET | `/api/settings/tags` | `access.view` | `200 {items:[{id,name,type,color,active,createdAt,updatedAt}]}` |
| POST | `/api/settings/tags` | `access.manage` | body `{name,type,color}` → `201 tag` |
| PUT | `/api/settings/tags/:id` | `access.manage` | body `{name,color,active}` → `200 tag` |

Tipos aceitos: `conversation`, `contact`, `professional`, `email`, `flow`, `ai`. Nomes têm 3–80 caracteres, cores são `#RRGGBB`, e nome é único por organização e tipo (sem diferenciar maiúsculas/minúsculas). Inativar é a única forma de remoção; não existe DELETE. A rota genérica recusa criação de `flow` (`409 managed_elsewhere`), pois REC D-01 reserva seu cadastro à seção Flows. `contact` usa cor fixa `#0F766E` (CTT-29) e `professional` `#7C3AED` (CTT-28); a API normaliza para essas cores. Tags de conversão (CONV-38) são fora deste catálogo. A permissão por tipo para aplicar tags permanece proposta/pendente; este catálogo não concede aplicação, e tags de IA são apenas registros, sem geração/classificação automática. A lista requer `access.view`, edição requer `access.manage`.

### Autenticação
| POST | `/api/auth/login` | — | body `{orgSlug, email, password}` → `200 {user, org}` + cookie |
| POST | `/api/auth/logout` | sessão | `204` e revoga a sessão |
| GET | `/api/me` | sessão | `200 {user:{id,name,role}, org:{id,name,slug,orgType}, permissions:[...], features:{simulatedChannel:boolean}, scope:{channels:[{id,name}], queues:[{id,name,channelId}]}}` |

`orgType` é `saude` ou `negocios`. **Este MVP só implementa o fluxo de Saúde**; o tipo `negocios` é reconhecido no modelo e na validação, mas não tem telas nem rotas de atendimento.

### Filas e conversas
| GET | `/api/conversations?view=entrada\|minhas\|encerrados` | `conv.view` | `200 {items:[...]}`; cada item traz `queueCloseReason:{code,label}|null` (encerramento da Entrada, MK-29). Em `view=encerrados`, o ator de um encerramento da Entrada vê o próprio item, com canal, fila e tenant ainda valendo (leitura apenas; ações sobre ele respondem 404/409). |
| GET | `/api/conversations/:id` | `conv.view` (visível) | conversa, contato (mascarado), `closeReason`, `conversionTag:{id,name,color}|null`, `messages` (até 200; cada mensagem inclui `replyTo:{id,direction,body,authorName}|null` e, para saída, `deliveryStatus` + horários `deliveryTimes`), `requisitionExists`. Query opcional `aroundMessageId=<UUID>` (CONV-37 G1, ver abaixo) |
| GET | `/api/conversations/:id/timeline` | `conv.view` (visível) | `items:[{kind,label,observation,actorName,createdAt}]`; observação é `string|null` (CONV-11); `kind:'distribuida'` indica atribuição automática sem aceite manual; encerramento da Entrada gera `kind:'encerrada'` sem atribuição nem aceite |
| POST | `/api/conversations/:id/accept` | `conv.accept` | `200 conversation` · `409 conversation_not_available` |
| POST | `/api/conversations/:id/messages` | `conv.message` | body `{body,replyToMessageId?}` (1 a 2000 caracteres); `replyToMessageId` opcional precisa pertencer à mesma conversa. **Fail-closed (implementação local, não é envio real):** a rota só confirma quando `SIMULATED_CHANNEL=1` **e** `NODE_ENV=development`. Qualquer outro caso (canal não habilitado, produção, ou canal sem provedor) responde `503 channel_not_configured` com `error.message` informando que nenhuma mensagem foi enviada nem registrada, antes de qualquer escrita (sem mensagem, evento, auditoria ou alteração de `status`, `version`, `updated_at` ou responsável). Quando habilitada, responde `201 message` com `deliveryStatus:'sent'` e `channel:{mode:'simulado_local', externalDelivery:false}`; `externalDelivery:false` significa que não houve entrega externa. Ordem: autenticação (401), permissão `conv.message` (403), validação de formato do corpo e de `replyToMessageId` (400), depois o canal (503). A existência da citação (404 se inexistente ou de outra conversa) só é verificada quando o canal está habilitado. |
| GET | `/api/conversation-conversion-tags` | `conv.close` | `200 {items:[{id,name,color}]}`; tags de conversa ativas da organização para escolha ao encerrar |
| GET | `/api/conversation-tags` | `conv.view` | `200 {items:[{id,name,color}]}`; catálogo ativo de tags `conversation` do tenant para protocolos visíveis. Aplicação requer adicionalmente `conv.tag.apply`. |
| PUT | `/api/conversations/:id/tags` | `conv.view` + `conv.tag.apply` | D-38 / CONV-36. Body `{tagIds:string[], expectedVersion:number}` substitui integralmente o conjunto (0–50 UUIDs únicos); somente tags ativas `conversation` do tenant; somente conversa visível e aberta (`fila`, `em_atendimento` ou `pendente`). Atualização atômica, exige versão atual e incrementa `version`; 404 uniforme para protocolo ausente/fora de escopo, 409 para estado/versão conflitante, 400 para IDs duplicados/inválidos ou tag inativa/de outro tenant. Resposta `{id,version,tags:[{id,name,color}]}`. Evento/auditoria registram a ação e contagens, sem copiar nomes de tags para logs. Perfis Master recebem `conv.tag.apply` por padrão; outros perfis só após concessão explícita Master. |
| POST | `/api/conversations/:id/close` | `conv.close` | body `{reasonId, conversionTagId?, expectedVersion?, flowPlan?}`; `conversionTagId` opcional precisa ser tag ativa `conversation` do tenant. CONV-32: se o motivo tiver regra de Flow ativa, `expectedVersion` e `flowPlan:{ruleRevision,skip,title?}` são obrigatórios. Cria Flow e fecha conversa na mesma transação, usando a etapa e o responsável da regra configurada; o ator pode ajustar o título e pular somente se `allowSkip` permitir. Campos legados `stageId`/`responsibleUserId` são aceitos apenas se iguais aos valores configurados; tentar alterá-los retorna `403 flow_assignment_unavailable`, pois `flow.move`/`flow.assign` não estão disponíveis. Versão/regra/destino divergentes → `409`, sem fechar. Sem regra ativa, mantém fechamento atual. → `200 {id,status:'encerrada',version,closeReason,conversionTag,flow?:{id,title,stageId,responsibleUserId}|null}`. A tag fica persistida e na timeline/auditoria; depois de encerrada não pode ser trocada. A resposta **não** traz `closedAt`; ele vem no `GET /api/conversations/:id` |
| GET | `/api/conversations/:id/close-flow-preview?reasonId=<UUID>` | `conv.close` + visibilidade do protocolo | CONV-32. Retorna a versão atual da conversa e a prévia de regra ativa para o motivo: modelo/tipo, etapa e responsável fixados pela regra, revisão e `allowSkip`. O título sugerido é editável; a etapa/responsável só podem ser alterados por configuração autorizada da regra, não pelo modal de encerramento (`flow.move`/`flow.assign` seguem indisponíveis). Regra inativa/ausente retorna `flow:null`. Sem escrita ou efeito externo. |
| PUT | `/api/settings/close-reasons/:id/flow-rule` | `access.manage` + `flow.config.manage` | D-39. Body `{active,definitionId,stageId,responsibleUserId,allowSkip,expectedRevision}` configura/inativa regra sem exclusão. Modelo ativo, etapa aberta pertencente ao modelo e responsável ativo do tenant são obrigatórios quando `active:true`; revisão otimista, auditoria sem dados pessoais.
| GET | `/api/flows/:id/conversation-start` | Sessão válida; ação bloqueada para todos os perfis | FLW-12: `403 conversation_start_blocked` antes de validar dados de negócio ou consultar Flow, contato ou conversa. Matriz de permissão pendente. Ver `LOCAL-FLOWS.md` §17. |
| POST | `/api/flows/:id/conversation-start` | Sessão válida; ação bloqueada para todos os perfis | FLW-12: `403 conversation_start_blocked` antes de validar dados de negócio ou consultar Flow, contato ou conversa. Matriz de permissão pendente. Ver `LOCAL-FLOWS.md` §17. |
| POST | `/api/conversations/close-bulk` | `conv.close.bulk` | CONV-40 parcial / migration 0081. Body `{queueId, reasonId, conversionTagId?, items:[{id,version}], message?}`. 1–100 IDs únicos, uma fila, estado `fila` ou `em_atendimento`, todos visíveis e versões atuais. Operação transacional: todos validam antes de qualquer fechamento; 404 uniforme para item inexistente/fora do escopo; 409 para estado ou versão conflitante. Motivo ativo obrigatório, tag ativa `conversation` opcional. Cada conversa recebe evento e auditoria próprios. `message` vazio é ignorado; texto não vazio recebe `409 provider_unavailable`, sem envio. Resposta `{count,items,closeReason,conversionTag,messageSent:false,message}`. Grant inicial somente ao Master; Master administra concessão. Sem provedor, envio de mensagem e aceite de primeiro cliente seguem pendentes. |
| POST | `/api/conversations/:id/close-in-queue` | `conv.close_in_queue` | CONV-39 / MK-29 (migrações 0046 e 0049). Body `{queueReason, expectedVersion}` (ambos obrigatórios). `queueReason` é o **código** de um dos quatro motivos da Entrada: `spam` (Spam), `contato_engano` (Contato por engano), `mensagem_duplicada` (Mensagem duplicada), `resolvido_outro_canal` (Resolvido em outro canal). Motivos CONV-38 (inclusive ativos), rótulos, variações de caixa e tipos não-string são recusados. Só para `status='fila'` cuja fila tem `kind='entrada'`, dentro da visão de canal/fila. Efeitos: `status='encerrada'`, `assigned_user_id` permanece `NULL`, `close_reason_id` permanece `NULL`, `queue_close_reason` = código, `queue_closed_by_user_id` = ator (separado de responsável), `closed_at`, `version+1`, evento `encerrada` com rótulo "Encerrada na entrada, sem aceitar · Motivo: <rótulo>" e auditoria `conversation_closed_in_queue` (`detail.queueReason`). Nenhuma mensagem, resposta rápida, pesquisa, Flow ou IA. Resposta `200 {id, status:'encerrada', version, assignedToMe:false, closeReason:null, queueCloseReason:{code,label}}`. Erros: `400 reason_required` (motivo ausente ou nulo), `400 reason_invalid` (fora dos quatro códigos), `400 version_required`, `403` sem permissão, `404 not_found` (fora do escopo, de outra organização ou inexistente), `409 conversation_not_available` (não está na fila de entrada ou não está mais em `fila`), `409 version_conflict`. Visibilidade após o encerramento: o item sai da Entrada; aparece em `view=encerrados` (e no detalhe e na linha do tempo) para o ator, para quem já vê Encerrados pela própria visão (`all`, ou `scope`/`mine` com canal e fila no escopo). Não aparece em `view=minhas` nem para outros agentes.
| GET | `/api/close-reasons` | sessão | `200 {items:[{id,name}]}` (apenas motivos ativos) |
| PATCH | `/api/contacts/:id/account-manager` | `contact.manager.edit` | Body `{accountManagerId:string|null}`; altera somente gerente, respeitando tenant e `contact_view`, com auditoria e histórico; retorno mínimo `{id,accountManagerId}`. |
| GET | `/api/contacts/:id/history` | `contact.read` (sem `q`); `contact.read` + `conv.view` (com `q`) | sem `q`: até 50 protocolos visíveis e até 50 registros próprios de transferência; cada protocolo traz `channelName` e `assignedName` (nulo sem agente). Com `?q=<termo>`: um item por mensagem correspondente, em todos os protocolos visíveis entre os 50 mais recentes (mesmo conjunto do índice); protocolos do mais recente ao mais antigo e mensagens de cada protocolo em ordem cronológica; cada item traz o id da conversa e `matchedMessage` {`id`, `direction`, `createdAt`, `excerpt` de até 160 caracteres}. `q` é aparado e deve ter 2–100 caracteres; curinga SQL é literal. Termo inválido ou repetido → `400 validation_error`; sem qualquer permissão → `403 forbidden` |

Enquanto a matriz de permissão estiver pendente, o card de Flow exibe o status de indisponibilidade para todos os perfis e não aciona essas rotas.

Para a busca local de histórico (CONV-37, MK-25), `q` é opcional para manter a resposta anterior, acrescida de `channelName` e `assignedName` (campos aditivos). Quando presente, a busca é substring sem distinção de caixa no corpo das mensagens, com um item por mensagem correspondente (referência: função `uHist` do HTML v2.6.1, que não deduplica por protocolo). Não há limite de hits por protocolo; o conjunto é restrito aos 50 protocolos visíveis mais recentes. Com `q`, registros sem protocolo (ex.: aviso de transferência) não são retornados. Um ID de contato sintaticamente válido sem resultados retorna lista vazia, como antes. Pendência de modelo/fonte: não existe número curto de protocolo; o identificador exibido é o id da conversa (UUID), e canal, agente e status vêm somente do schema atual.

**Janela ao redor de um resultado de busca (CONV-37 G1, aditivo).** `GET /api/conversations/:id?aroundMessageId=<UUID>` mantém o mesmo envelope e os mesmos campos, mas `messages` passa a conter uma janela cronológica ascendente de até 200 mensagens: até 100 anteriores à mensagem-alvo, a própria mensagem-alvo e até 99 posteriores (ordenação por `created_at`, desempate por `id`). Sem a query, a resposta é exatamente a anterior (as 200 mensagens mais antigas). Regras:
- `aroundMessageId` deve pertencer à mesma conversa e à mesma organização, e a conversa precisa estar visível ao usuário. Id inexistente, de outra conversa ou de outra organização, conversa não visível e id sintaticamente inválido retornam o **mesmo** `404 not_found` (`Recurso não encontrado`), sem diferenciar existência.
- Parâmetro repetido ou com colchetes (`aroundMessageId[]=…`) → `400 validation_error`.
- A interface usa a janela quando o resultado da busca do histórico (`GET /api/contacts/:id/history?q=`) aponta uma mensagem fora das 200 carregadas inicialmente; a janela substitui o detalhe apenas nessa abertura. Recarregamentos posteriores (ex.: após enviar mensagem) voltam ao conjunto padrão.
- Sem migration, sem permissão nova, sem alteração de auditoria.

Mensagens do detalhe expõem `replyTo:{id,direction,body,authorName}|null`. O canal simulado aceita `{body,replyToMessageId?}` em `POST /api/conversations/:id/simulated-reply` (`conv.simulate`). Uma citação inexistente ou de outra conversa retorna `404`; a FK composta também impede o vínculo entre conversas no banco. O recurso local não declara suporte de provedores reais.

Para CONV-27, mensagens de saída expõem estado `sent|delivered|read|failed` e horários ISO correspondentes quando disponíveis; mensagens inbound não têm status de entrega. Só o simulador local permite `POST /api/conversations/:id/messages/:messageId/simulated-delivery` (`conv.simulate`, body `{status:'delivered'|'read'|'failed'}`) e `POST /api/conversations/:id/messages/:messageId/retry` (`conv.simulate` + `conv.message`, sem body). Transições são progressivas; repetição idêntica é idempotente, transição regressiva/inválida retorna `409`, e retry só aceita mensagem falha. Ambas exigem conversa em atendimento atribuída ao agente. Sem provedor, esses estados não afirmam entrega ou leitura reais. Para o envio, `POST /api/conversations/:id/messages` não cria mensagem de saída quando o canal não está configurado: responde `503 channel_not_configured`, e nenhum estado de entrega é gravado. Só na simulação local de development a mensagem de saída nasce com `deliveryStatus:'sent'` e `channel.externalDelivery:false`; `sent` aqui é estado do simulador local, não confirmação de recebimento pelo contato. Nenhuma rota deste contrato realiza envio externo; provedores reais continuam sem configuração e fora deste contrato.

### Respostas rápidas pessoais (CONV-25)

Todas as rotas exigem sessão e `conv.personal_quick_replies.manage`, permissão dedicada aprovada em PROP §3.5 e concedida pelo Master no GAP; `conv.message` continua necessário para inserir uma resposta no composer e enviar a mensagem. Cada leitura e mutação inclui `organization_id` e `owner_user_id` do principal autenticado. Usuário sem a permissão recebe `403`; outro usuário ou tenant recebe `404` para editar/excluir um ID alheio. O conteúdo não é escrito no audit log.

| Método | Rota | Resposta |
|---|---|---|
| GET | `/api/personal-quick-replies` | `200 {items:[{id,name,body,createdAt,updatedAt}]}` apenas do usuário autenticado |
| POST | `/api/personal-quick-replies` | Body `{name,body}`; `201` com o registro criado; nomes repetidos por usuário são `409 duplicate_quick_reply` |
| PUT | `/api/personal-quick-replies/:id` | Body `{name,body}`; `200` com o registro atualizado; apenas o dono pode alterar |
| DELETE | `/api/personal-quick-replies/:id` | `200 {deleted:true}`; apenas o dono pode excluir |

`name` aceita 1–80 caracteres e `body` 1–2000 após trim; erro de validação é `400`. A interface insere o corpo no campo de resposta para revisão explícita; não envia automaticamente. Biblioteca pessoal não oferece promoção para empresa, que permanece proposta.

### Respostas rápidas da empresa (CONV-24)

| Método | Rota | Acesso e resultado |
|---|---|---|
| GET | `/api/conversations/:id/company-quick-replies` | `conv.message`; conversa precisa estar visível. Retorna respostas ativas somente da fila da conversa e o nome do contato para interpolação local |
| GET | `/api/settings/company-quick-replies` | `access.manage`; retorna respostas nas filas do escopo e as filas disponíveis |
| POST | `/api/settings/company-quick-replies` | `access.manage`; body `{queueId,name,body}`; cria item compartilhado na fila (`201`) |
| PUT | `/api/settings/company-quick-replies/:id` | `access.manage`; body `{name,body,active}`; edição e ativação/inativação, apenas dentro do escopo de filas |

`name` aceita 1–80 caracteres e `body` 1–2000 após trim; nome repetido na mesma fila retorna `409 duplicate_quick_reply`. O raio ⚡ e o atalho `/` abrem a busca ancorada ao compositor, seguindo o mockup. Selecionar uma resposta substitui `{nome}` pelo contato e preenche o rascunho sem enviar. `{protocolo}` fica literal para revisão porque o modelo local não define um número de protocolo. Respostas pessoais continuam privadas e separadas.

**Regras de aceite:**
- `accept` é atômico: `UPDATE ... WHERE status='fila' AND escopo AND visível`. Duas chamadas concorrentes resultam em uma `200` e uma `409`.
- Só o agente atribuído envia mensagem ou encerra (`409 conversation_not_available` se não estiver em `em_atendimento` atribuída a ele).
- `close` exige `reasonId` de motivo ativo; ausente retorna `400 reason_required`.
- Após encerrar, a conversa vai para `status = encerrada`. O `POST …/close` devolve `{id,status,version,closeReason,conversionTag}`; `closedAt`, motivo e tag aparecem no detalhe (`GET /api/conversations/:id`). Tag opcional é escolhida entre tags `conversation` ativas; não pode ser alterada após fechar. A timeline e auditoria registram a escolha.

**Canal simulado** (só com `SIMULATED_CHANNEL=1`; sem a variável, as rotas retornam `404`):

| POST | `/api/channels/simulated/inbound` | `conv.simulate` + escopo do canal/fila | body `{queueId,body,contactId?}` ou `{queueId,body,newContact:{fullName,phone},confirmNewContact?}` → `201 {conversationId,reused,distributed}`; conversa nova tenta distribuição automática, conversa reutilizada não. Contato parecido antes de criar → `409 similar_contact` com `error.details.items` e razões; o ator pode repetir com `contactId` selecionado ou `confirmNewContact:true`. |
| POST | `/api/conversations/:id/simulated-reply` | `conv.simulate` | body `{body}` → `201`. Mensagem de entrada do contato simulado, só em conversa aberta e visível |

Regra CONV-05: se o contato já tem conversa aberta (`fila` ou `em_atendimento`), o inbound **reutiliza** essa conversa (`reused: true`). O índice único parcial impede duplicidade mesmo em corrida.

### Contatos
| GET | `/api/contact-qualification-options` | `contact.read` | `{items:{status,origin,relationship,category},defaults:{status,relationship,category}}`; listas ativas e inativas da organização, flags `isDefault`, `systemCode` e ordem. Omite `used`, pois o uso agregado é tenant-wide e não deve revelar dados fora de `contact_view`. Leitura de configuração/uso exige rota separada abaixo. |
| GET | `/api/settings/contact-qualification-options` | `access.view` | Mesmo formato, para Configurações. |
| GET | `/api/settings/contact-status-automation` | `access.view` | `200 {inactivityDays:number|null}`; `null` significa que a automação ainda não foi configurada. |
| PUT | `/api/settings/contact-status-automation` | `access.manage` | Body `{inactivityDays:positiveInteger|null}`. `null` desativa a automação; não há default. Inteiro fora de faixa ou zero → `400 validation_error`. |
| POST | `/api/settings/contact-qualification-options` | `access.manage` | Body `{kind,name}`; tipo em `status`, `origin`, `relationship`, `category`; nome de 3–80 caracteres; 201. Nome repetido sem distinguir maiúsculas → `409 duplicate_option`. |
| PUT | `/api/settings/contact-qualification-options/:id` | `access.manage` | Body `{name,active}`. Renomear atualiza os cadastros atuais na mesma transação. Inativar mantém histórico/uso, mas bloqueia novos usos. Valor padrão ou item de sistema não pode ser inativado. |
| DELETE | `/api/settings/contact-qualification-options/:id` | `access.manage` | Só exclui opção customizada não usada; valor padrão/de sistema ou usado → `409`; item usado deve ser inativado. |
| POST | `/api/contacts/similar` | `contact.write` + `contact.read`; CPF exige também `contact.sensitive.read` | Body parcial `{fullName?,phone?,email?,emailType?,cpf?}`; `200 {items:[{contactId,fullName,phoneMasked,reasons}]}` (máximo 10). Sem `contact.read`, retorna `403` antes de consultar candidatos; não revela existência, quantidade ou motivos. CPF só participa com `contact.sensitive.read`; valores comparados nunca voltam na resposta. |
| GET | `/api/contact-assignment-options` | `contact.read` | `{items:[{id,name}]}` para responsáveis de atividades/Flows; somente usuários ativos da organização, sem e-mail ou credenciais. |
| GET | `/api/account-manager-options` | `contact.manager.edit` | `{items:[{id,name}]}`; usuários ativos do tenant filtrados pela visão de contatos do ator, sem e-mail ou credenciais. |
| GET | `/api/companies?q=&status=&relationship=&managerId=&sort=&dir=&limit=&offset=&cursor=` | `contact.read` | Lista de empresas da organização; busca literal por nome/razão social/CNPJ, filtros por status, relacionamento e gerente. Retorna `{items,count,limit,offset,sort,dir,hasMore,nextCursor}`. Itens incluem gerente como `{id,name}`, omitem campos de detalhe e CNPJ sai normalizado em dígitos. **Ordenação:** `sort` aceita `name` (padrão), `legalName`, `cnpj`, `manager`, `status` e `relationship`; `dir` aceita `asc` (padrão) ou `desc`. Ordenação e desempate são feitos pelo id. **Paginação:** `limit` entre 1 e 100 (padrão 100) e `offset` entre 0 e 1.000.000 (padrão 0). `hasMore` indica se há próxima página e `nextCursor` é texto opaco (ou `null` quando não há); reenvie-o sem alteração em `cursor`. O cursor vale somente para a mesma `sort` e `dir` da página que o emitiu (outra ordenação ou direção → 400) e não combina com `offset` diferente de 0 (→ 400). Cursor malformado → 400. **Entrada estrita:** cada parâmetro aceita um único valor escalar; repetido (ex.: `q=a&q=b`) ou de outro tipo → 400 `validation_error`, nunca 500. `limit` e `offset` aceitam apenas inteiros decimais sem sinal; vazio usa o padrão. `managerId` vazio não filtra; UUID malformado → 400. `status` e `relationship` fora das opções → 400. |
| POST | `/api/companies` | `contact.write` | Cadastra `{name,legalName,cnpj,relationship?,accountManagerId?,companySize?,stateRegistration?,municipalRegistration?,phone?,email?,emailType?,address?,website?,linkedin?,instagram?,facebook?}`; CNPJ obrigatório com dígitos verificadores; defaults `Ativa`, `Cliente potencial` e `Individual`; `201`. `accountManagerId` explícito exige `contact.manager.edit` e candidato ativo no tenant/escopo; CNPJ repetido na organização → `409 duplicate_company`; organização distinta pode usar o mesmo identificador sintético. |
| GET | `/api/companies/:id` | `contact.read` | Card da empresa com os campos anteriores, `accountManager:{id,name}|null`, `contacts:[{id,fullName,jobTitle,phoneMasked,status}]` (primeiros até 100, ordenados por nome/id) e `contactsNextCursor:string|null`. Respeita `contact_view` (mine/group/all; visão none retorna 404), igual à listagem e à página de contatos vinculados. Telefone do contato é mascarado como nas outras listas; `jobTitle`/`phoneMasked` ausentes são `null`. Cursor opaco contém somente a âncora UUID e continua pela rota abaixo. |
| PATCH | `/api/companies/:id/account-manager` | `contact.manager.edit` | Body `{accountManagerId:string|null}`; altera somente gerente, respeitando tenant e `contact_view`, com auditoria; retorno mínimo `{id,accountManagerId}`. |
| GET | `/api/companies/:id/contacts?cursor=` | `contact.read` | Lista/página de contatos da empresa: `{items:[{id,fullName,jobTitle,phoneMasked,status}],nextCursor}` (até 100). Sem `cursor`, retorna a primeira página; cursor presente precisa ser válido e pertencer à empresa/organização, ou → `400 validation_error`. Telefone mascarado; a lista não retorna o número completo. Respeita `contact_view`; empresa inexistente, fora do tenant ou fora da visão → `404 not_found`. Ordem `lower(full_name),id`; cursores são opacos, tenant/empresa-scoped e não contêm nome/telefone. Cada contato abre pelo atalho "Ver card" na interface. |
| GET | `/api/companies/:id/timeline?limit=&cursor=` | `contact.read` | Atividades de contatos atualmente vinculados e visíveis em `contact_view`, ordenadas por data efetiva e ID, em `{items,hasMore,nextCursor}`. A empresa também precisa estar na visão (`mine/group/all`); fora da visão → `404`. `limit` entre 1 e 100 (padrão 50); `nextCursor` é opaco e deve ser reenviado sem alteração. Sem `contact.sensitive.read`, responde `{items:[],hasMore:false,nextCursor:null}`. Cursor inválido → `400`; `limit` ou `cursor` repetidos → `400`; empresa inexistente ou de outro tenant → `404`. |
| PATCH | `/api/companies/:id` | `contact.write` | Atualização parcial dos campos aceitos na criação, mais `status:'Ativa'|'Inativa'`; valida CNPJ, e-mail, URLs e opções; incluir `accountManagerId` exige `contact.manager.edit` e gerente ativo no tenant/escopo. Respeita `contact_view`; empresa inexistente, fora do tenant ou fora da visão → `404`. Nome/CNPJ duplicados → `409 duplicate_company`. |
| DELETE | `/api/companies/:id` | `contact.write` | Respeita `contact_view`; empresa inexistente, fora do tenant ou fora da visão → `404`. Exclui somente se nenhum contato estiver vinculado (C-07); se usada → `409 company_in_use` e o registro deve ser inativado. Nenhuma exclusão em cascata de contatos. |
| GET | `/api/contact-tags` | `contact.sensitive.read` | `200 {items:[{id,name,color,active:true}]}` — catálogo ativo do tipo Contato |
| PUT | `/api/contacts/:id/tags` | `contact.write` + `contact.sensitive.read` | body `{tagIds:[uuid,...]}` substitui os vínculos ativos → `200 {items:[{id,name,color,active}]}` |
| POST | `/api/contacts/search` | `contact.read` | Body `{by:(phone|cpf|name|email|term),q?:string,status?:string,origin?:string,relationship?:string,category?:string,convenio?:string,firstContact?:boolean,sort?:string,dir?:(asc|desc),cursor?:string}`; `200 {items:[...], nextCursor}` (CTT-01). Termos, CPF e filtros ficam no corpo JSON e nunca na URL. Resposta: até 20 itens; `nextCursor` opaco ou `null`. `sort`: `name` (padrão), `status`, `origin`, `relationship`, `accountManager`, `company`, `convenio` (este só com `contact.sensitive.read` em Saúde); telefone não ordenável. `dir`: `asc` (padrão) ou `desc`; cursores valem para a mesma ordenação/direção. Paginação vale para `term`, `name`, `email`; busca direta `phone`/`cpf` é exata e sem cursor. `by` obrigatório em `phone|cpf|name|email|term`; phone 10–13 dígitos; CPF 11 dígitos e `contact.sensitive.read` (sem ela, `items:[]`); name 3–120 caracteres; email 3–254; `term` 3–254 quando fornecido. Busca `term` procura substring em nome/e-mail ou dígitos de telefone; CPF participa apenas com `contact.sensitive.read`. `q` pode faltar se houver filtro. Filtros combináveis: status, origin, relationship, category, convenio, `firstContact: true` no corpo; convênio exige Health e `contact.sensitive.read`. Campos sensíveis omitidos conforme autorização; curingas escapados. Parâmetros na URL são recusados (400): nenhum campo de busca é aceito na query string. GET antigo não é registrado (404).

Busca de contatos é uma chamada `POST` de leitura para manter termos de nome, e-mail, telefone e CPF fora da URL (histórico, console e logs de proxy). O payload continua visível no corpo da requisição autorizada; isso é dado funcional e deve trafegar por HTTPS no hosting de produção. O servidor não registra corpo de requisição nem devolve valores pesquisados em erros.
| POST | `/api/contacts` | `contact.write` | body `{fullName, phone, email?, emailType?, birthDate?, accountManagerId?, cpf?, convenio?, plano?, sex?, origin?, relationship?, category?, professionalActivity?, companyId?, jobTitle?, workMobile?, workPhone?, workEmail?, whatsapp?,linkedin?,facebook?,instagram?,telegram?,tiktok?,confirmSimilar?}` → `201`; links sociais opcionais aceitam apenas HTTPS nos domínios oficiais correspondentes, até 254 caracteres, sem credenciais/query/fragmento. Eles são informados manualmente e não significam canal ativo. `birthDate` opcional deve ser uma data ISO real (`YYYY-MM-DD`); `accountManagerId` explícito exige `contact.manager.edit` e aceita somente usuário ativo do tenant e da visão permitida; sem o campo, a atribuição inicial padrão da visão Só os meus/Do meu grupo continua automática. Status inicial é o default ativo da lista, relacionamento e categoria usam seus defaults. `emailType` é `Individual` (padrão) ou `Coletivo`; CNPJ/email corporativo/telefones profissionais passam validação própria; `companyId` ausente remove empresa vinculada. `sex` é texto opcional de até 80 caracteres, aceito somente em organizações Saúde e exige `contact.sensitive.read`; a fonte não define vocabulário controlado. Peso/altura seguem pendentes em P-12 e não fazem parte do contrato. Dados profissionais usam o acesso existente `contact.read`/`contact.write`, sem nova permissão. Contato parecido → `409 similar_contact` com candidatos e razões; a UI abre um registro sob `contact.read` ou pede confirmação explícita e reenvia com `confirmSimilar:true`. Similaridade é aviso revisável, nunca união automática. Telefone, CPF ou e-mail Individual exato duplicado → `409 duplicate_contact`; e-mail Coletivo pode repetir. A resposta de duplicidade inclui `error.details:{contactId,fullName,matchField}` só se o ator também tem `contact.read`. |
| GET | `/api/contacts/:id` | `contact.read` | cartão inclui `socialProfiles:{whatsapp,linkedin,facebook,instagram,telegram,tiktok}` com link ou `null`; links são manuais e não validam canal. Automação e selo de canal ativo estão indisponíveis. Também retorna `emailType`, `birthDate` (`YYYY-MM-DD` ou `null`), `accountManager:{id,name}` ou `null`, qualificação (`status`, `origin`, `relationship`, `category`), `professional:{activity,companyId,companyName,jobTitle,workMobile,workPhone,workEmail}`, `health:{sex,age}` ou `null`, `firstContact`, `firstContactAt`, `marketingConsent:{status:'not_recorded'|'granted'|'revoked',channel,recordedAt}` e `contactTags:[{id,name,color,active}]`. `health` só existe no tipo de organização Saúde com `contact.sensitive.read`; `age` é calculada no servidor com base na data atual e no nascimento, não editável nem persistida. Sem data de nascimento, `age:null`. Ausência de evento significa opt-in ausente. CPF e convênio/plano conforme seção 3. |
| GET | `/api/contacts/:id/status-history` | `contact.read` | `200 {items:[{previousStatus,newStatus,reason,actorName,createdAt}]}`; ordenação do mais novo, limite 100; eventos automáticos usam `actorName:"Sistema"`; respeita o tenant e retorna `404` para contato ausente/fora do tenant |
| GET | `/api/contacts/:id/first-contact-history` | `contact.read` | `200 {items:[{kind,occurredAt,actorName}]}`; preserva o primeiro registro e eventos de remoção |
| GET | `/api/contacts/:id/change-history` | `contact.read` | `200 {items:[{fields:string[],actorName,createdAt}]}` para alterações efetivas via PATCH; apenas nomes de campos, sem valores anteriores/novos; mais recentes primeiro, até 100. Chaves de campos sensíveis só são incluídas com `contact.sensitive.read`; `accountManager` só aparece com `contact.manager.edit`; eventos contendo apenas campos sem permissão são omitidos. Tenant-scoped; contato ausente/fora do tenant → `404`. |
| POST | `/api/contacts/:id/first-contact/remove` | `contact.write` | remove o selo ativo sem apagar `firstContactAt`, adicionando evento de histórico; idempotente |
| GET | `/api/contacts/:id/marketing-consent/history` | `contact.read` | `200 {items:[{revision,eventType:'granted'|'revoked',channel,occurredAt,actorName}]}`; eventos append-only, tenant-scoped, revisão crescente por contato e retornados mais recentes primeiro |
| PUT | `/api/contacts/:id/marketing-consent` | `contact.write` | Body `{granted:true,channel:'whatsapp'|'chatbot'|'manual'}` registra a coleta confirmada pelo ator; `{granted:false}` registra revogação manual. `400 validation_error` para canal ausente/inválido; repetição do mesmo estado/canal é idempotente. Sem evento inicial significa sem consentimento |
| PATCH | `/api/contacts/:id` | `contact.write` | campos parciais; alterações efetivas registram ator, horário e nomes dos campos em `change-history`, sem conteúdo anterior/novo; `birthDate` aceita data ISO real (`YYYY-MM-DD`) ou `null` para limpar. `accountManagerId` no PATCH combinado exige `contact.manager.edit`; a rota dedicada `PATCH /api/contacts/:id/account-manager` permite alterar só esse vínculo sem `contact.write`, respeitando tenant/visão e registrando auditoria/histórico. `PATCH /api/companies/:id/account-manager` aplica a mesma permissão e escopo às empresas. As opções próprias para atribuição de gerente ficam em `GET /api/account-manager-options`; `GET /api/contact-assignment-options` permanece para responsáveis de atividades/Flows sob `contact.read`. `emailType` aceita `Individual` ou `Coletivo`; status aceita valores CTT-09 e, se alterado, exige `statusReason` (3–240 caracteres) registrado em histórico. `sex` aceita texto de até 80 caracteres, só em organização Saúde; payload com `sex` em Negócios → `400 validation_error`. Campos sensíveis exigem `contact.sensitive.read`; campos profissionais seguem `contact.write`. Telefone, CPF ou e-mail Individual duplicado → `409 duplicate_contact` |

Associação: máximo de 50 IDs únicos, todos ativos, do tipo Contato e da mesma organização; ID inválido/inativo/fora do tenant → `404 not_found` sem revelar sua existência. Substitui somente os vínculos ativos; associações existentes de tags posteriormente inativadas são preservadas e exibidas com estado inativo. Como CTT-17 permite rótulos que revelam convênio, toda leitura do catálogo e dos vínculos exige `contact.sensitive.read`; sem ela o card devolve `contactTagsHidden:true` e lista vazia. Alteração exige também `contact.write`. Não se cria permissão nova de aplicação por tipo.

Validações: `fullName` 3 a 120; `phone` 10 a 13 dígitos após normalização; `email` com formato simples; `cpf` 11 dígitos (validação de dígitos verificadores **não** é feita, pois os dados são sintéticos e inválidos por desenho); `convenio`, `plano` e `sex` até 80 caracteres. Convênio, plano e sexo são aceitos apenas em Saúde. CTT-10 não armazena idade: o servidor calcula anos completos a partir de `birthDate`; nascimento ausente ou futuro retorna idade `null`. Peso e altura estão ausentes até decisão de P-12. Primeiro contato é registrado na primeira conversa inbound simulada; a segunda conversa inbound distinta remove o selo, mantendo a data. Mensagens adicionais em conversa reutilizada não contam como nova conversa. Valores iniciais de status/origem/categoria/relacionamento seguem CTT-09 e são resolvidos da lista de cada organização. CTT-16 local: prazo positivo por organização, sem default até configuração; atividade = contato criado, conversa aberta ou mensagem registrada; após o prazo o status passa para Inativo, inbound o reativa para Ativo, e Perdido/Cancelado ficam protegidos. A rotina local roda a cada minuto por organização autenticada e faz uma varredura imediata no primeiro acesso após login/reinício. Atividades futuras fora de Conversas não entram no cálculo.

EML-14 na criação local: `pg_trgm` seleciona nomes/e-mails candidatos; nomes com similaridade ≥0,82 e e-mails ≥0,70 são avisados. Telefone e CPF do mesmo comprimento são comparados por diferença de um dígito; CPF requer `contact.sensitive.read`. Um advisory lock por organização serializa o preflight e a criação para evitar duas inclusões simultâneas que passem pelo aviso. Na entrada simulada, `409 similar_contact` permite vincular a conversa a um candidato ou confirmar outro cadastro. A checagem no fluxo de e-mail real permanece pendente junto com o módulo Meus E-mails; a extensão `pg_trgm` precisa ser confirmada no banco-alvo após decisão de arquitetura.

### Atividades · catálogo C-08 e registro CTT-21 (local, sem execução externa)

Metadado apenas: nenhuma rota envia mensagem, chama API, cria reunião externa ou executa automação. Estado atual da implementação, documentado antes de qualquer alteração de código.

**Rotas atuais (implementadas):**

| Método | Rota | Permissão | Contrato atual |
|---|---|---|---|
| GET | `/api/settings/activity-types` | `access.view` | `200 {items:[{id,name,behavior,active,everUsed,sortOrder,createdAt,updatedAt}]}`, ordenado por `sortOrder` e nome. Lista ativa e inativa. |
| POST | `/api/settings/activity-types` | `access.manage` | body `{name,behavior}`; `name` de 3 a 80 caracteres (trim); `behavior` ∈ `Mensagem por canal`, `Ligação`, `Reunião online`, `Reunião presencial`, `Reunião interna`, `Tarefa simples` → `201` com o item; nome duplicado sem diferenciar maiúsculas → `409 duplicate_name`. Registra auditoria `activity_type_created`. |
| PUT | `/api/settings/activity-types/:id` | `access.manage` | body `{name,behavior,active:boolean}` (campos obrigatórios) → `200` com o item; `active:false` inativa o tipo. ID inválido ou de outro tenant → `404 not_found`. Auditoria `activity_type_updated`. |
| DELETE | `/api/settings/activity-types/:id` | `access.manage` | `200 {ok:true}`; tipo com `everUsed:true` → `409 activity_type_in_use` (inativar em vez de excluir). Concorrência: a linha é bloqueada com `FOR UPDATE` antes da checagem. Auditoria `activity_type_deleted`. |
| GET | `/api/contacts/:id/activities` | `contact.read` | Contato inexistente ou de outro tenant → `404`; com acesso sensível, `200 {items}` com até 100 atividades, da mais recente para a mais antiga. Sem `contact.sensitive.read`, `200 {items:[]}`. Cada item visível: `{id,type,activityTypeId,description,occurredAt,responsible:{id,name},recordedBy:{id,name},createdAt,state,mode,reminderOffsetMinutes,completedAt,completedBy,source:'manual'}`. |
| POST | `/api/contacts/:id/activities` | `contact.write` + `contact.sensitive.read` | body `{activityTypeId|type,description,occurredAt,mode?:'realized'|'scheduled',responsibleUserId?,reminderOffsetMinutes?}`. O responsável deve ser usuário ativo do tenant com perfil ativo e `contact.sensitive.read`, caso contrário → `400`. Tipo: `activityTypeId` (UUID de tipo ativo da organização) **ou** `type` (nome). Com ambos, vale `activityTypeId`. Com `type`, a resolução segue esta ordem, sem diferenciar maiúsculas:
  1. **Nome atual do catálogo** da organização (ativo ou inativo).
  2. **Alias persistido** (`activity_type_aliases`): nome legado vinculado ao id do tipo; continua válido após renomear o tipo.
  3. **Só se não houver 1 nem 2:** um dos dez nomes legados de CTT-21 (`E-mail`, `WhatsApp`, `Telegram`, `Direct`, `Ligação`, `Reunião`, `Almoço`, `Evento`, `Envio de proposta`, `Atividade de prospecção`) é aceito como atividade **sem vínculo** (`activityTypeId:null`). `type` grava a grafia canônica da lista.
  - Tipo encontrado por 1 ou 2 e **ativo** → vinculado, `everUsed:true` na mesma transação. **Inativo** → `409 activity_type_inactive`. Renomear ou inativar o tipo não contorna esse bloqueio, porque o alias segue o id do tipo.
  - Nome que não cai em 1, 2 ou 3 → `400 validation_error`.
  - `activityTypeId` (UUID) tem precedência sobre `type`: inexistente ou de outro tenant → `400 validation_error`; inativo → `409 activity_type_inactive`.
  - Em qualquer erro nada é gravado.
  - Não há equivalência semântica. Os únicos aliases semeados são os de grafia idêntica sem diferenciar maiúsculas (ver semeadura abaixo). `E-mail`, `Reunião`, `Atividade de prospecção` e `Envio de proposta` não são associados a nenhum default: seguem sem vínculo até existir tipo homônimo ativo ou alias cadastrado pelo C-08.
  - `behavior` é apenas metadado: nenhum envio, chamada ou reunião é executado. `description` de 3 a 2.000 caracteres. `occurredAt` ISO com fuso; atividade realizada não pode ter data futura (tolerância de 60 s); programada deve estar no futuro. `reminderOffsetMinutes` ∈ `0,15,60,1440` só em programada. Responsável omitido = usuário atual; deve ser ativo da organização. → `201` com o item. |
| POST | `/api/contacts/:id/activities/:activityId/complete` | `contact.write` + `contact.sensitive.read` | Marca atividade programada como realizada. Idempotente para atividade já concluída (`200`). Atividade realizada → `409 activity_not_scheduled`. ID inválido ou fora do tenant → `404 not_found`. |

**Limitação anterior (resolvida pela extensão abaixo):** a migration `0025` fixava `contact_activities.activity_type` em 10 nomes por `CHECK`, impedindo o uso dos tipos do C-08 e dos personalizados.

**Extensão implementada (autorizada pelo coordenador; migration `0031`; D-30 acrescenta as regras de privacidade abaixo):**

- `GET /api/contact-activity-types` (`contact.read` + `contact.sensitive.read`): `200 {items:[{id,name,behavior}]}` apenas com tipos **ativos** da organização, na ordem do catálogo. Sem permissão sensível → `403`. `behavior` é apenas metadado: nada é executado nem enviado.
- **D-30 / PRM-R10:** atividades e seus metadados são conteúdo sensível. Sem `contact.sensitive.read`, a lista de atividades e os avisos de `/api/notifications` retornam vazios; as timelines de contato e empresa omitem por completo os eventos de atividade; leitura de notificação individual retorna 404. A UI mantém lembretes de conversa em fluxo independente sob `conv.view`.
- `POST /api/contacts/:id/activities`: aceita `activityTypeId` (ou `type` pelo nome, para compatibilidade). A validação do tipo ocorre na mesma transação do registro: o tipo é lido com `FOR UPDATE` no tenant, deve estar `active=true`, `everUsed` é marcado como `true` e a atividade é gravada com `activity_type_id` e com o nome do tipo em `type` (snapshot). Se algo falhar, nada é gravado.
  - Concorrência: exclusão e inativação do tipo usam a mesma linha (`FOR UPDATE` ou `UPDATE`). Se a exclusão vencer, o registro recebe `400`; se a inativação vencer, recebe `409 activity_type_inactive`. Se o registro vencer, a exclusão recebe `409 activity_type_in_use`, porque `everUsed` já está `true`. Além disso, a chave composta `(activity_type_id, organization_id)` impede vínculo entre tenants e referência órfã.
- Resposta de atividade inclui `activityTypeId` (UUID, ou `null` em registros anteriores à migration `0031`). Os demais campos, inclusive `type`, permanecem.
- Histórico: `type` é o snapshot do nome gravado. Atividades de tipo inativado continuam legíveis.
- Esquema (migration `0031_contact_activity_catalog_types.sql`): remove o `CHECK` fixo, adiciona `char_length(activity_type) BETWEEN 3 AND 80`, cria `activity_type_id` com FK composta para `activity_types` e um índice. **Backfill:** atividades anteriores cujo `activity_type` corresponde, sem diferenciar maiúsculas, a um tipo da mesma organização recebem `activity_type_id` desse tipo, e o tipo recebe `everUsed:true` mesmo se estiver inativo (histórico protegido contra exclusão). O campo `activity_type` (snapshot textual) não é alterado. Atividades sem correspondência permanecem com `activityTypeId:null`. A unicidade `(organization_id, lower(name))` de `activity_types` elimina ambiguidade. O runtime não tem privilégio de `UPDATE` em `activity_type`/`activity_type_id`, portanto o snapshot é imutável por permissão de banco. Não aplicada ao banco principal.

**Aliases persistidos (revisão 2026-12-08, migration `0031`):**

- Tabela `activity_type_aliases` por organização: `(organization_id, activity_type_id, alias_name)`. `alias_name` aceita só a grafia canônica dos dez nomes legados. Unicidade `(organization_id, lower(alias_name))`. FK composta `(activity_type_id, organization_id)` → `activity_types` com `ON DELETE CASCADE`: excluir um tipo **nunca usado** remove seus aliases. Tipo com `everUsed:true` não pode ser excluído (`409 activity_type_in_use`).
- Runtime: `SELECT,INSERT` apenas; o snapshot e o vínculo da atividade não ganham `UPDATE`.
- **Semeadura** (defaults da seção C-08 criados pela `0024`, em cada organização existente e nas novas via trigger): somente pares idênticos sem diferenciar maiúsculas: `Whatsapp`→`WhatsApp` (diferença só de caixa), `Telegram`→`Telegram`, `Ligação`→`Ligação`, `Evento`→`Evento`. **Não semeados (sem equivalência aprovada):** `E-mail`, `Reunião`, `Atividade de prospecção`, `Envio de proposta`, `Direct` e `Almoço`. Esses nomes continuam aceitos como alias legado **sem vínculo** (`activityTypeId:null`, snapshot textual preservado) enquanto não houver tipo homônimo ativo. Nenhum default C-08 é associado a eles por inferência de significado (ex.: `Email`, `Reunião Presencial`, `Proposta/Orçamento` e `Prospecção` não são vinculados a esses nomes).
- **Direção inversa (tipo C-08 com nome legado):** quando uma pessoa cria ou renomeia um tipo explicitamente com um dos dez nomes legados (ex.: `Reunião`), o sistema associa esse nome **àquele** tipo. Não há equivalência automática com outro tipo, e o nome passa a resolver para ele (nome atual, depois alias). Se o nome já é alias de outro tipo, a operação é rejeitada com `409 alias_conflict`.
- **Criar ou renomear** um tipo cujo nome é um dos dez nomes legados: o alias é garantido para esse tipo. Se o alias já pertence a **outro** tipo → `409 alias_conflict`, sem alterar nada. Renomear um tipo para fora do nome legado mantém o alias: a identidade segue o tipo.
- **Snapshot por caminho legado:** `activityTypeId` grava como snapshot o nome atual do catálogo. No caminho compatível `{type}`, uma entrada que corresponda a um dos dez aliases legados usa sua grafia canônica CTT-21 (`Whatsapp` informado como nome retorna snapshot `WhatsApp`); isso preserva o rótulo anterior sem equivalência semântica.
- **Reserva do alias:** um alias ligado continua reservado ao mesmo tipo após renomeação. Não pode ser transferido enquanto esse tipo existir; excluir um tipo sem uso remove seu alias em cascata, e tipos usados continuam protegidos por C-07. A reserva evita que a entrada legada passe a gravar em outro tipo após renomeação.
- **Histórico no momento da criação/renomeação:** se existirem atividades **sem vínculo** cujo snapshot corresponde ao nome novo ou a um alias do tipo, o tipo recebe `everUsed:true` na mesma transação. Essas linhas **não são alteradas** (vínculo e snapshot preservados) e o runtime não tem `UPDATE` nelas. Este é o caso conservador: o tipo passa a ser protegido contra exclusão sem reescrever histórico.
- **Migration 0031:** a semeadura usa somente os quatro pares idênticos acima; atividades anteriores sem vínculo cujo snapshot corresponde a um alias semeado recebem `everUsed:true` no tipo correspondente, sem relink.

**Verificação de concorrência:** a corrida entre registro e exclusão/inativação é serializada pelo bloqueio `FOR UPDATE` da linha do tipo. Não há teste E2E determinístico da corrida; a verificação é feita com um lock explícito no banco QA descartável (script de evidência fora do repositório).

### Requisição (manual, sem OCR, sem validação de cobertura)
| GET | `/api/conversations/:id/requisition` | `requisition.read` (conversa visível) | `200 {exists:false}` ou `{exists:true, version, convenio, plano, sensitiveHidden, items:[...]}` |
| PUT | `/api/conversations/:id/requisition` | `requisition.write` (conversa atribuída e aberta) | body `{expectedVersion, convenio?, plano?, items:[{description, tussText?, quantity}]}` → `200 {version}` |

- `expectedVersion` é `null` na primeira gravação e o número atual nas seguintes. Diferente do atual, retorna `409 version_conflict` e nada é gravado.
- **Concorrência da primeira gravação:** a transação bloqueia primeiro a **linha da conversa** (`SELECT ... FROM conversations WHERE id=$1 FOR UPDATE`), que existe sempre, e só depois lê ou cria a requisição. Duas primeiras gravações simultâneas ficam em fila. Como última barreira, `requisitions.conversation_id` é `UNIQUE`; uma violação (`23505`) vira `409 version_conflict`.
- Cada item tem `validationStatus = "nao_validado"` (fixo no servidor). O cliente não pode alterar esse campo. Na interface, o rótulo é "Não validado no MVP".
- Limites: até 20 itens; `description` 1 a 200 caracteres; `tussText` até 40 caracteres (texto livre, não é consultado); `quantity` de 1 a 99.
- **Dados sensíveis:** `convenio`, `plano`, e os itens (descrição, código TUSS, quantidade) exigem `contact.sensitive.read` para leitura **e** escrita. Sem a permissão, a leitura devolve `sensitiveHidden: true` sem itens, convênio ou plano, e a escrita retorna `403 sensitive_forbidden`. Sem permissão, a gravação também não altera nada.

### Auditoria (sem conteúdo sensível)
Eventos gravados em `audit_events` com `action`, `objectType`, `objectId` e `detail` restrito a contagens e identificadores:
`login_ok`, `login_fail`, `logout`, `contact_created`, `contact_updated`, `contact_viewed`, `contact_search` (`by` e `count`, nunca o termo buscado), `contact_marketing_consent_changed` (estado e, para concessão, canal; sem texto de prova), `sensitive_read`, `conversation_accepted`, `conversation_auto_assigned` (estratégia, sem dados do contato), `agent_presence_changed` (estado, sem motivo), `distribution_group_updated` (booleano), `message_sent`, `inbound_received`, `conversation_closed` (`reasonId`), `requisition_saved` (versão e quantidade de itens; nunca a descrição dos itens), `seed_applied`.
Nenhum evento registra senha, token, CPF completo, telefone completo, convênio, plano, prova textual de consentimento ou texto de mensagem.

CTT-14 local permite registro manual após confirmação do ator, informa o canal declarado (`whatsapp`, `chatbot` ou `manual`) e registra revogação manual. A integração automática com aceite de WhatsApp/chatbot e o bloqueio de campanhas não estão implementados: não há captura real nem módulo de campanhas neste MVP.

## 5. Provas exigidas (verificação local)

As verificações estão em `scripts/verify-local.sh` e `tests/e2e/`. Cobertura mínima:
1. Liveness e readiness pelo proxy; readiness responde `503` com o banco parado e volta a `200` depois.
2. Login inválido retorna `401` genérico; cookie com `HttpOnly` e `SameSite=Strict`.
3. Mutação com `Origin` de outra origem retorna `403`; sem JSON retorna `415`.
4. Jornada: inbound simulado → aceite → mensagens → requisição → gravação com versão obsoleta (`409`) → encerramento sem motivo (`400`) → encerramento com motivo → aparece em Encerrados.
5. Concorrência: dois aceites simultâneos (um `200`, um `409`); dois inbounds do mesmo contato (uma conversa aberta); duas gravações de requisição com a mesma versão (uma `409`); **duas primeiras gravações simultâneas de requisição** (uma `200`, uma `409`, uma só linha).
6. Isolamento: agente sem a fila (PRM-R2) e sem o canal (PRM-R1) recebe `404`; **perda de escopo** (fila ou canal removido de um agente com conversa atribuída) faz a conversa sumir para ele; organização B não lê nem busca dado da organização A.
7. Dados sensíveis: usuário sem `contact.sensitive.read` não vê CPF, convênio, plano nem itens da requisição (leitura, histórico e escrita); busca por `by=cpf` retorna vazia; telefone de 11 dígitos é achado por `by=phone` sem consultar CPF.
8. RLS: conexão com o papel de aplicação sem contexto de organização não lê linhas; o papel de aplicação não tem `UPDATE` nem `DELETE` em `audit_events`; seed recusa execução com `NODE_ENV=production`.
9. Persistência: após reiniciar `db` e `api`, o contato criado continua acessível.

## 6. Limites deste contrato

- Sem chave de API, OAuth, 2FA, ramal, PABX, WhatsApp, e-mail ou Zernio.
- Sem OCR, validação TUSS ou de cobertura, Copilot, Flows, Agenda, Listas, Disparos, Dashboards ou Negócios.
- Sem paginação de cursor (limites fixos de 20 e 200).
- Sem internacionalização; textos de interface em português.

## Usuários e Acesso (REC §9 item 2; REC §11; PROP C-01, C-02, C-12, C-14, C-15)

Fatia local, dados sintéticos. Migração `0004_usuarios_acesso`: aditiva, sem remoção de dados; backfill dos usuários pelo papel legado (`master`→Master, `agente`→Agente, `consulta`→Agente (consulta), `supervisao`→Supervisão). O papel legado `users.role` deixa de ser usado para autorização.

Autorização no servidor em cada rota: `access.view` lê e `access.manage` altera; `conv.transfer` transfere. Sem permissão, 403 `forbidden`; sem sessão, 401.

| Método | Rota | Permissão | Notas |
|---|---|---|---|
| GET | `/api/access/catalog` | access.view | Permissões (chave, módulo, rótulo) e níveis de visão |
| GET | `/api/access/profiles` | access.view | Perfis com permissões, visão e nº de usuários |
| POST | `/api/access/profiles` | access.manage | Cria perfil; 409 `duplicate_name` |
| PUT | `/api/access/profiles/:id` | access.manage | Perfil Master: 409 `master_fixed`; desativar o próprio perfil: 409 `self_lockout`; retirar acesso operacional com conversa, Flow ou tarefa aberta: 409 `profile_work_reassignment_required` (inativar usuários individualmente para aplicar o handoff) |
| DELETE | `/api/access/profiles/:id` | access.manage | Só sem usuários; em uso: 409 `profile_in_use` (inativar) |
| GET | `/api/access/groups` | access.view | Grupos com membros, canais e filas |
| POST / PUT | `/api/access/groups[/:id]` | access.manage | `isEquipe` define "Do meu grupo" (C-14); grupos não são excluídos, são inativados |
| GET | `/api/access/users` | access.view | Sem e-mail; nome, status, perfil, grupos e vínculos diretos |
| GET | `/api/access/users/:id/visibility-preview` | access.view | Projeção somente leitura do acesso efetivo: permissões implementadas, canais/filas, nível/regras de conversa, contatos/dados sensíveis e caixa local própria; não impersona, não carrega conteúdo nem altera dados; 404 fora do tenant |
| POST | `/api/access/users/:id/revoke-sessions` | access.manage | Sem body; revoga sessões ativas da pessoa na organização e retorna `{revokedCount}`; 404 se usuário não existe; Master só pode ser alvo de ator Master (403 `master_only`); sessão atual não pode ser alvo (409 `self_session_revoke`); operação repetida retorna 200 com zero quando não há sessões |
| PUT | `/api/access/users/:id` | access.manage | `flowReplacementUserId` opcional; na inativação, conversas em atendimento/pendentes voltam à fila atual. Flows abertos e tarefas abertas ligadas a eles ou pessoais são transferidos em uma transação para o destino escolhido, quando houver. Com trabalho aberto sem destino elegível: 409 `flow_reassignment_required`; destino inativo, fora da organização ou sem `flow.view`: 400 `flow_reassignment_target_invalid`. Perfil Master só o Master altera (403 `master_only`); inativar a si mesmo ou remover a própria gestão: 409 `self_lockout` |
| GET | `/api/access/resources` | access.view | Canais e filas da organização, para vínculos |
| GET | `/api/conversations/:id/transfer-targets` | conv.transfer | Destinos elegíveis: ativos, com visão, canal e fila no escopo |
| POST | `/api/conversations/:id/transfer` | conv.transfer | Body `{to:'user',userId,observation?}` ou `{to:'queue',queueId,observation?}`; observation opcional, até 500 caracteres; só o agente atribuído; 400 `transfer_target_invalid`; transferência direta gera aviso interno ao agente destino |
| GET | `/api/conversation-transfer-notifications` | `conv.view` | `200 {unreadCount,items:[{id,conversationId,contactName,observation,createdAt,readAt}]}`; somente notificações do próprio destinatário e conversas atualmente visíveis |
| POST | `/api/conversation-transfer-notifications/:id/read` | `conv.view` | Marca aviso próprio como lido; recurso inexistente, de outro usuário ou conversa fora do escopo retorna `404` |

Regras aplicadas (fonte: texto aprovado):
- PRM-R1 e PRM-R2: canal e fila no escopo do usuário (direto ou por grupo ativo), salvo `channels.view_all` e `queues.view_all`.
- PRM-R4: conversa fora da visão não aparece em lista, abertura, linha do tempo, histórico nem busca.
- C-12, decisão A: após transferir, o remetente perde a visão do protocolo; o histórico dele mostra só `{transferred:true, label:"Transferida por você"}`, sem id nem fila.
- C-15: dados sensíveis continuam em permissão própria (`contact.sensitive.read`).
- Mudança de perfil, escopo ou status vale na próxima requisição (`/api/me` recarrega o acesso).

Erros novos: `master_fixed`, `master_only`, `self_lockout`, `profile_in_use`, `profile_inactive`, `duplicate_name`, `transfer_target_invalid`, `flow_reassignment_required`, `flow_reassignment_target_invalid`. `last_master` existe no servidor, mas não foi exercitado pelos testes.

## Sobre a Empresa (REC §9 item 1; PROP §2 item 1 ✔; ORG-TIPO; C-07)

Fatia local, dados sintéticos. Migração `0005_sobre_a_empresa`: aditiva. Cria `org_business_units` e `org_departments` (nome único por organização, sem distinguir maiúsculas, com `active`), RLS por tenant, e adiciona as permissões `org.view` e `org.manage` ao catálogo. Só o perfil Master as recebe por padrão (PRM-R6); os demais perfis não as recebem, pois nenhuma matriz aprovada as inclui.

Autorização no servidor: `org.view` lê e `org.manage` altera. Sem permissão, 403 `forbidden`; sem sessão, 401. O escopo é o da organização da sessão (RLS e `withTenant`): item de outra organização retorna 404.

| Método | Rota | Permissão | Notas |
|---|---|---|---|
| GET | `/api/company` | org.view | `{id, name, orgType, orgTypeLabel, orgTypeEditable: false}` |
| PATCH | `/api/company` | org.manage | Body `{name}` (3 a 120 caracteres, aparado). Enviar `orgType`: 409 `org_type_locked`. Retorna o mesmo formato do GET |
| GET | `/api/company/units` · `/api/company/departments` | org.view | `{items: [{id, name, active}]}`, ordenado por nome; inativos aparecem |
| POST | `/api/company/units` · `/api/company/departments` | org.manage | Body `{name}` (3 a 80 caracteres). Cria ativo; 201. Nome repetido (sem distinguir maiúsculas): 409 `duplicate_name` |
| PUT | `/api/company/units/:id` · `/api/company/departments/:id` | org.manage | Body `{name, active}` (ambos obrigatórios). Inativar é `active: false`. Id inexistente ou de outra organização: 404 `not_found` |

## Canais e Atendimento locais (REC §9 itens 3–4; C-01, C-09, C-10, C-14, C-16)

Fatia provider-neutral para configuração persistente. O canal existente é explicitamente `simulado local`; nenhum endpoint faz chamada externa, inicia conexão ou coleta/grava credenciais. Integrações Meta Cloud, Gupshup, Z-API, Zernio, SIP/PABX e webchat aparecem como não configuradas. Estados previstos para provedores externos: `not_configured`, `credentials_missing` e `disconnected`. Alternativa de produção de e-mail via Zernio, limites pendentes de confirmação, SIP/PABX e webhooks externos permanecem gates.

| Método | Rota | Permissão no servidor | Comportamento |
|---|---|---|---|
| GET | `/api/settings/channels` | channels.manage ou queues.manage | Lista canais e filas, usuários/grupos para escopo, horários gerais e herdados; estados externos são explícitos e não conectados. |
| PATCH | `/api/settings/channels/:id` | channels.manage | Body `{distributionEnabled, defaultQueueId, hoursOverride, userIds, groupIds}`. A fila padrão precisa pertencer ao canal. Atualiza escopo de acesso em transação. |
| POST | `/api/settings/channels/:id/queues` | queues.manage | Body `{name, kind?}`; cria fila associada ao canal sob lock transacional; 201. |
| PUT | `/api/settings/queues/:id` | queues.manage | Body `{name, active, distributionEnabled, hoursOverride, userIds, groupIds}`; atualiza acesso a fila atomicamente. |
| PATCH | `/api/settings/channels/general-hours` | queues.manage | Body `{hours}`; `null` limpa. Horários têm `{intervals:[{day,start,end}]}`, dia 0–6 e HH:MM; precedência efetiva: canal → fila → geral (C-10). |
| PATCH | `/api/settings/distribution-capacity` | queues.manage | Body `{globalCapacity, userCapacities:[{userId,capacity}]}`. Limite global e exceções são `null` ou inteiros 1–500; substitui atomicamente a configuração (C-09). |
| PATCH | `/api/settings/distribution-groups/:id` | queues.manage | Body `{distributionEnabled}`; habilita ou desabilita um grupo ativo para receber distribuição automática. |
| GET | `/api/me/presence` | conv.message | Retorna `availability`, `pause_reason`, `pause_started_at` e `last_received_at` do usuário autenticado. |
| PUT | `/api/me/presence` | conv.message | Body `{availability:'available'}` ou `{availability:'paused',pauseReason}` (3–80 caracteres). Pausa exclui o agente de novos despachos; login reabre como disponível. |

Sem permissão: 403 `forbidden`; sem sessão: 401. A edição do vínculo de acesso também atualiza `user_channels`/`group_channels`, que são lidos pelo escopo de sessão. As consultas e mutações de conversa continuam aplicando simultaneamente canal e fila (PRM-R1/R2); `channels.view_all` e `queues.view_all` são exceções explícitas do modelo de acesso já existente. Filas só se associam ao canal cuja rota as criou; a fila padrão tem FK composta e a operação de criação e edição serializa no lock do canal.

O canal/filas são persistidos no schema e o histórico de alterações é auditado sem conteúdo ou credenciais. Horário é configuração, ainda sem motor que feche/abra atendimento automaticamente. A migração `0007_auto_distribution` adiciona presença do agente e elegibilidade por grupo. No canal local simulado, uma conversa nova é atribuída sem aceite manual somente se canal e fila permitem distribuição, a fila está ativa e existe agente disponível, ativo, com permissões de leitura/mensagem, associação a grupo ativo habilitado, acesso ao canal e à fila e capacidade disponível. A seleção usa menor número de conversas abertas; em empate, maior tempo desde a última atribuição (nunca atribuídos primeiro), e ID como desempate estável. Sem candidato, a conversa permanece em `fila`. A gravação é transacional com mensagem e eventos recebidos.

Essa implementação local cobre apenas o despacho básico CONV-08. Regras configuráveis de prioridade (por exemplo, urgência ou VIP), a decisão de negócio que define tais regras e a configuração de motivos/duração máxima/aprovação de pausas (CONV-02) continuam pendentes; não são inferidas nem declaradas concluídas. Não há conexão com provedor real nem alegação de prontidão de produção.

Não há exclusão (DELETE) de unidade ou departamento: C-07 permite excluir só o que nunca foi usado, e a inativação é a única remoção. Não há, hoje, nenhum vínculo de unidade ou departamento com outros registros; por isso nenhum item é "em uso" para efeito de bloqueio.

Auditoria (PRM-R7, sem conteúdo): `organization_updated` (campo `fields: "name"`), `org_unit_created`/`org_unit_updated` e `org_department_created`/`org_department_updated` (campo `active`). Nomes não são gravados na auditoria.

Fora desta fatia (proposta ou sugestão, sem decisão aprovada): CNPJ, logotipo, fuso horário, idioma, calendário de feriados, escopo de filas, agendas ou grupos por unidade e vínculo de usuário com unidade ou departamento.

**Tipo da organização (ORG-TIPO):** `org_type` é definido na ativação e não é editado. A API recusa `orgType` (409 `org_type_locked`) e o runtime não recebe `UPDATE` sobre essa coluna (só sobre `name`).

**Divergência registrada:** a decisão de 2026-11-26 em `recursos-e-configuracoes.md` diz que unidade de negócio está fora da primeira versão; a proposta marca unidades de negócio como ✔. Esta fatia segue a proposta, pelo brief. A decisão precisa ser confirmada antes de qualquer uso de unidade em filas, contatos ou conversas.

Erros novos: `org_type_locked`, `duplicate_name` (já existente), `not_found` (já existente).

## Produtos e Serviços locais (PRD-01 a PRD-12; decisões delegadas 2026-12-08)

Fatia de catálogo de produtos e serviços, estoque, pagamento e desconto. Sem integração real, sem processamento de cobrança, sem dados reais, sem publicação. Simulador Price é determinístico; arquivo local é privado; todas as decisões são operacionais (não estratégicas) e aplicáveis somente ao ambiente local.

**Permissões novas:**
- `products.view`: listar e visualizar catálogo
- `products.create`: criar produtos e serviços
- `products.edit`: editar produtos e serviços
- `products.inactivate`: inativar/reativar itens
- `products.stock.view`: visualizar estoque e capacidade
- `products.stock.adjust`: ajustar estoque e capacidade
- `products.categories.manage`: gerenciar categorias e famílias
- `products.files.manage`: gerenciar arquivos de itens (local)
- `products.cost.view`: visualizar custo e margem (separado de preço público)
- `products.payment.manage`: gerenciar regras de pagamento
- `products.discount.manage`: gerenciar políticas de desconto
- `products.discount.approve`: aprovar descontos acima do limite
- `products.export`: exportar catálogo

| Método | Rota | Permissão | Notas |
|---|---|---|---|
| GET | `/api/products/categories` | `products.view` | `200 {items:[{id,name,description,active,createdAt}]}` |
| POST | `/api/products/categories` | `products.categories.manage` | Body `{name,description?}` → `201` com item; nome único por org → `409 duplicate_name` |
| PUT | `/api/products/categories/:id` | `products.categories.manage` | Body `{name,description?,active}` → `200` com item |
| GET | `/api/products?type=product\|service&categoryId=&search=&status=active\|inactive` | `products.view` | `200 {items:[...]}` com itens. Resposta inclui `{id,type,name,sku,description,categoryId,familyId,defaultValueCents,active,createdAt}`; `defaultValueCents` é Valor Padrão público e sempre aparece. Campos de estoque (`stockUnits`, `capacityUnits`, `stockLowThreshold`, `stockLowThresholdEffective`, `stockLow`, `stockInitialized`) só aparecem com `products.stock.view` **e** com a posição do tipo ligada em `/api/products/stock-settings` (PRD-07); caso contrário são omitidos (nunca nulos). Ver seção PRD-07 abaixo. |
| POST | `/api/products` | `products.create` | Body `{type:'product'\|'service',categoryId,familyId,name,sku,description?,defaultValueCents,stockUnits?,stockLowThreshold?,capacityUnits?}` → `201` com o item criado e os campos públicos. **`sku` obrigatório e não vazio para `type=product`** (1–50 caracteres, `^[A-Z0-9_.-]+$`, sem preenchimento automático); opcional para serviço (ausente, `null` ou vazio grava `null`). SKU preenchido é único por organização; conflito do índice único retorna `409 {error:{code:'duplicate_sku',message:'SKU já cadastrado nesta organização'}}`. Com posição de produtos ligada, `stockUnits` ausente ou `null` na criação significa **não informado** (`stockInitialized:false`, sem selo Baixo); só valor inteiro ≥0, inclusive 0, inicializa o saldo (revisão F-02); `stockLowThreshold` é opcional (inteiro ≥0 = limite do item; `null` ou ausente = herda o padrão da organização, inicialmente 10). Saldo inicial >0 gera movimento `Saldo inicial no cadastro`. Com a posição desligada, `stockUnits` e `stockLowThreshold` são recusados com `400 validation_error` e o item fica sem saldo informado (`stockInitialized:false`). Com capacidade de serviços ligada, `capacityUnits` ausente significa **não informado** (`stockInitialized:false`); `null` explícito significa **Ilimitado** conhecido (revisão F-03); inteiro ≥0 é vagas; `stockLowThreshold` é opcional, como em produto. Com a capacidade desligada, `capacityUnits` é recusado e o item fica `stockInitialized:false`. Categoria e família devem existir no tenant da sessão, a família pertencer à categoria e ambas estarem ativas; inválidos retornam `400 validation_error`. `defaultValueCents` é inteiro ≥0 em centavos BRL e sempre é retornado. Resposta só inclui campos de estoque/capacidade com `products.stock.view`; estoque inicial na criação é permitido por `products.create`. |
| PUT | `/api/products/:id` | `products.edit` | Body de edição com `type?`, `categoryId`, `familyId`, `name`, `sku`, `description?`, `defaultValueCents` e o campo aplicável (`stockUnits` + `stockLowThreshold` para produto; `capacityUnits` para serviço) → `200` com item persistido. Persiste SKU, categoria, família, nome, descrição, Valor Padrão e estoque/alerta/capacidade. **`type` não pode mudar**; tentativa retorna `400 validation_error`. SKU de produto é obrigatório e não vazio; de serviço é opcional (omissão mantém valor atual); formato e unicidade seguem POST, com `409 {error:{code:'duplicate_sku',message:'SKU já cadastrado nesta organização'}}` recuperável. Categoria e família devem pertencer ao mesmo tenant e corresponder entre si; ao alterar vínculo, ambas precisam estar ativas. Campos de estoque/capacidade omitidos mantêm valor atual; qualquer alteração exige `products.stock.adjust` e, sem a permissão, retorna `403 forbidden` sem gravar. Mudança de saldo gera movimento `Ajuste pelo cadastro do produto`. Item inexistente ou de outro tenant retorna `404 not_found`. Resposta sempre inclui `defaultValueCents` e omite estoque/capacidade sem `products.stock.view`. |
| PATCH | `/api/products/:id/status` | `products.inactivate` | Body `{active:boolean}` → `200` com item. Resposta sempre inclui o Valor Padrão público e omite estoque/capacidade sem `products.stock.view`. |
| POST | `/api/products/:id/stock-adjustment` | `products.stock.adjust` | Body `{quantityChange:integer,reason:string}` (produto com estoque). O produto deve existir, ser do tipo `product`, com posição ligada e saldo inicializado. `quantityChange` é inteiro diferente de zero (pode ser negativo) e `reason` tem 1–200 caracteres. Após confirmar a movimentação e atualizar o saldo na mesma transação, retorna `201 {message,newStock}` para quem também tem `products.stock.view` e `201 {message}` para quem só pode ajustar. Se o ajuste gerar saldo negativo, retorna `400 validation_error`. Sem leitura, a mensagem é “Estoque insuficiente para a redução solicitada”, sem valores. |
| GET | `/api/products/payment-rule-categories` | `products.payment.manage` | `200 {items:[{id,name,active:true}]}`; somente categorias ativas da organização, para o seletor da configuração. |
| GET | `/api/products/payment-rules` | `products.payment.manage` | `200 {items:[{id,categoryId,name,method,minValueCents,maxValueCents,parcelsMin,parcelsMax,parcelMinValueCents,ratePercent,monthlyInterestPercent,methodDiscountPercent,interestFreeParcelsMax,isDefault,active,createdAt}]}` |
| POST | `/api/products/payment-rules` | `products.payment.manage` | Body `{name,method:'credit_card'\|'debit'\|'pix'\|'boleto'\|'bank_transfer'\|'cash',categoryId?:UUID\|null,minValueCents,maxValueCents,parcelsMin,parcelsMax,parcelMinValueCents,ratePercent,monthlyInterestPercent,methodDiscountPercent?:0–100,interestFreeParcelsMax?:≥0}` → `201` com item. `categoryId:null` aplica a todas as categorias; UUID deve pertencer à organização autenticada. `methodDiscountPercent` é desconto por método após desconto comercial. `interestFreeParcelsMax` é máximo de parcelas sem juros (0 = nenhuma parcela sem juros). |
| PUT | `/api/products/payment-rules/:id` | `products.payment.manage` | Body `{name,method,active,minValueCents,maxValueCents,parcelsMin,parcelsMax,parcelMinValueCents,ratePercent,monthlyInterestPercent,categoryId?:UUID\|null,methodDiscountPercent?:0–100,interestFreeParcelsMax?:≥0}` → `200` com item atualizado. `categoryId:null` remove o filtro de categoria; `method` é alterável. |
| PATCH | `/api/products/payment-rules/:id/status` | `products.payment.manage` | Body `{active:boolean}` → `200` com item. Ativa/inativa a regra. |
| DELETE | `/api/products/payment-rules/:id` | `products.payment.manage` | `204`. Deleta a regra de pagamento. |
| GET | `/api/products/discount-policies` | `products.discount.manage` | `200 {items:[{id,name,description,priority,criteria:'value_range'\|'category'\|'family',minOrderValueCents,maxOrderValueCents,categoryId,familyId,discountType:'fixed_cents'\|'percent',discountAmount,applyRule:'max_only'\|'sum',limitPerProfilePercent,requireApprovalAbovePercent,approvalRequired:boolean,isDefault:boolean,active,validFrom?,validUntil?}]}` |
| POST | `/api/products/discount-policies` | `products.discount.manage` | Body `{name,description?,criteria,discountType,discountAmount,applyRule?:'max_only'\|'sum',limitPerProfilePercent?:0–100,requireApprovalAbovePercent?:0–100,approvalRequired?:boolean,isDefault?:boolean,validFrom?,validUntil?}` → `201` com item. Critério: valor/categoria/família. Tipo: centavos fixos ou percentual. Aplicação: `max_only` (maior desconto apenas) ou `sum` (soma descontos, limitado a 100%). `approvalRequired` indica se desconto desta política requer aprovação. `isDefault` marca padrão dentro da categoria/critério (único ativo por default). |
| PUT | `/api/products/discount-policies/:id` | `products.discount.manage` | Body `{name,description?,active,priority,applyRule?:'max_only'\|'sum',approvalRequired?:boolean,isDefault?:boolean,validFrom?,validUntil?}` → `200` com item atualizado. `validFrom` e `validUntil` são ISO 8601 UTC opcionais; política ativa fora desse período não é elegível no simulador. |
| PATCH | `/api/products/discount-policies/:id/status` | `products.discount.manage` | Body `{active:boolean}` → `200` com item. Ativa/inativa a política. |
| DELETE | `/api/products/discount-policies/:id` | `products.discount.manage` | `204`. Deleta a política de desconto. |
| GET | `/api/products/discount-profile-ceilings/:profileId` | `products.discount.manage` | `200 {id,profileId,maxDiscountPercent,active,createdAt}`. Retorna limite de desconto máximo para um perfil de acesso (RBAC). Usado na simulação de preços para limitar descontos aplicáveis. |
| PUT | `/api/products/discount-profile-ceilings/:profileId` | `products.discount.manage` | Body `{maxDiscountPercent:0–100,active?:boolean}` → `200` com item. Define ou atualiza limite de desconto para perfil. Perfil deve existir e pertencer à organização. Idempotente: cria se não existir, atualiza se existir. |
| POST | `/api/products/discount-approvals` | `products.discount.approve` | Body `{discountPolicyId,discountPercent,limitPercent,overrideReason?}` → `201 {id,discountPolicyId,discountPercent,limitPercent,approvalStatus:'approved',createdAt}`. Registra uma exceção de desconto acima do teto por perfil/usuário para auditoria. |
| POST | `/api/products/payment-simulator` | `products.view` | Body `{totalCents,parcels,monthlyInterestPercent,ratePercent}` → `200 {totalCents,parcels,ratePercent,monthlyInterestPercent,installments:[{parcel,principal,interest,total}],totalFinalCents}` |
| POST | `/api/products/pricing-simulator` | `products.view` | Body `{totalCents,categoryId?,familyId?}` → `200 {originalTotalCents,appliedDiscountCents,discountPercentApplied,discountEligibleCents,discountCutByCeiling:boolean,approvalRequired:boolean,profileCeilingPercent,finalTotalCents,discountPolicies:[{policyId,discountValue,approvalRequired:boolean}],paymentMethods:[{method,methodDiscountPercent,eligibleParcels:[{parcels,withInterest:boolean,installments:[{parcel,principal,interest,total}],totalFinalCents}]}],note:"Simulação local sem cobrança"}`. Retorna descontos elegíveis e formas de pagamento aplicáveis ao valor total, sem processar cobrança. `discountEligibleCents` é o desconto máximo antes de limitações. `discountCutByCeiling` indica se foi reduzido pelo teto do perfil. `approvalRequired` marca se aprovação é necessária. Desconto escolhe o maior entre: (1) soma de políticas com `applyRule='sum'`, (2) máximo entre demais políticas; resultado é limitado por teto de perfil via `/api/products/discount-profile-ceilings/:profileId` e nunca ultrapassa 100%. Cada método mostra `methodDiscountPercent` e parcelas com `withInterest` indicando se há juros além do permitido grátis. |
| GET | `/api/products/:sourceProductId/cross-selling` | `products.view` | Lista itens sugeridos para venda cruzada; retorna `{items:[{id,targetProductId,displayOrder,product:{...}}]}` |
| POST | `/api/products/:sourceProductId/cross-selling` | `products.edit` | Body `{targetProductId,displayOrder?}` → `201` com item. Rejeita autopromoção (source === target). |
| PUT | `/api/products/cross-selling/:crossSellingId` | `products.edit` | Body `{displayOrder}` → `200` com item atualizado. |
| DELETE | `/api/products/cross-selling/:crossSellingId` | `products.edit` | `204`. |

**Simulador Price (PRD-12):**
- Determinístico: mesmos parâmetros → mesmo resultado.
- Sem juros (`monthlyInterestPercent=0`): divide o total (`principal + taxa`) igualmente entre parcelas; arredonda para centavos; ajusta a última parcela para fechar o total.
- Com juros: usa taxa mensal efetiva e fórmula de amortização Price (juros compostos); calcula juros por parcela; arredonda cada parcela para centavos; ajusta a última para fechar.
- Nenhuma cobrança nem promessa de aprovação.

**Simulador de Preços Combinado (PRD-09–12):**
- Rota `/api/products/pricing-simulator` recebe um total e opcionalmente uma categoria.
- Avalia elegibilidade de políticas de desconto ativas (respeitando `validFrom` e `validUntil`).
- Aplica o desconto máximo elegível por padrão (`applyRule='max_only'`); soma de descontos ocorre quando `applyRule='sum'` está habilitado na política.
- Teto de desconto por perfil: cada perfil (RBAC via `access_profiles.id`) tem limite configurável via `/api/products/discount-profile-ceilings/:profileId`; desconto final nunca ultrapassa este teto nem 100% do total.
- Encontra regras de pagamento aplicáveis ao valor final (após desconto) e simula parcelas elegíveis para cada método.
- Respostas incluem descontos aplicados (políticas), percentual final, teto de perfil aplicado e métodos de pagamento com parcelas disponíveis.
- Sem cobrança, sem promessa de aprovação, sem armazenamento de simulação.
- Auditoria de aprovação manual: `/api/products/discount-approvals` registra quando um usuário com `products.discount.approve` aceita um desconto acima do limite configurado (`require_approval_above_percent` em discount_policies).

**Regras de Pagamento (PRD-09):**
- Organizadas por organização; uma regra padrão global + opcional regras por categoria.
- Cada regra declara método, faixa de valor, número de parcelas, taxa (%) e juros mensais (%).
- Taxa é percentual único sobre o principal; arredonda para centavos inteiros e é somado ao valor antes de aplicar juros.
- Sem juros: divide igualmente. Com juros: Price com amortização.
- Validação: `minValue < maxValue`, `parcelsMin ≤ parcelsMax`, `parcelMinValueCents ≥ 100 centavos`.

**Políticas de Desconto (PRD-10, PRD-11):**
- Organizadas por organização; seleção determinística.
- Critérios: valor mínimo/máximo da nota, categoria, família do item.
- Tipos: centavos fixos ou percentual.
- Aplicação: `applyRule='max_only'` (apenas o maior) ou `applyRule='sum'` (soma com limite 100%); valor padrão `max_only`.
- Campos opcionais: `validFrom`, `validUntil` (ISO 8601 UTC); política fora dessa janela não é elegível.
- `limitPerProfilePercent`: teto máximo por perfil/usuário dentro desta política (opcional; restrição adicional ao teto global).
- `requireApprovalAbovePercent`: se aplicado desconto > este %, usuário com `products.discount.approve` pode registrar uma aprovação via `/api/products/discount-approvals` para auditoria.
- **Tetos de desconto:** limite global por perfil (via `/api/products/discount-profile-ceilings`) + limite por política (`limitPerProfilePercent`); ambos são respeitados.
- Sem dados reais, sem envio a terceiros, sem autenticação de cliente. Simulação local clara.

**Validação de Isolamento (PRD-09–12):**
- Todas as regras e políticas são tenant-scoped (organization_id obrigatório).
- RLS garante que usuários de org1 não veem regras/políticas de org2.
- Simulador só avalia regras e políticas da organização da sessão.

**Estoque (PRD-07, corrigido 2026-12-08):**
- **FOR UPDATE:** SELECT de estoque usa lock transacional para evitar condição de corrida em ajustes simultâneos.
- **balance_after obrigatório:** cada movimento registra o saldo após a operação para auditoria e verificação.
- **Redução negativa de estoque:** `quantityChange` aceita valores negativos; prevenção de saldo negativo rejeita ajustes que resultem em `stockUnits < 0`.

**Validação de filtros (PRD-02, corrigido 2026-12-08):**
- `/api/products`: parâmetros `type` e `status` são validados; valores fora de `['product','service']` ou `['active','inactive']` retornam `400 validation_error`.

**Valor Padrão (PRD-03, corrigido 2026-12-08):**
- `defaultValueCents` sempre aparece em respostas de produtos, sem ser dependente de permissão `products.cost.view` (esse campo é o preço público, não o custo). Esta regra prevalece sobre a descrição de `GET /api/products` na tabela acima, que deve ser lida como preço público sempre presente.

**Cadastro e edição (PRD-03/PRD-04, follow-up 2026-12-09):**
- SKU obrigatório para produto e opcional para serviço (PRD-03, requisito aprovado; a tabela de decisões delegadas que dizia “opcional para ambos” está sendo corrigida pelo coordenador). Quando preenchido, valem formato e unicidade por organização (índice `products_sku_org_idx`; sem migration nova). Duplicado → `409 duplicate_sku` com `error.message` recuperável ('SKU já cadastrado nesta organização').
- Tenant: categoria e família são validadas na organização da sessão; a família deve pertencer à categoria informada.
- Interface: a tela bloqueia SKU vazio em produto e SKU fora do formato (produto ou serviço preenchido) antes da chamada; não preenche SKU automaticamente.
- Foto de produto: **sem contrato de upload, armazenamento ou leitura nesta API**; a interface mostra o campo como indisponível. Nenhum campo de foto é aceito ou devolvido.
- Gates de leitura e escrita: Valor Padrão é preço público e sempre aparece; estoque e capacidade só aparecem na resposta com `products.stock.view`; alterar estoque/capacidade no PUT exige `products.stock.adjust`; criar com saldo inicial exige `products.create`. PUT sem campos de estoque/capacidade preserva os valores atuais.

**Capacidade de Serviço (PRD-04, corrigido 2026-12-08):**
- Serviços podem ter `capacityUnits: null` (ilimitado) ou `capacityUnits: 0+` (limitado). Ambos são aceitos na criação e edição.

**Cross-selling (PRD-06, implementado 2026-12-08):**
- Tabela `product_cross_selling` armazena sugestões direcionadas entre itens ativos da mesma organização, sem autopromoção.
- Autorização: `products.edit` para criar/atualizar/remover; `products.view` para listar.
- Contrato local: tenant-safe, sem callback externo, sem IA.
- Resposta inclui o produto-alvo com todos os seus campos públicos.

**Estoque (PRD-07):**
- Produtos: `stockUnits` ≥ 0 (inteiro).
- Serviços: `capacityUnits` inteiro (vagas) ou `null` (ilimitado).
- Alerta (atualizado por PRD-07, 2026-12-10): limite efetivo = `stockLowThreshold` do item, ou o padrão da organização (10) quando nulo. `stockLow=true` quando `saldo ≤ limite efetivo`, com saldo/capacidade informados e limitado. O valor 0 antigo como padrão foi substituído (ver limitação abaixo).
- Ajuste manual: `quantityChange` (positivo/negativo) com motivo auditado; operação é **atômica** (banco de dados em uma transação).
- **Prevenção de saldo negativo:** qualquer ajuste que resultaria em `stockUnits < 0` é rejeitado com `400 validation_error` e nada é alterado no banco. Com `products.stock.view` a mensagem inclui o saldo atual e a redução solicitada. Sem essa permissão, a confirmação de sucesso omite `newStock` e a rejeição por insuficiência usa uma mensagem fixa, sem valores.
- **Visibilidade:** campos de estoque (`stockUnits`, `stockLowThreshold`, `capacityUnits`) são retornados somente se o usuário tem permissão `products.stock.view`. Sem a permissão, são omitidos (nunca nulos).

**Configuração de estoque e vagas (PRD-07, implementado 2026-12-10; estado parcial):**
- Migration `0051_product_stock_settings.sql`: tabela `product_stock_settings` (uma linha por organização, RLS, tenant-scoped) com `use_product_stock` e `use_service_capacity` (independentes, default `true`) e `default_low_threshold` (default `10`, 0–100000). Ausência de linha = defaults. Coluna `products.stock_initialized` (default `true` para itens existentes).
- `GET /api/products/stock-settings` (`products.view`) → `200 {useProductStock,useServiceCapacity,defaultLowThreshold,updatedAt}`. **Decisão ratificada (F-07):** a leitura exige só `products.view` porque devolve apenas toggles e padrão, nunca saldo, capacidade ou limite de item. Valores de itens continuam exigindo `products.stock.view` (testado: perfil sem essa permissão não recebe nenhum campo de estoque em `GET /api/products`).
- `PUT /api/products/stock-settings` (`products.stock.adjust`; sem outra permissão nova) → corpo com ao menos um dos três campos; tipos inválidos ou corpo vazio → `400`. Sem permissão → `403` sem gravar. Sucesso → `200` com a configuração gravada; auditoria `product_stock_settings_updated` com nomes dos campos alterados, sem valores.
- **Posição desligada** (`useProductStock=false` ou `useServiceCapacity=false`): API não serializa os campos de estoque/vagas do tipo, não aceita ajuste (`POST .../stock-adjustment` → `409 stock_setting_disabled`), recusa esses campos em POST/PUT (`400`). Valores armazenados **não** são apagados nem zerados; religar recupera o estado anterior.
- **Não inicializado:** item criado com posição desligada fica `stockInitialized:false` e `stockUnits`/`capacityUnits` nulos. Na interface aparece como "Saldo não informado" / "Capacidade não informada", nunca como zero, e não gera selo Baixo. Ajuste manual antes do saldo inicial → `409 stock_not_initialized`. Primeiro saldo informado por PUT (`products.stock.adjust`) inicializa o item e gera movimento `Saldo inicial informado pelo cadastro` (exceto zero, pela CHECK de movimento).
- **Limite por item:** `stockLowThreshold` nulo herda `default_low_threshold`; valor inteiro é override. Mudar o padrão não altera itens com override. Novo produto sem limite herda 10.
- **Ajuste manual:** só com a posição ligada e saldo inicializado; `quantityChange=0` → `400`; saldo negativo → `400` sem gravar; cada ajuste grava movimento com `balance_after`.
- **Edição (F-04 e F-10):** omitir saldo, capacidade ou limite por item no PUT preserva o respectivo valor armazenado. A interface omite os campos quando a posição está desligada ou quando falta `products.stock.view`, inclusive para quem tem `products.stock.adjust`. A validação local de saldo vazio só se aplica quando o campo está visível e editável. Enviar saldo nulo para item com saldo já informado → `400 validation_error`. Capacidade "Não informada" não é enviada.
- **Confirmação dos PUTs (F-11):** `PUT /api/products/:id` e `PUT /api/products/stock-settings` retornam `200` após confirmar a transação. Falha de COMMIT segue o tratamento de erro da API e não confirma a gravação.
- **Saldo zero (F-05, limitação registrada):** `0` explícito inicializa o saldo como valor conhecido. Como a CHECK de `product_stock_movements` exige quantidade diferente de zero, **não há linha de movimento** para saldo inicial zero. Em vez disso grava-se auditoria `product_stock_initialized` com `detail.count=0` (sem inventar movimentação).
- **Controles (F-06):** sem `products.stock.adjust`, os switches e o campo de alerta padrão **não são renderizados**; aparece apenas um resumo de leitura com o padrão atual.
- **Alerta padrão no formulário:** exige um número explícito inteiro entre 0 e 100000, inclusive zero. Campo vazio é inválido e não envia PUT.
- **Limitação registrada:** itens anteriores a 0051 com `stock_low_threshold = 0` podem ter recebido 0 pelo padrão antigo e não são distinguíveis de um override explícito 0. A migration não os altera; a organização deve revisá-los.
- **Em aberto (não concluído):** baixa automática quando um pedido é confirmado e integração com ERP/estoque não existem no runtime local. Nada é simulado. PRD-07 não está selado como concluído.

**Ciclo de vida (PRD-08, C-07):**
- Item sem uso: pode ser excluído.
- Item referenciado (ofertas/orçamentos): inativado; pode ser reativado.
- Nenhuma exclusão de item referenciado.

**Arquivos (PRD-05, estado local):**
- `POST /api/products/:productId/files` recebe bytes `application/octet-stream` e nome codificado em `X-File-Name`; suporta as quatro categorias aprovadas: Fotos (PNG, JPEG, WebP), Vídeos (MP4, WebM), Manuais técnicos (PDF) e Apresentação comercial (PPTX), até 20 MiB por arquivo. Extensão e assinatura inicial devem corresponder; MIME do cliente não é usado para detecção. Resposta `201` contém `{id,name,mimeType,sizeBytes,fileType,createdAt}`.
- `GET /api/products/:productId/files` lista metadados; `GET /api/products/files/:fileId/content` entrega o conteúdo autenticado como attachment; `DELETE /api/products/files/:fileId` remove metadados e bytes. Todas exigem sessão e `products.files.manage`; respostas são limitadas ao tenant da sessão. Os GET de metadados e bytes retornam `Cache-Control: no-store`.
- Bytes ficam em `PRODUCT_FILES_DIR` (padrão `/var/lib/doctorsale/product-files`), montado somente na API pelo volume Compose `DOCTORSALE_PRODUCT_FILES_VOLUME`, com nomes UUID aleatórios sem extensão e permissões locais restritas. O diretório não é servido como mídia estática; caminhos físicos nunca são retornados.
- `GET /api/products` acrescenta `fileCounts: {photo,video,manual,presentation}` somente quando o usuário tem `products.files.manage`; contagens são zero real quando vazias e não são retornadas a perfis sem essa permissão.
- A tela permite anexar, listar, visualizar imagens e vídeos localmente, abrir formatos compatíveis no navegador, baixar e remover. A lista do produto exibe as quatro contagens por categoria. Nomes, categoria, MIME e tamanho aparecem na gestão de anexos.
- Limite local: assinatura inicial não valida integralmente os arquivos Office/vídeo, não é varredura antimalware nem análise de conteúdo. Não habilita envio em Conversas nem publicação em landpages. Uso de arquivos reais/produção continua bloqueado por antimalware, retenção e storage de produção; backup foi dispensado como gate pela direção.

**Permissões padrão (Master):**
- Master: todas as 13 permissões.
- Outros perfis: nenhuma (negar por padrão, conforme delegação).

**Enforcement de permissões (server-side):**
- `products.stock.view`: permite ler os campos `stockUnits`, `stockLowThreshold` e `capacityUnits`. Sem a permissão, esses campos são omitidos das respostas de item (GET, POST, PUT, PATCH). Ajuste de estoque requer `products.stock.adjust` (separado).
- `products.cost.view`: custo e margem bruta só aparecem com `products.view` e esta permissão. `costCents` é opcional; margem em centavos é `defaultValueCents - costCents` e percentual é margem/preço × 100 (nulo se custo ausente ou preço zero). Preço público `defaultValueCents` continua separado e sempre visível com `products.view`. Escrita de `costCents` requer também `products.create` ou `products.edit`; envio sem permissão é recusado. Auditoria registra somente o nome do campo alterado, nunca valores financeiros. Ver D-31.
- Campos de estoque/capacidade respeitam `products.stock.view`: nunca aparecem como `null`, são simplesmente ausentes do objeto JSON sem autorização (PRM-R4).
- Nenhum endpoint retorna 403 por falta de `stock.view` ou `cost.view` em GET de catálogo; campos de estoque são omitidos e preço público permanece visível. Erros 403 ocorrem em operações que **exigem** permissão explícita (ex.: `products.stock.adjust` no PUT ou no ajuste manual).

**RLS e isolamento:**
- Tenant-scoped: `organization_id` em todas as tabelas.
- Usuário vê somente dados da organização da sessão.

Sem paginação, sem dependência de Listas ou Disparos (marcadas no catálogo como dependências futuras). Cruzamento de itens (cross-selling) é local e direcional; sugestão nunca altera preço. Fórmulas de desconto e pagamento são operacionais; nenhuma integração real é feita. Este contrato é local e sintético; prontidão de produção permanece sob gates aprovados pelo responsável técnico e pelo negócio.
