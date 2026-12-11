# Revisão independente final · CONV-12 (Enviar conversa para pendentes)

- Data: 2026-12-10 (revisão read-only).
- Revisor: worker `task_1e5400d8a214` (Orca), dispatch `ctx_1d6b22f15312`.
- Revisão anterior (rejeitada): `task_d578d98ec746` / `ctx_4f891cc333a7`.
- Implementação revisada: `task_b02a27187f4f` / `ctx_???` (correções dos BLOCKERs).
- Escopo: somente leitura. Nenhum código, teste, produto, QA, `PROJECT_STATE.md`, `TRACKING.md` ou catálogo foi alterado. Não houve execução de testes, banco, serviços, browser, instalação, deploy, commit ou push.
- Ferramentas usadas: leitura de arquivos, `grep`, `stat`, e `sha256sum` (somente cálculo de hash e conferência de manifesto).
- Referências lidas: `LOCAL-CONV-PENDING.md` (contrato §1-§7); `recursos-e-configuracoes.md` (REC §1 CONV-12); relatório anterior (`conv12-independent-review-20261210.md`); arquivo de correções (`CORRECTIONS-BLOCKERS-B1-B3.md`); código-fonte (conv-pending.ts, app.ts, test); evidência de QA (logs, manifesto).

## 1. Veredito

**ACCEPT WITH GAPS** para a fatia CONV-12 no escopo focal local.

Justificativa: Os três BLOCKERs (B1, B2, B3) foram tratados no código. O código apresenta as correções esperadas. No entanto, a **evidência de reexecução com testes novos está ausente**, impossibilitando confirmar que os 14 testes (11 originais + 3 novos) passam com o código corrigido. Os achados A1-A9 permanecem como limitações documentadas do escopo local.

---

## 2. Análise das correções

### 2.1 B1 · Snapshot de teste divergente

**Status anterior**: BLOQUEANTE · arquivo `conv12-pending.test.ts` alterado após execução de evidência.

**Verificação desta revisão**:
- Hash atual do arquivo: `d136745233e598a9cce5608f4ab6fdc0160c0d9c67e4200db03f1255f9c46016`
- Hash registrado em CORRECTIONS: `d136745233e598a9cce5608f4ab6fdc0160c0d9c67e4200db03f1255f9c46016` ✓
- Contagem de testes no código: **14** (confirmado por `grep -c "it("` = 14)
  - 11 testes originais
  - 3 novos: B2, B3, A1
- Log de execução focal: **11 testes** (TAP: `# tests 11`, `1..11`)
- Mtime do arquivo: 2026-12-10 13:47:18 (após logs de execução em 13:37-13:38)

**Achado**: O código foi corrigido e tem 14 testes, mas os logs ainda mostram 11 testes de uma execução anterior. **Os testes novos não foram reexecutados com o código atualizado.**

**Classificação**: GAP na evidência (não bloqueante para lógica, mas bloqueia aceite completo até reexecução).

### 2.2 B2 · Concorrência com visões non-all retorna 404 em vez de 409

**Status anterior**: BLOQUEANTE · perdedor com visão `scope` ou `group` recebia 404, contrariando contrato §3 e §5 (deve ser 409).

**Leitura do código** (`backend/src/conv-pending.ts`, linhas 180-210):
```
1. Verifica existência e autorização ANTES do bloqueio (linhas 185-192)
   - Autorização de "Do agente" é conferida apenas se for de outro agente (404 nesse caso)
2. Bloqueia com FOR UPDATE (linhas 194-195)
3. Verifica se status ainda é 'pendente' (linhas 196-199)
   - Se não for, retorna 409 conversation_not_available
```

**Lógica verificada**:
- Perdedor com visão `scope` que vê a conversa pendente em authCheck (linha 188) está autorizado
- Após o vencedor fazer UPDATE (status muda para 'em_atendimento'), o perdedor verifica novamente (linha 196)
- O status mudou, não é mais 'pendente' → erro 409 ✓

**Novo teste** (B2, `conv12-pending.test.ts`):
- Duas retomadas concorrentes (visão `all` vencedor, visão `scope` perdedor)
- Verifica que perdedor recebe 409, não 404

**Classificação**: OK no código. Teste adicionado mas **não reexecutado** (só 11 testes no log).

### 2.3 B3 · Entrada em pendente é recusada (simulated-reply)

**Status anterior**: BLOQUEANTE · rota `simulated-reply` em pendente retornava 409, mas contrato §7 diz "entrada é anexada sem mudar estado".

**Leitura do código** (`backend/src/app.ts`, linhas 758-776):
```
Função appendMessage() agora diferencia entrada vs. saída:
- Entrada (direction='entrada'): permite em qualquer estado [fila, em_atendimento, pendente]
- Saída (direction='saida'): exige estado em_atendimento
```

**Verificação contratual**:
- Contrato §7: "Mensagem de entrada que chega a uma conversa pendente é anexada à mesma conversa e não altera o estado."
- Implementação: entrada em pendente é anexada, estado permanece 'pendente' ✓
- Saída continua exigindo em_atendimento (esperado)

**Novo teste** (B3, `conv12-pending.test.ts`):
- Simulated reply em pendente deve anexar mensagem (201)
- Status permanece 'pendente'
- Requer `cfg.simulatedChannel = true` (anota skip se false)

**Classificação**: OK no código. Teste adicionado mas **não reexecutado**.

---

## 3. Verificação de hashes (snapshot)

| Arquivo | Hash esperado (CORRECTIONS) | Hash atual | Status |
|---------|---------------------------|-----------|--------|
| backend/src/conv-pending.ts | 22dafa28dd14abe09fa7b397b6eda31f2d002f133a3deeaaaaca4c2d0eb5037a | 22dafa28dd14abe09fa7b397b6eda31f2d002f133a3deeaaaaca4c2d0eb5037a | ✓ |
| backend/src/app.ts | b26eba2e9c36ce29b98f36eb7907ef4eb90ba98d0b22235f0480ecf4d5ee5243 | b26eba2e9c36ce29b98f36eb7907ef4eb90ba98d0b22235f0480ecf4d5ee5243 | ✓ |
| backend/test/conv12-pending.test.ts | d136745233e598a9cce5608f4ab6fdc0160c0d9c67e4200db03f1255f9c46016 | d136745233e598a9cce5608f4ab6fdc0160c0d9c67e4200db03f1255f9c46016 | ✓ |
| backend/migrations/0054_conv_pending.sql | bc5282383230ae5680892b98857428b4cca7857b1f9ab8cd866d0796975b5b25 | bc5282383230ae5680892b98857428b4cca7857b1f9ab8cd866d0796975b5b25 | ✓ |
| docs/references/DoctorSale_v2.6.1.html | beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de | beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de | ✓ INALTERADO |

**Conclusão**: Todos os snapshots coincidem. O código está no estado esperado.

---

## 4. Matriz de items REC §1 CONV-12

| Item REC | Implementado | Atendido | Notas |
|----------|------------|----------|-------|
| Botão "Enviar para pendentes" | ✓ | ✓ | `ConvPendentes.tsx:144` |
| Modal "A pendência é de quem?" | ✓ | ✓ | Rádios `agente` e `publica` |
| Observação (campo opcional) | ✓ | ✓ | Até 300 caracteres, CHECK no banco |
| Aba Pendentes com filtros | ✓ | ✓ | Filtros Todas/Do agente/Públicas |
| Escopo Todos/Meus | ✓ | ✓ | Query `scope=todos` e `scope=meus` |
| Retomada pelo ✓ | ✓ | ✓ | Rota POST `/api/conversations/:id/resume` |
| **Lembrar em** (data/hora) | ✗ | — | **Fora do escopo**, gate: decisão UX + notificações |
| **Alerta no sino** | ✗ | — | **Fora do escopo**, gate: integração notificações |
| **Retomada com template** (janela fechada) | ✗ | — | **Fora do escopo**, gate: canal real não disponível |

**Lacunas de REC**: As três exclusões (Lembrar em, alerta, template) são deliberadas e registradas no contrato §7. O REC marca CONV-12 como **Validado**, mas essas lacunas precisam de aceite explícito do coordenador.

---

## 5. Verificação de Contrato (LOCAL-CONV-PENDING.md)

### 5.1 Regras de visibilidade

| Regra | Verificação | Status |
|-------|------------|--------|
| "Do agente": só remetente e nenhuma visão ampla | Lido em `app.ts:185-191` e `levelSql` | OK |
| "Pública": fila inteira vê; `mine` só a própria | Lido em `app.ts:191-194` | OK |
| Visão `none` não vê em nenhum caso | Visibilidade `none` exclui todas as filas | OK |
| Outro tenant/canal recebe 404 | `withTenant()` e `visibility()` em todas as rotas | OK |
| Conversa oculta (`conversation_hidden`) excluída | CHECK em `app.ts:169` | OK |

### 5.2 Autorização

| Permissão | Requisito | Verificação | Status |
|-----------|-----------|------------|--------|
| Leitura (GET /pendentes) | `conv.view` | `conv-pending.ts:90` | OK |
| Envio (POST /pending) | `conv.transfer` | `conv-pending.ts:143` | OK |
| Retomada (POST /resume) | `conv.transfer` | `conv-pending.ts:178` | OK |
| Sem permissão nova | Master padrão não tem `conv.transfer` | Contrato §4 (decisão local) | OK |

### 5.3 Erros e estados

| Código HTTP | Situação | Verificação | Status |
|----------|---------|------------|--------|
| 409 conversation_not_available | Perdedor de corrida | B2 fix verificado, novo teste não executado | **GAP evidência** |
| 409 window_closed | Janela 24 h fechada | `conv-pending.ts:192-197` | OK |
| Entrada em pendente annexa sem mudar estado | Contrato §7 | B3 fix verificado, novo teste não executado | **GAP evidência** |

---

## 6. Achados A1-A9: Reclassificação

| Achado | Anterior | Status | Notas |
|--------|----------|--------|-------|
| A1 · Entrada com pendência privada é recusada | Alto | Aceitável (local/simulado) | Teste adicionado mas não executado |
| A2 · Pendência pública com janela fechada fica presa | Médio | Documentado como limitação §7 | Aceito como out-of-scope |
| A3 · Pendência de usuário desativado não tem retorno | Médio | Documentado como limitação §7 | Aceito como out-of-scope |
| A4 · Copy do modal ultrapassa comportamento | Médio | Pendência de produto | UI não foi alterada (conforme solicitado) |
| A5 · Observação pública visível a toda fila | Médio | Decisão de produto (Q5) | Coerente com contrato, fora desta revisão |
| A6 · Cobertura de testes | Baixo | Melhorado (+3 testes) | Mas não reexecutados |
| A7 · Fixture sem guard explícito | Baixo | Recomendação registrada | Guard é comentário; riscos locais mitigados |
| A8 · Capacidade de distribuição | Baixo | Decisão a registrar | Documentado em `distribution.ts:70,75` |
| A9 · Constantes de teste (senha, chave) | Baixo | Sintéticas apenas | Nenhum risco em dados reais |

---

## 7. Verificação de execução e evidência

### 7.1 O que foi reexecutado (confirmado por hashes e logs)

| Item | Logs | Hash | Resultado |
|------|------|------|-----------|
| Focal fresh 11/11 | ✓ (13:37) | ✓ (conferido) | 11 testes, 0 falhas |
| Focal upgrade 11/11 | ✓ (13:37) | ✓ (conferido) | 11 testes, 0 falhas |
| Backend 730/730 | ✓ (13:37) | — | pass 730, skip 0 |
| db-checks 68/68 | ✓ (13:37) | ✓ (conferido) | JSON idêntico fresh/upgrade |
| E2E browser 11/11 | ✓ (13:38) | — | total 11, failed 0 |
| Typecheck/build | ✓ (13:38) | ✓ (conferido) | exit 0 |
| HTML mockup | ✓ | ✓ (inalterado) | SHA esperado |

### 7.2 O que NÃO foi reexecutado (depois das correções)

| Item | Esperado | Encontrado | Gap |
|------|----------|-----------|-----|
| Testes focais com 14 casos | 14 (11+3 novos) | 11 (logs antigos) | **Sem reexecução** |
| Teste B2 (concorrência scope) | PASS | NOT RUN | Sem log |
| Teste B3 (entrada em pendente) | PASS | NOT RUN | Sem log |
| Teste A1 (risco entrada privada) | PASS | NOT RUN | Sem log |

**Conclusão**: Os testes focais não foram reexecutados com os 14 casos após as correções.

---

## 8. Matriz final de classificação por item

| Classificação | Item | Evidência | Ação |
|---|---|---|---|
| **OK** | Migração 0054 (schema, RLS, grants) | Logs 13:37, manifesto conferido | Aceito |
| **OK** | Visibilidade "Do agente" | Código lido (`app.ts:185-191`), teste `11/11` | Aceito |
| **OK** | Visibilidade "Pública" | Código lido (`app.ts:191-194`), teste `11/11` | Aceito |
| **OK** | Autorização `conv.transfer` | Código lido, permissões em todas as rotas | Aceito |
| **OK** | Janela 24 h gate | Código lido (`conv-pending.ts:192-197`), teste `11/11` | Aceito |
| **OK** | Entrada anexa sem mudar (B3 fix) | Código verificado, contrato alinhado | Aceito (sem reexecução) |
| **OK** | Concorrência 409 não 404 (B2 fix) | Código verificado, lógica correcta | Aceito (sem reexecução) |
| **GAP** | Teste B2 (concorrência scope) | Adicionado mas não executado | Reexecução necessária |
| **GAP** | Teste B3 (entrada em pendente) | Adicionado mas não executado | Reexecução necessária |
| **GAP** | Teste A1 (risco entrada privada) | Adicionado mas não executado | Reexecução necessária |
| **GAP** | Lembrar em + alerta no sino | Fora de escopo, contrato §7 | Aceito como GATED |
| **GAP** | Retomada com template (jan. fechada) | Fora de escopo, contrato §7 | Aceito como GATED |

---

## 9. Limitações desta revisão

- Não reexecutei testes. Os 14 casos estão no código, mas o log de execução (13:37-13:38) mostra apenas 11 testes.
- Não abri o navegador. A UI foi lida em código (`ConvPendentes.tsx`), não inspecionada.
- Não avaliei persistência, concorrência em produção nem canal real (escopo local).
- Não verificadas: "Lembrar em", alerta no sino, envio de template, integração com provedor.

---

## 10. Riscos remanescentes

### Críticos (produção)
- **Sem reexecução dos testes novos**: impossível confirmar que B2, B3 e A1 passam com o código atualizado.
- **Pendência com janela fechada fica presa**: sem retorno automático (limitação aceita como out-of-scope).

### Altos
- **Copy do modal desatualizado**: "Qualquer agente da fila pode retomar" mas `mine` e sem-acesso-ao-canal não podem (A4).

### Médios
- **Pendência de usuário desativado invisível**: sem rota de transferência (A3, aceito como out-of-scope).

### Baixos
- **Fixture sem guard SQL explícito**: comentário apenas (A7, riscos locais mitigados).
- **Capacidade de distribuição**: não contabiliza pendências (A8, aceito como decisão).

---

## 11. Recomendações

**Antes de aceite final:**
1. **Reexecute os testes focais com o código atualizado** (14 testes esperados):
   - Registre novos hashes de teste
   - Registre timestamps e exit codes
   - Manifesto com 14/14 pass, 0 fail, 0 skip

2. **Confirme que E2E cobre os novos casos**:
   - Entrada em pendente (B3)
   - Concorrência com múltiplas visões (B2)

3. **Registre decisões de produto** (ou marque como GATED):
   - Copy do modal ("Qualquer agente da fila…")
   - Saída de pendência com janela fechada
   - Destino de pendência de usuário desativado

---

## 12. Conclusão e aceite

**ACCEPT WITH GAPS** · A implementação CONV-12 está coerente com o contrato local no escopo focal definido. Os três BLOCKERs (B1, B2, B3) foram tratados no código e as correções parecem corretas (verificadas por leitura). No entanto, **falta evidência de reexecução com os 14 testes novos/atualizados**. Os achados A1-A9 permanecem como limitações documentadas do escopo local ou decisões de produto pendentes.

Este aceite é **condicional**: válido para o design e a lógica implementada, mas não pode ser elevado a "completo" até que os testes novos sejam reexecutados e passem.

**Escopo local**: dados sintéticos, sem canal real, sem envio externo, sem persistência integrada além do banco. Nenhuma conclusão sobre production readiness. Fatia CONV-12 permanece PARCIAL.

---

**Data da revisão**: 2026-12-10  
**Revisor**: worker `task_1e5400d8a214` (Orca), dispatch `ctx_1d6b22f15312`  
**Coordenador aguardado**: reexecução de testes ou aceite de escopo com testes pendentes  
**Próximas tasks**:
- Reexecução com 14 testes (B1 fechar)
- Grants padrão de `conv.transfer` (`task_d3b2d029dcf5`)
- Decisões de produto (A4, A2, A3)
