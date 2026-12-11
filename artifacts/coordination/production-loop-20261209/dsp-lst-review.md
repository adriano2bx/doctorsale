# Revisão independente · ciclo DSP/LST (backend local)

**Data:** 2026-12-09 (America/Sao_Paulo)
**Task:** `artifacts/coordination/production-loop-20261209/specs/dsp-lst-review.md` (revisão somente leitura)
**Método:** leitura estática de fontes, migrações, contrato, testes e logs preservados; verificação de hashes e de timestamps internos dos logs. **Nenhum teste, container, migração ou consulta de banco foi executado.** Não foram lidos `doctorsale-mvp-pgdata`, `secrets/` nem dados reais.

## Veredito

**Aceitável com pendências**, restrito ao **backend local focal** de LST/DSP (migrações 0036–0037, `backend/src/dsp-lst.ts`, rotas registradas em `app.ts:25` e `app.ts:331`).

- Não é aceite de **módulo**. Listas Inteligentes e Central de Disparos não têm UI (`frontend/src/shell.tsx:51,55` com `implemented: false`), e grande parte de LST-01–15 e DSP-01–12 não está implementada (seção 5).
- Nenhum achado permite envio externo, exposição de PII pela API ou métrica fabricada. Os defeitos são de contrato/documentação, de defesa em profundidade no banco e de evidência. As pendências da seção 6 devem ser fechadas antes de aceitar o recorte focal.

## Entradas verificadas (SHA-256 na revisão)

| Arquivo | SHA-256 | Observação |
|---|---|---|
| `backend/src/dsp-lst.ts` | `a6416ece…8c807` | igual a `sources.sha256.txt` |
| `backend/test/dsp-lst.test.ts` | `95012124…ea3b61d` | igual a `sources.sha256.txt` |
| `backend/src/permissions.ts` | `54adf1f4…819568` | igual a `sources.sha256.txt` |
| `backend/src/app.ts` | `1a472fb5…cc` | igual a `sources.sha256.txt` |
| `backend/migrations/0036_dsp_lst.sql` | `6ad52342…cff5f2c` | igual a `migrations/MANIFEST.txt` |
| `backend/migrations/0037_dsp_campaign_cycle.sql` | `a5ecf5b6…ed01c` | igual a `migrations/MANIFEST.txt` |
| `docs/contracts/LOCAL-DSP-LST.md` | `a8533eec…e6bf4` (mtime 12:03:37) | editado após a cópia dos logs (12:03:21); não é fonte executável |

`app.ts` (11:44:40), `permissions.ts` (11:42:59) e as migrações são anteriores aos logs. `dsp-lst.ts` (11:59:49) e o teste (11:59:56) são anteriores ao início da execução focal (11:59:57).

## 1. Evidência de testes

### 1.1 Logs e timestamps

| Alegação | Artefato | Conteúdo direto | Janela de execução (horário local, dos logs) | Avaliação |
|---|---|---|---|---|
| `typecheck` sem erros | `typecheck.log` (4 linhas) | saída do `tsc --noEmit`, sem erro | não registrada | **Parcial:** o arquivo não traz código de saída; o README diz "exit 0". |
| Focal 57/57 | `focal-dsp-lst-57.log` | `# tests 57 · # pass 57 · # fail 0 · # cancelled 0 · # skipped 0` | 11:59:57 → 12:00:00 | **Comprovado** (log posterior às fontes). |
| Completa 220/220 | `full-backend-220.log` | `# tests 220 · # pass 220 · # fail 0 · # cancelled 0 · # skipped 0`; inclui `ok 81 - LST/DSP …` (linha 1057) | 12:00:04 → 12:00:05 | **Comprovado** (log posterior às fontes). |
| Fontes não mudaram após o log | `sources.sha256.txt` | hashes conferem com o estado atual | — | **Comprovado.** |
| Migrações 0001–0037 aplicadas | `migrations/MANIFEST.txt` | hashes por arquivo | — | **Hashes comprovados; aplicação não.** A linha `applied 37` não foi gravada em arquivo (o README admite). |
| Banco descartável sem volume e papel `doctorsale_app` | README da evidência | descrição textual | — | **Não comprovado por log.** Os logs não registram ambiente nem papel. |

Histórico: `PROJECT_STATE.md:218` e `TRACKING.md:332` registram uma alegação anterior de 203/203 contradita por log com `exit 1`, 159 pass e 44 cancelados. O novo log de 220 tem 0 cancelados, o que não contradiz a nova alegação. Os dois registros históricos ainda dizem "não aceito" e precisam de reconciliação (pendência 6.7).

### 1.2 Matriz dos 57 testes focais

Contagem pelos `it(` de `backend/test/dsp-lst.test.ts` (linhas indicadas):

| Bloco | Testes | Linhas | Cobertura observada |
|---|---|---|---|
| Autorização | 4 | 173–191 | 401; 403 sem permissão; `lst.view`/`dsp.view` sem escrita; Master com 11 permissões. |
| Rascunhos e validação | 8 | 204–270 | preço, 400 sem gravar, item de outro tenant, item inativo, `PUT` com revisão antiga, filtros, paginação. |
| Publicação, duplicação, encerramento | 7 | 284–345 | 409 de faltantes, snapshot sem token em claro, 409 de publicada, **trigger com UPDATE direto de nome**, duplicar, encerrar idempotente, append-only. |
| Público agregado sem PII | 5 | 366–396 | contagens, sem PII, outro tenant, 403 sem `contact.read`. |
| Lançamento local | 8 | 414–470 | 400 sem `confirmNotSent`, `channel_mismatch`, Telegram, e-mail, lista não publicada, lançamento válido, idempotência, janela de 7 dias. |
| Campanhas: estados, métricas, destinatários | 8 | 500–566 | "não enviado", métricas nulas, destinatários, pausa idempotente, `simulated` final, append-only, 404 cross-tenant. |
| Ciclo de campanha local | 14 | 645–826 | rascunho, edição, duplicação, agenda como metadado, simulação, janela, destinatários com filtro e paginação, métricas, estado final. |
| Isolamento de listas | 3 | 842–854 | outro tenant, produto de outro tenant, UUID inválido. |
| **Total** | **57** | | `# suites 9` confere com o log. |

**Lacunas na matriz** (texto e grep sobre o teste):

- **Concorrência:** nenhum teste com requisições paralelas (`Promise.all` e `concorr` = 0 ocorrências). A serialização por `FOR UPDATE` e `pg_advisory_xact_lock` (`dsp-lst.ts:956`) é só desenho.
- **Negação de permissão ausente:** `dsp.report` (`GET …/metrics`, `dsp-lst.ts:777`), `dsp.end` (`dsp-lst.ts:853`) e `lst.publish` com perfil que só tem `lst.manage` (`dsp-lst.ts:535`).
- **Trigger de publicada:** só UPDATE direto de nome (`test:311–322`). Não há teste da reversão `published → draft` (pendência 6.2).
- **Ausentes na matriz:** semântica de `audience.statuses` diferente de `Ativo`, expiração de token público, `launch` repetido após sucesso, reversibilidade.

## 2. Verificações de conformidade (conformes)

- **Autorização antes de leitura e escrita:** em todas as rotas, `requireAuth` e `need(...)` vêm antes de `withTenant` e de qualquer consulta de negócio (`dsp-lst.ts` ex.: 432–434, 463–465, 533–535, 593–595, 637–639, 739–743, 753–755, 775–777, 810–814). Exceções em 2.1 e 5.
- **Confirmação só após COMMIT:** `withTenant` (`backend/src/db.ts:27–33`) chama `COMMIT` antes de retornar. As rotas não usam `reply.send` (grep vazio em `dsp-lst.ts`). `audit(...)` é executado dentro da transação.
- **Tenant e RLS:** RLS e política `tenant_isolation` nas 6 tabelas novas (0036 linhas 204–206; 0037 linhas 42–43). Chaves compostas com `organization_id` (0036, `UNIQUE (organization_id, list_id, revision)` na linha 150; FKs da 0036 e 0037). `dsp_campaign_candidates` usa `(organization_id, campaign_id, channel)` para impedir canal divergente.
- **Append-only e grants:** `lst_list_snapshots` e `dsp_campaign_events` sem UPDATE, DELETE nem TRUNCATE para `doctorsale_app`; triggers `BEFORE UPDATE OR DELETE` (0036) e `dsp_campaign_candidates_immutable` (0037:50). `dsp_campaigns` sem DELETE.
- **Não envio:** nenhuma chamada externa em `dsp-lst.ts`. Mensagem "Simulação local registrada. Nenhuma mensagem foi enviada." (`dsp-lst.ts:28`). Métricas de entrega, leitura, clique, resposta, conversão, falha e custo são `null` (`dsp-lst.ts:797–804`).
- **PII:** prévia de público só com contagens (`dsp-lst.ts:375–389`, teste 380). Snapshot de candidatos guarda somente IDs (0037, `dsp_campaign_candidates`). Destinatários: nome, telefone mascarado, categoria, relacionamento, canal e estado (`dsp-lst.ts:835–842`). Sem `contact.sensitive.read` não há campo sensível. Ver 5.1 sobre classificação.
- **Compatibilidade de permissões:** o `CHECK` da 0036 tem 43 valores, idênticos aos 43 de `permissions.ts` (comparação programática). A função `access_create_default_profiles` da 0036 difere da 0035 só pelas 11 permissões `lst.*`/`dsp.*` concedidas ao Master. Agente, Agente (consulta) e Supervisão não ganham permissões novas (negação por padrão). `backend/src/seed.ts:80` chama a função, então organizações novas recebem a matriz nova. Organizações existentes recebem só o Master (`0036`, bloco de `INSERT … WHERE ap.is_master`).
- **Cooldown e canal:** janela de 7 dias por contato e canal (`dsp-lst.ts:326–332`), canal `whatsapp` como único simulável, `telegram` e `email` bloqueados com motivo (`dsp-lst.ts:305–309`, 945–947).
- **Estados legados:** 0036 cria tabelas novas, sem dados prévios a migrar. 0037 só adiciona colunas nulas e constraints (ver 4.9 para o caso residual).

## 3. Achados

Severidade: **Alta** (bloqueia aceite), **Média** (corrigir antes do aceite focal), **Baixa** (corrigir ou declarar), **Info** (conformidade ou evidência). Classificação: **defeito** (código ou documento contradiz o próprio contrato ou decisão) ou **limite declarado** (já escrito no contrato §10 ou na decisão).

### 3.1 Média · defeito documental: cabeçalho contradiz o código e o contrato
- **Onde:** `backend/src/dsp-lst.ts:10–11`.
- **Evidência:** o cabeçalho diz "o lançamento fica bloqueado com 409 dependency_pending e nada é gravado". O código faz o oposto: `POST /api/dsp/launch` (753–772) e `…/simulate` (739–750) gravam candidatos, evento e status `simulated`. `grep dependency_pending` só encontra esta linha. O contrato §1 e §3.2 descrevem o comportamento real.
- **Classificação:** defeito. Não afeta a execução, mas um auditor lê o cabeçalho como sinal de que a simulação está bloqueada.

### 3.2 Média · imutabilidade de lista publicada é contornável pelo papel de runtime
- **Onde:** migração 0036, `lst_lists_guard_published()` (linha 236). A linha 249 só impede reabrir `ended`. Não há checagem de `published → draft`. O papel `doctorsale_app` tem `UPDATE` em `lst_lists` (grants da 0036).
- **Cenário:** (1) `UPDATE lst_lists SET status='draft' WHERE id=…` é aceito; (2) `UPDATE lst_lists SET title=…` agora passa, porque `OLD.status = 'draft'`; (3) uma nova publicação reutiliza a `revision` e colide com `UNIQUE (organization_id, list_id, revision)` (0036:150), gerando erro de integridade.
- **Limite na API:** não há rota que faça `published → draft`. Logo, o cenário não é explorável pela API. O defeito está só no banco.
- **Contradição:** o contrato §3.1 diz "Lista publicada não é editada (trigger no banco também impede)" e §9 diz que o gatilho impede alterar conteúdo fora de rascunho. Ambas as afirmações são verdadeiras só para UPDATE de uma única instrução.
- **Teste:** `test:311–322` cobre só UPDATE direto de nome. Falta o caso de duas instruções.
- **Classificação:** defeito de defesa em profundidade. Corrigir o gatilho para que `published` só saia para `ended`, e incluir teste de duas instruções.

### 3.3 Média · `audience.statuses` aceita valores que nunca geram candidato
- **Onde:** `dsp-lst.ts:119–131` aceita qualquer subconjunto de `Ativo|Inativo|Perdido|Encerrado|Cancelado` (contrato §3.1, linha 79). Mas a regra de candidato exige `Ativo`: `base` filtra por `status = ANY($3)` (321–324), e `candidateCounts` e `snapshotCandidates` exigem `b.status = 'Ativo'` (345–347, 369).
- **Cenário:** lista com `audience.statuses = ['Perdido']` tem `matched > 0`, `candidates = 0`, e a simulação responde `409 audience_empty` sempre.
- **Classificação:** defeito de semântica. O contrato §5 item 1 descreve a regra, mas §3.1 ainda apresenta o campo como filtro de público. Escolher entre rejeitar valores diferentes de `Ativo` (400) ou documentar o campo como apenas diagnóstico.

### 3.4 Média · concorrência e idempotência declaradas, não comprovadas
- **Onde:** contrato §6 (linha 153) diz "Simulação é serializada por organização". Código: `FOR UPDATE` em `loadCampaign`, `loadList` (`dsp-lst.ts:672, 745, 764, 876, 949`) e `pg_advisory_xact_lock(hashtext('dsp-sim:'||org))` (956).
- **Análise:** pela leitura, o desenho parece correto. A ordem de bloqueio é campanha → lista → advisory, sempre a mesma; a repetição sob lock vê `status = 'simulated'` e retorna sem novas escritas; e a contagem de candidatos é refeita após o lock, então duas campanhas do mesmo público não passam juntas. Mas nada disso é demonstrado.
- **Evidência faltante:** nenhum teste paralelo nem log de concorrência (seção 6.4).
- **Classificação:** evidência insuficiente para a alegação de concorrência. Não é defeito comprovado.

### 3.5 Média · expiração de oferta pública não implementada nem declarada
- **Onde:** decisão "Lista publicada" (DECISIONS, seção Listas e Disparos): "Ofertas públicas usam identificador aleatório não enumerável, expiração e apenas campos explicitamente públicos". Código: token de 256 bits com hash SHA-256 (`dsp-lst.ts:566–567`) e snapshot sem nome interno da lista (552–565). Campo de expiração: inexistente (`lst_list_snapshots` não tem `expires_at`). Rota pública: inexistente.
- **Contrato:** §3.1 diz "Link local", mas §10 não declara expiração nem ausência de rota pública.
- **Classificação:** lacuna de requisito da decisão não declarada. Declarar em §10 ou implementar.
- **Observação (não é defeito):** `items[].name` é o nome do produto no catálogo (`dsp-lst.ts:556`). O comentário em 552 ("Nome interno não entra") refere-se ao nome da lista. Confirmar que o nome do produto é campo público.

### 3.6 Baixa · repetição de `POST /api/dsp/launch` após sucesso retorna erro enganoso
- **Onde:** `dsp-lst.ts:753–772`. A rota não tem chave de idempotência. Cada chamada bem-sucedida cria um rascunho e uma simulação novos.
- **Cenário:** o cliente perde a resposta de um lançamento que já foi gravado e repete. A segunda chamada recebe `409 audience_empty` (janela de 7 dias). O contrato §1 diz que essa 409 significa "nada é gravado", o que é falso neste caso.
- **Classificação:** defeito de semântica de repetição, não declarado. Declarar o comportamento ou adicionar chave de idempotência.

### 3.7 Baixa · código e contrato divergem no status de `listId` inexistente em `launch`
- **Onde:** `dsp-lst.ts:765` responde `404 not_found`. `dsp-lst.ts:644` (criação de campanha) responde `400 validation_error`, como manda o contrato §1 (linha 23: "listId inexistente no tenant" → 400).
- **Classificação:** defeito de consistência entre rotas. Escolher um status e alinhar contrato e código.

### 3.8 Baixa · autorização de leitura de lista sem `lst.view`
- **Onde:** `POST /api/dsp/launch` exige só `dsp.launch` (`dsp-lst.ts:755`) e lê a lista (`loadList`, 764), inclusive o nome (usado como nome padrão da campanha, 768). `POST /api/dsp/campaigns` exige só `dsp.manage` (637–639) e responde `409 channel_mismatch` (645), que revela o canal da lista.
- **Classificação:** defeito de menor privilégio. Exigir `lst.view` nas rotas que leem lista, ou declarar a exceção.

### 3.9 Baixa · reversibilidade e legado não documentados
- **Onde:** `backend/src/migrate.ts` é só avanço. Nenhum script de reversão ou nota de reversão foi encontrado para 0036 e 0037 (`grep -i rollback|reversib` em `docs/architecture`, `docs/contracts` e `migrate.ts` não encontra nada).
- **Reversão da 0036, para registro:** remover as 11 linhas de permissão, restaurar o `CHECK` anterior (falha se as linhas existirem), restaurar a função da 0035 e remover 5 tabelas com dados e os triggers.
- **Legado da 0037:** `ADD CONSTRAINT dsp_campaigns_scheduled_has_time` falha com segurança se existir linha `scheduled` sem `scheduled_at`. Campanhas `simulated` criadas antes da 0037 têm `audience_size > 0` sem linhas em `dsp_campaign_candidates` e não há backfill. A evidência diz que só o ambiente descartável aplicou 0036–0037, mas não há registro disso fora do README.
- **Classificação:** lacuna de processo, não declarada. Declarar em §9/§10 e registrar o plano de reversão.

### 3.10 Baixa · retenção e exclusão de dados não declaradas
- **Onde:** `dsp_campaign_candidates.contact_id` tem FK sem `ON DELETE` (0037). Os triggers `BEFORE DELETE` bloqueiam `ON DELETE CASCADE` de organização nas tabelas de snapshot e evento. `grep 'DELETE FROM public.contacts' backend/src` não encontra nada, então hoje não há exclusão de contato na aplicação.
- **Classificação:** limite a declarar. A decisão deixa "política de retenção e LGPD" como gate aberto, e o contrato não diz que snapshots de candidatos são retidos indefinidamente.

### 3.11 Baixa · deduplicação de público não implementada, com mitigação estrutural
- **Onde:** a decisão "Público" exige exclusão de "contatos inativos/duplicados" e de descadastrados. O código exclui por status (`Ativo`) e por consentimento (último evento `granted`, `dsp-lst.ts:313–322`), o que cobre descadastrados. Não há deduplicação por pessoa.
- **Mitigação:** `contacts` tem `UNIQUE (organization_id, phone_digits)` (`0001_schema.sql:80`). Duplicidade por telefone é impossível dentro da organização. Não há garantia para e-mail ou CPF.
- **Classificação:** limite a declarar (vale para WhatsApp, por telefone).

### 3.12 Baixa · classificação de `relationship` e `category` no destinatário
- **Onde:** `dsp-lst.ts:826, 835–842`. `relationship` default é `Paciente` (`0010_contact_qualification.sql:6`), e `category` default é `Contato Frio`. Essa coluna vem de catálogo configurável (0013).
- **Contexto:** `app.ts:1024, 1034, 1075` já expõem `relationship` a quem tem `contact.read`, então o destinatário segue o padrão existente. Mas em organização de Saúde, o valor `Paciente` indica relação de atendimento, e a decisão diz "sem `contact.sensitive.read`, nenhum dado sensível".
- **Classificação:** dúvida de classificação para a direção. Não é defeito frente ao código atual.

### 3.13 Info · pontos conformes que merecem registro
- O teste de destinatários (769–794) verifica as chaves exatas da resposta e a ausência de e-mail e telefone completo.
- O trigger de campanha (0037:57–75) impede sair de `simulated` e `ended`, e congela conteúdo fora de rascunho.
- `lst_list_items_guard_draft` (0036) impede alterar itens fora de rascunho.

## 4. Limites já declarados (não contam como defeito)

Estão em `LOCAL-DSP-LST.md §10` e nos gates da decisão: alcance real, consentimento por canal de destino, janela real de 7 dias, Telegram, e-mail em massa, gate de volume, métricas de provedor, agendamento automático, exportação, Copilot, landpage, PDF e pedido "Quero esta oferta". Também: `dsp.approve_volume` sem rota, e `scheduled` sem scheduler.

Consentimento: a regra usa o último evento `granted`, sem validade temporal (`dsp-lst.ts:313–322`). O contrato §5 item 2 declara que `collection_channel` não prova canal de destino. Isso é limite declarado.

## 5. Lacunas em UI e em funcionalidades aprovadas

**UI:** nenhuma tela. `frontend/src/shell.tsx:51,55` marca `listas` e `disparos` com `implemented: false`, e `frontend/src/App.tsx:179` mostra Central de Disparos como "Em construção". Não há teste de frontend.

**Produto:** o documento `docs/product/recursos-e-configuracoes.md:24–25` diz "Módulo Listas Inteligentes concluído" e "Central de Disparos concluído". `PROJECT_STATE.md:113` e `TRACKING.md:332` dizem que LST/DSP não tem implementação aceita. Esta revisão não reclassifica nenhum estado. A contradição deve ser reconciliada pelo coordenador.

Comparação com os requisitos da fonte (estado de implementação na API ou no código; "decl." = declarado em §10):

| Requisito | Situação no backend focal | Decl. |
|---|---|---|
| LST-01 listar (UI) | API parcial, sem UI | não |
| LST-02 dados da lista | implementado | — |
| LST-03 itens, preço de/por | implementado | — |
| LST-04 cross-selling | ausente | não |
| LST-05 público com filtros de contatos e empresas | só contatos, sem filtro de empresas | não |
| LST-06 canal, prévia, link público, agendamento | prévia sim; link público sem rota; agendamento de lista ausente | parcial |
| LST-07 salvar e disparar | implementado (`/api/dsp/launch`) | — |
| LST-08 duplicar em vez de editar | implementado | — |
| LST-09 landpage e PDF | ausente | sim |
| LST-10 chat da landpage | ausente | não |
| LST-11 "Quero esta oferta" | ausente | sim |
| LST-12 métricas e acompanhamento | métricas nulas por campanha; sem agregado | parcial |
| LST-13 Copilot | ausente | sim |
| LST-14 design em 4 blocos | ausente (UI) | não |
| LST-15 forma de pagamento | ausente | não |
| DSP-01 painel com filtros de canal e período | lista com filtro de canal e status; sem período | não |
| DSP-02 cards de métricas por canal | ausente (só por campanha) | não |
| DSP-03 tabelas ativas e encerradas | lista parcial, sem UI | não |
| DSP-04 detalhe, funil, exportar | pausa, retomada, encerramento e duplicação sim; funil e exportação não | exportação sim |
| DSP-05 contatos da campanha, busca, situação, paginação | paginação e filtro de estado; **sem busca** | não |
| DSP-06 modelos prontos | ausente | não |
| DSP-07 passo 1 (categoria, validade, tipo) | ausente | não |
| DSP-08 público, flows, planilha, exclusões | público simulado; flows e planilha ausentes | não |
| DSP-09 mensagem, templates, e-mail | ausente (envio externo bloqueado) | não |
| DSP-10 respostas e envio, agendamento, horário comercial | agendamento como metadado | parcial |
| DSP-11 checklist, custo estimado, lançamento | lançamento sim; checklist e custo ausentes | não |
| DSP-12 campanhas vindas das listas | implementado | — |

**Atenção:** "não" em "Decl." significa que a ausência não está em §10. Isso faz o contrato parecer mais completo do que é. Acrescentar essas linhas a §10 antes de aceitar.

## 6. Pendências e evidências necessárias

### 6.1 Antes do aceite focal (corrigir código ou documento)
1. Corrigir o cabeçalho de `backend/src/dsp-lst.ts:10–11` (achado 3.1).
2. Corrigir `lst_lists_guard_published` para que `published` só mude para `ended`, e adicionar teste de duas instruções (3.2). Alterar a migração exige decisão de versionamento, pois 0036 pode já estar aplicada.
3. Decidir a semântica de `audience.statuses` e alinhar código e contrato (3.3).
4. Alinhar `launch` e campanha quanto ao status de `listId` inexistente (3.7).
5. Declarar em §10: expiração e rota pública de token (3.5), repetição de `launch` (3.6), reversibilidade e legado (3.9), retenção (3.10), deduplicação (3.11) e as linhas da seção 5 marcadas "não".

### 6.2 Testes que faltam
- Trigger de publicada: UPDATE de duas instruções (`published → draft → title`) deve falhar em alguma delas.
- Negação: `lst.publish` com perfil só `lst.manage`; `dsp.report` sem permissão (403); `dsp.end` sem permissão (403).
- Leitura de lista sem `lst.view` em `launch` e em criação de campanha (após decisão do 3.8).

### 6.3 Evidência de concorrência (3.4)
Teste com duas conexões paralelas, rodado no banco descartável, cobrindo: (a) dois `…/simulate` da mesma campanha produzem 1 evento e 1 snapshot; (b) duas campanhas da mesma organização e canal com o mesmo público, só uma passa; (c) `publish` concorrente com `PUT`; (d) `pause` concorrente com `simulate`. Artefato: log de saída com contagens de `dsp_campaign_events` e `dsp_campaign_candidates` antes e depois.

### 6.4 Evidência de execução (seção 1.1)
- **Typecheck:** `cd backend && npm run typecheck; echo EXIT=$?`, com saída gravada.
- **Aplicação de migrações:** saída de `bootstrapAndMigrate` gravada em arquivo, mais `SELECT max(version), count(*) FROM schema_migrations` no banco descartável. Sem dados reais.
- **Ambiente da suíte:** registro sanitizado dos nomes de variáveis presentes (sem valores) e a confirmação de que a conexão da aplicação usa o papel `doctorsale_app`.
- **Privacidade dos logs:** os logs contêm o hostname da máquina (`"hostname":"adriano-trabalho"`). Remover ou substituir antes de versionar o pacote.

### 6.5 Reconciliação (fora do escopo de edição desta revisão)
- `PROJECT_STATE.md:218` e `TRACKING.md:332` ainda dizem "não aceito" e 203/203. Atualizar com o novo registro de 57/57 e 220/220, sem reclassificar requisitos.
- Contradição entre `docs/product/recursos-e-configuracoes.md:24–25` e os registros de estado (seção 5).

## 7. Confirmação de escopo

- Não foram editados código, migrações, testes, contrato, fontes de produto, mockup nem `build.log`.
- Não foram executados testes, containers, migrações ou consultas.
- Não foram lidos `doctorsale-mvp-pgdata`, `secrets/` nem dados reais.
- Nenhuma dependência, integração externa, publicação ou deploy.
- Este relatório é o único arquivo escrito, em `artifacts/coordination/production-loop-20261209/dsp-lst-review.md`. Nada foi publicado como artefato.
- Um `/tmp/x` foi criado e removido por engano durante a leitura. Não contém dados do projeto.
