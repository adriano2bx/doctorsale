# Contrato local · Chat interno (CHT-01)

> Contrato **apenas local** (backend, dados sintéticos). Conversa direta 1:1 em texto, persistente, sem edição nem exclusão. Não há interface, tempo real, presença, não lidas, mídia, grupos, canal externo nem integração. Não é prontidão de produção.
>
> Fontes: `docs/product/recursos-e-configuracoes.md` (CHT-01 e MK-94, rótulo "Aplicado (v2.1.0)" da fonte, que descreve o mockup e não o código), `docs/product/proposta-configuracoes-e-permissoes.md` (sugestão "Usar chat interno ➕", não aprovada), `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` (aditivo "Chat Interno · 2026-12-09"), `artifacts/coordination/production-loop-20261209/specs/chat-internal-design.md` (§4 a §6), `docs/contracts/MVP-LOCAL-HTTP.md` (erros, sessão, origem).
>
> Implementação: `backend/src/internal-chat.ts`; migração `backend/migrations/0038_internal_chat.sql`; permissão em `backend/src/permissions.ts`; registro em `backend/src/app.ts`; testes `backend/test/internal-chat.test.ts`.

## 1. Rotas

Prefixo `/api/chat`. Todas exigem sessão e `conv.chat`. Mutações passam pelos hooks globais de origem (`403 origin_denied`) e de `Content-Type` JSON (`415`).

| Método | Caminho | Entrada | Sucesso |
|---|---|---|---|
| GET | `/api/chat/participants` | — | `200 {items: [{id, name}]}`, ordenado por nome; sem paginação nesta fatia |
| GET | `/api/chat/threads/:peerId/messages?limit=&cursor=` | `limit` 1–100 (padrão 50); `cursor` opaco | `200 {items: [{id, authorUserId, body, createdAt, own}], nextCursor}` |
| POST | `/api/chat/threads/:peerId/messages` | corpo **exatamente** `{clientMessageId, body}` | `201 {message}` na primeira gravação; `200 {message}` na repetição idêntica |

- `items` de mensagens vêm em ordem decrescente por `(createdAt, id)`. `createdAt` é ISO UTC. `own` é `true` quando o autor é o ator.
- `nextCursor` é `null` na última página. Não há `offset`.
- `GET` nunca cria thread. A thread é criada no primeiro envio.
- Sem thread, `GET` responde `200` com `items: []` e `nextCursor: null`.

## 2. Erros

| HTTP | `code` | Quando |
|---|---|---|
| 400 | `validation_error` | `peerId` malformado; `peerId` igual ao ator; `limit` fora de 1–100, não numérico ou repetido; `cursor` repetido, malformado, adulterado ou de outro par; corpo com chave ausente ou extra; `clientMessageId` não UUID; `body` não string, vazio após trim, com mais de 2000 caracteres (contados por ponto de código), com NUL ou com surrogate isolado |
| 401 | `unauthenticated` | Sem sessão válida, ou usuário inativo |
| 403 | `forbidden` | Ator sem `conv.chat` (ou perfil inativo). Verificado antes de qualquer leitura de negócio |
| 403 | `origin_denied` | Origem ou `Sec-Fetch-Site` de outro site |
| 404 | `not_found` | Par não elegível: inexistente, de outra organização, inativo, com perfil inativo ou sem `conv.chat`. As respostas são indistinguíveis |
| 409 | `idempotency_conflict` | Mesmo `clientMessageId` do mesmo ator, com outro corpo ou outro par |
| 415 | `unsupported_media_type` | Mutação sem `Content-Type: application/json` |
| 500 | `internal_error` | Falha inesperada. Inclui falha de auditoria, que desfaz a transação inteira |

Mensagens de erro são em português e não contêm conteúdo de mensagem nem nome de participante.

## 3. Autorização e elegibilidade

Ordem em toda rota: `requireAuth` (401) → `conv.chat` (403) → validação de parâmetros e corpo (400) → tenant → par elegível (404) → consulta ou escrita.

Participante elegível: usuário da mesma organização, `status = 'ativo'`, com perfil ativo e com `conv.chat` no perfil, diferente do ator. **Ambos** os lados precisam da permissão.

- `conv.chat` é negada por padrão. A migração 0038 concede somente a perfis `is_master`, nas organizações existentes e na função de perfis padrão de novas organizações. Agente, Supervisão e demais começam sem ela.
- Master pode conceder `conv.chat` a outros perfis pela tela de acesso, sob a regra PRM-R6 já existente (não concede o que não possui).
- Revogação e inativação valem na próxima requisição: `requireAuth` recarrega o acesso a cada chamada.
- Master e supervisores **não** leem conversas de terceiros. Não há rota de supervisão nesta fatia.

## 4. Thread e mensagens

- Thread canônica por par: `user_low_id = LEAST(a, b)` e `user_high_id = GREATEST(a, b)`, única por organização. Criada no primeiro envio com `INSERT … ON CONFLICT DO NOTHING`.
- Mensagens são lidas apenas pela thread do par do ator. Nenhuma rota lê outro par.
- Texto puro, `trim` aplicado antes de gravar. Sem HTML.
- Sem edição, sem exclusão, sem grupos, sem anexos, sem áudio, sem presença, sem não lidas, sem polling.

## 5. Idempotência

- `clientMessageId` identifica a tentativa e é único por `(organização, autor, clientMessageId)`.
- Repetição idêntica (mesmo ator, mesmo par, mesmo corpo após trim) devolve a mesma mensagem com `200`. Não gera nova auditoria.
- Mesmo identificador com outro corpo ou outro par devolve `409`.
- Envios concorrentes com identificadores diferentes são gravados todos. Envios concorrentes com o mesmo identificador geram uma linha: um `201` e um `200`.

## 6. Cursor

- Cursor opaco: base64url de `{t, i, s}`, em que `t` é o `created_at` da última mensagem da página com microssegundos em UTC, `i` é o id dela e `s` é uma marca de integridade ligada ao par.
- Cursor alterado, de outro par ou fora do formato devolve `400`. A marca de integridade não é segredo criptográfico: impede adulteração acidental e troca entre pares, não uma adulteração deliberada com cálculo da marca. A autorização não depende do cursor, porque o filtro por par é sempre aplicado.
- Mensagens confirmadas depois de uma página ser lida podem não aparecer em páginas seguintes, quando têm `createdAt` anterior ao cursor. Não há perda de mensagens já gravadas.

## 7. Auditoria e logs

- Envio aprovado grava `audit_events` com `action = 'internal_chat_message_sent'`, `object_type = 'internal_chat_message'`, `object_id` = id da mensagem e `detail = {}`. A auditoria é gravada na mesma transação da mensagem.
- Nunca gravar corpo, nome de participante, identificador do par ou PII em log ou auditoria.
- Leitura não é auditada nesta fatia.
- Logs da aplicação registram só método, padrão de rota e status.

## 8. Dados e retenção

- Tabelas `internal_chat_threads` e `internal_chat_messages`, com RLS por `app.org_id` e chaves compostas com `organization_id`. Nenhuma tabela guarda e-mail, telefone ou nome de participante.
- Autor precisa ser um dos dois participantes da thread (gatilho e chave composta).
- Append-only, garantia precisa:
  - **Papel runtime (`doctorsale_app`)**: não tem `UPDATE`, `DELETE` nem `TRUNCATE` nas duas tabelas (`REVOKE` na migração 0038). Tem apenas `SELECT` e `INSERT`. Isto é verificado por `backend/src/db-checks.ts` e pelo teste focal.
  - **Gatilhos** `BEFORE UPDATE OR DELETE` (`internal_chat_forbid_mutation`) em `internal_chat_messages` e `internal_chat_threads` rejeitam alteração e exclusão por linha, mesmo que o privilégio seja concedido por engano a um papel não superusuário. O teste focal comprova isso concedendo o privilégio temporariamente.
  - **`TRUNCATE` não tem gatilho.** A proteção contra `TRUNCATE` é só o `REVOKE` do papel runtime.
  - **Fora da garantia**: superusuário ou dono das tabelas pode desabilitar gatilhos, alterar grants ou truncar. Nenhuma proteção contra esse papel é prometida nesta fatia; ela depende de controle de acesso ao banco e de operação, fora do escopo local.
- Conteúdo fica persistente localmente, **sem expiração**. Política de retenção e remoção, auditoria de leitura e uso com conteúdo real são gates de produção. Não há rotina destrutiva nesta fatia.
- Usuários inativos mantêm o conteúdo de suas conversas (R-05 do desenho).

## 9. Limites conhecidos

- Não há interface nesta fatia. A validação cobre só o backend local.
- O aviso fixo para não registrar dados de pacientes ou clientes fica para a interface.
- `backend/src/db-checks.ts` cobre o chat: as duas tabelas entram na lista RLS (14 no total), há checks de `SELECT`/`INSERT` concedidos, de ausência de `UPDATE`/`DELETE`/`TRUNCATE` e de RLS sem contexto. A verificação roda com o papel runtime. Ela não prova o comportamento dos gatilhos nem o papel superusuário.
- Não há supervisão de conversas, nem escopo por canal ou fila para o chat.
