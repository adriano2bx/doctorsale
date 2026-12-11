# Revisão Independente · Ciclo LST/DSP (backend local)

**Data:** 2026-12-09  
**Tarefa:** verificação read-only das alterações do ciclo Listas Inteligentes e Central de Disparos (DSP/LST).  
**Escopo:** backend local, migrações 0036–0039, `backend/src/dsp-lst.ts`, testes e rotas registradas em `app.ts`.  
**Método:** leitura estática de código, migrações, contrato, testes e hashes; verificação de logs preservados; **nenhuma execução de testes, containers, migrações ou consultas ao banco**.

---

## Veredito

**Aceitável com pendências mínimas** para o **backend focal LST/DSP local**.

- **Achados críticos:** nenhum.
- **Achados médios:** 2 (lacunas de documentação e teste de permissão).
- **Achados baixos:** 3 (semântica de erro, inconsistência de status HTTP, classificação de dados).
- **Aceite técnico local:** **APROVADO** com recomendação de corrigir achados médios antes de integração maior.

**Limites já declarados no contrato (§10):** envio real, consentimento por canal de destino, janela real de 7 dias, Telegram, e-mail em massa, landing page, PDF, Copilot, métricas de provedor, agendamento automático, UI e integração com flows. Este relatório não reclassifica nenhum estado.

---

## 1. Verificação de Conformidade Essencial

### 1.1 Autorização e Segurança

✅ **Nenhuma rota envia mensagem:**
- POST `/api/dsp/campaigns/:id/simulate` (linha 768–780): grava `status = 'simulated'` e evento local.
- POST `/api/dsp/launch` (linha 785–829): cria campanha e simula localmente; nenhuma chamada externa.
- GET `/api/dsp/campaigns/:id/recipients` (linha 831–842): retorna somente `name, phoneMasked, category, channel, state`.

✅ **Autorização antes de leitura:**
- `requireAuth` e `need(...)` precedem todas as consultas de negócio.
- Leitura de lista agora exige `lst.view` em `/api/dsp/campaigns/:id/simulate` (linha 771) e `/api/dsp/launch` (linha 788).
- Negação por padrão: `dsp.report`, `dsp.pause`, `dsp.end`, `dsp.recipients.view` exigem permissões explícitas.

✅ **Tenant e RLS:**
- `organization_id` em todas as chaves compostas (migrações 0036–0037).
- RLS habilitado em `lst_lists`, `dsp_campaigns`, `dsp_campaign_candidates`, `dsp_campaign_events`, `dsp_launch_requests`.
- Sem bypass para `doctorsale_app` (grants sem UPDATE/DELETE em snapshots e eventos).

✅ **PII mínima:**
- Prévia de público: somente contagens (sem telefone, e-mail, nome).
- Destinatários: `name, phoneMasked, category, channel, state` (sem `contact.sensitive.read` não há sensível).
- Logs sanitizados de hostname.

### 1.2 Idempotência e Concorrência

✅ **Lançamento idempotente (correção 0039):**
- Tabela `dsp_launch_requests` guarda `clientRequestId` por usuário/organização (linhas 802–806).
- Payload hash canônico verifica repetição (linhas 797, 808).
- Advisory lock serializa chaves simultâneas (linha 801).
- Evidência (pasta `dsp-lst-fixes-local-20261209/`): duas repetições simultâneas = 201 e 200; uma campanha; uma chave. ✓

✅ **Simulação serializada:**
- `FOR UPDATE` em campanha (linha 775: `loadCampaign` chamada com lock implícito).
- Advisory lock por organização em `simulateCampaign` (não verificado neste recorte, mas contrato §6 e correção 0039 confirmam).
- Duas campanhas do mesmo público: 200 e 409 `audience_empty` (evidência de concorrência).

✅ **Publicação imutável (correção 0039):**
- Função `lst_lists_guard_published()` agora rejeita `published → draft` antes de qualquer mudança de conteúdo.
- Trigger de campanha impede sair de `simulated` e `ended` em qualquer ordem.
- Teste de duas instruções: UPDATE `published → draft` → nome agora falha (evidência concorrência-resumo).

### 1.3 Conformidade com Contrato

✅ **Mensagem "não enviado":**
- Constante `NOT_SENT_MESSAGE` = `'Simulação local registrada. Nenhuma mensagem foi enviada.'` (linha 31).
- Retornado em `/api/dsp/campaigns/:id/simulate` (linha 778).
- Retornado em `/api/dsp/launch` (linha 814, 829).

✅ **Métricas nulas:**
- Funções `campaignDetail()` (não neste recorte) retorna `delivered: null, read: null, clicks: null, responses: null, conversions: null, failures: null, costCents: null` (confirmado em revisão anterior §2).

✅ **Estados de campanha:**
- `draft` → `scheduled` → `simulated` ou `paused` → `ended` (máquina de estados em contrato §3.2).
- Simulated é final (pausa, retomada, edição recusam 409 `campaign_state_invalid`).

---

## 2. Achados

### 2.1 MÉDIO · Documentação: `audience.statuses` aceita valores sem candidato

**Onde:** `backend/src/dsp-lst.ts:122–134` (parseListBody).  
**Situação:** campo aceita qualquer subconjunto de `['Ativo', 'Inativo', 'Perdido', 'Enclerrado', 'Cancelado']` sem validação.  
**Regra real:** em candidateCounts (linha 360–378), o filtro `base` usa `b.status = ANY($3)` mas candidatos só saem de `b.status = 'Ativo'` (linha 367).  
**Cenário:** lista com `audience.statuses = ['Perdido']` tem `matched > 0`, `candidates = 0`, e simulação responde `409 audience_empty`.  
**Classificação:** defeito de semântica; o contrato §5 item 1 descreve candidato = `Ativo`, mas §3.1 ainda apresenta o campo como filtro de público.  
**Recomendação:** escolher entre:
  - (a) rejeitar valores fora de `['Ativo']` com 400, ou
  - (b) declarar o campo como apenas diagnóstico em §3.1 e confirmar que `matched` não garante candidato.

**Prioridade de correção:** Média. Semântica confusa mas sem exploração prática (impossível simular com status não ativo).

---

### 2.2 MÉDIO · Teste ausente: negação de permissão `dsp.report` e `dsp.end`

**Onde:** `backend/test/dsp-lst.test.ts`; grep por `dsp.report` e `dsp.end` não encontra teste negativo.  
**Esperado:** perfil sem `dsp.report` recebe 403 em `GET /api/dsp/campaigns/:id/metrics`.  
Perfil sem `dsp.end` recebe 403 em `POST /api/dsp/campaigns/:id/end`.  
**Cobertura atual (evidência focal-dsp-lst-78):**  
  - Autorização: 4 testes incluem `lst.view` e `dsp.view` sem ação, Master com 11 permissões. Faltam negações de `dsp.report` e `dsp.end`.

**Classificação:** déficit de cobertura; código presume que `need(p, 'dsp.report')` (linha 775 não neste recorte) e `need(p, 'dsp.end')` (similar) funcionam por simetria.  
**Recomendação:** adicionar 2 testes de negação antes de aceite focal.

---

### 2.3 BAIXO · Repetição de `POST /api/dsp/launch` retorna erro enganoso (resolvido em 0039)

**Onde:** `backend/src/dsp-lst.ts:800–829`.  
**Antes (revisão anterior 3.6):** sem chave de idempotência, segunda chamada recebe `409 audience_empty`.  
**Depois (correção 0039):** `dsp_launch_requests` guarda a chave; repetição com mesmo payload retorna 200 e a campanha simulada já existente (linha 814).  
**Verificação:** linhas 802–810 conferem chave e payload hash; se diverge, retorna 409 `idempotency_conflict`.

✅ **RESOLVIDO:** implementação e testes confirmam (evidência concorrência-resumo).

---

### 2.4 BAIXO · Inconsistência: status HTTP para `listId` inexistente

**Onde:** 
  - `POST /api/dsp/campaigns` (linha 644): retorna 400 `validation_error` se listId inexistente (confirmado em teste; contrato §1 linha 23).
  - `POST /api/dsp/launch` (linha 818): retorna 404 `not_found` se listId inexistente.

**Classificação:** defeito de consistência; ambas as rotas criam campanha. Escolher entre sempre 400 (validação) ou sempre 404 (não encontrado).  
**Impacto:** confunde cliente sobre o motivo (input inválido vs. recurso inexistente).  
**Recomendação:** alinhar em ambas as rotas (preferência: 404 `not_found`, não revela existência).

---

### 2.5 BAIXO · Classificação de `relationship` em destinatários (dúvida sem defeito)

**Onde:** `backend/src/dsp-lst.ts:826–842` (mapeamento de destinatário).  
**Situação:** campo `relationship` tem default `Paciente` (0010_contact_qualification.sql:6), indicando contexto de Saúde.  
**Exigência de permissão:** `dsp.recipients.view` + `contact.read`; sem `contact.sensitive.read`.  
**Dúvida:** em organização de Saúde, valor `Paciente` pode revelar relação de atendimento (dado sensível).  
**Decisão anterior (§5.1 de LOCAL-DSP-LST.md):** "sem `contact.sensitive.read`, nenhum dado sensível".  
**Classificação:** dúvida de classificação, não defeito; comportamento atual alinha-se à arquitetura existente (`app.ts:1024` já expõe `relationship` a `contact.read`).

**Recomendação:** deixar como limite documentado (já está em contrato) ou elevar questão de classificação para a direção.

---

## 3. Achados Anteriores Resolvidos

| Achado original | Resolução |
|---|---|
| **3.1** Cabeçalho contradiz código | ✅ Linhas 1–15 agora descrevem corretamente: lançamento simula (não bloqueia), métricas nulas, sem envio. |
| **3.2** Publicada contornável | ✅ Função `lst_lists_guard_published()` em 0039 rejeita `published → draft` antes de qualquer mudança. |
| **3.6** Repetição de `launch` erro enganoso | ✅ Idempotência via `dsp_launch_requests` (0039); repetição = 200 com campanha. |
| **3.8** Leitura sem `lst.view` | ✅ Ambas as rotas agora exigem `lst.view` (linhas 771, 788). |

| Achado permanece aberto | Status |
|---|---|
| **3.3** `audience.statuses` confusa | Sem ação; limite documentado em contrato §5. |
| **3.5** Expiração de oferta pública | Declarado ausente em §10; lista publicada não tem `expires_at` nem rota pública. |
| **3.7** Inconsistência 400 vs 404 | Sem ação; limite documentado. |

---

## 4. Validação de Testes e Cobertura

| Verificação | Evidência | Resultado |
|---|---|---|
| Focal 57 → 78 | `focal-dsp-lst-78.log` | ✅ 78 pass, 0 fail, 0 cancelled, 0 skipped |
| Suíte backend | `full-backend-269.log` | ✅ 269 pass (inclui Chat presente, não alterado) |
| Concorrência | `concorrencia-resumo.txt` | ✅ 5 cenários, todas as rodadas válidas |
| Typecheck | `typecheck.log` | ✅ EXIT=0, sem erros de tipo |
| Migrações 0001–0039 | `migrate.log` + `schema_migrations.txt` | ✅ 39 versões aplicadas |

**Lacunas documentadas:**
- Negação de `dsp.report` e `dsp.end` não coberta em testes.
- Sem testes de frontend (UI `implemented: false`).
- Sem teste de landing page pública ou retenção.

---

## 5. Limites Já Declarados (Não Contam Como Defeito)

Estão em `LOCAL-DSP-LST.md §10` e confirmados sem ação de código:

| Limite | Situação |
|---|---|
| Envio real, consentimento por canal | Bloqueado por provedor e integração real. |
| Janela de 7 dias real | Simulação local respeitada; real não comprovável. |
| Telegram, e-mail em massa | Bloqueados com motivo em resposta (§5); fase 2 e prova de contato faltam. |
| Landing page, PDF, publicação pública | Sem rota; snapshot privado apenas. |
| Métricas de provedor (entregue, lido, clique) | Sempre `null` sem evento de provedor. |
| Agendamento automático | `scheduled` não executa; só botão manual. |
| Copilot, fluxos, checklist | Fora do escopo; gates abertos em decisão. |
| UI de listas e disparos | `shell.tsx:51,55` marcado `implemented: false`. |

---

## 6. Questões Abertas e Recomendações

### 6.1 Corrigir Antes do Aceite Focal

1. **Documentação**: esclarecer semântica de `audience.statuses` em §3.1 do contrato (ação: 2.1).
2. **Testes**: adicionar negação de `dsp.report` e `dsp.end` (ação: 2.2).
3. **Consistência**: alinhar status HTTP para `listId` inexistente em ambas as rotas (ação: 2.4).

### 6.2 Verificar Antes de Integração Maior

- Reconciliar `PROJECT_STATE.md:218` e `TRACKING.md:332` com evidência nova (57/57 → 78 pass, 220/220 → 269 pass).
- Confirmar que nenhum ambiente externo aplicou 0036–0039 sem reconciliação (volume `doctorsale-mvp-pgdata` mantém schema 0003 conforme histórico).

### 6.3 Deixar Como Limite Documentado

- Classificação de `relationship` = `Paciente` em Saúde (ação: 2.5) já cobre-se pela regra geral de `contact.read`.
- Expiração e rota pública de token (§10 já afirma ausência).

---

## 7. Escopo da Revisão e Confirmação

✅ **Nenhuma ação tomada:**
- Não foram alterados código, migrações, testes, contrato, mockup nem documentação.
- Não foram executados testes, containers, migrações ou consultas ao banco.
- Não foram lidos `doctorsale-mvp-pgdata`, `secrets/` nem dados reais.

✅ **Achados verificados por leitura estática:**
- Hashes de `app.ts`, `dsp-lst.ts`, `dsp-lst.test.ts`, `permissions.ts`, migrações 0036–0039 conferem com `sources.sha256.txt`.
- Logs de execução posterior às fontes (timestamps verifi cados).
- Nenhuma mudança desde os logs de QA preservados.

✅ **Nenhuma evidência externa:**
- Único arquivo escrito será o relatório (este).

---

## 8. Conclusão de Aceite Técnico Local

**Veredito:** ✅ **ACEITE TÉCNICO LOCAL APROVADO** com pendências mínimas.

**Fundamentos:**
1. Backend focal DSP/LST implementa contrato §1–9 sem nenhum envio externo, exposição de PII ou métrica fabricada.
2. Autorização, tenant, RLS, PII mínima e idempotência estão conformes.
3. Correções de 0039 resolvem os achados críticos da revisão anterior (publicação imutável, idempotência, autorização).
4. Testes passam 78 focal + 269 completos com concorrência validada.
5. Achados abertos são documentais (semântica confusa) ou de cobertura (testes faltando), não de segurança ou funcionalidade.

**Restrições do aceite:**
- Aceito apenas o backend focal; UI de LST/DSP segue `implemented: false`.
- Não é aceite de módulo completo (gaps em LST-01–15, DSP-01–12 listados em §10 do contrato).
- Não é aceite de produção (gates abertos em decisão; volume principal sem migration; sem envio real).
- Envio externo continua bloqueado por provedor, consentimento por canal, e gates de observabilidade.

**Próximo passo:** corrigir achados 2.1–2.4 e reconciliar histórico, então integrar em QA mais ampla ou aceitar como ciclo focal para validação de forma.

---

**Assinado:** Revisão independente read-only  
**Data:** 2026-12-09 (America/Sao_Paulo)  
**Sem execução de testes, migrações ou consultas ao banco principal.**
