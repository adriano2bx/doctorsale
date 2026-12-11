# Lista Priorizada de Tarefas Executáveis Localmente — DoctorSale 2026-12-09

**Fonte de Autoridade:** Auditoria de cobertura módulos aprovados (`approved-module-gap-audit.md`)  
**Requisitos Mapeados:** 224 requisitos em 13 módulos (67 implementados, 97 parciais, 60 não verificados)  
**Critério de Priorização:** Fluxo local principal > Funcionalidade fechada > UI navegador > Dependências externas  
**Autorização:** Executáveis sem decisão arquitetura; gates explícitos marcados

---

## P0 — Bloqueadores do Fluxo Local Principal (Heurístico: 1–2 semanas)

### 1. CTT-02 Drawer Fidelidade Visual (Estimativa: 2–3 dias)

**Descrição:** Fechar UI drawer de Contatos ao mockup v2.6.1, eliminando as 7 diferenças de fidelidade conhecidas (cabeçalho, seções, rolagem, rodapé).

**Requisitos Vinculados:**
- CTT-02: Visualizar em Lista/Cards ✅ (backend)
- CTT-08: Card completo — cabeçalho/ações ⚠️ (drawer parcial)
- CTT-24: Navegar contato→empresa→voltar ✅ (aninhamento backend)

**Arquivos Modificáveis:**
- `frontend/src/ContactDrawer.tsx` — estrutura, espaçamento, seções
- `frontend/src/styles/contact.css` — layout responsivo 1440/760/390

**Referência de Evidência:**
- Mockup: `docs/references/DoctorSale_v2.6.1.html` section CTT-08 (cabeçalho, Informações gerais, Qualificação, Saúde, Profissional, Redes, Flows, Conversas, Documentos)
- QA anterior: `artifacts/qa/2026-12-08-ctt02-contact-drawer-run-8c06d8510992/r3/` (51 checagens visuais, 37/37 E2E)
- Relatório de lacunas: `docs/qa/2026-12-08-contact-drawer-run-8c06d8510992/REPORT.md` §3.1–3.3 (ícones, fila em duas linhas)

**Aceitação:**
- [ ] 51 checagens visuais ✅ (1440×900, 760×390)
- [ ] E2E navegador 2/2 (navegação contato→empresa→voltar)
- [ ] Typecheck e build frontend passando
- [ ] Sem mudança no backend ou compose

**Ordem de Entrada (Referência Exata):**
```
Tarefa: CTT-02 Drawer Fidelidade — 51 checagens visuais
Objetivo: Drawer desktop/mobile alinhado ao mockup v2.6.1
Escopo: 8 seções; cabeçalho + rodapé; layouts responsivos
Prova: artifacts/qa/2026-12-08-ctt02-contact-drawer-run-8c06d8510992/r3/screenshots/
Aceitação: 51/51 visual + E2E 2/2 navegador
```

---

### 2. FLW-01/02 Kanban de Oportunidades (Estimativa: 4–5 dias)

**Descrição:** Implementar/completar QA navegador do Kanban do módulo Flows (código UI 1537L já existe em Flows.tsx, não testado em navegador).

**Requisitos Vinculados:**
- FLW-01: Tela Flows (abas Oportunidades/Processos/Minhas Tarefas) ✅ (backend + UI código)
- FLW-02: Kanban de oportunidades ⚠️ (UI código existe, QA navegador pendente)
- FLW-03: Card da oportunidade ⚠️ (UI código existe, QA navegador pendente)
- FLW-04: Mover oportunidade ⚠️ (UI código existe, implementação de drag/reorder pendente QA)
- FLW-23/27: Card com % evolução ✅ (backend), renderização não QA

**Arquivos Modificáveis:**
- `frontend/src/Flows.tsx` — componente já implementado (1537L), completar/revisar QA navegador
- Decisão arquitetura: arrastar requer libdrag (proposta: `@dnd-kit` ou solução sem dependência nova? — não aprovado)
- `frontend/src/styles/flows.css` — layout responsivo

**Referência de Evidência:**
- Mockup: `docs/references/DoctorSale_v2.6.1.html` FLW-01 (abas, kanban por funil, cards com evolução %)
- Backend: `backend/src/flows.ts` rotas GET `/api/flows` (filtros, busca, paginação)
- Teste: `tests/e2e/flows.test.ts` (14/14 E2E focais, sem UI)
- Contrato: `docs/contracts/LOCAL-FLOWS.md` (GET /flows, estrutura JSON)

**Aceitação:**
- [ ] E2E navegador 20+/20 (proxy + CSP)
- [ ] Kanban renderizado com 3+ funis, cards com % evolução
- [ ] Drag-and-drop PATCH funcional
- [ ] Responsivo 1440×900 / 760×390
- [ ] Typecheck e build frontend passando

**Ordem de Entrada (Referência Exata):**
```
Tarefa: FLW-01/02 Kanban Oportunidades — UI Renderização
Objetivo: Tela Flows com Kanban, busca, paginação, arrastar
Escopo: 3+ funis; card com título/valor/responsável/evolução%; drag-and-drop
Prova: backend/src/flows.ts GET /api/flows; tests/e2e/flows.test.ts 14/14
Aceitação: E2E navegador 20+/20 + visual 1440/760
Referência: docs/contracts/LOCAL-FLOWS.md, mockup FLW-01
```

---

## P1 — Fluxos Preparados, QA Navegador Pendente (Heurístico: 2–4 semanas)

### 3. DSP-01–12 Campanhas UI (Estimativa: 5–7 dias)

**Descrição:** Completar QA navegador da UI das 5 etapas de criação de campanhas DSP (código UI 1352L já existe em Dispatches.tsx, integrado, não testado em navegador).

**Requisitos Vinculados:**
- DSP-01–12 todas | ✅ backend 220/220 E2E; UI código integrado não QA navegador
- CPB-32 (Listas no Copilot) depende de QA navegador DSP UI

**Arquivos Modificáveis:**
- `frontend/src/Dispatches.tsx` — CentralDisparos componente (1352L compartilhado com LST), completar QA navegador
- Referência mockup para 5 passos: canal, público, mensagem, respostas, revisão
- `frontend/src/styles/` — validar layout responsivo

**Referência de Evidência:**
- Backend: `backend/src/dsp-lst.ts` rotas POST/PATCH /api/campaigns
- Teste: `artifacts/qa/dsp-lst-local-20261209/` (220/220 E2E focal)
- Mockup: `docs/references/DoctorSale_v2.6.1.html` DSP (painel, tabelas, detalhe)

**Aceitação:**
- [ ] E2E navegador 50+/50 (proxy)
- [ ] 5 passos criação funcional
- [ ] Dashboard com métricas (enviadas/entregues/lidas)
- [ ] Pausa/retomar/encerrar/duplicar
- [ ] Typecheck e build

**Ordem de Entrada:**
```
Tarefa: DSP-01–12 Campanhas UI — 5 Passos + Dashboard
Objetivo: Criar/listar/detalhar campanhas, disparar (simulado)
Escopo: Wizard 5 passos; tabelas ativas/encerradas; modal detalhe
Prova: artifacts/qa/dsp-lst-local-20261209/ 220/220 E2E focal
Aceitação: E2E navegador 50+/50
```

---

### 4. LST-01–15 Listas Inteligentes UI (Estimativa: 4–5 dias)

**Descrição:** Completar QA navegador da UI CRUD de Listas (código UI 1352L já existe em Dispatches.tsx, integrado, não testado em navegador); acoplamento ao botão **Lista Inteligente** em Copilot Business.

**Requisitos Vinculados:**
- LST-01–15 todas | ✅ backend 220/220 E2E; UI código integrado não QA navegador
- CPB-32 (botão no Copilot) envia listas marcadas — depende de QA navegador LST UI
- DSP-12 (campanhas de LST) depende de QA navegador

**Arquivos Modificáveis:**
- `frontend/src/Dispatches.tsx` — ListasInteligentes componente (1352L compartilhado com DSP), completar QA navegador
- `frontend/src/Copilot.tsx` — integração botão (proposta, não aprovado como requisito obrigatório)
- Referência mockup: wizard 4 passos (nome, público, itens, envio)

**Referência de Evidência:**
- Backend: `backend/src/dsp-lst.ts` rotas GET/POST /api/lists
- Teste: `artifacts/qa/dsp-lst-local-20261209/` (220/220 E2E)
- Mockup: `docs/references/DoctorSale_v2.6.1.html` LST (criação, público, envio)

**Aceitação:**
- [ ] E2E navegador 40+/40
- [ ] CRUD completo + envio (simulado)
- [ ] Botão em Copilot funcional
- [ ] Responsivo 1440/760
- [ ] Typecheck/build

**Ordem de Entrada:**
```
Tarefa: LST-01–15 Listas UI + Copilot
Objetivo: Criar listas, enviar link, marcar no Copilot
Escopo: Wizard 4 passos; tabelas; acoplamento CPB-32
Prova: 220/220 E2E focal
Aceitação: E2E navegador 40+/40 + botão Copilot
```

---

### 5. CPB-10 Requisição Business — PROPOSTA, NÃO APROVADA

**Status:** Proposta — sem autorização de implementação  
**Descrição:** CPB-10 aparece como proposta em `docs/product/proposta-configuracoes-e-permissoes.md`. Não foi convertida em requisito aprovado no mapeamento de 224 IDs. Não é tarefa executável até decisão explícita do coordenador.

**Proposição:**
- Nome: Requisição Business (paralelo a Requisição Saúde existente)
- Escopo proposto: Captura de requisições de produtos/negócio durante conversa
- Integração: Flows, Copilot Business

**Dependências de Decisão:**
- É Requisição Business um requisito aprovado ou permanece proposta?
- Se aprovado: qual a prioridade vs. LST/DSP/Agenda?
- Escopo: igual à Requisição Saúde (migration, rotas, UI, permissões) ou diferente?

**Referência para Decisão:**
- Proposta original: `docs/product/proposta-configuracoes-e-permissoes.md` (procurar rótulo CPB-27, CPB-10 ou similar)
- Requisição Saúde como precedente: `backend/migrations/0035_*.sql` (schema exemplo), `docs/qa/PRODUCTS-SERVICES-QA.md` (QA exemplo)
- Mockup: `docs/references/DoctorSale_v2.6.1.html` (procurar seção de Requisição Business, se existe)

**Próxima Ação:**
- [ ] Coordenador aprova Requisição Business como requisito? (SIM/NÃO)
  - SIM: → mover para P1 com estimativa, escopo claro e migration NN definida
  - NÃO: → manter como proposta aberta no catálogo; não iniciar implementação

**Nota de Controle:**
Propostas não podem ser promovidas em tarefas executáveis sem decisão explícita. Esta seção documenta a proposta para rastreabilidade; não é tarefa P0/P1 até autorização. Remover prazos arbitrários ou metas de teste sem aprovação de requisitos.

---

## P2 — Dependências Técnicas / Arquitetura (Futuro — Bloqueado por Decisão)

### 6. AGD Schema — Agenda de Serviços (Proposta: decisão + 10–15 dias estimado)

**Bloqueador:** Decisão de modelo (Business/Health separados? Profissional vs. Serviço?)  
**Referência:** Mockup AGD-01–14, mockup Copilot Business CPB-28/29

**Próximas Etapas Pós-Decisão:**
1. Desenhar schema (professionals, services, schedules, bookings)
2. Migrations (0043+ se CPB-10 for 0043, ajustar)
3. Rotas API (GET/POST bookings, confirmação, lembretes)
4. UI (visualização dia/semana/mês, agendar, confirmar)
5. Acoplamento Copilot Business CPB-28/29

---

### 7. Zernio — E-mail Real (Proposta: decisão + 5–7 dias estimado)

**Gate/Bloqueador:** Integração de provedor de e-mail não aprovada  
**Proposta:** Adapter para caixas de e-mail (Google Workspace/Microsoft 365/IMAP genérico — não decidido)

**Escopo proposto:**
- EML-11 Configurações canais (OAuth/credencial não aprovado como requisito)
- Webhook de recebimento → Fila "Meus E-mails" (fluxo proposto)
- Fluxo de resposta via adapter (não aprovado)

**Próxima ação:** Coordenador aprova integração de e-mail real como requisito? Qual provedor? Escopo permanece em proposta até decisão.

---

### 8. LLM Real — Copilot com IA (Proposta: decisão + API key)

**Gate/Bloqueador:** Integração LLM não aprovada (Claude/OpenAI/outra — não decidido)  
**Proposta:** Acoplamento IA às ações do Copilot

**Escopo proposto (não aprovado):**
- CPB-28–30: Acoplamento Claude/OpenAI às ações do Copilot
- CONV-28–30: Copilot Saúde
- FLW-09: Atividades automáticas

**Próxima ação:** Coordenador aprova LLM real como requisito? Qual modelo? Escopo permanece em proposta até decisão.

---

## Critérios de Aceitação Universais

**Para Toda Tarefa de UI:**
1. Typecheck `npm run type-check` ✅
2. Build `npm run build` ✅ (sem warnings)
3. E2E navegador com proxy + CSP ✅ (mínimo 50%)
4. Responsivo 1440×900 / 760×390 ✅ (sem overflow)
5. Mockup v2.6.1 alinhamento visual ✅
6. Sem mudança no backend / Compose principal ✅
7. Screenshot desktop/mobile em `artifacts/qa/[YYYYMMDD]/` ✅
8. Nenhum dado de paciente/cliente real ✅

**Para Toda Tarefa de Backend:**
1. Typecheck e build ✅
2. Unitários 38+/38 ✅
3. E2E focal XX/XX ✅
4. Migration 000N validada em PostgreSQL 16 tmpfs ✅
5. RLS por tenant ✅
6. Sem mudança no Compose principal ✅
7. Hash do mockup preservado ✅

---

## Referência de Entrada em Orca

```bash
orca orchestration worker-start \
  --from term_xxx \
  --spec "Tarefa: [CTT-02 | FLW-01 | DSP-01 | ...] — [nome]" \
  --worktree current \
  --agent claude \
  --json
```

**Exemplo Completo:**
```bash
orca orchestration worker-start \
  --from term_830692b2-fe67-4919-a0fe-5a1073442b40 \
  --spec "Tarefa: CTT-02 Drawer Fidelidade Visual — 51 checagens, mockup v2.6.1" \
  --worktree current \
  --agent claude \
  --json
```

---

## Resultado Esperado ao Encerrar P0 + P1 (Heurístico — Apenas Orientação)

**AVISO:** Percentuais e prazos nesta tabela são estimativas heurísticas para planejamento, não são metas de aceite ou promessas de prontidão. Sujeitos a ajuste conforme QA navegador revelar.

| Módulo | Backend | UI Código | UI QA Atual | Estado Pós-P0 | Estado Pós-P1 | Requisitos |
|--------|---------|---|---|---|---|-----------|
| CTT | 67% ✅ | 60% | 40% | UI drawer QA navegador | UI 100% navegador | 30 total |
| FLW | 19% ✅ | 40% (1537L) | 0% | Kanban QA navegador | Processos + tarefas QA | 27 total |
| DSP | 8% ✅ | 50% (1352L) | 0% | — | UI 5-passos QA navegador | 12 total |
| LST | 7% ✅ | 50% (1352L) | 0% | — | UI CRUD QA navegador | 15 total |
| CPB | 3% mock | 20% | 1% | — | Aguarda LLM real (proposta) | 33 total |
| **13 módulos** | **30% (67/224)** | **15%** | **8%** | **~50% backend QA** | **~60% UI QA navegador** | 224 total |

**Definições Heurísticas (Orientação de Planejamento):**
- Backend% = requisitos com schema/rotas validados em Postgres isolado (67 itens)
- UI Código% = arquivos React com implementação parcial (Flows, Dispatches, InternalChat não testados)
- UI QA% = requisitos testados em navegador com E2E aprovado
- Pós-P0/P1 = cobertura esperada após tarefas P0/P1 executadas
- **Não inclui** gates externos aprovados (PABX, Zernio, LLM, Agenda schema)
- Propostas e prazos arbitrários removidos ou marcados explicitamente
- CPB-10, Zernio, LLM Real, Agenda Schema: bloqueados, não são tarefas executáveis

---

**Fim da Priorização**  
Próxima ação: Autorização de P0 tarefas e alocação de worker  
Sem decisão de Agenda/Zernio/LLM: P2 permanece bloqueado  
Sem commit, push, deploy
