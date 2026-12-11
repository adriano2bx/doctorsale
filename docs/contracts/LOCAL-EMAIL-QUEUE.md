# Contrato técnico local · Fila Meus E-mails (primeira fatia e busca EML-15 / MK-83)

Status deste documento: **contrato técnico local**. Não altera o status de nenhum requisito do produto.
Requisitos de origem (todos marcados **Validado** em `docs/product/recursos-e-configuracoes.md`): EML-01, EML-06, EML-07, EML-08 e, na segunda fatia, EML-15 (REC §1.7; mockup MK-83 da seção 5).
Evidências: `artifacts/qa/email-queue-local-20261210/report.md` (primeira fatia); `artifacts/qa/email-queue-search-20261210/report.md` (primeira parte de EML-15, assunto/endereço/corpo, sem alteração); `artifacts/qa/email-queue-search-mk83-20261210/report.md` (fechamento textual de EML-15 conforme MK-83, `task_a34e8522922d`).
EML-15 está **coberto no escopo textual do MK-83** (assunto, remetente, texto, respostas, tags e contato), com os limites da §4.1. Isso não encerra o módulo Meus E-mails, que segue **parcial** e sem provedor (EML-02 a EML-05, EML-09 a EML-14 e parte de EML-11 seguem fora).

## 1. O que esta fatia entrega

| Requisito | Entregue nesta fatia | Observação |
|---|---|---|
| EML-01 | Recebidos da caixa individual do próprio usuário, com filtro Todos / Não lidos / Lidos e marcar lido / não lido | Ingestão só por fixture de teste. Contador por conta e filtro por conta ficam fora. |
| EML-15 (MK-83) | Busca por texto na fila (botão **Buscar** ao lado de Tags), nos seis campos do MK-83: assunto, remetente, texto, respostas, nome das tags vinculadas e nome do contato; combinada com visão, lido/não lido e filtro de tag (ver §4.1) | Respostas dependem de EML-09 para serem populadas; até lá a busca cobre o que está armazenado (hoje, só fixture). Nome do contato só com `contact.read`. Sem índice de texto: a busca varre só a caixa do próprio usuário. |
| EML-06 | Encerrar com motivo ativo do canal e-mail e tag de e-mail ativa; histórico persistido; transição única | Gestão (criar, editar, inativar) de motivos e tags fica no módulo de Tags/configurações, fora desta fatia. |
| EML-07 | Filtros Enviados e Encerrados | Enviados só existe como dado de fixture: não há envio real. |
| EML-08 | Tags de e-mail (tipo `email`) filtram a fila, enviados e encerrados; tags de outros canais não aparecem nem são aceitas | Aplicar tag a item aberto **não** foi implementado (ver §6, decisão pendente). |

Não entregue (não é conclusão do módulo): EML-02 a EML-05, EML-09 a EML-14, EML-12 (contas coletivas), caixa real, envio e recebimento de respostas, SMTP, OAuth, Zernio, IMAP.

## 2. Modelo de dados

Migrações: `0043_email_queue.sql` (fila) e `0047_eml_search_thread_messages.sql` (respostas para a busca). `0045` e `0046` pertencem a FLW-18 e CONV-39 e não são alteradas aqui.

Todas as tabelas têm `organization_id`, chaves compostas com `organization_id`, RLS `tenant_isolation` por `app.org_id` e grants de menor privilégio. Em `email_items`, o runtime tem `SELECT` e `UPDATE` somente nas colunas `read_at`, `state`, `close_reason_id`, `closed_at`, `closed_by_user_id` e `version`; colunas de tenant, conteúdo, identidade e vínculo não são atualizáveis pelo runtime.

| Tabela | Papel | Restrições principais |
|---|---|---|
| `email_accounts` | Caixa individual de um usuário | Uma por usuário e organização; `provider` só `local_fixture`; `connection_state` só `not_configured`. Sem credencial, token ou senha. |
| `email_close_reasons` | Motivos de encerramento do canal e-mail | Catálogo próprio do canal (CONV-38 para e-mail). Só leitura para o runtime. |
| `email_items` | Itens recebidos e enviados | `direction` ∈ {recebido, enviado}; `state` ∈ {aberto, encerrado}; encerrado exige motivo, data e responsável (CHECK). Corpo de 1 a 4000 caracteres. |
| `email_item_tags` | Tags aplicadas a itens | Gatilho exige tag `tag_type = 'email'`, ativa e da mesma organização. Append-only. |
| `email_item_events` | Histórico de encerramento | Append-only (gatilho e grant). Guarda motivo, tag e ator; sem assunto, endereço ou corpo. |
| `email_thread_messages` (0047) | Respostas de thread de um item (`recebida` sem autor interno; `enviada` com autor da caixa) | Tenant-scoped (chave composta com `email_items`). **Append-only**: gatilho `email_forbid_mutation` bloqueia `UPDATE` e `DELETE`. Corpo de 1 a 4000 caracteres. **Runtime: somente `SELECT`**; sem `INSERT`, `UPDATE`, `DELETE` ou `TRUNCATE`. Populada só por fixture de teste (papel de migração) até o gate EML-09. |

Gatilhos: `email_check_tag` (EML-08 no banco), `email_forbid_mutation` (histórico imutável em `email_item_events`, `email_item_tags` e `email_thread_messages`).
Grants do runtime: leitura de caixas e motivos; leitura de itens; atualização somente de `read_at`, `state`, `close_reason_id`, `closed_at`, `closed_by_user_id` e `version`; leitura e inserção de tags e eventos; leitura de respostas. Sem `INSERT`, `DELETE` ou `TRUNCATE` em `email_items`, e sem `UPDATE`/`DELETE` em tags, eventos e respostas. O runtime não altera identidade, tenant, conteúdo, direção ou vínculo dos itens.

## 3. Permissões e escopo

- Nenhuma chave de permissão nova. Reutiliza **`conv.view`** (listar, detalhar, marcar lido, catálogos e busca) e **`conv.close`** (encerrar), ambas já aprovadas no catálogo sem marcação ➕.
- A busca pelo **nome do contato** consulta contatos, mas só com **`contact.read`** (ver §4.1). Sem essa chave, a consulta a contatos não é montada e a busca não confirma nem revela correspondências de contato.
- Escopo: **somente a caixa do próprio usuário** (`email_accounts.owner_user_id`). Não há visibilidade por canal ou fila, porque e-mail ainda não é canal no modelo aprovado.
- Visão de conversas `none` (Sem acesso) nega leitura e encerramento mesmo com a permissão.
- PRM-R3 (ver e-mails de outros usuários) **não foi promovida**: itens de outros usuários nunca são lidos. A permissão ➕ "Ver e-mails de outros usuários" continua sem implementação.
- Nada em `docs/product/` foi alterado.

## 4. Rotas (todas exigem sessão; ordem: 401 → 403 → 400 → tenant → dono → 404)

| Método e rota | Permissão | Efeito |
|---|---|---|
| `GET /api/email/queue?view=recebidos\|enviados\|encerrados&read=todos\|nao_lidos\|lidos&tagId=&q=` | `conv.view` | Lista até 100 itens do dono, com contadores. `read` só afeta Recebidos. `q` (opcional, EML-15) filtra por texto antes do limite e das contagens. |
| `GET /api/email/items/:id` | `conv.view` | Detalhe com corpo e motivo. Outro usuário ou outra organização = 404. |
| `PATCH /api/email/items/:id/read` `{read}` | `conv.view` | Marca lido/não lido. Só recebido aberto; caso contrário 409. |
| `POST /api/email/items/:id/close` `{reasonId, tagId, version?}` | `conv.close` | Encerra. Só recebido aberto (409 se não). Motivo e tag validados (400). `version` opcional: diferente = 409. Grava item, tag, evento e auditoria. |
| `GET /api/email/close-reasons` | `conv.view` | Motivos ativos da organização. |
| `GET /api/email/tags` | `conv.view` | Tags ativas do tipo `email`. |

Códigos de erro: `validation_error` (400), `reason_required` e `tag_required` (400), `email_item_not_open` (409), `version_conflict` (409), `not_found` (404, genérico), `forbidden` (403).

### 4.1 Busca por texto (`q`, EML-15 / MK-83)

- **Seis campos do MK-83**, todos dentro da caixa do próprio usuário (mesma cláusula de dono das demais rotas):
  1. **Assunto** (`subject`);
  2. **Remetente** (`counterpart_address`);
  3. **Texto** do item (`body_text`);
  4. **Respostas** da thread (`email_thread_messages.body_text`, 0047);
  5. **Nome das tags** vinculadas ao item (`email_item_tags` → `tags.name`);
  6. **Nome do contato** associado ao endereço (`contacts.full_name`), só com `contact.read`.
  Os campos combinam por OR entre si; a busca combina com visão, lido/não lido e tag por AND. Sem diferenciação de maiúsculas (`ILIKE`).
- **Regra do contato (determinística, EML-02 e CTT-06):** o endereço do item casa com `contacts.email_norm` **da mesma organização**. O nome só casa se **o endereço tiver exatamente um contato** na organização. Endereço duplicado (dois contatos, por exemplo um Coletivo e um Individual) **não gera correspondência de nome** em nenhum dos dois, para que a busca não revele qual contato existe atrás de um endereço ambíguo. Organização diferente nunca é consultada.
- **Sem `contact.read`:** a consulta a contatos nem entra no SQL. A resposta para um nome de contato é idêntica à de uma busca sem correspondência (mesmos itens e mesmos contadores).
- **Respostas:** a tabela `email_thread_messages` só recebe linhas de fixture até EML-09. Enquanto isso, a busca de respostas encontra o que estiver armazenado e nada além. Não há envio, recebimento nem simulação de resposta por provedor.
- **Normalização:** espaços do início e do fim são removidos e sequências de espaços viram um espaço. Texto vazio ou só com espaços equivale à listagem sem busca.
- **Limite e validação:** no máximo **200 caracteres** depois da normalização (contados por caractere Unicode). Mais de 200, caractere de controle, `q` repetido ou tipo inválido retornam `400 validation_error` com mensagem genérica; o texto da busca não é devolvido na resposta.
- **Literais:** `%`, `_` e `\` são tratados como texto (escapados com `ESCAPE '\'`); o termo vai como parâmetro vinculado, nunca concatenado ao SQL. O mesmo vale para o nome da tag e para as respostas.
- **Ordem:** a busca é aplicada antes do `LIMIT 100` e antes dos quatro contadores. Os contadores passam a refletir a busca quando `q` existe; sem `q`, não mudam. Visão, `read` e `tagId` combinam com a busca (AND).
- **Privacidade:** a busca não gera log, auditoria nem evento. Logs do servidor redigem a query string (`req.url`, `req.query`). A resposta não ecoa nomes de contato, tags ou respostas que não sejam os itens já listados na própria caixa. Auditoria (`email_item_closed`) grava somente `reasonId`. Assunto, endereço, corpo, respostas e nome do contato não entram em log nem em auditoria.
- **Sem novas permissões:** segue `conv.view`, com `contact.read` somente para o campo de contato. Não altera escopo, contas nem a regra de leitura/encerramento.
- **Interface:** botão **Buscar** (🔍) ao lado do filtro de tag abre um campo com botões **Buscar** e **Limpar busca**. O placeholder lista os seis campos. A dica cita o nome do contato só quando a sessão tem `contact.read`. Enter envia; Escape fecha, limpa o termo e devolve o foco ao botão. Sem resultados, a fila mostra mensagem própria. Mais de 200 caracteres mostra aviso local e não envia requisição. Fechar o campo remove a busca.

## 5. Entrada sintética (somente teste local)

- Não existe rota pública de simulação de e-mail nem de resposta.
- A criação de itens é feita por `insertEmailFixture` (`backend/src/email-queue.ts`), chamada apenas por `backend/scripts/email-queue-fixture.ts`. Respostas de teste são inseridas pelo papel de migração, sem rota.
- A fixture recusa `NODE_ENV=production` e exige `DOCTORSALE_EMAIL_FIXTURE=1`. Ela usa o papel de migração e nunca roda no runtime.
- Dados: domínio `.example.test`, assuntos, corpos, respostas, tags e contatos inventados, nenhum dado real de paciente ou cliente.

## 6. Limites e decisões pendentes

1. **Tags em itens abertos.** EML-08 diz "taguear e buscar", mas o catálogo de permissões não tem chave aprovada para aplicar tag de e-mail. Esta fatia aplica tag apenas no encerramento. Decisão pendente: qual permissão aplica tag a item aberto.
2. **Retenção e eliminação** de endereços, corpos e respostas de e-mail não foram definidas. Nenhum job de purga existe. Gate de produção.
3. **Integração real** (Google, Microsoft, IMAP, Zernio): não conectada. `provider` aceita só `local_fixture`. Gate de produção, conforme `docs/readiness/2026-12-09-production-gates-reconciliation/report.md`.
4. **Administração de motivos e tags de e-mail** não existe nesta fatia; o catálogo é preenchido só pela fixture.
5. **Escopo por caixa coletiva e por usuário** (EML-12) não foi implementado: caixas coletivas, aceite e distribuição ficam fora.
6. **Permissões ➕ de E-mail** (acessar caixa coletiva, ver e-mails de outros usuários, gerenciar contas e assinaturas) não foram criadas nem assumidas.
7. **Respostas dependem de EML-09.** O armazenamento (0047) e a busca estão prontos, mas nenhuma rota grava respostas. A população real (envio e recebimento de respostas) fica com EML-09 e com provedor; até lá, a busca de respostas não tem dado de produção.
8. **Desempenho da busca.** Sem índice de texto (trigram ou full-text), a busca varre a caixa do próprio usuário a cada requisição, com subconsultas em tags, respostas e contatos. Aceitável com a fixture; caixa real depende do gate de integração e de dimensionamento. Não medido.
9. **Contato duplicado.** Quando o endereço tem mais de um contato, o nome não é pesquisado (§4.1). Se a direção quiser outra regra (por exemplo, casar o contato Individual), é decisão de produto a registrar antes de mudar o código.

## 7. Como reproduzir (ambiente local descartável)

1. Banco Postgres 16 descartável, sem o volume principal.
2. Migrações: `node --import tsx src/migrate.ts` em `backend/` (aplica 0001 a 0047; em base já migrada até 0046, aplica só 0047).
3. Seed sintético local: `DOCTORSALE_SEED=1 node --import tsx src/seed.ts`.
4. Fixture: `DOCTORSALE_EMAIL_FIXTURE=1 node --import tsx scripts/email-queue-fixture.ts > resumo.json`.
5. API: `node --import tsx src/server.ts` com `PUBLIC_ORIGIN` igual à origem do navegador.
6. Testes API: `EMAIL_FIXTURE_SUMMARY=resumo.json BASE_URL=... TEST_ORIGIN=... node --test tests/e2e/email-queue.test.mjs`.
7. Testes focais de busca (EML-15 / MK-83), sem API externa: `DATABASE_URL` (privilegiado, fixtures) e `DATABASE_APP_URL` (papel `doctorsale_app`) apontando para o banco descartável, depois `node --import tsx --test --test-concurrency=1 test/email-queue.test.ts` em `backend/`. Sem essas variáveis, a parte de API é marcada como skip; a parte pura roda sempre.
8. UI de busca (EML-15 / MK-83): `npm run build` em `frontend/` e `EML_SEARCH_RUN=<pasta> node --test --test-concurrency=1 tests/e2e/email-queue-search.test.mjs` (harness sem backend, `/api/*` sintético; sessão com e sem `contact.read`).
9. Banco focal de EML-15 / MK-83 em 2026-12-10: PostgreSQL 16 descartável, migrações **0001 a 0046** aplicadas e depois **0047** (teste de upgrade), e base nova com 0001 a 0047 (teste de migração do zero). Evidências: `artifacts/qa/email-queue-search-mk83-20261210/report.md`.
