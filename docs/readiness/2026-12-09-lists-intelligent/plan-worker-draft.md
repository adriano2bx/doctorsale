# DoctorSale — Plano de Implementação Local das Listas Inteligentes (LST)

**Objetivo:** Decompor a implementação local das Listas Inteligentes em fatias verticais e contrato técnico verificável, usando REC LST-01–15 e decisões delegadas.

**Escopo:** Listas locais sem provedor externo, simulação clara, público com consentimento/exclusões/janela de 7 dias, vínculo a produtos/estoque, links públicos não enumeráveis com expiração, nenhum evento synthetic vira "enviado".

**Data do plano:** 2026-12-09  
**Baseado em:**
- `docs/product/recursos-e-configuracoes.md` § Listas Inteligentes (LST-01–15)
- `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` § Listas Inteligentes e Disparos (LST/DSP)
- `docs/architecture/PRODUCTION-READINESS-ROADMAP.md` fatia P7
- `docs/contracts/MVP-LOCAL-HTTP.md` (contrato local)
- `PROJECT_STATE.md` e `TRACKING.md` (histórico de implementação)

---

## 1. Visão Geral

### Conceito (REC § LST)
Listas Inteligentes são **landpages personalizadas** enviadas por link ou botão para apresentar **orçamentos e propostas** aos clientes com:
- Produtos/serviços com desconto condicional
- Preço total calculado
- Botão "Quero esta oferta" (pedido)
- PDF para download
- Chat direto com gerente ou fila
- Métricas (acessos, pedidos, rastreamento)

### Escopo Local (Decisões Delegadas 2026-12-08)

| Tema | Decisão | Implementação Local |
|---|---|---|
| **Permissões** | `lst.view`, `lst.manage`, `lst.publish` | Negar por padrão; Master tem controle total |
| **Estados** | `draft`, `scheduled`, `published`, `paused`, `ended`, `cancelled` | Transições auditadas; `published` = ofertas imutáveis |
| **Envio local** | Botão exibe "não enviado" e calcula simulação | Sem custo, webhooks, chamadas externas ou integração |
| **Público** | Consentimento obrigatório + 7 dias entre contatos/canal | Rasteável; exclusões automáticas |
| **Métricas** | Somente persistidos (simulação, abertura, clique, resposta) | Sem eventos de provedor; entregue/lido = zero/indisponível |
| **Links públicos** | Identificador aleatório não enumerável + expiração | Sem enumerar; apenas campos explicitamente públicos |
| **Sem catálogo** | Rascunho pode existir vazio; publicação exige itens | Produtos/Serviços devem estar aprovados e ativos |
| **Dependências** | "Quero esta oferta" → Flow (futuro), Copilot (futuro) | Indisponíveis até módulos existirem |

---

## 2. Requisitos REC LST-01–15 · Status Local

| REC | Recurso / processo | Status | Implementável | Dependência | Gate |
|-----|-------------------|--------|--------------|-------------|------|
| **LST-01** | Listar listas (status, canal, validade, itens, métricas, ações) | Validado | ✅ Sim | — | — |
| **LST-02** | Criar e editar lista: dados (nome interno, título, mensagem, validade) | Validado | ✅ Sim | Produtos/Serviços (PRD) | — |
| **LST-03** | Itens da oferta: produtos/serviços, % desconto, condição especial, preço | Validado | ✅ Sim | PRD-01–12 | — |
| **LST-04** | Cross-selling (manual e sugerido pelo catálogo) | Validado | ✅ Sim | PRD-06 (relações) | — |
| **LST-05** | Público: filtros contatos/empresas, contagem | Validado | ✅ Sim | CTT-01–07 (busca), consentimento CTT-14 | — |
| **LST-06** | Canal/envio: WhatsApp, Telegram, e-mail, prévia, link, agendamento | Validado | ⚠ Parcial | Sem provedores (local simulado) | Integração de provedor |
| **LST-07** | Salvar rascunho e disparar (registro em Central de Disparos) | Validado | ✅ Sim | DSP (integração interna) | — |
| **LST-08** | Lista enviada: duplicar em vez de editar | Validado | ✅ Sim | Estados (LST-01) | — |
| **LST-09** | Landpage do cliente (ofertas, quantidades, total, PDF) | Validado | ✅ Sim | Rendering público | — |
| **LST-10** | Chat da landpage (gerente ou fila) | Validado | ⚠ Parcial | Integração com CONV (futuro) | — |
| **LST-11** | Pedido "Quero esta oferta" | Validado | ⚠ Parcial | FLW (criação de card, futuro) | — |
| **LST-12** | Métricas (enviados, acessos, pedidos, ver disparo) | Validado | ✅ Sim | DSP (histórico) | — |
| **LST-13** | Listas no Copilot (CONV-28) | Validado | ⚠ Parcial | Copilot Business (CPB, futuro) | — |
| **LST-14** | Design em 4 blocos (Título, Produtos, Total+botão, Cross-selling) | Validado | ✅ Sim | Frontend (UI) | — |
| **LST-15** | Forma de pagamento na lista (abaixo do total) | Validado | ✅ Sim | PRD-09 (regras de pagamento) | — |

---

## 3. Entidades e Relações Mínimas

### 3.1 Entidade `intelligent_lists` (Principal)

```sql
-- Atributos mínimos (não SQL, apenas estrutura)
id: UUID (PK)
organization_id: UUID (FK → organizations, RLS)
created_by: UUID (FK → users, auditoria)
created_at: TIMESTAMPTZ
updated_at: TIMESTAMPTZ

-- Metadados
internal_name: TEXT (1-200 chars, índice, busca)
title: TEXT (1-200 chars, exibido na landpage)
message: TEXT (0-2000 chars, descrição na landpage)
validity_starts: DATE | NULL
validity_ends: DATE | NULL
status: ENUM (draft, scheduled, published, paused, ended, cancelled)
published_at: TIMESTAMPTZ | NULL

-- Configuração de envio local (simulado)
primary_channel: ENUM (whatsapp, telegram, email) -- local: sempre "simulated"
scheduled_send_at: TIMESTAMPTZ | NULL
is_simulated: BOOLEAN (true = modo local, link não é enviado de verdade)

-- Vínculo a Disparos
dispatch_id: UUID (FK → campaigns, referência cruzada, LST-07)

-- Auditoria
version: INT (otimista, PRM-R2)
```

**Restrições:**
- `internal_name` único por organização (índice UNIQUE)
- `validity_ends` ≥ `validity_starts` se ambos preenchidos
- `published` → imutável exceto status (LST-08: duplicar para editar)
- RLS: linha visível se `organization_id` = organização do principal
- Soft-delete via `status = ended` ou `cancelled`

---

### 3.2 Entidade `intelligent_list_items`

```sql
id: UUID (PK)
list_id: UUID (FK → intelligent_lists, cascade=false)
product_or_service_id: UUID (FK → products, não nulo)
organization_id: UUID (FK, herdada de list_id para RLS)

-- Quantidade e valores (centavos)
quantity: DECIMAL(12,2) (mínimo 0.01)
unit_price_cents: INT (preço padrão do item)
discount_percent: DECIMAL(5,2) (0-100; local: sem tiered por item)
discount_reason: TEXT (0-100 chars, ex: "Cliente especial", auditado)
special_condition: TEXT (0-200 chars, ex: "Vale em procedimentos eletivos")

-- Auditoria
created_at: TIMESTAMPTZ
updated_at: TIMESTAMPTZ
created_by: UUID (FK → users)

-- Ordem e visibilidade
position: INT (ordem na lista, ascendente)
is_active: BOOLEAN (item ativo na lista)
```

**Restrições:**
- `product_or_service_id` não pode ser deletado; apenas inativado em PRD
- `discount_percent` ≤ limite configurado em políticas (PRD-10)
- `quantity` persiste independente de estoque (PRD-07, local não deduz estoque)
- Índice composto: `(list_id, is_active, position)`

---

### 3.3 Entidade `intelligent_list_public_links`

```sql
id: UUID (PK, gerado como token aleatório não sequencial)
list_id: UUID (FK → intelligent_lists, cascade=true)
organization_id: UUID (RLS)

-- Identificador público (não enumerável)
token: VARCHAR(32) (aleatório Base62/Base36, único por org)
short_code: VARCHAR(16) | NULL (futuro: número curto, ex: DST-AAAA-XXXX)

-- Acesso e segurança
expires_at: TIMESTAMPTZ (padrão: 30 dias após publicação, configurável)
created_at: TIMESTAMPTZ
accessed_at: TIMESTAMPTZ | NULL (última visualização)
access_count: INT (visualizações)

-- Público elegível (snapshot no momento do envio)
target_audience_snapshot: JSONB (descrição dos filtros, não dados sensíveis)
```

**Restrições:**
- `token` único por organização (índice UNIQUE)
- `expires_at` ≥ `created_at` (expiração mínima 1 minuto, máxima 365 dias)
- Sem paginação ou lista pública de links (desconectado de diretório)
- RLS: acesso só à organização dona

---

### 3.4 Tabela de Rastreamento `intelligent_list_access_events`

```sql
id: UUID (PK)
link_id: UUID (FK → intelligent_list_public_links)
list_id: UUID (FK → intelligent_lists, desnormalizado para query rápida)
organization_id: UUID (RLS)

-- Evento
event_type: ENUM (viewed, item_clicked, offer_requested, pdf_downloaded)
occurred_at: TIMESTAMPTZ
visitor_session: UUID (anonimizado, não identifica contato até "Quero esta oferta")

-- Contato (preenchido só se "Quero esta oferta", senão NULL)
contact_id: UUID | NULL (FK → contacts, quando pedido é registrado)
```

**Restrições:**
- Append-only (inserção, sem UPDATE/DELETE)
- `occurred_at` ≤ `NOW()` (proteção contra data futura)
- Índice: `(list_id, occurred_at)`, `(link_id, event_type)`

---

### 3.5 Entidade `intelligent_list_orders` (Pedidos "Quero esta oferta")

```sql
id: UUID (PK)
list_id: UUID (FK → intelligent_lists)
organization_id: UUID (RLS)
contact_id: UUID (FK → contacts, associação ao primeiro acesso ou formulário)

-- Pedido
order_data: JSONB {
  total_cents: INT,
  items_snapshot: ARRAY (cópia dos itens na hora do pedido),
  chosen_payment_method: TEXT (ex: "pix", "boleto"),
  customer_message: TEXT (0-500 chars, mensagem do cliente)
}

-- Roteamento
route_to: ENUM (account_manager, queue_id)
queue_id: UUID | NULL (FK → queues, se route_to = queue_id)
assigned_to_user: UUID | NULL (FK → users, se route_to = account_manager)

-- Status
status: ENUM (received, converted_to_flow, failed)
created_at: TIMESTAMPTZ
converted_at: TIMESTAMPTZ | NULL

-- Auditoria
created_by_visitor_session: UUID (anonimizado)
```

**Restrições:**
- `contact_id` obrigatório (formulário de pedido requer identificação)
- `route_to` determina `queue_id` XOR `assigned_to_user`
- `converted_to_flow` só após FLW estar operacional (gate)

---

## 4. Contrato HTTP Local (Extensão do MVP-LOCAL-HTTP.md)

### 4.1 Listas Inteligentes · Gerenciamento

```
GET    /api/intelligent-lists
  Permissão: lst.view
  Query: ?view=draft|published|all, ?skip=0, ?limit=50
  Resposta: 200 {items: [{id, internal_name, title, status, channel, validity_ends, item_count, access_count, created_at, updated_at}]}
  
POST   /api/intelligent-lists
  Permissão: lst.manage
  Body: {internal_name, title, message, validity_starts?, validity_ends?, primary_channel}
  Resposta: 201 {id, internal_name, status:"draft", created_at, ...}
  Validação: internal_name único por org, 1–200 chars
  
GET    /api/intelligent-lists/:id
  Permissão: lst.view (visível) ou 404
  Resposta: 200 {id, internal_name, title, message, status, channel, items: [{id, product_id, quantity, discount_percent, ...}], validity_dates, public_links_count, ...}

PUT    /api/intelligent-lists/:id
  Permissão: lst.manage (visível)
  Body: {title, message, validity_starts?, validity_ends?, primary_channel}  (não permite alterar internal_name)
  Pré-condição: status ≠ published (se published, 409 "Lista já foi enviada; duplicar para editar")
  Resposta: 200 {id, ...}

DELETE /api/intelligent-lists/:id
  Permissão: lst.manage
  Pré-condição: status = draft (rascunhos só)
  Resposta: 204 (soft-delete: status = cancelled)
  
POST   /api/intelligent-lists/:id/duplicate
  Permissão: lst.manage (LST-08)
  Pré-condição: source.status = published
  Body: {new_internal_name, new_title}
  Resposta: 201 {nova lista com estado draft, copiar todos os itens}
```

### 4.2 Itens da Lista

```
POST   /api/intelligent-lists/:id/items
  Permissão: lst.manage (lista visível)
  Pré-condição: status ≠ published
  Body: {product_or_service_id, quantity, discount_percent?, discount_reason?, special_condition?, position?}
  Validação: 
    - product_or_service_id ativo (PRD-03/04)
    - quantity > 0, discount_percent ≤ política
    - position omitido = fim da lista
  Resposta: 201 {item}

PUT    /api/intelligent-lists/:id/items/:itemId
  Permissão: lst.manage
  Pré-condição: list.status ≠ published
  Body: {quantity, discount_percent, discount_reason, special_condition, position, is_active}
  Resposta: 200 {item}

DELETE /api/intelligent-lists/:id/items/:itemId
  Permissão: lst.manage
  Resposta: 204

GET    /api/intelligent-lists/:id/total
  Permissão: lst.view
  Resposta: 200 {total_cents, items_count, discount_applied_percent, payment_methods_available:[...]}
```

### 4.3 Público Elegível (LST-05)

```
POST   /api/intelligent-lists/:id/audience-filter
  Permissão: lst.manage
  Body: {
    contact_filters: {status?, origin?, relationship?, tags?, first_contact?, consent_marketing?},
    company_filters: {relationship?, status?, manager_id?},
    exclude_inactive: boolean,
    exclude_duplicates: boolean,
    min_days_since_contact: 7  -- janela de 7 dias
  }
  Resposta: 200 {matching_count, filtered_count, excluded_count, error_messages:[]}
  
GET    /api/intelligent-lists/:id/audience-preview
  Permissão: lst.view
  Resposta: 200 {sample_contacts: 5, sample_companies: 5, total_matching: N}
```

### 4.4 Publicação e Links Públicos (LST-06, LST-07)

```
POST   /api/intelligent-lists/:id/publish
  Permissão: lst.publish (ou lst.manage)
  Pré-condição: status = draft, ≥1 item ativo, público elegível > 0
  Body: {scheduled_send_at?: ISO8601 | null}
  Resposta: 201 {list, public_link: {token, url: "https://doctorsale.local/oferta/TOKEN", expires_at}}
  Pós-ação: 
    - criar entrada em intelligent_list_public_links
    - registrar em Central de Disparos (DSP) com estado simulated
    - inserir eventos de simulação ("não enviado", com contagem de público-alvo)

POST   /api/intelligent-lists/:id/pause
  Permissão: lst.publish
  Resposta: 200 {status: paused}

POST   /api/intelligent-lists/:id/resume
  Permissão: lst.publish
  Resposta: 200 {status: published}

POST   /api/intelligent-lists/:id/end
  Permissão: lst.publish
  Resposta: 200 {status: ended}
```

### 4.5 Métricas (LST-12)

```
GET    /api/intelligent-lists/:id/metrics
  Permissão: lst.view
  Resposta: 200 {
    state: "simulated",
    sent_count: 0 (local: sempre zero, "não enviado"),
    access_count: N,
    unique_visitors: N,
    items_clicked: N,
    offers_requested: N,
    offer_requests: [{contact_id, contact_name, created_at, payment_method, message}],
    links: [{token, expires_at, accessed_at, access_count}]
  }
```

### 4.6 Landpage Pública (LST-09, LST-10, LST-11)

```
GET    /oferta/:token
  Autenticação: Sem cookie necessário (público)
  Pré-condição: link.expires_at > NOW(), list.status = published
  Resposta: 200 HTML (landpage renderizada, sem dados sensíveis do contato)
  Conteúdo: título, mensagem, itens (nome, qtd, preço/desconto, total), PDF, chat, "Quero esta oferta"
  Rastreamento: visita registrada em access_events (viewed)

POST   /oferta/:token/item-clicked
  Body: {item_id, session_token}
  Resposta: 200 {event_id}  (registra clique)

POST   /oferta/:token/request-offer
  Body: {contact: {name, email, phone}, payment_method, message, session_token}
  Resposta: 201 {request_id, routed_to: "queue_name" | "manager_name"}
  Pós-ação:
    - criar intelligent_list_orders
    - registrar event (offer_requested)
    - enviar notificação interna à fila/gerente (simulada: mensagem de log)

GET    /oferta/:token/pdf
  Resposta: 200 application/pdf (gerado em tempo real, sem armazenamento)

GET    /oferta/:token/chat  (futuro, integração com CONV-10)
  Resposta: 404 ou websocket placeholder "em construção"
```

---

## 5. Estados e Transições

```
     ┌──────────┐
     │  draft   │
     └────┬─────┘
          │ publish
          ▼
     ┌──────────┐     pause     ┌────────────┐
     │published ├─────────────→ │   paused   │
     └────┬─────┘               └────┬───────┘
          │                          │ resume
          │ end                      ▼ (volta a published)
          │                     ┌──────────┐
          │               ┌────→│ paused   │
          ▼               │     └──────────┘
     ┌──────────┐         │
     │  ended   │◄────────┘
     └──────────┘
     
Cancelamento (apenas draft):
     draft → cancelled (DELETE ou BOT)
     
Transições permitidas:
- draft → published (pré: ≥1 item, público elegível > 0)
- published → paused (pausa envios futuros)
- paused → published (retoma)
- published/paused → ended (finaliza campanha)
- draft → cancelled (exclusão)

Regra: Uma lista publicada é **imutável** (LST-08). Para editar, duplicar.
```

---

## 6. Elegibilidade do Público

### 6.1 Critérios de Exclusão (PROP §2 item 13, decisão LST)

Ao publicar uma lista, aplicar **exclusões automáticas**:

1. **Sem consentimento de marketing:** CTT-14
   - Contato com `marketing_consent` = NULL ou revogado → excluído
   - Contagem de excluídos registrada

2. **Contato inativo:** CTT-16
   - Status = "Inativo", "Perdido" ou "Cancelado" → excluído

3. **Duplicatas:** CTT-06
   - Manter apenas um por telefone/CPF/e-mail individual → contagem de duplicatas

4. **Janela de 7 dias:** REC PROP §2.13
   - Intervalo mínimo entre envios para o **mesmo contato e canal**
   - Verificar última campanha (DSP) enviada há < 7 dias → excluir
   - Local: simular excluindo, registrar em relatório

5. **Sem dados de contato:**
   - Falta telefone ou e-mail para canal escolhido → excluído

### 6.2 Contagem e Relatório

```json
{
  "total_matching": 500,
  "excluded": {
    "no_consent": 45,
    "inactive": 12,
    "duplicates": 8,
    "within_7_days": 25,
    "missing_contact_info": 10
  },
  "eligible_count": 400,
  "eligible_percentage": 80
}
```

---

## 7. Vínculo a Produtos/Estoque e Dados Públicos

### 7.1 Integração com Produtos (PRD-01–12)

| Aspecto | Local | Gate |
|---------|-------|------|
| **Catálogo** | Usar `products` tabela existente; apenas itens **ativos** | Sem PRD, lista fica vazia |
| **Preço padrão** | Usar `default_price_cents` (PRD-03) | Obrigatório |
| **Estoque** | Consultar `stock` (PRD-07); **nunca deduzir** no modo simulado | Simulação não altera estoque |
| **Desconto** | Respeitar políticas (PRD-10, PRD-11) | Validar em tempo real |
| **Cross-sell** | Usar relações `product_cross_sells` se ativas (PRD-06) | Sugestão manual ou automática |
| **Categorias** | Filtrar por `products.category_id` em público | Usar para segmentação |

**Dados públicos mínimos** (sem expor preço de custo, margens, fornecedor):
- Nome do produto
- Descrição (até 200 chars)
- Foto (1 apenas, se existir)
- Preço exibido (calculado a partir de default + desconto)
- Quantidade
- Categoria (exibir para contexto)

**Dados NÃO públicos:**
- CPF, convênio, dados sensíveis
- Histórico de compras do contato
- Margens, custos
- Metadados de estoque (fornecedor, SKU interno)

---

## 8. Falhas, Concorrência e Resiliência

### 8.1 Concorrência

| Cenário | Mecanismo | Resultado |
|---------|-----------|-----------|
| Dois editores publicam lista concomitantemente | Version conflict (OCC, `version` INT) | Primeira: 200; segunda: 409 `version_conflict` |
| Publicar enquanto outro edita itens | Transação SERIALIZABLE no publication | Garantia: lista publicada tem snapshot consistente |
| Dois "Quero esta oferta" simultâneos | UNIQUE constraint em `intelligent_list_orders` OU idempotência no `order_id` | 201 / 409 duplicidade |
| Excluir item enquanto publica | Pré-condição: `list.status ≠ published` | 409 "Lista já publicada" |

### 8.2 Falhas Esperadas

| Falha | Código HTTP | Ação |
|-------|------------|------|
| Sem produtos ativos | 400 `validation_error` | Adicionar itens antes de publicar |
| Público elegível = 0 | 400 `validation_error` | Verificar consentimento/status |
| Link expirado | 404 (sem diferenciar existência) | Pedir nova campanha |
| Envio agendado no passado | 400 `validation_error` | Usar NOW() ou futuro |
| Desconto acima da política | 409 `business_rule_violation` | Ajustar ou solicitar exceção (PRD-10 gate) |

### 8.3 Auditoria e Rastreabilidade

Tabelas auditadas:
- `intelligent_lists`: criação, publicação, estado (via `created_by`, `updated_at`, status)
- `intelligent_list_items`: adição/edição/remoção (via `created_by`, `created_at`)
- `intelligent_list_access_events`: append-only (sem UPDATE/DELETE)
- `intelligent_list_orders`: pedidos com `created_by_visitor_session`, `created_at`

Logs estruturados:
```json
{
  "action": "list_published",
  "user_id": "...",
  "list_id": "...",
  "timestamp": "...",
  "audience_snapshot": {...},
  "simulated": true,
  "sent_count": 0
}
```

---

## 9. Telas e UI Necessárias

### 9.1 Tela Principal · Listas (LST-01)

**Localização:** Menu Disparos › Listas Inteligentes

**Componentes:**
- Botão **+ Nova lista**
- Abas: **Rascunhos**, **Enviadas**, **Paradas**, **Histórico**
- Tabela com colunas:
  - Nome interno, Status (badge), Canal, Validade, Itens (contagem), Acessos, Ações
  - Ações: **Editar** (draft), **Duplicar** (published), **Pausa/Retoma**, **Finalizar**, **Ver métricas**
- Paginação (50 por página)

---

### 9.2 Formulário de Criação/Edição (LST-02)

**Campos:**
1. **Dados básicos** (LST-02)
   - Nome interno (1–200, obrigatório, único por org)
   - Título (1–200, exibido na landpage)
   - Mensagem (0–2000, descrição)
   - Validade: `de/até` (datas, opcionais)

2. **Itens da oferta** (LST-03)
   - Tabela com colunas: Produto, Quantidade, Preço unit., Desconto %, Razão, Condição especial
   - Botão **+ Adicionar item**
   - Validação de desconto contra políticas

3. **Cross-selling** (LST-04)
   - Sugestões automáticas do catálogo (opcional)
   - Campos manuais para vincular itens sugeridos

4. **Público** (LST-05)
   - Filtros: Status, Origem, Relacionamento, Tags, Consentimento, Data primeiro contato, Empresas
   - Pré-visualização: "X contatos elegíveis após exclusões"

5. **Canal e envio** (LST-06, LST-07)
   - Radio: **WhatsApp**, **Telegram**, **E-mail** (local: sempre "simulated")
   - **Prévia**: botão para ver landpage mock
   - **Agendamento**: data/hora opcional (ou imediato)
   - **Botão Publicar** (pré: ≥1 item, público > 0)
   - Resposta: link público com data de expiração

6. **Rodapé**
   - Botões: **Salvar como rascunho**, **Publicar**, **Cancelar**

---

### 9.3 Landpage Pública (LST-09, LST-10, LST-11)

**URL:** `/oferta/:token` (público, sem autenticação)

**Seções:**
1. **Cabeçalho** (branding da empresa)
   - Logo (configurável em Configurações › Branding)
   - Título da lista
   - Mensagem de apresentação
   - Countdown de expiração (opcional)

2. **Bloco de itens** (LST-14)
   - Card por item: foto, nome, descrição, qty, preço unit., desconto, subtotal
   - Atualização em tempo real de quantidade (input + e -)

3. **Total e ações** (LST-14, LST-15)
   - Total acumulado (atualiza ao mudar qtd)
   - Formas de pagamento disponíveis (PRD-09, PRD-15)
   - Botão **PDF** (download, LST-09)
   - Botão **Quero esta oferta** (abre formulário, LST-11)

4. **Cross-selling** (LST-04, LST-14)
   - Sugestões em carousel ou grid abaixo dos itens
   - "Itens sugeridos que podem interessar"

5. **Chat/atendimento** (LST-10, futuro)
   - Placeholder: "Em construção" (Copilot Business, CPB-32)

**Rastreamento:**
- Registrar visualização (access_events: viewed)
- Registrar clique em item
- Registrar clique em PDF
- Registrar preenchimento do "Quero esta oferta"

---

### 9.4 Formulário de Pedido (LST-11)

**Dados coletados:**
- Nome (obrigatório, do contato ou novo)
- E-mail (obrigatório)
- Telefone (obrigatório)
- Forma de pagamento (seletor, PRD-09)
- Mensagem (opcional, até 500 chars)

**Pós-envio:**
- Mensagem: "Obrigado! Sua solicitação foi registrada. Entraremos em contato em breve."
- Redirecionamento ou fechamento do modal após 3s

---

### 9.5 Painel de Métricas (LST-12)

**Localização:** Listas › Clique em lista › Aba **Métricas**

**Indicadores:**
- **Disparos:** 0 (local: "não enviado")
- **Acessos:** N (visualizações de landpage)
- **Visitantes únicos:** N
- **Cliques em itens:** N
- **Pedidos:** N

**Tabelas:**
1. **Pedidos recebidos**
   - Contato, Data, Forma de pagamento, Roteado para (fila/gerente), Status

2. **Histórico de acesso**
   - Data, Visitante (anonimizado), Evento (visualizou/clicou/pediu), Item (se aplicável)

---

## 10. Testes Necessários

### 10.1 E2E (Cypress/Playwright)

**Fluxo principal:**
1. ✅ Criar lista com ≥1 item
2. ✅ Validar audience preview
3. ✅ Publicar lista → gerar link público
4. ✅ Acessar landpage com token
5. ✅ Preencher "Quero esta oferta"
6. ✅ Receber notificação interna
7. ✅ Verificar métricas atualizadas

**Casos de erro:**
- ❌ Publicar lista vazia → `400 validation_error`
- ❌ Publicar com público = 0 → `400 validation_error`
- ❌ Link expirado → `404`
- ❌ Editar lista publicada → `409` (oferecer duplicar)
- ❌ Concorrência: dois publicar ao mesmo tempo → versão vence

**Privacidade:**
- ❌ Contato sem consentimento não entra no público
- ❌ Contato inativo não entra
- ❌ Duplicatas removidas (manter 1)
- ❌ Janela de 7 dias respeitada

---

### 10.2 API (Jest/Supertest)

**Autenticação e permissões:**
- ✅ POST /api/intelligent-lists com `lst.manage` → 201
- ✅ POST /api/intelligent-lists sem `lst.manage` → 403 `forbidden`
- ✅ GET /api/intelligent-lists com `lst.view` → 200 (apenas própria org)
- ✅ Escopo de filas/canais do usuário aplicado

**Validação:**
- ✅ internal_name único por org
- ✅ discount_percent ≤ política
- ✅ validity_ends ≥ validity_starts
- ✅ quantity > 0

**Estados e transições:**
- ✅ draft → published (pré-condições validadas)
- ✅ published → paused
- ✅ paused → published
- ✅ published → ended
- ✅ draft → cancelled
- ✅ Invalidar transições (ex: ended → anything)

**Concorrência:**
- ✅ Version conflict em PUT simultâneo
- ✅ Serializable em publish (snapshot consistente)

**Público elegível:**
- ✅ Excluir sem consentimento (CTT-14)
- ✅ Excluir inativo (CTT-16 status)
- ✅ Remover duplicatas
- ✅ Aplicar janela de 7 dias
- ✅ Contagem correta

**Landpage:**
- ✅ GET /oferta/:token (público, sem autenticação)
- ✅ Expiração respeitada
- ✅ Sem dados sensíveis expostos

**Rastreamento:**
- ✅ POST /oferta/:token/item-clicked registra evento
- ✅ POST /oferta/:token/request-offer cria order
- ✅ Access_events append-only

---

### 10.3 Integração com Produtos/Disparos

- ✅ PRD: validar item ativo antes de adicionar
- ✅ PRD: usar `default_price_cents` corretamente
- ✅ PRD-10: respeitar políticas de desconto
- ✅ DSP: registrar campanha como `simulated` ao publicar
- ✅ DSP: métricas sincronizadas entre LST e DSP

---

## 11. Ordem de Implementação e Dependências

### 11.1 Pré-requisitos (Já implementados)

- ✅ Produtos/Serviços (PRD): `backend/migrations/0035_products.sql`
- ✅ Contatos com consentimento (CTT-14): `0020_contact_marketing_consent.sql`
- ✅ Contatos com status automático (CTT-16): `0015_contact_status_automation.sql`
- ✅ Permissões base (PRM): `0004_usuarios_acesso.sql`
- ✅ Disparos (DSP): estrutura base em PRD

### 11.2 Fase 1: Modelo de Dados e API (P7)

**Migration:**
1. `0036_intelligent_lists.sql` — criação das tabelas LST
   - `intelligent_lists`
   - `intelligent_list_items`
   - `intelligent_list_public_links`
   - `intelligent_list_access_events`
   - `intelligent_list_orders`
   - Índices, RLS, constraints

2. Permissões:
   - `lst.view`, `lst.manage`, `lst.publish` (master: todas, agente: view+manage, default deny)
   - Integrar em matriz de permissões atual

**Backend:**
- `backend/src/intelligent-lists.ts` (CRUD, transições, validações)
- `backend/src/intelligent-lists-audience.ts` (filtros, exclusões, contagem)
- `backend/src/intelligent-lists-public.ts` (link público, rastreamento)
- Rotas REST conforme seção 4

**Sem alteração:**
- Produtos (PRD)
- Disparos (DSP) — apenas integração leve (estado `simulated`, registrar campanha)

---

### 11.3 Fase 2: Frontend e Landpage (P7)

**Frontend (React/Vite):**
- `frontend/src/IntelligentLists.tsx` (tela principal, LST-01)
- `frontend/src/IntelligentListForm.tsx` (formulário, LST-02 a LST-07)
- `frontend/src/IntelligentListMetrics.tsx` (painel, LST-12)
- Componentes reutilizáveis (filtros, tabelas)

**Landpage pública:**
- `frontend/src/pages/PublicOffer.tsx` (renderização em /oferta/:token)
  - Sem autenticação, sem cookies necessários
  - Rastreamento anônimo (session token local)
  - Renderização do total, itens, formas de pagamento (integração PRD-09/15)

---

### 11.4 Fase 3: Integração Cruzada e QA (P7)

**Testes E2E (Cypress):**
- Fluxo completo: criar → publicar → acessar → pedir
- Privacidade: consentimento, inatividade, duplicatas
- Concorrência: publish simultâneo, versão conflict

**Testes API (Jest):**
- Autenticação e permissões
- Validações de negócio
- Transitions (estados)
- Rastreamento

**QA funcional (manual):**
- Responsividade (mobile, desktop)
- Acessibilidade (WCAG 2.1 AA)
- Linkagem com Disparos (DSP) em modo simulado
- Alinhamento visual ao mockup (LST-14)

---

### 11.5 Fase 4: Gates e Futuro

**Desbloqueado por decisões externas:**
- **Copilot Business (CPB-32):** LST-13, envio de listas pelo Copilot
- **Flows (FLW):** LST-11, "Quero esta oferta" gera card no funil
- **Central de Cobranças:** integração de pedidos com cobranças
- **E-mail em massa (Fase 2):** LST-06, envio real via Zernio
- **Calendário:** agendamento direto da landpage (futuro)

---

## 12. Checklist de Aceite Local

### Critérios de Aceitação

- [ ] **Execução local simulada**
  - Publicação registra "não enviado" (0 enviados)
  - Link público acessível
  - Nenhum evento synthetic vira "enviado/entregue/aberto" na métrica

- [ ] **Privacidade e segurança**
  - Links com token não enumerável (Base62/36, 32 bytes aleatórios)
  - Expiração respeitada (padrão 30 dias, configurável)
  - Sem dados sensíveis (CPF, convênio, dados de saúde) na landpage pública
  - Consentimento marketing obrigatório (CTT-14)
  - Sem contatos inativos (CTT-16)
  - Janela de 7 dias aplicada
  - RLS em todas as queries

- [ ] **Produtos e estoque**
  - Sem PRD: lista vazia
  - Com PRD: usar preço padrão e políticas de desconto (PRD-10)
  - Cross-sell opcional (PRD-06)
  - Estoque consultado; nunca deduzido em simulação

- [ ] **Falhas e concorrência**
  - Version conflict detectado (OCC)
  - Publicar sem itens: `400`
  - Público = 0: `400`
  - Link expirado: `404`
  - Editar publicada: `409` (oferecer duplicar)

- [ ] **Integração com módulos existentes**
  - Contatos (CTT): busca, consentimento, status (sem alteração)
  - Produtos (PRD): preços, descontos, categorias, estoque (sem alteração)
  - Disparos (DSP): registrar campanha como `simulated`, sem deduplicação de estoque

- [ ] **Telas e UX**
  - Formulário completo conforme LST-02 a LST-07
  - Landpage responsiva (desktop, tablet, mobile)
  - Métricas visíveis (acessos, pedidos)
  - Sem placeholders enganosos

- [ ] **Testes**
  - E2E: fluxo principal 1/1
  - API: permissões, validações, transições, concorrência
  - Privacidade: consentimento, inatividade, duplicatas, 7 dias
  - Sem skip; relatório em `docs/qa/INTELLIGENT-LISTS-QA.md`

---

## 13. Conflitos com Tabelas/API Atuais

### 13.1 Sem conflitos identificados

| Aspecto | Existente | Nova | Impacto |
|---------|-----------|------|--------|
| **Tabelas** | contacts, products, queues, users, organizations | intelligent_lists, _items, _public_links, _access_events, _orders | Separadas; sem overlap |
| **Permissões** | conv, contact, requisition, queues, access | lst (view/manage/publish) | Novo escopo; sem collision |
| **Migrations** | Até 0035 (products) | 0036 (LST) | Sequencial; sem conflito |
| **API** | /api/conversations, /api/contacts, /api/products | /api/intelligent-lists, /oferta/:token | Separadas |
| **UI** | Conversas, Contatos, Produtos, Configurações | Disparos › Listas Inteligentes | Nova seção; sem alteração |

---

## 14. Arquivos Afetados (Localização de Implementação)

### Backend

```
backend/
├── migrations/
│   └── 0036_intelligent_lists.sql          [CRIAR]
├── src/
│   ├── intelligent-lists.ts                [CRIAR]
│   ├── intelligent-lists-audience.ts       [CRIAR]
│   ├── intelligent-lists-public.ts         [CRIAR]
│   └── app.ts                              [EDITAR: rotas /api/intelligent-lists, /oferta/:token]
└── test/
    └── intelligent-lists*.test.ts          [CRIAR: E2E, API, integração]
```

### Frontend

```
frontend/
├── src/
│   ├── IntelligentLists.tsx                [CRIAR]
│   ├── IntelligentListForm.tsx             [CRIAR]
│   ├── IntelligentListMetrics.tsx          [CRIAR]
│   ├── pages/
│   │   └── PublicOffer.tsx                 [CRIAR]
│   ├── App.tsx                             [EDITAR: adicionar rota /oferta/:token]
│   └── shell.tsx                           [EDITAR: menu Disparos › Listas]
└── tests/
    └── intelligent-lists*.test.ts          [CRIAR]
```

### Documentação

```
docs/
├── contracts/
│   └── MVP-LOCAL-HTTP.md                   [EDITAR: adicionar seções 4.1–4.6]
├── qa/
│   └── INTELLIGENT-LISTS-QA.md             [CRIAR: testes, evidências]
└── architecture/
    └── DECISIONS-DELEGATED-2026-12-08.md   [REFERÊNCIA: já inclui LST/DSP decisões]
```

---

## 15. Próximas Etapas

1. **Validação de plano:** Coordenador revisa; ajusta se necessário
2. **Autorização de execução:** Direção aprova inclusão no escopo de implementação
3. **Migration 0036:** Criar schema e validar RLS/permissões
4. **API Backend:** Implementar CRUD, validações, rastreamento
5. **Frontend e Landpage:** Renderização, formulários, rastreamento anônimo
6. **Testes e QA:** E2E, API, privacidade, concorrência (stack isolado)
7. **Aceite:** Validação contra checklist; marcar LST-01–15 como "implementável local"

---

## Referências

- **REC:** `docs/product/recursos-e-configuracoes.md` § Listas Inteligentes (LST-01–15)
- **Decisões:** `docs/architecture/DECISIONS-DELEGATED-2026-12-08.md` § Listas Inteligentes e Disparos
- **Roadmap:** `docs/architecture/PRODUCTION-READINESS-ROADMAP.md` fatia P7 (Disparos e Listas)
- **Contrato:** `docs/contracts/MVP-LOCAL-HTTP.md`
- **Estado:** `PROJECT_STATE.md`, `TRACKING.md`
- **Produtos (PRD):** `docs/product/recursos-e-configuracoes.md` § PRD-01–12
- **Contatos (CTT):** `docs/product/recursos-e-configuracoes.md` § CTT-01–30, especialmente CTT-14, CTT-16
- **Disparos (DSP):** `docs/product/recursos-e-configuracoes.md` § DSP-01–12

---

**Fim do plano**
