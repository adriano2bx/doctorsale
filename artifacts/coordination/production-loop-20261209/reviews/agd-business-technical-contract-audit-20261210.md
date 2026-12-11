# Agenda de Serviços Business (AGD-01–14) · auditoria e proposta de contrato técnico local

**Tipo:** revisão documental somente leitura. Não cria módulo, schema, rota, migration, permissão ou teste.
**Data de execução:** 2026-12-09.
**Task:** `task_03d2b79deae1` (dispatch `ctx_311004384f38`).
**Status deste documento:** proposta para revisão do coordenador. Não é aceite, não declara o módulo pronto e não declara gate de produção atendido.
**Convenção:** rótulos das fontes preservados (“Em validação (mockup)”, “Aplicado”, “Removido”, ✔ / ➕ / ⚠). Nenhum rótulo foi promovido.

---

## 0. Resumo

1. **Estado observado:** não há módulo, tabela, rota, chave de permissão nem tela funcional de Agenda. O menu declara o módulo como não implementado (`frontend/src/shell.tsx:59`), a navegação mostra “Em construção” (`frontend/src/App.tsx:214`), e dois pontos do backend registram a Agenda como indisponível (`backend/src/dashboards.ts:564`, `backend/src/contact-timeline.ts:61`).
2. **Autorização:** a decisão delegada de 2026-12-08 (`docs/architecture/DECISIONS-DELEGATED-2026-12-08.md:85`) autoriza incluir AGD-01–14 Business no escopo local, sem comunicação externa nem integração de calendário, mantendo o rótulo “Em validação (mockup)”. AGD-04 permanece Removido. FLW-20 e CPB-31 ficam fora deste contrato.
3. **Proposta de modelo:** agendas, vínculos de profissionais e de serviços, grade por dia da semana, vigência, reservas e bloqueios em uma única tabela de ocupação, com duas restrições de exclusão (`EXCLUDE`) como última barreira: uma por agenda e outra por profissional. A verificação de negócio e o bloqueio transacional vêm antes da restrição.
4. **Permissões:** 16 chaves `agenda.*` para S0 e uma (`agenda.notifications.manage`) para S7, todas negadas por padrão e concedidas só ao Master. Reaproveitam-se `contact.read`, `contact.write` e `conv.view`. Não há chave “Profissional de agenda” aprovada.
5. **Divergências do mockup que o contrato não deve reproduzir:** painel “IA de Agendamento” ainda presente apesar de AGD-04 Removido; permissão de módulo fixa em `true`; preço e serviços hardcoded; profissional gravado depois do agendamento sem checagem; bloqueio sem checagem de ocupação; números de ocupação e histórico gerados por função pseudoaleatória; textos “confirmação enviada” e “foi notificado”.
6. **Gates externos mantidos:** templates aprovados, canais WhatsApp/Telegram/e-mail, consentimento para lembretes, feriados, cobrança, TUSS/cobertura (Saúde), exportação e retenção.
7. **Ordem de fatias:** S0 (decisões e permissões) → S1 (configuração e conflito de configuração) → S2 (integridade de ocupação) → S3 (agendamento) → S4/S5 (visões e ações) → S6 (relatórios) → S7 (confirmações e lembretes simulados). Minhas agendas (FLW-20) e Saúde ficam fora.

---

## 1. Fontes lidas e método

**Abreviações:** `DECISIONS…` = `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`; `recursos` = `docs/product/recursos-e-configuracoes.md`; `PROP` = `docs/product/proposta-configuracoes-e-permissoes.md`; `Mockup` = `docs/references/DoctorSale_v2.6.1.html`.

**Fontes normativas e de governança (somente leitura):**
- `PROJECT_STATE.md` (linhas 42, 93, 434) e `TRACKING.md` (linhas 62, 627, 635).
- `docs/product/recursos-e-configuracoes.md`: estado AGD na tabela (linhas 377–395); detalhamento AGD-08 a AGD-14 e definições Business (linhas 1208–1257); §4 (linhas 1304–1330, em particular a linha de AGD-08/09/10/12 e CONV-35); §7.2–7.3 (Business e retomada Saúde); §9 (estrutura de Configurações, linha 1613 para Agendas); §10 (D-08, linha 1634); §11.3–11.6 (permissões e MK-121 a MK-136).
- `docs/product/proposta-configuracoes-e-permissoes.md`: §1 (ordem, linha 25 para Agendas), §2 (fuso e feriados ➕ na linha 38), §3.2 (visões, linha 112), §3.3 (perfis, incluindo “Profissional de agenda”), §3.4 (PRM-R1 a R11), §3.5 (catálogo; Agendas nas linhas 171–173), §5 (templates, linhas 59–62), §12 (Agendas, linhas 90–91), §5 Decisões C-01 a C-16 (linhas 196–214).
- `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`: linhas 67 (rótulos inalterados), 75 (matriz por ação e PRM-R1 a R11), 82 (C-08 e comportamentos), 85–88 (D-08, campos, Agenda Saúde), 96 (aditivo de segurança), 98–100 (decisões não delegáveis), 122 (`clientRequestId` em DSP), 127 (flows e FLW-20 fora), 146–167 (dashboards: `dashboard.view`, UTC, fatos ausentes).
- `docs/architecture/PRODUCTION-READINESS-ROADMAP.md`: linha 37 (estado de Agenda), 46 (ordem de dependências), 54 e 57 (gates de agenda), 69 (fatia P6 e critérios de aceite), seção “Gatilhos”.
- `docs/contracts/MVP-LOCAL-HTTP.md`: §1 (erros, linhas 7–30), §3 (permissões e dados sensíveis, linhas 51–80), §4 (auditoria, ≈263), §6 (limites, linhas 283–288), linha 360 (fora da fatia), linhas 186–187 (busca e criação de contato).

**Migrations lidas:** `0001` (organizations, users, contacts, contact_sensitive), `0004` (access_profiles, access_profile_permissions, grupos), `0005`–`0006` (CHECK de permissões), `0014` (pg_trgm), `0021` (companies, contact_professional), `0024` (activity_types), `0025` (contact_activities), `0032` (products, linha 50), `0035` (permissões de produtos), `0040` (flows, linha 199), `0042` (dashboard.view; CHECK atualizado preservando 0040), `0044` (última migration existente; a próxima livre é `0045`).

**Código lido:** `backend/src/app.ts` (registro de rotas, linhas 18–38 e 361–374; `/api/contacts` linha 1467; `/api/contacts/search` linha 1336; `/api/access/users` linha 2208 com `access.view`), rotas de companies, products, contact-activities, flows, dsp-lst (padrões), `backend/src/permissions.ts` (`PERMISSIONS` linha 7; `PERMISSION_CATALOG` linha 32), `backend/src/db.ts` (`withTenant`, linha 22), `backend/src/distribution.ts` (lock consultivo, linha 15), `backend/src/audit.ts` (`ALLOWED_DETAIL_KEYS`, linha 6), `frontend/src/App.tsx` (linhas 202, 209, 214), `frontend/src/shell.tsx` (linhas 59, 207, 229–236).

**Mockup (somente leitura):** `docs/references/DoctorSale_v2.6.1.html`. Os números de linha citados são deste arquivo. O mockup não foi renderizado nem executado; a leitura é de código-fonte embutido.

**Limites desta auditoria:** nenhum teste foi executado, nenhum banco foi consultado, nenhuma rede foi usada, nenhum conector de calendário foi acionado, nenhum volume foi acessado, nenhum arquivo além deste relatório foi escrito.

**Nota sobre referências da tarefa:** “proposta §9” corresponde a Atividades e “§11” a Flows na numeração atual da proposta. As referências a Agendas estão em proposta §3.5 e §12 e em recursos §9 (linha 1613) e §11.4 (linha 1680). Este relatório usa essa correspondência.

---

## 2. Matriz AGD-01 a AGD-14

Rótulos da fonte preservados. “Mockup” indica linhas do HTML de referência. “Ausente” indica o que falta no código local.

| ID | Requisito e rótulo na fonte | Evidência no mockup (linhas) | Dados e rotas existentes | Implementação local ausente | Dependências | Fatia proposta |
|---|---|---|---|---|---|---|
| AGD-01 | Página central: filtros do painel, painel geral, filtros dos cards, cards e botão Relatórios. **Em validação (mockup)** (recursos:382) | Página e cabeçalho: 3440–3471; botão Relatórios: 3450; acesso restrito por `UPERM_AGD`: 3438 e 3999 (constante `true`) | Nenhuma rota de agenda. `shell.tsx:59` marca `implemented:false`. | Página, rota, filtros, estado de acesso | AGD-12, `contact.read` | S0 (gate), S4 |
| AGD-02 | Painel: agendas ativas, ocupado, confirmados (com detalhamento), livre, agendamentos do dia, ocupação futura, histórica 12 meses, receita prevista. **Em validação (mockup)** (recursos:383) | KPIs: 3457–3465; modal de confirmados: 3460 e 3466+ | Nenhum dado. `dashboards.ts:564` declara “Agenda ainda não disponível”. | Todos os indicadores | AGD-08 para confirmados; decisão de histórico (§6) | S4 (sem confirmados por resposta), S6 |
| AGD-03 | Card: nome, profissional, tipo, local, disponíveis, ocupadas, serviços e ações por permissão. **Em validação (mockup)** (recursos:384) | Card e ações: 3466–3478; lista de ações `AGACTS`: 3483 | Nenhum. Serviços existem em `products` (`type='service'`, `0032`, linha 50). | Entidade agenda e vínculos | AGD-07, AGD-12 | S1, S4 |
| AGD-04 | ~~IA de Agendamento~~ · **Removido** (recursos:385; MK-65 em 1427) | Ainda há painel “IA de Agendamento” e campo “Pergunte à Agenda de Serviços”: 3490–3496 | — | Não implementar | — | Não implementar (ver divergência D-1, §10) |
| AGD-05 | Visualizar agenda: dia, semana, mês, data específica, setas. **Em validação (mockup)** (recursos:386) | Visões e navegação: 3564–3592 | Nenhum | Cálculo de grade e ocupação por dia | AGD-07 (grade) | S4 |
| AGD-06 | Ações na visualização: agendar, confirmar, cancelar, transferir/reagendar, bloquear horário, bloquear agenda, cancelar em lote, pausar, encerrar. **Em validação (mockup)** (recursos:387) | Agendar: 3520–3526; confirmar: 3531; cancelar: 3532–3534; transferir: 3535–3540; bloquear horário: 3541–3542; pausar: 3552–3554; bloquear agenda: 3555–3557; encerrar: 3558–3559; lote: 3603–3606 | Nenhum | Persistência, validação e permissão de cada ação | AGD-12, AGD-13, AGD-14 | S3 (agendar), S5 (demais) |
| AGD-07 | Criar/configurar: nome, um ou mais profissionais, gestores, tipo, local, serviços, grade, encaixes, prioridade, vigência, publicar. **Em validação (mockup)** (recursos:388) | Criação e validação de salvamento: 3612–3615 e 3655–3656 | Usuários (`0001`, `0004`), serviços (`products`) existem. Sem tabelas de agenda. | Tabelas, validações e publicação | AGD-13, AGD-14, catálogo de serviços | S1 |
| AGD-08 | Confirmação e lembretes: confirmação somente por WhatsApp; lembretes por WhatsApp, Telegram e e-mail. **Em validação (mockup)** (recursos:389 e detalhamento 1208–1214) | Templates e lembretes: 4000–4008 (`CTPL`, `LTPL`, `conf`, `lem`); status de confirmação sintético: 4009–4013 | Nenhum. Templates estão **Em construção** (`App.tsx:202`). | Configuração e fila de envio simulada | Templates aprovados (PROP §5), canais externos (C-03, C-04), consentimento | S7 (somente simulado); envio real fica em gate |
| AGD-09 | Fila Confirmações e Lembretes com respostas Reagendar e Cancelar. **Em validação (mockup)** (recursos:390 e 1216–1218) | Texto da fila: 4057; fila de exemplo: 4086–4087 | Conversas existem, mas sem gerente de contas consumido por agenda. | Roteamento de resposta do contato | CONV-09/10 (gerente de contas), canal real, S7 | S7 (bloqueada até decisão de Conversas) |
| AGD-10 | Notificação ao profissional da agenda (novo agendamento, vigência e alertas). **Em validação (mockup)** (recursos:391 e 1220–1222) | Notificação: 4457–4460 (texto “foi notificado” e item de notificação in-app `UNTF`) | Padrão de notificações existe em `contact_activity_notifications` (`0027`). | Registro local in-app; sem canal externo | AGD-13 (profissional por horário), decisão de canal | S3 (in-app), S7 |
| AGD-11 | Relatórios: ocupação, previsão de receita, histórico de ocupação, confirmações; exportar em planilha. **Em validação (mockup)** (recursos:392 e 1224–1229) | Relatórios: 4095–4128; exportação só mostra mensagem: 4098 | `products.default_value_cents` (`0032`). Nada de agenda. | Consultas e exportação | AGD-08 (confirmações), chave de valor e de exportação (§5) | S6 |
| AGD-12 | Acesso por permissionamento (gestores e supervisores); profissional sem a permissão vê as próprias agendas em Flows (FLW-20). **Em validação (mockup)** (recursos:393 e 1231–1234) | Flag `UPERM_AGD=true`: 3999; checagem: 3438 | `permissions.ts` não tem chave de agenda. | Chave, catálogo, seed e menu | Perfis (PROP §3.3, sem matriz aprovada) | S0 |
| AGD-13 | Agenda com vários profissionais; escolha no agendamento; cada horário com um único profissional. **Em validação (mockup)** (recursos:394 e 1236–1241) | Campo profissional obrigatório: 3520–3524 (`abk-p`); persistência depois do agendamento: 4457–4460; atribuição sintética por hash: 4454–4456 | Usuários existem. `contact_professional` (`0021`, linha 43) é outro conceito (profissional do contato). | Vínculo agenda–profissional, reserva com profissional, restrições | AGD-07, `users` | S1, S2, S3 |
| AGD-14 | Validação de conflito ao criar ou configurar agenda: o mesmo profissional não pode estar em agendas diferentes no mesmo horário; salvar bloqueado. **Em validação (mockup)** (recursos:395 e 1243–1249) | Cálculo: 4478–4486; bloqueio do salvar: 4487–4488 | Nenhum no backend | Verificação transacional no servidor | AGD-07, AGD-13 | S1 |
| AGD-DEF | Definições Business: configuração, grade, encaixe, prioridade, vigência com alerta de 5 dias, Minhas agendas, publicar (sem ID próprio). **Base do mockup** (recursos:1251–1257) | Dados de agendas: 3397–3402 | — | — | — | S1 |

**Fora deste contrato:** FLW-20 (Minhas agendas, **Em validação (mockup)**, excluído por `DECISIONS…:127`); CPB-31 (preferências de agenda na requisição, **Em validação (mockup)**); Agenda Saúde (**a definir**, recursos §7.3 e `DECISIONS…:88`).

---

## 3. Modelo relacional mínimo (tenant-scoped)

### 3.1 Convenções herdadas do repositório

- Toda tabela de negócio tem `organization_id uuid NOT NULL`, `RLS` com `tenant_isolation` usando `public.app_current_org()` e `GRANT` apenas ao papel `doctorsale_app` (padrão de `0032`, `0025`, `0024`).
- Vínculos entre tabelas usam FK composta `(…, organization_id)`, como em `0001` e `0040`, para impedir referência entre organizações.
- Dinheiro em centavos inteiros (`products.default_value_cents`, `0032`). Datas e horas em `timestamptz`.
- Idempotência com `client_request_id uuid` e `UNIQUE (organization_id, client_request_id)`, como em `DECISIONS…:122` para DSP.
- Concorrência com `FOR UPDATE` e lock consultivo `pg_advisory_xact_lock(hashtextextended(…))`, como em `distribution.ts:15`.

### 3.2 Entidades propostas

| Tabela | Papel | Chaves e restrições principais |
|---|---|---|
| `agenda_calendars` | Agenda (nome, tipo online/presencial, local, fuso, status, vigência, alerta de renovação, versão) | PK `id`; `UNIQUE (id, organization_id)`; `status IN ('draft','active','paused','closed')`; `validity_mode IN ('dated','rolling')` com CHECK exclusivo; `renewal_alert_days` padrão 5 |
| `agenda_professionals` | Profissionais vinculados (um ou mais) | PK `(calendar_id, user_id)`; `UNIQUE (calendar_id, user_id, organization_id)`; FK para `users (id, organization_id)` |
| `agenda_managers` | Gestores que recebem alertas | Mesmo padrão de `agenda_professionals` |
| `agenda_services` | Serviços vinculados à agenda | Restringe `product_type='service'` via FK a `products (id, organization_id, type)`; `UNIQUE (calendar_id, product_id, organization_id)`; duração opcional (ver §9, dúvida Q-07) |
| `agenda_windows` | Grade: uma linha por dia da semana e faixa | `weekday` 0–6; `end_time > start_time`; `slot_minutes` e `interval_minutes` |
| `agenda_slot_priorities` | Prioridade de serviço por faixa da grade (opcional) | FK composta a `agenda_services` e a `agenda_windows`; regra de semântica pendente (Q-22) |
| `agenda_overbooking_rules` | Encaixe: habilitado e máximo por período | Um registro por agenda; limites por manhã, tarde e noite; fronteiras dos períodos pendentes (Q-23) |
| `agenda_reservations` | Ocupação: **agendamento** e **bloqueio** em uma só tabela | Detalhado em §3.3; é a tabela que as restrições de exclusão protegem |
| `agenda_reservation_events` | Histórico append-only (criação, confirmação, cancelamento, reagendamento, bloqueio) | Somente `SELECT, INSERT`; guarda ids e códigos, sem nome, telefone ou texto livre; mesmo padrão de `contact_activities` (`0025`) |
| `agenda_notifications` | Notificações in-app ao profissional e gestor | `recipient_user_id`; referência à reserva; sem texto; `delivery_status` com `simulated_not_sent` para canais externos |
| `agenda_notification_rules` | Regras de confirmação e lembrete (S7) | `channel IN ('whatsapp','telegram','email')`; `template_ref` e `message_text` opcionais e bloqueados por gate |

### 3.3 Tabela de ocupação

Um único registro representa um horário ocupado, seja por agendamento, seja por bloqueio. Assim, as mesmas restrições protegem ambos.

```sql
-- PROPOSTA (não executar). Migration futura, por exemplo 0045_agenda_business.sql.
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- necessária para uuid em EXCLUDE; verificar privilégio do papel migrador e disponibilidade no contrib de postgres:16-alpine (compose.yaml:17). Não verificado.

-- Pré-requisito para FKs compostas de agenda_services
ALTER TABLE public.products ADD CONSTRAINT products_id_org_type_key UNIQUE (id, organization_id, type);

CREATE TABLE public.agenda_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  calendar_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('booking','block')),
  state text NOT NULL CHECK (state IN ('scheduled','confirmed','blocked','cancelled','moved')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  professional_user_id uuid,                 -- NULL em agenda sem profissionais e em bloqueio de agenda inteira
  product_id uuid,
  contact_id uuid,
  price_cents_snapshot integer CHECK (price_cents_snapshot IS NULL OR price_cents_snapshot >= 0),
  confirmation_status text NOT NULL DEFAULT 'none'
    CHECK (confirmation_status IN ('none','requested_not_sent','confirmed_by_agent','confirmed_by_contact_simulated','declined_by_contact_simulated')),
  is_overbooking boolean NOT NULL DEFAULT false,
  client_request_id uuid,
  cancel_reason_code text,                   -- código de lista fechada (Q-19), nunca texto livre
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (kind = 'booking' OR (state = 'blocked' AND product_id IS NULL AND contact_id IS NULL AND price_cents_snapshot IS NULL)),
  CHECK (kind = 'block' OR (state <> 'blocked' AND product_id IS NOT NULL AND contact_id IS NOT NULL)),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, client_request_id),
  FOREIGN KEY (calendar_id, organization_id) REFERENCES public.agenda_calendars (id, organization_id),
  FOREIGN KEY (calendar_id, professional_user_id, organization_id)
    REFERENCES public.agenda_professionals (calendar_id, user_id, organization_id),
  FOREIGN KEY (calendar_id, product_id, organization_id)
    REFERENCES public.agenda_services (calendar_id, product_id, organization_id),
  FOREIGN KEY (contact_id, organization_id) REFERENCES public.contacts (id, organization_id),
  FOREIGN KEY (created_by_user_id, organization_id) REFERENCES public.users (id, organization_id)
);

-- Restrição 1: a mesma agenda não tem dois horários ocupados sobrepostos
ALTER TABLE public.agenda_reservations ADD CONSTRAINT agenda_reservations_no_calendar_overlap
  EXCLUDE USING gist (
    organization_id WITH =, calendar_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (state IN ('scheduled','confirmed','blocked'));

-- Restrição 2: o mesmo profissional não tem dois horários ocupados sobrepostos, em agendas diferentes
ALTER TABLE public.agenda_reservations ADD CONSTRAINT agenda_reservations_no_professional_overlap
  EXCLUDE USING gist (
    organization_id WITH =, professional_user_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (state IN ('scheduled','confirmed','blocked') AND professional_user_id IS NOT NULL);
```

**Leitura das restrições:**
- Intervalo semiaberto `[início, fim)`: horários encostados (12:00 fim e 12:00 início) não conflitam, como em AGD-14 (recursos:1249).
- Cancelados e movidos saem da ocupação (`state` fora do conjunto), o que permite reocupar o horário.
- A restrição 1 cobre a regra AGD-13 “uma ocupação por horário da agenda”. Capacidade é por agenda, não por profissional (recursos:1511, registro de 2026-11-28).
- A restrição 2 cobre o caso que a tarefa pede: o mesmo profissional em duas agendas no mesmo horário. A fonte cobre esse caso só na configuração (AGD-14). A extensão para o agendamento é uma decisão local a registrar (Q-04).
- `confirmation_status` fica fora da ocupação: confirmar ou recusar não libera nem ocupa horário.

### 3.4 Restrições de integridade complementares

| Regra | Mecanismo | Observação |
|---|---|---|
| Serviço do agendamento está vinculado à agenda | FK `(calendar_id, product_id, organization_id)` | Impede serviço de outra agenda ou de outra organização |
| Serviço é do tipo `service` | `products (id, organization_id, type)` + CHECK de `product_type` | Produto físico não entra na agenda |
| Profissional está vinculado à agenda | FK `(calendar_id, professional_user_id, organization_id)` | Remover vínculo com reservas futuras é bloqueado pelo padrão da FK, sem cascata (regra de inativação, Q-17) |
| Agendamento exige profissional quando a agenda tem profissionais | Aplicação, na mesma transação | A restrição não sabe se a agenda tem profissionais; ver S3 |
| Agenda ativa para novas reservas | Aplicação, com `FOR UPDATE` na agenda | `draft`, `paused` e `closed` rejeitam nova reserva |
| Idempotência | `UNIQUE (organization_id, client_request_id)` | Mesmo payload devolve a reserva existente; payload diferente gera conflito |
| Bloqueio não sobrepõe agendamento | Restrição 1 | Bloqueio com reservas existentes é rejeitado (decisão Q-13) |

### 3.5 Concorrência e ordem de bloqueio

**Ordem fixa em toda escrita que muda ocupação:**
1. `SELECT … FROM agenda_calendars WHERE id=$1 AND organization_id=$2 FOR UPDATE`. Serializa escritas da mesma agenda.
2. Para cada profissional envolvido, em ordem crescente de `user_id`: `pg_advisory_xact_lock(hashtextextended('agenda:prof:'||organization_id||':'||user_id, 0))`. Serializa escritas do mesmo profissional entre agendas.
3. Verificação de negócio: grade, vigência, serviço, bloqueio, ocupação (para mensagem de erro clara).
4. `INSERT` ou `UPDATE`. As restrições 1 e 2 são a garantia final.
5. Erro `23P01` (exclusion_violation) é mapeado para `409` pelo nome da restrição: `agenda_reservations_no_calendar_overlap` → `slot_unavailable`; `agenda_reservations_no_professional_overlap` → `professional_conflict`.

**Configuração (AGD-14)** usa a mesma ordem, com locks de todos os profissionais envolvidos em ordem crescente. Duas gravações concorrentes de configurações conflitantes produzem exatamente uma gravação e um `409`.

**Por que o lock vem antes da checagem:** sem lock, duas transações podem ler “livre” e inserir juntas. A restrição 1 impediria o dano, mas o erro chegaria sem a mensagem de conflito e com o `409` genérico.

**Não validado:** a disponibilidade de `btree_gist` e a execução destas restrições em PostgreSQL 16 não foram testadas. Isso é um item de S2.

### 3.6 Fuso horário sem calendário externo e sem fuso da organização

- A organização não tem fuso no schema (`0001`, linhas 9–16). “Fuso horário” e “calendário de feriados” são ➕ em `proposta-configuracoes-e-permissoes.md:38` e estão fora desta fatia (`MVP-LOCAL-HTTP.md:360`).
- **Proposta local:** cada agenda guarda `time_zone` (nome IANA), escolhido explicitamente na criação e validado no servidor contra a lista de zonas aceita pelo runtime. Não há valor padrão implícito (mesmo critério de CTT-16, sem default).
- A grade é interpretada no fuso da agenda: `(data_local + hora_local) AT TIME ZONE agenda.time_zone` produz `timestamptz`. O dia da semana é calculado a partir da data local, não de UTC.
- **Horário inexistente** (início de horário de verão): o slot é descartado. Verificação: converter de volta e comparar com o horário local original.
- **Horário ambíguo** (fim de horário de verão): o slot ocorre uma vez, na primeira ocorrência. Regra a registrar (Q-08).
- A API responde em ISO 8601 com deslocamento explícito e em UTC, como em `MVP-LOCAL-HTTP.md:5`. A interface mostra o fuso da agenda em todos os horários. “Hoje” e “Amanhã” usam o dia local da agenda.
- Sem fuso da organização no banco, nenhum rótulo “hora local” pode ser usado para dados que não passaram por esta regra. É a mesma limitação registrada em `DECISIONS…:150`.

---

## 4. Caminho de reserva Business

### 4.1 Entrada

`POST /api/agendas/:calendarId/reservas` (nome de rota proposto; não existe ainda).

```json
{
  "clientRequestId": "uuid",
  "startsAt": "2026-12-15T13:00:00-03:00",
  "productId": "uuid",
  "professionalUserId": "uuid",
  "contact": { "contactId": "uuid" },
  "confirmationRequested": false
}
```

ou, para contato novo ou não encontrado:

```json
"contact": { "fullName": "string 3–120", "phone": "10 a 13 dígitos", "email": "opcional" }
```

- `professionalUserId` é obrigatório quando a agenda tem profissionais; ausente quando não tem.
- Campos de preço (`price`, `priceCents`, `value` ou equivalentes) são rejeitados com `400 validation_error`. O preço vem somente do produto ou serviço configurado.
- Campos de observação livre não entram no primeiro corte (Q-20).

### 4.2 Validações, na ordem

1. Sessão válida (`requireAuth`), `agenda.view` e `agenda.book`. Sem as duas: `403 forbidden`. Organização que não é Business: `404 agenda_module_unavailable` (mesmo critério de dashboards, `DECISIONS…:146`).
2. Agenda existe e está no escopo: `404 not_found` para agenda de outra organização ou fora da visão do usuário.
3. Agenda `active`, não pausada, não encerrada e vigente para o dia: `409 agenda_not_active`.
4. `startsAt` corresponde a uma ocorrência da grade da agenda (no fuso da agenda) ou a um encaixe habilitado e dentro do limite do período. Caso contrário, `400 validation_error`.
5. Serviço está em `agenda_services`, ativo em `products` e é do tipo `service`. Caso contrário, `409 service_inactive` ou `400 validation_error`.
6. Profissional está vinculado à agenda e está `ativo` em `users`. Caso contrário, `400 validation_error` ou `409 professional_inactive`.
7. Idempotência: se `clientRequestId` já existe para a organização, compara o payload normalizado. Igual: `200` com a reserva existente. Diferente: `409 idempotency_conflict`.
8. Lock e checagem de ocupação (§3.5). Conflito: `409 slot_unavailable` ou `409 professional_conflict`.

### 4.3 Contato

- **Contato existente** (`contactId`): deve existir na organização e ser visível ao usuário (`contact.read`). Não altera nome, telefone nem e-mail.
- **Contato novo** (`fullName` e `phone`): o telefone é normalizado para `phone_digits` (10 a 13 dígitos, como `0001`, linha 76, com unicidade por organização na linha 80). Se já existe contato com o mesmo telefone na organização, **reutiliza-o** sem sobrescrever dados. A resposta devolve só `contactId` e `reused: true`. Nome e e-mail do contato existente não voltam sem `contact.read`.
- **Criação de contato novo** exige `contact.write`. Sem essa chave: `403 forbidden` e nada é gravado (regra proposta, Q-11).
- **E-mail** é opcional. Se informado, a regra de duplicidade de e-mail Individual de CTT-06 se aplica (`409 duplicate_contact`).
- **Corrida na criação:** `INSERT … ON CONFLICT (organization_id, phone_digits) DO NOTHING`, seguido de `SELECT` do contato existente. Assim a segunda requisição reutiliza o contato, sem erro.
- **Requisito de campos:** nome e telefone obrigatórios; e-mail opcional (`DECISIONS…:86`). CPF não é exigido.

### 4.4 Gravação, efeitos e resposta

- Na mesma transação: `agenda_reservations` (estado `scheduled`, `confirmation_status` `requested_not_sent` se `confirmationRequested=true`, `price_cents_snapshot` copiado do produto), `agenda_reservation_events` e, para o profissional, `agenda_notifications` in-app.
- **Não há envio.** Se `confirmationRequested=true`, o registro fica como `requested_not_sent` e a interface mostra “não enviado (simulação local)”. Nenhuma mensagem externa é criada.
- Auditoria: `audit_events` com `action`, `objectType='agenda_reservation'`, `objectId` e contagens. Nenhum nome, telefone, e-mail ou observação entra no detalhe (`audit.ts:6` só aceita chaves listadas; as novas chaves devem ser acrescentadas com cuidado).
- Resposta `201`: `id`, `startsAt` (UTC e fuso da agenda), `endsAt`, `state`, `confirmationStatus`, `priceCentsSnapshot`, `contactId`, `reused`. Nenhum dado pessoal além do que o usuário já pode ler.

### 4.5 Erros novos a registrar em `MVP-LOCAL-HTTP.md` §1

| Código | HTTP | Quando |
|---|---|---|
| `slot_unavailable` | 409 | Horário ocupado ou bloqueado na agenda |
| `professional_conflict` | 409 | Profissional ocupado em outra agenda no mesmo horário |
| `agenda_not_active` | 409 | Agenda em rascunho, pausada ou encerrada, ou fora da vigência |
| `service_inactive` | 409 | Serviço inativo ou não vinculado |
| `professional_inactive` | 409 | Profissional inativo ou não vinculado |
| `idempotency_conflict` | 409 | Mesmo `clientRequestId` com payload diferente |
| `agenda_module_unavailable` | 404 | Organização Saúde ou módulo não habilitado (ver Q-01) |

---

## 5. Matriz de permissões por ação

**Regra de base:** negação por padrão; só o Master recebe as chaves novas (`DECISIONS…:10` princípio 1 e `DECISIONS…:75`). Chaves novas começam com `agenda.`. Rótulos de ➕ permanecem no catálogo.

| Ação | Fonte | Chave existente reutilizada | Chave nova local (proposta) | Estado da permissão na fonte |
|---|---|---|---|---|
| Acessar o módulo e ver o painel | AGD-12; PROP §3.5 ➕ | — | `agenda.view` | ➕ “Acessar o módulo (AGD-12)” |
| Ver agendas de outros (visão Todas) | PROP §3.5 ✔ | — | `agenda.view_all` | ✔ “Visualizar agendas de outros agentes” |
| Criar agenda | PROP §3.5 ✔ | — | `agenda.create` | ✔ |
| Editar e publicar agenda | PROP §3.5 ✔ (editar) | — | `agenda.edit` (publicar é ação de edição; Q-06) | ✔ editar; publicar sem chave |
| Agendar | PROP §3.5 ➕ | `contact.read` (ver contato no horário) | `agenda.book` | ➕ |
| Criar contato novo ao agendar | — | `contact.write` | — | Existente |
| Confirmar | PROP §3.5 ➕ | — | `agenda.confirm` | ➕ |
| Cancelar agendamento | PROP §3.5 ➕ | — | `agenda.cancel` | ➕ |
| Transferir ou reagendar | PROP §3.5 ➕ | — | `agenda.reschedule` | ➕ |
| Bloquear horário | PROP §3.5 ➕ | — | `agenda.block_slot` | ➕ |
| Bloquear agenda (período) | PROP §3.5 ➕ | — | `agenda.block_calendar` | ➕ |
| Cancelar em lote | PROP §3.5 ➕ | — | `agenda.cancel_batch` | ➕ |
| Pausar e retomar | PROP §3.5 ➕ | — | `agenda.pause` | ➕ |
| Encerrar agenda | PROP §3.5 ➕ | — | `agenda.close` | ➕ |
| Ver relatórios | PROP §3.5 ✔ | — | `agenda.reports.view` | ✔ “Visualizar relatórios” |
| Exportar planilha | AGD-11 (recursos:1229) | — | `agenda.export` | Fonte cita exportação; PROP não lista para agenda (Q-16) |
| Ver receita prevista e valores | PROP §3.5 ➕ (“Ver valores financeiros”); C-15 aprovado (permissão própria para dados sensíveis) | Não reusar `products.cost.view` (custo e margem) nem `flow.value.view` (oportunidades) | `agenda.value.view` | ➕ |
| Configurar avisos de confirmação e lembrete (S7) | AGD-08; PROP §12 ➕ | — | `agenda.notifications.manage` | ➕ (gate: templates) |
| Ser profissional atribuído (Minhas agendas) | AGD-12; FLW-20 | — | Não criar nesta fase (S8) | FLW-20 **Em validação (mockup)** |
| Agendar a partir da Conversa | AGD-12 (“agentes agendam pelas Conversas”) | `conv.view` + visibilidade de canal e fila (PRM-R1/R2) | Sem chave nova proposta (Q-05) | Não definido |

**Chaves reaproveitadas:** `contact.read`, `contact.write`, `conv.view`, `access.view` (somente para administração de perfis; o seletor de profissionais deve usar endpoint próprio, ver Q-18).

**Impacto em migrations e seeds (proposta, não executada):**
1. A CHECK de `access_profile_permissions.permission` foi redefinida por nome em `0005`, `0035` e `0042` (`0042`, linhas 8–10, preserva a lista de `0040` e acrescenta `dashboard.view`); chaves posteriores aparecem também em `0006`, `0036`, `0038` e `0040`. Conferir com `grep access_profile_permissions_permission_check` antes de escrever a migration. A migration nova deve reconstruir a lista completa a partir de `PERMISSIONS` em `backend/src/permissions.ts:7`, não a partir de uma migration antiga.
2. `0045` acrescenta as 16 chaves de S0 na CHECK e concede todas ao perfil Master de cada organização, no mesmo padrão de `0035`, sem conceder a outros perfis. A chave de S7 entra em migration posterior, quando S7 for aprovada.
3. `permissions.ts` recebe as chaves em `PERMISSIONS` e `PERMISSION_CATALOG` (linha 32), com rótulo que preserve ➕ quando aplicável.
4. `audit.ts:6` recebe somente chaves de contagem e identificador que o módulo usar.
5. Seeds: nenhum dado real. Fixtures usam nomes e telefones claramente fictícios.
6. Testes que consomem o catálogo (`backend/test/access-routes.test.ts`, `backend/test/security.test.ts`) devem ser revisados. Não foram executados.
7. Manifesto de migrations usado nas evidências de QA deve incluir `0045`.

---

## 6. Relatórios: o que é provável e o que não é

### 6.1 Definições locais propostas

| Indicador | Fonte (AGD) | Definição local proposta | Prova local? |
|---|---|---|---|
| Agendas ativas | AGD-02 | Agendas com `status='active'` na visão do usuário | Sim |
| Total ocupado | AGD-02 | Reservas com `kind='booking'` e estado ocupante, no período, na agenda | Sim |
| Livre | AGD-02 | Capacidade menos ocupado menos bloqueado. Capacidade = slots gerados pela grade vigente no período (Q-12) | Sim, com a regra de capacidade |
| Confirmados | AGD-02 | `confirmation_status IN ('confirmed_by_agent','confirmed_by_contact_simulated')` | Parcial: só confirmação manual do agente. Confirmação pelo contato **não existe** sem provedor; a simulação deve ser rotulada |
| Agendamentos do dia | AGD-02 | Reservas criadas no dia local da agenda (Q-09) | Sim, com a regra de fuso |
| Ocupação futura | AGD-02 | Ocupado ÷ capacidade no período escolhido (mockup usa 7, 30 e 90 dias) | Sim, com o período definido (Q-15) |
| Ocupação histórica 12 meses | AGD-02, AGD-11 | Requer grade por época; a grade atual não reconstrói o passado | **Não** sem versionamento de grade (Q-10) |
| Receita prevista | AGD-02, AGD-11 | Soma de `price_cents_snapshot` dos ocupados no período | Sim, como **estimativa**: não é receita realizada, não há cobrança |
| Relatório de ocupação | AGD-11 | Linha por horário com contato e relacionamento | Sim; dados pessoais exigem `contact.read` |
| Relatório de confirmações | AGD-11 | Estados da confirmação, com fonte e data do disparo | Só “aguardando disparo” e “não enviado”; “sem resposta”, “reagendou” e “cancelou” pelo contato **não podem ser provados** |

### 6.2 O que não se pode provar sem confirmação real, mensagens ou provedor

- Entrega de confirmação ou lembrete, leitura, resposta do contato.
- Confirmação ou recusa pelo contato. Só existe simulação rotulada.
- Aprovação de template e conformidade de envio.
- Notificação externa ao profissional.
- Comparecimento (“realizado”). A fonte não define; o mockup deriva “Realizado” da data (`SLST`, linha ≈3432). Não armazenar como fato sem regra (Q-21).
- Receita realizada, pagamento, cobrança.
- Efeito de feriados, calendário externo e sincronização.

**Regra de apresentação:** indicador sem fato persistido aparece como “Indisponível — módulo ou dado ainda não disponível”, com causa, nunca como zero (`DECISIONS…:153`, `:167`). Mensagens e lembretes não enviados aparecem explicitamente como “não enviado (simulação local)”. Simulação nunca conta como envio.

### 6.3 Divergências do mockup que o relatório não deve reproduzir

- Ocupação e status de confirmação são gerados por função hash (`agSlot`, linhas 3416–3420; `agCst`, linhas 4009–4013). Não são fatos.
- Histórico de ocupação é uma curva senoidal com ruído (`agRepHist`, linhas 4119–4127). Não é dado.
- Receita usa valores fixos do catálogo embutido (`BSV`, linha 3393). Não é `products`.
- Exportação só mostra mensagem (linha 4098).

---

## 7. Dependências bloqueadas e decisões locais separadas

| Tema | Estado na fonte | O que pode ser decidido localmente agora | O que permanece gate |
|---|---|---|---|
| **Saúde** (Agenda Saúde, modelo Health) | **A definir** (recursos §7.3; roadmap linha 37; `DECISIONS…:88`) | Tratar Business como o único modelo ativo; Saúde responde `404 agenda_module_unavailable` (mesmo critério de dashboards, `DECISIONS…:146`). Não criar catálogo de procedimentos. | Tabela TUSS oficial, cobertura por convênio, tabela particular, unidades de atendimento, regras clínicas. Decisão clínica e revisão de owner. |
| **Consentimento e canal** | Consentimento manual e histórico existem (CTT-14, `docs/contracts/MVP-LOCAL-HTTP.md:194`). Captura automática inexistente. Não há base de consentimento para lembretes na fonte. | Registrar o canal escolhido na configuração (sem envio). | Base legal e regra de consentimento para confirmação e lembrete; canal habilitado por provedor autorizado. |
| **Templates e mensagens** | Biblioteca de templates **Em construção** (`App.tsx:202`). Templates de WhatsApp exigem aprovação (PROP §5). AGD-08 exige template com botões Confirmar, Reagendar, Cancelar. | Guardar referência a template e tipo de botão como metadado, com status “não aprovado (simulação)”. | Aprovação de template no provedor; biblioteca de templates; texto de Telegram e e-mail. |
| **Calendário externo** | Fora de escopo (`DECISIONS…:85`: sem integração de calendário). | Campo textual de “ferramenta online” (AGD-07). Nenhuma conexão. | Qualquer integração. |
| **Feriados** | ➕ em PROP §2 e recursos §9 item 1; fora da fatia (`MVP-LOCAL-HTTP.md:360`). | Nada além do fuso da agenda. Sem exclusão automática de dias. | Fonte e escopo do calendário de feriados. |
| **Cobrança** | COB-01 é “não requisitada” (roadmap, linha 42). Financeiro/Cobrança é ➕. | Mostrar receita **estimada** e rotulada. | Qualquer cobrança, pagamento ou emissão. |
| **TUSS e cobertura** | Saúde (REC §7.3; `DECISIONS…:88`). | Nada. | Tudo; depende de fonte oficial e revisão clínica. |
| **Exportação** | AGD-11 pede planilha. Mockup mostra mensagem. Sem chave aprovada. | Chave `agenda.export` e formato de CSV sem dado pessoal, como proposta. | Formato final, conteúdo pessoal, base legal. |
| **Retenção** | Gate de produção (`DECISIONS…:65`; P-05). | Nada de expurgo automático. Histórico de reservas e eventos é mantido. | Política de retenção, anonimização e exclusão. |

---

## 8. Ordem de fatias e critérios testáveis

Dependências: S0 → S1 → S2 → S3 → (S4 ∥ S5) → S6 → S7. S8 e Saúde ficam fora.

### S0 · Decisões registradas, permissões e gating

- **Entrega:** adendo de decisões locais (ver §9, classe “decisão delegada local a registrar”); chaves novas em `permissions.ts`; migration `0045` com CHECK e concessão Master; `agenda_module_unavailable` para Saúde; item de menu ainda desabilitado.
- **Critérios:**
  - Sem a chave, cada rota de agenda responde `403`; com a chave, `200`.
  - Saúde responde `404` em todas as rotas.
  - Master recebe as 16 chaves de S0; outros perfis não recebem nenhuma.
  - Catálogo da API inclui as chaves com rótulo correto.
  - Migrations 0001–0045 aplicam-se em PostgreSQL 16 descartável (não executado).
  - Testes de permissões existentes continuam verdes (não executado).

### S1 · Configuração (AGD-07, AGD-13 vínculos, AGD-14 na configuração)

- **Entrega:** criar, editar e publicar agenda; vincular profissionais, gestores e serviços; grade, vigência e encaixe; conflito de configuração com lista.
- **Critérios:**
  - Faixas 12:00–14:00 e 14:00–18:00 não conflitam.
  - Faixas 09:00–12:00 e 11:00–14:00 conflitam; a resposta lista profissional, agenda, dias e faixa.
  - Vigências disjuntas não conflitam.
  - Agenda encerrada não entra na verificação; pausada entra.
  - Duas gravações concorrentes conflitantes: uma `200`, uma `409`.
  - Sem serviço, sem grade válida ou com fim antes do início: `400`.
  - Profissional sem vínculo ou de outra organização: `400` ou `404`.

### S2 · Integridade de ocupação (sem interface)

- **Entrega:** `agenda_reservations` e as duas restrições; lock e ordem da §3.5; mapeamento de erros de exclusão.
- **Critérios:**
  - Cem requisições simultâneas para o mesmo horário: exatamente um registro.
  - Mesmo profissional em duas agendas com horários sobrepostos: a segunda transação recebe `professional_conflict`.
  - Horários encostados são aceitos.
  - Cancelado libera o horário.
  - Horário de verão: slot inexistente não é gerado; ambíguo gera uma vez.
  - Organização B não lê nem escreve na agenda de A.
  - `btree_gist` disponível no PostgreSQL 16 do ambiente local (a verificar).

### S3 · Agendamento Business (AGD-06 “agendar”, AGD-13, AGD-10 in-app)

- **Entrega:** rota de §4, contato existente ou novo com as regras de §4.3, snapshot de preço, notificação in-app.
- **Critérios:**
  - Nome e telefone obrigatórios; e-mail opcional.
  - Telefone de 10 a 13 dígitos; outro formato retorna `400`.
  - Contato existente é reutilizado sem alterar campos.
  - Contato novo sem `contact.write`: `403`, nada gravado.
  - Campo de preço no corpo: `400`.
  - Preço da reserva igual ao do produto no momento da reserva.
  - Serviço inativo, de produto físico ou não vinculado: erro específico.
  - Profissional obrigatório quando a agenda tem profissionais.
  - Retry com mesmo `clientRequestId`: uma reserva.
  - Logs e auditoria sem nome, telefone, e-mail ou observação (teste de varredura de logs).
  - Resposta sem dado pessoal para quem não tem `contact.read`.
  - `confirmationRequested=true` não gera nenhuma chamada externa (teste com rede bloqueada).

### S4 · Visões e painel (AGD-01, AGD-02 sem confirmados por resposta, AGD-03, AGD-05)

- **Critérios:**
  - Dia, semana e mês reconciliam com a contagem direta da tabela em três fixtures.
  - Horários exibem o fuso da agenda.
  - Sem `agenda.view`, nenhuma agenda aparece.
  - Confirmados mostram “Indisponível” se a fonte não existe; nunca zero.
  - Botão Relatórios só aparece com `agenda.reports.view`.

### S5 · Ações (AGD-06 restantes)

- **Critérios:**
  - Cada ação exige sua chave; cada ação é auditada sem dado pessoal.
  - Cancelamento e reagendamento usam versão (`version_conflict`, como requisição em `MVP-LOCAL-HTTP.md:26`).
  - Reagendamento para outra agenda: uma transação, sem horário intermediário.
  - Cancelamento em lote: tudo ou nada; código de motivo de lista fechada.
  - Bloquear horário em slot ocupado: `409`.
  - Bloquear agenda com reservas no período: `409` com lista (Q-13).
  - Pausar: novos horários somem; reservas existentes permanecem.
  - Encerrar agenda com reservas futuras ocupantes: `409` até reagendar ou cancelar.

### S6 · Relatórios (AGD-11) e exportação

- **Critérios:**
  - Ocupação e livres reconciliam com S4.
  - Receita estimada = soma de snapshots de ocupados no período; zero explícito para serviço gratuito.
  - Histórico de 12 meses mostra “Indisponível” até decisão de versionamento (Q-10).
  - Confirmações só mostram estados com fato persistido.
  - Exportação, se aprovada, não contém telefone nem e-mail.

### S7 · Confirmações e lembretes simulados (AGD-08, AGD-09 bloqueada, AGD-10)

- **Critérios:**
  - Nenhum envio externo; teste com rede bloqueada prova zero chamadas.
  - Fila `requested_not_sent` e `simulated_not_sent` aparece como não enviada.
  - Resposta do contato só entra pela simulação de canal existente, rotulada como simulada.
  - Fila AGD-09 não é criada até decisão de Conversas (CONV-09/10).
  - Template sem aprovação não é apresentado como aprovado.

---

## 9. Dúvidas classificadas

Classes: **R** = resolvida por fonte; **D** = decisão delegada local (a registrar em adendo); **N** = regra não inferível (precisa decisão); **G** = gate externo.

| # | Dúvida | Classe | Evidência | Ação proposta |
|---|---|---|---|---|
| Q-01 | Módulo só para Business ou também para Saúde? | D | Dashboards já usam 404 para Saúde (`DECISIONS…:146`) | Aplicar o mesmo critério |
| Q-02 | Campos obrigatórios para agendar | D | `DECISIONS…:86` decide nome e telefone; e-mail opcional. D-08 ainda “Pendente para Configurações” (recursos:1634) | Registrar o mínimo fixo; configuração extra fica como N |
| Q-03 | Conflito de configuração entre agendas (AGD-14) | R | Recursos:1243–1249 | Implementar como descrito |
| Q-04 | Mesmo profissional em duas agendas no mesmo horário, no agendamento | D | AGD-13/14 cobrem configuração; a tarefa pede o caso de agendamento | Registrar extensão como decisão local |
| Q-05 | Agente agenda pela Conversa sem `agenda.book` | N | AGD-12: “agentes agendam pelas Conversas”; sem chave definida | Decidir se a Conversa reutiliza `agenda.book` ou se é outra chave |
| Q-06 | Publicar é ação de edição ou tem chave própria | N | Recursos:388 cita publicar; PROP não lista | Proposta: `agenda.edit` |
| Q-07 | Duração do serviço: vem do produto, da agenda ou da grade? | N | `products` não tem duração (`0032`); mockup usa `BSV.dur` (linha 3393) | Proposta: duração da grade; duração do serviço opcional na agenda |
| Q-08 | Horário ambíguo no fuso | D | Não está na fonte | Primeira ocorrência, com teste |
| Q-09 | Dia de “agendamentos do dia” | N | Recursos:1224 e mockup usam “formalizados hoje” | Dia local da agenda, a confirmar |
| Q-10 | Histórico de 12 meses com grade alterada | N | Não há versionamento de grade | Mostrar Indisponível até decisão |
| Q-11 | Criar contato ao agendar exige `contact.write` | D | Consistente com `POST /api/contacts` (`MVP-LOCAL-HTTP.md:187`) | Registrar |
| Q-12 | Capacidade para “livre” | N | AGD-13 fixa capacidade por agenda; PRD usa capacidade de serviço | Proposta: slots da grade; capacidade de produto não entra |
| Q-13 | Bloquear agenda ou horário com reservas | N | Mockup lista reservas para reagendar (linha 3555–3557); a restrição impede sobreposição | Proposta: `409` com lista |
| Q-14 | Pausar altera reservas existentes? | R (parcial) | Mockup diz que existentes são mantidas (linha 3553) | Confirmar |
| Q-15 | Período de “ocupação futura” | N | Recursos:1257 não define | Usar o período escolhido |
| Q-16 | Exportação e seus dados | G | AGD-11 pede planilha; sem chave e sem base legal | Gate |
| Q-17 | Profissional inativo com reservas futuras | N | PRM-R9 manda redistribuir itens abertos; agenda não tem fila | Decidir reatribuição |
| Q-18 | Seletor de profissionais sem `access.view` | D | `/api/access/users` exige `access.view` (`app.ts:2208`) | Endpoint próprio, só nome e id, com `agenda.edit` |
| Q-19 | Motivos de cancelamento | N | Mockup lista quatro motivos (linha 3532) e outros quatro no lote (3603) | Lista fechada, a validar |
| Q-20 | Observação livre na reserva | N | Mockup tem campo; é dado de contato sensível em potencial | Fora do primeiro corte |
| Q-21 | “Realizado” e comparecimento | N | Não está na fonte | Não armazenar |
| Q-22 | Semântica da prioridade de serviço por horário | N | Recursos:1257 e MK-62 descrevem a configuração, não a regra | Decidir |
| Q-23 | Períodos do encaixe (manhã, tarde, noite) | N | Recursos:1257 | Definir fronteiras |
| Q-24 | Lembrete e confirmação por Telegram e e-mail | G | C-03 e C-04 (Zernio) | Gate |
| Q-25 | Consentimento para lembretes | G | CTT-14 é manual e não cobre lembretes na fonte | Gate |
| Q-26 | Templates e aprovação | G | `App.tsx:202`; PROP §5 | Gate |
| Q-27 | Notificação ao profissional por canal externo | G | AGD-10 não fixa canal | In-app local; externo em gate |
| Q-28 | Feriados | G | PROP §2 ➕ | Gate |
| Q-29 | Antecedência mínima para agendar e prazo para cancelar sem penalidade | N | PROP §12 ➕, sem decisão | Sem default (`null` desativa), como CTT-16 |
| Q-30 | Reserva temporária “válida por 10 minutos” | N | Só no texto do mockup (Copilot, linha ≈2815 e ≈3179) | Não implementar sem decisão |
| Q-31 | Visão “Minhas/Todas” de agendas | N | PROP §3.2 não mapeia agendas | Decidir |
| Q-32 | Perfil “Profissional de agenda” | N | PROP §3.3 ➕; `0004` não o cria | Decidir |
| Q-33 | Saúde | G | REC §7.3 | Gate |

---

## 10. Divergências e inconsistências encontradas

Registradas para o coordenador. Nenhuma foi corrigida nas fontes.

| ID | Divergência | Evidência | Efeito no contrato |
|---|---|---|---|
| D-1 | Painel “IA de Agendamento” continua no mockup, embora AGD-04 esteja **Removido** | `docs/references/DoctorSale_v2.6.1.html:3490–3496`; recursos:385 e MK-65 (1427) | Não reproduzir o painel |
| D-2 | Acesso ao módulo fixo em `true` | Mockup:3999 e checagem 3438 | Permissão real em S0 |
| D-3 | Profissional é gravado depois do agendamento sem checar outras agendas | Mockup:4457–4460 | Checagem e restrição 2 |
| D-4 | Profissional de ocupação sintética é atribuído por hash | Mockup:4454–4456 | Não reproduzir |
| D-5 | Bloqueio sobrescreve slot sem checagem | Mockup:3541–3542 | Checagem e restrição 1 |
| D-6 | Textos “Confirmação enviada ao contato”, “foi notificado” e “Relatório exportado em planilha” sugerem envio ou exportação | Mockup:3528, 4457–4459, 4098 | Não é prova; interface deve dizer “não enviado” |
| D-7 | Preços e serviços em catálogo embutido | Mockup:3393 | `products` como fonte |
| D-8 | Duração de serviço existe no mockup e não no schema | Mockup:3393; `0032` | Q-07 |
| D-9 | D-08 “Pendente” em recursos §10, mas resolvido por delegação | Recursos:1634; `DECISIONS…:86` | Adendo deve referenciar as duas fontes |
| D-10 | D-08 sugere CPF no mockup e na proposta, mas a delegação exclui CPF | Recursos:1634; PROP:91; `DECISIONS…:86` | Não exigir CPF |
| D-11 | Status do menu diverge: “Em construção” e “Em validação · FLW-20” para o mesmo módulo | `frontend/src/App.tsx:214`; `frontend/src/shell.tsx:207`, `232`, `236` | Não alterar rótulos; registrar |
| D-12 | Relatórios de histórico e status de confirmação são gerados por função | Mockup:4009–4013, 4119–4127 | Não usar como fonte |
| D-13 | Nome “profissional” também é usado para `contact_professional` (profissional do contato) | `0021`, linha 43 | Usar `agenda_professionals` e nomes distintos |

---

## 11. Pendências do próprio relatório

- Nenhum teste, nenhum banco, nenhuma rede. As restrições em §3.3 são propostas de DDL, não migração, e não foram executadas.
- Disponibilidade de `btree_gist` no PostgreSQL 16 do ambiente e privilégio do papel migrador: não verificados.
- O mockup não foi renderizado. As conclusões sobre o mockup vêm do código-fonte embutido.
- As chaves `agenda.*`, os códigos de erro e o nome da rota são propostas. Dependem de aprovação do coordenador e de adendo em `DECISIONS…`.
- Este relatório não aprova Agenda Business, não declara prontidão e não substitui revisão do coordenador.
