# Revisão técnica independente · contrato AGD Business (AGD-01–14)

**Objeto revisado:** `artifacts/coordination/production-loop-20261209/reviews/agd-business-technical-contract-audit-20261210.md` (535 linhas; citadas como “relatório §… / linha N”).
**Tipo:** revisão documental e de código somente leitura. Nenhum teste, migration, query em banco, conexão de rede ou serviço externo foi executado. Nenhum arquivo além deste parecer foi escrito.
**Estado deste parecer:** insumo para decisão do coordenador. Não aprova a proposta, não aceita Agenda Business, não declara o módulo pronto e não promove nenhum rótulo de fonte.
**Convenção de citação:** `recursos:N` = `docs/product/recursos-e-configuracoes.md`; `PROP:N` = `docs/product/proposta-configuracoes-e-permissoes.md`; `DEC:N` = `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`; `ROADMAP:N` = `docs/architecture/PRODUCTION-READINESS-ROADMAP.md`; `MVP:§` = `docs/contracts/MVP-LOCAL-HTTP.md`.

---

## Resumo do parecer

- O relatório está bem fundamentado nas fontes. Os números de linha que conferi batem (shell, App, dashboards, permissions, migrations 0001/0032/0042, MVP, DEC:10/85–88/146, PROP:25/38/91/112/172–173, recursos:1243–1257/1427/1511/1613/1634). O relatório também acerta ao não promover rótulos.
- Há **quatro achados críticos** que impedem implementar a proposta como escrita: (A1) encaixe incompatível com a restrição de sobreposição; (A2) reuso silencioso de contato, que vira oráculo de existência de telefone; (A3) colisão do número `0045` com a spec FLW-18; (A4) o modelo de visão/permissão de agenda está mal lido e duplicado.
- Há **doze achados importantes**, entre eles: leitura errada de “Agendamentos do dia” (recursos:1257); transições de estado não definidas; AGD-14 sem tratamento de fuso e de vigência “dias corridos”; ordem de lock insuficiente para reagendamento entre agendas; idempotência sem payload armazenado; seletor de profissionais sem permissão para quem agenda; ausência de mascaramento de contato nas visões; conflito com DEC:88 sobre Saúde; conflito com o contrato MVP §6; aceite do roadmap P6 não atendido pelo S7 simulado.
- Itens corretos que podem ser aceitos como decisões técnicas locais estão na seção (c). Eles não promovem estados do produto.
- Não se deve iniciar S0 (migration `0045`, chaves `agenda.*`) antes de (A3) e (A4) serem decididos, e de haver ordem de trabalho específica (AGENTS.md: sem implementação sem ordem de trabalho).

---

## (a) Achados críticos que impedem implementar a proposta como escrita

### A1 · Encaixe (overbooking) é incompatível com a restrição de sobreposição

- **Relatório:** §3.2 linha 93 (`agenda_overbooking_rules`: encaixe habilitado e máximo por período); §3.3 linha 124 (`is_overbooking boolean`); §3.3 linhas 145–150 (Restrição 1: nenhuma sobreposição de ocupação na mesma agenda, sem exceção); §4.2 passo 4, linha 238 (aceita `startsAt` de “encaixe habilitado”).
- **Fonte:** `recursos:1257` define “encaixe sim/não com máximo por período (manhã/tarde/noite)”. `recursos:1511` (registro de 2026-11-28) diz “nunca é permitido agendar dois profissionais no mesmo horário” e “capacidade é por agenda”.
- **Falha:** a fonte não diz se encaixe é (i) um horário extra fora da grade, sem sobreposição, ou (ii) capacidade extra sobre um horário já ocupado. Pela Restrição 1, a interpretação (ii) é impossível: o segundo encaixe no mesmo horário gera `409 slot_unavailable`, e `is_overbooking = true` nunca pode ser gravado. Na interpretação (i), a coluna `is_overbooking` e a regra de máximo por período ficam sem efeito. O relatório não percebe nenhuma das duas, e Q-23 (relatório linha 493) só trata das fronteiras de período.
- **Recomendação:** tratar como decisão N do coordenador, antes de S2. Se for (ii), a Restrição 1 precisa ser reformulada (contagem sob lock por agenda e período, não `EXCLUDE`), e a afirmação de `recursos:1511` precisa ser reconciliada. Se for (i), remover `is_overbooking` e a tabela de encaixe da ocupação e declarar isso no adendo.

### A2 · Reuso silencioso de contato cria oráculo de existência de telefone

- **Relatório:** §4.3 linhas 246–250 (contato novo com telefone existente é **reutilizado**; resposta devolve `contactId` e `reused: true`; “corrida” resolvida por `ON CONFLICT DO NOTHING` seguido de `SELECT`); §4.4 linha 258; S3 linhas 412–414 (“contato novo sem `contact.write`: 403, nada gravado”).
- **Fonte/código:** `MVP:§1` define `409 duplicate_contact` para telefone repetido, com `contactId` exposto só quando há `contact.read`. `POST /api/contacts` exige `contact.write` (MVP, tabela de contatos). `0001` linha 80: `UNIQUE (organization_id, phone_digits)`.
- **Falha:** usuário com só `agenda.book` envia telefone de terceiro. Se o telefone existe, a API responde com sucesso e `reused: true` e devolve `contactId`. Se não existe, a regra “sem `contact.write`, 403” se aplica. A diferença entre as respostas revela se o telefone existe na organização, e a resposta ainda entrega um `contactId` utilizável. Isso é dado pessoal (telefone) sob enumeração por tenant, e contradiz o contrato de duplicidade do MVP. O relatório também não diz se o reuso exige `contact.write` ou `contact.read`.
- **Recomendação:** decidir a política antes de S3. Proposta: exigir `contact.write` antes de qualquer consulta por telefone quando o payload é contato novo; para contato existente, responder de forma uniforme sem `reused` e sem `contactId`, ou exigir `contact.read` para devolver o id; alinhar com `duplicate_contact`. Incluir teste de oráculo no checklist (d).

### A3 · Colisão do número de migration `0045`

- **Relatório:** §5 item 2 (linha 305) e S0 (linha 374) reservam `0045` para Agenda; o próprio relatório diz “a próxima livre é 0045”.
- **Conflito:** `artifacts/coordination/production-loop-20261209/specs/flw18-opportunity-won-start-process-20261210.md:21` reserva `0045_flow_automations.sql`. `TRACKING.md:18` registra FLW-18 como pendente de migration `0045` depois de `0044`.
- **Falha:** `backend/src/migrate.ts:69` pula toda versão já registrada em `schema_migrations`. Se as duas specs usarem `0045`, a segunda migration é ignorada sem erro em bancos que já aplicaram a primeira (a verificar no `listMigrations`, que deriva a versão do arquivo).
- **Recomendação:** o coordenador decide a reserva de numeração antes de qualquer S0. Não há razão técnica para a Agenda ter preferência; o mais simples é atribuir a faixa seguinte no momento da ordem de trabalho e atualizar relatório, §5 e §8.

### A4 · Modelo de visão e permissão de agenda está mal lido e duplicado

- **Relatório:**
  - Q-31 (linha 501): “PROP §3.2 não mapeia agendas”. **Incorreto.** `PROP:112` diz: “Níveis de visão (para Conversas, Contatos, Flows, Tarefas, **Agendas**, Listas, Disparos, Relatórios)”, com os cinco níveis (“Só os meus”, “Do meu grupo”, “Das minhas filas/canais”, “Todos”).
  - §5 linha 281: cria `agenda.view_all` para “Ver agendas de outros”. Isso duplica o nível “Todos” da visão.
  - §4.2 passo 2 (linha 236): “404 … fora da visão do usuário”, sem dizer qual nível vale.
- **Fonte:** `DEC:75` (matriz por ação e PRM-R1 a R11) pede “manter separação entre permissão, escopo e visão”. `PROP:107` trata escopo de dados como camada própria. `PROP:172` (“Visualizar agendas de outros agentes”) é um item de permissão, mas o escopo de quais agendas é o nível de visão.
- **Falha:** se `agenda.view_all` existir, há duas fontes de verdade para a mesma pergunta (“vejo agendas de outros?”), e §4.2 não sabe qual aplicar. O contrato não pode ser implementado com esse desenho.
- **Recomendação:** usar o nível de visão já aprovado para agendas e remover `agenda.view_all` do catálogo, ou justificar explicitamente a exceção no adendo. Trocar Q-31 por “aplicar o nível de visão de `PROP:112` às agendas; confirmar o nível padrão do perfil Master e de Gerente/Supervisor”. A decisão de nível padrão continua sendo do coordenador.

---

## (b) Achados importantes e recomendação

| # | Achado | Evidência | Recomendação |
|---|---|---|---|
| B1 | **“Agendamentos do dia” está mal classificado.** A fonte define “contatos que formalizaram agendamento hoje, independente da data da agenda”. O relatório propõe “reservas criadas no dia local da agenda” (§6.1 linha 324; Q-09 linha 479, classe N). | `recursos:1257` | Reclassificar como R: “hoje” é o dia da formalização. Manter em aberto só o fuso desse “hoje” (ver B7). |
| B2 | **Transições de estado não definidas e confirmação duplicada.** `state` tem `confirmed` (ocupante), e `confirmation_status` tem `confirmed_by_agent`. Não há matriz de transições (ex.: `confirmed → cancelled`, `scheduled → moved`, `blocked → ?`), nem regra para resposta “cancelou” do contato (AGD-09). | Relatório §3.2 linha 94; §3.3 linhas 115, 122–123; Q-19 linha 489. `recursos:1224`-área (AGD-11) lista estados de confirmação. | Incluir tabela de transições como artefato de S2. Escolher uma só fonte para “confirmado” (ou derivar um do outro). Definir se `declined_by_contact` libera o horário (hoje a proposta diz que não, linha 165, sem justificativa de fonte). |
| B3 | **AGD-14 compara relógios locais, sem fuso.** A checagem de faixas (dia da semana + HH:MM) entre agendas do mesmo profissional, em fusos diferentes, dá resultado errado. Além disso, vigência `rolling` (“dias corridos à frente”, `recursos:1257`) é uma janela móvel: o teste no momento da configuração não cobre sobreposições futuras. | Relatório §3.6 linhas 196–202; §3.5 linha 188; §3.2 linha 87 (`validity_mode`); S1 linhas 387–390. | Comparar em instantes absolutos (a partir da grade expandida pelo fuso de cada agenda), ou restringir a mesma organização a um fuso. Definir semântica de `rolling` (ex.: aberta ao futuro, conflita com qualquer vigência futura sobreposta) e registrar como decisão N. |
| B4 | **Ordem de lock incompleta para reagendamento entre agendas.** §3.5 fixa ordem só para profissionais. S5 (linha 438) exige reagendamento para outra agenda em uma transação, que toca duas agendas: `FOR UPDATE` em A e depois em B, enquanto outra transação faz B → A, gera deadlock. | Relatório §3.5 linhas 181–188; S5 linha 438. | Ordenar os `FOR UPDATE` de calendários por `id` antes de qualquer lock de profissional. Incluir teste de deadlock no checklist. |
| B5 | **Idempotência sem payload armazenado.** §4.2 passo 7 compara “payload normalizado”, mas a tabela (§3.3) não guarda hash nem payload. `UNIQUE (organization_id, client_request_id)` mistura usuários diferentes e não define o que o replay devolve se a reserva já foi cancelada ou movida. | Relatório §3.3 linhas 125, 135; §4.2 passo 7 linha 241. | Adicionar `request_hash` e `created_by_user_id` à chave de idempotência (ou justificar). Definir o retorno do replay por estado. |
| B6 | **Seletor de profissionais sem permissão para quem agenda.** Q-18 (linha 488) define endpoint próprio “com `agenda.edit`”. Quem agenda (`agenda.book`, §4.2 passo 6) também precisa da lista. | Relatório Q-18 linha 488; `backend/src/app.ts:2208` (`/api/access/users` exige `access.view`). | Endpoint de opções com `agenda.view`, `agenda.book` ou `agenda.edit` (qualquer uma), retornando somente `id` e nome de usuários ativos (`users.status = 'ativo'`, `0001`). Sem e-mail, role ou `status` inativo. Adicionar teste de campos. |
| B7 | **Fuso do “hoje” e da grade sem regra de DST completa.** A regra “horário ambíguo: primeira ocorrência” (linha 200) não é o comportamento padrão do PostgreSQL em `AT TIME ZONE`. A verificação “converter de volta e comparar” (linha 199) detecta o inexistente, não o ambíguo. A lista de zonas “aceita pelo runtime” (linha 197) não diz a fonte: se for `Intl`, a API e o banco podem divergir. | Relatório §3.6 linhas 197–200. | Calcular explicitamente os dois offsets em horário ambíguo e escolher um. Usar uma única fonte de zonas (ex.: `pg_timezone_names` consultada pelo servidor, ou lista fixa). Testar nas datas de transição das zonas usadas. |
| B8 | **Bloqueio de agenda inteira não ocupa o profissional em outras agendas.** A restrição 2 só cobre linhas com `professional_user_id` não nulo (linha 157). Bloqueio de agenda grava `NULL` (linha 118). AGD-14 trata só configuração (`recursos:1243–1249`). | Relatório §3.3 linhas 118, 157; Q-13 linha 483. | Decisão N: bloqueio de agenda ocupa ou não o profissional nas demais agendas. Se ocupa, o bloqueio precisa gravar o profissional, ou a restrição 2 precisa de regra própria. |
| B9 | **S4 não exige mascarar contato nas visões.** Dia, semana e mês mostram nome e telefone (`recursos:1257`; AGD-11), mas S4 (linhas 426–431) não tem critério de `contact.read`. O relatório só afirma isso para o agendamento (§4.4). | Relatório S4 linhas 426–431. | Acrescentar critério: sem `contact.read`, a visão mostra horário e estado, sem nome, telefone ou tag. Testar com um usuário sem a permissão. |
| B10 | **Saúde: o relatório contradiz DEC:88.** Relatório §7 linha 356: “Não criar catálogo de procedimentos”. `DEC:88` autoriza “criar catálogo local configurável de procedimentos, profissionais, unidades e cobertura manual”, sem código TUSS oficial. | `DEC:88`; `recursos:1553`. | Registrar Saúde como fora deste contrato (404 é compatível). Não gravar “não criar catálogo” como decisão: ela contradiz a delegação. |
| B11 | **Contrato MVP declara Agenda e Negócios fora do escopo.** `MVP:§6` lista “Sem … Agenda … ou Negócios”. O relatório propõe editar `MVP:§1` (erros) e não cita §3 (tabela de permissões) nem §6. | `MVP:§6`; relatório §4.5 linhas 260–270. | Propor um contrato próprio (ex.: `docs/contracts/LOCAL-AGENDA.md`, no mesmo padrão de `LOCAL-DASHBOARDS.md` e `LOCAL-FLOWS.md`) em vez de alterar o MVP. Decisão do coordenador. |
| B12 | **Aceite do roadmap P6 não é atendido pelo S7 simulado.** `ROADMAP:69` exige, para confirmação e lembretes, “templates aprovados e canal habilitado”. O relatório entrega simulação (S7, linhas 456–461). | `ROADMAP:69`; relatório S7 linhas 456–461. | Registrar P6 como parcial. S7 simulado não fecha P6. Manter a regra de rótulo da fonte. |

**Menores (corrigir no texto, sem decisão):**
- Q-32 (linha 502) marca “Profissional de agenda” como “PROP §3.3 ➕”. Em `PROP:116` o item não tem marcador ➕ (só “Financeiro/Cobrança” tem). Corrigir o rótulo.
- `price_cents_snapshot` pode ser `NULL` em `booking` (§3.3 linha 121; CHECK de linha 132 não obriga preço). S6 exige zero explícito para serviço gratuito. Acrescentar `CHECK (kind <> 'booking' OR price_cents_snapshot IS NOT NULL)`.
- §5 linha 296 cita “C-15 aprovado” para `agenda.value.view`. `PROP:213` (C-15) trata de dados sensíveis em geral, não de valores financeiros. Citar com cuidado.

---

## (c) Itens corretos que podem ser aceitos como decisões técnicas locais

Estes itens são consistentes com as fontes ou com o padrão do repositório. Podem ser registrados como decisão técnica local no adendo, **sem** promover nenhum estado de produto (AGD-01–14 continuam “Em validação (mockup)”).

1. **Intervalo semiaberto `[início, fim)`** e encostados não conflitam: `recursos:1249`.
2. **Restrição de profissional entre agendas** (restrição 2, §3.3 linhas 152–157): a fonte diz “Horários diferentes: o profissional pode fazer parte de duas ou mais agendas, desde que não se sobreponham” (`recursos:1249`). Pode ser classificada como R, não D (Q-04).
3. **Capacidade por agenda e um ocupante por horário** (`recursos:1511`), sujeito à decisão A1.
4. **Dinheiro em centavos inteiros, snapshot de preço do produto e rejeição de campos de preço no corpo** (§4.1 linha 230). Consistente com `DEC:10` (princípio 3) e com `products.default_value_cents` (`backend/migrations/0032`, linha 59).
5. **Nome e telefone obrigatórios, e-mail opcional, CPF não exigido** (`DEC:86`). O telefone de 10–13 dígitos corresponde a `0001` linha 76 (`phone_digits ~ '^[0-9]{10,13}$'`).
6. **Chave de permissão negada por padrão e concedida só ao Master** (`DEC:10`, princípio 1; padrão de `0042`, que já concede `dashboard.view` assim). Vale como decisão local, com a lista de chaves ainda pendente de A4.
7. **Agenda Business apenas, com 404 para Saúde** (mesmo critério de `DEC:146` para dashboards). É decisão local, sem afetar Saúde (ver B10 quanto ao texto).
8. **Nenhum envio externo; estado `requested_not_sent` e rótulo “não enviado (simulação local)”** (`DEC:` princípio 4, linha 13; `DEC:82`, comportamentos de atividade). Simulação nunca conta como envio.
9. **Indicadores ausentes aparecem como “Indisponível”, nunca zero** (`DEC:146–167`; relatório §6.2 linha 341).
10. **Padrões de banco já existentes:** FKs compostas `(id, organization_id)` (`0001`); RLS com `app_current_org()` e `GRANT` a `doctorsale_app` (`0032`, linhas 22–25 e 85); `UNIQUE (id, organization_id, type)` em `0040` (linha 106, para `tags`). A proposta de `products_id_org_type_key` segue esse padrão.
11. **Lock consultivo transacional** (`backend/src/distribution.ts:15`), já usado em outros pontos (`app.ts:1178`, `dsp-lst.ts:951`).
12. **`btree_gist`:** há precedente de `CREATE EXTENSION` em migration (`0001` linha 7: `pgcrypto`; `0014` linha 4: `pg_trgm`), e o migrador é dono do banco (`backend/src/migrate.ts` linhas 4–12, papel `doctorsale_migrator`, não superusuário). O risco de privilégio é menor do que o relatório sugere (§3.3 linha 105), mas a disponibilidade na imagem `postgres:16-alpine` (`compose.yaml:17`) continua a verificar.
13. **Erros de exclusão mapeados por nome de restrição** (23P01 → 409), e `version_conflict` para cancelamento e reagendamento (`MVP:§1`).
14. **Auditoria só com contagens e identificadores** (`backend/src/audit.ts:6`, lista `ALLOWED_DETAIL_KEYS`), sem nome, telefone ou observação.
15. **Paridade de chaves:** a lista de 57 chaves de `PERMISSIONS` em `backend/src/permissions.ts` é igual à do CHECK de `0042` (verificado por leitura: mesmo conjunto). Qualquer migration nova deve partir de `PERMISSIONS`, como o relatório pede (§5 item 1).
16. **Mockup não reproduzido:** D-1 a D-13 (relatório §10). Conferi D-1 (`IA de Agendamento`, mockup 3490–3496), D-2 (`UPERM_AGD=true`, 3999), D-6 (“Confirmação enviada ao contato”, 3528) e D-7 (`BSV`, 3393) na leitura. São divergências a não reproduzir. Não usar o mockup como fonte de dados.

---

## (d) Checklist de validação técnica a executar na fatia de implementação

Itens a verificar **na fatia**, não agora. Nada aqui foi executado.

**Banco e migrations**
- [ ] Confirmar `btree_gist` disponível na imagem `postgres:16-alpine` e criável por `doctorsale_migrator` (precedente `0014`).
- [ ] Aplicar 0001–00XX em PostgreSQL 16 efêmero; confirmar que `schema_migrations` tem a versão esperada (A3 resolvido).
- [ ] Testar `EXCLUDE` parcial: horários encostados aceitos; cancelado/movido libera; mesma agenda e mesmo profissional em agendas diferentes rejeitados com a restrição certa (mensagem por nome).
- [ ] Testar overbooking conforme a decisão A1 (aceito ou rejeitado, nunca silencioso).
- [ ] Testar FKs compostas: serviço de outra agenda, de outra organização, de produto físico e profissional não vinculado.
- [ ] Testar RLS: organização B não lê nem escreve agenda de A.

**Concorrência**
- [ ] Cem requisições simultâneas para o mesmo horário: uma reserva.
- [ ] Reagendamento A→B e B→A em paralelo: sem deadlock (B4).
- [ ] Duas configurações conflitantes em paralelo: uma `200`, uma `409` (S1).
- [ ] Replay de idempotência com payload igual e diferente, inclusive após cancelamento (B5).

**Fuso e grade**
- [ ] Horário inexistente (início de DST) descartado; horário ambíguo resolvido pela regra escolhida (B7), em datas reais de transição das zonas aceitas.
- [ ] Zona inválida rejeitada na criação, pela mesma lista usada pelo banco (B7).
- [ ] AGD-14 com agendas em fusos diferentes e vigência `rolling` (B3).
- [ ] Dia da semana calculado pela data local da agenda; “Agendamentos do dia” pelo fuso definido para “hoje” (B1, B7).

**Permissões e privacidade**
- [ ] Cada chave `agenda.*`: `403` sem ela, `200` com ela (S0).
- [ ] Só Master recebe as chaves por seed; outros perfis não (`0042` como referência).
- [ ] Gestor não-Master só concede chaves que possui (`DEC:96`, aditivo de segurança).
- [ ] Nível de visão aplicado às agendas (A4): usuário fora da visão recebe `404`.
- [ ] Oráculo de telefone (A2): respostas idênticas para telefone existente e inexistente, para quem não tem `contact.read`.
- [ ] Visões dia/semana/mês sem `contact.read`: nome e telefone ausentes (B9).
- [ ] Seletor de profissionais: somente `id` e nome de usuários ativos; sem e-mail, role ou inativos (B6).
- [ ] Varredura de logs e de `audit_events`: sem nome, telefone, e-mail, observação (S3).
- [ ] Confirmação com rede bloqueada: zero chamadas externas (S3, S7).

**Catálogo e testes existentes**
- [ ] Revisar `backend/test/access-routes.test.ts` e `backend/test/security.test.ts` (relatório §5 item 6) antes de qualquer alteração no catálogo.
- [ ] Testes de permissões existentes continuam verdes (S0), com a execução registrada.

---

## (e) Dependências, gates e decisões que exigem autorização externa ou do coordenador

**Decisões do coordenador (antes de S0 e S2):**
1. **A1** — semântica de encaixe (fora da grade ou capacidade extra).
2. **A2** — política de reuso e de oráculo de telefone.
3. **A3** — reserva de numeração de migration (`0045` disputada com FLW-18).
4. **A4** — nível de visão de agendas e remoção de `agenda.view_all`.
5. **B3** — semântica de vigência `rolling` e de fuso na comparação de AGD-14.
6. **B8** — bloqueio de agenda inteira e profissional.
7. **B9/B6** — quem pode ler a lista de profissionais e dados de contato em visões.
8. **B11** — contrato próprio (`LOCAL-AGENDA.md`) ou edição do MVP.

**Decisões N já listadas pelo relatório que continuam abertas:** Q-05, Q-06, Q-07, Q-10, Q-12, Q-13, Q-15, Q-17, Q-19, Q-20, Q-21, Q-22, Q-23, Q-29, Q-30. Não resolver por inferência (AGENTS.md).

**Gates externos (não resolver localmente; manter visíveis em `PROJECT_STATE.md` e `ROADMAP`):**
- Templates aprovados, canais WhatsApp/Telegram/e-mail e provedor Zernio (`PROP:C-03/C-04`, `ROADMAP:55`). Q-24, Q-26, Q-27.
- Consentimento para lembretes (CTT-14 é manual e não cobre lembretes). Q-25.
- Feriados (`PROP:38`). Q-28.
- Cobrança e pagamento (COB-01 “não requisitada”, `ROADMAP:42`).
- TUSS, cobertura e Saúde (`recursos:1553`, `DEC:88`). Q-33.
- Exportação de planilha e base legal (Q-16).
- Retenção e exclusão (`DEC:65`, P-05).
- Owner de negócio e responsável técnico (`DEC`, “Decisões operacionais não delegáveis”).
- Ordem de trabalho específica para implementação (AGENTS.md): o adendo de 2026-12-08 autoriza incluir AGD no plano, não fixa modelo de dados nem migration.
- Confirmação de fidelidade visual em QA antes do aceite (`DEC:85`).

**Fora deste contrato, conforme fontes:** FLW-20 (Minhas agendas, `DEC:127`), CPB-31 (preferências de agenda na requisição) e Agenda Saúde (`recursos:1553`).

---

## Nota de limites

- Nenhum teste, migration, consulta a banco, chamada de rede ou serviço externo foi executado.
- O mockup foi lido apenas por busca de texto; não foi renderizado.
- Os pontos de PostgreSQL (`btree_gist` na imagem, comportamento de `AT TIME ZONE` em horário ambíguo) são afirmações a verificar na fatia, não fatos confirmados aqui.
