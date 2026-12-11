# Consistência documental LST/DSP · 2026-12-10

Task `task_80e615b1d070` (dispatch `ctx_b983639035ff`). Origem: `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-gap-map-reconciliation-20261210.md`, seção 7 (inconsistências encontradas e não alteradas).

## 1. Resultado

- `docs/contracts/LOCAL-DSP-LST.md` e `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` foram corrigidos nas partes indicadas no pedido. As 27 linhas LST-01..15 e DSP-01..12 ficaram com a mesma classificação da reconciliação anterior (15 PARCIAL, 5 AUSENTE, 7 GATED). Nenhuma linha foi marcada PRONTO.
- Removidas as afirmações locais incorretas: "interface ausente", "implemented: false" em `shell.tsx` e "sem teste de frontend".
- Não houve alteração de código, testes, REC, PROP, decisões, mockup, `frontend/src/App.tsx`, `TRACKING.md` ou `PROJECT_STATE.md` por esta task. Não houve instalação, execução de testes, deploy, commit, push ou chamada externa.
- Hashes depois da edição: `docs/contracts/LOCAL-DSP-LST.md` `4a2523e44e276a486fa9f2df85555e579ef398a7c067262441846e92eb045e9e`; `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` `59908ecd0dde444d6962c3e8a61d4b3d795c0304cad9ebeb0953f3c1816b8f88`.
- `git diff --check` retornou saída vazia e código 0. Não há espaço no fim de linha nos dois arquivos editados (`grep -c ' $'` = 0).

## 2. Verificação feita antes de editar

- `frontend/src/shell.tsx:55` (`listas`) e `:60` (`disparos`) com `implemented: true`. Confirmado.
- `frontend/src/App.tsx:187` (`ListasInteligentes`) e `:188` (`CentralDisparos`). Confirmado.
- `frontend/src/App.tsx:330`: "Central de Disparos" com `stateLabel: 'Em construção'`. Confirmado; fora do escopo, não alterado.
- `tests/e2e/dispatches-lst-company-audience.test.mjs` e `tests/e2e/dispatches-pagination-ui.test.mjs` existem. Confirmado.
- `backend/src/dsp-lst.ts` nas linhas citadas (`:14`, `:444`, `:544`, `:777`, `:918`, `:984`, `:1019`, `:1191`) e `frontend/src/Dispatches.tsx` (`:1116`, `:1255`) conferem com o texto da reconciliação.
- QA: `artifacts/qa/lst05-company-audience-20261210/REPORT.md` (focal `dsp-lst.test.ts` 131/131 em banco fresh e atualizado; E2E LST-05 7/7; paginação 2/2; typecheck e build exit 0). `artifacts/qa/dsp03-closeout-20261210/REPORT.md` (focal 99/99; navegador 16/16; hashes de versão anterior). Os números foram lidos dos relatórios, não reexecutados.
- REC §1 (linhas 229–261) e PROP §3.5 (linhas 169 e 177) conferidos por busca pontual: LST-01..05, DSP-01..03 e DSP-12 estão Validado; "Exportar" é ➕. Não li REC e PROP por inteiro; a leitura foi limitada aos trechos citados.

## 3. Alterações em `docs/contracts/LOCAL-DSP-LST.md`

| Ponto | Antes | Depois |
|---|---|---|
| Cabeçalho (linhas 6–7) | Citava só backend, migrações e testes de backend e e2e de LST-05 | Acrescenta a tela (`Dispatches.tsx`, `ListasInteligentes` e `CentralDisparos`), as ligações em `App.tsx:187`–`:188`, `shell.tsx:55` e `:60` com `implemented: true`, o e2e de paginação, e uma linha apontando para §10.3 e afirmando que o contrato não descreve módulo completo |
| §10.3, título e conteúdo | "Gaps da revisão LST/DSP (status ausente)", com LST-01 "ausente" e "Tela com `implemented: false`", DSP-01 "sem período nem UI", "Interface ... `implemented: false`; sem teste de frontend", e só 17 linhas | Tabela com as 27 linhas (LST-01..15, DSP-01..12) e a interface, com a classificação do mapa (PARCIAL, AUSENTE ou GATED), o que existe e o que falta. Inclui contagem 15/5/7 e declara que nenhuma linha é PRONTO |
| §10.3, LST-06 | "ausente" | GATED: envio real, e-mail, rota pública e agendamento de lista |
| §10.3, DSP-01 | "Filtro de canal e status na API; sem período nem UI" | PARCIAL: API com bucket, status, canal e q, abas Ativas e Encerradas na tela; falta período, cards e filtros de categoria e responsável |
| §10.3, DSP-04, DSP-05, DSP-06, DSP-07, DSP-08, DSP-11 | "ausente" | PARCIAL, com o que existe (ex.: pausar, retomar, encerrar e duplicar; público simulado com exclusões; simulação local) |
| §10.3, DSP-09 e DSP-10 | "ausente" | GATED, com a dependência (BL-08, BL-09, BL-10, DV-12) |
| §10.3, linhas faltantes | LST-02, LST-07, LST-08 e DSP-12 não constavam | Incluídas com a classificação do mapa |
| §11.5 (novo) | Não havia registro de QA de 2026-12-10 | Registra LST-05 (131/131, 7/7, 2/2, typecheck e build) e DSP-03 (99/99 e 16/16, em versão anterior dos arquivos), e a divergência de hash de `styles.css` |

Seções 0 a 9, §10.1, §10.2, §10.4 e §11.1 a §11.4 foram preservadas sem alteração.

## 4. Alterações em `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`

| Seção | Antes | Depois |
|---|---|---|
| 7, MK-45..MK-50 | "AUSENTE" | "PARCIAL local (LST-01, 02, 03, 05, 07, 08); AUSENTE (LST-04, 12, 14); GATED (LST-06, 09, 10, 11, 13). Ver 3.6." |
| 7, MK-51..MK-53 | "AUSENTE/GATED" | "DSP: PARCIAL local (DSP-01, 03..08, 11, 12); AUSENTE (DSP-02); GATED (DSP-09, 10). Ver 3.7. E-mail: ver 3.8." |
| 8, grupo G | "Central de Disparos e Listas (após F6 e canais)" e "DSP, LST-06/10" | Gated restrito a envio real e funções gated: DSP-09/10 e LST-06/09/10/11/13; a parte local de LST/DSP passa para F10 |
| 8, nova linha F10 (Proposta) | Não existia | "F10 · Listas e Disparos locais (Proposta; sem ordem de trabalho)", com as lacunas locais de LST e DSP, pré-requisitos (F1, F6, BL-01, BL-05, BL-07) e saída que exclui envio real, landpage pública e aceite de módulo. Marcada como fora da ordem sugerida até haver ordem de trabalho (AGENTS.md) |
| 3.10, CPB-32 (linha da dependência) | "Sem código." e "LST (AUSENTE); BL-09." | "Sem Copilot no código (ver LST-13)." e "LST: lista e publicação com implementação local parcial (3.6, LST-01..08); envio e landpage GATED (LST-06, LST-09); BL-09." |
| 11, bullet de recálculo | Recálculo citado só para Flows, Produtos, Dashboards e permissões | Inclui as 27 linhas LST/DSP (antes 19 AUSENTE e 8 GATED; depois 15 PARCIAL, 5 AUSENTE e 7 GATED), o método por script sobre a coluna Classificação, a referência ao relatório de reconciliação, e a alteração externa de `PRODUCTION-READINESS-GAP-MAP.md` às 13:27:17 (-0300), não identificada |

Não foram editados: linhas de requisito LST/DSP das seções 3.6 e 3.7; seção 10.3 (contagens, que já estavam corretas); seções 1, 2, 4, 5, 6, 9 e 10; REC; PROP; mockup; `frontend/src/App.tsx`.

## 5. Limitações preservadas

- Nenhuma linha LST/DSP foi promovida a PRONTO. O aceite focal de LST-05 e de DSP-03 é fatia, não módulo. LST-08 é candidato a PRONTO em revisão futura, conforme a reconciliação, seção 6.
- "PARCIAL" nas linhas locais significa parte existente. Não significa envio real, landpage, rota pública com token, PDF, chat público, pedido "Quero esta oferta", Copilot ou integração de provedor.
- LST-09 permanece GATED: depende de decisão de hospedagem e de rota pública com token (contrato §10.2). Não foi implementado nenhum token.
- Envio real permanece bloqueado: BL-08 (integração), BL-10 (e-mail), `dsp.approve_volume` sem limiar normativo (contrato §7).
- Métricas de provedor (entrega, leitura, clique, resposta, conversão, falha e custo) permanecem `null` (contrato §4).
- Evidências de QA citadas são registros de execuções anteriores, não reexecutadas nesta task. `frontend/src/styles.css` foi alterado depois do QA de LST-05 (hash diferente do manifesto). Os hashes atuais de `dsp-lst.ts`, `Dispatches.tsx` e `dsp-lst.test.ts` diferem dos registrados em `artifacts/qa/dsp03-closeout-20261210/REPORT.md`.
- A seção "Resumo de confirmação" de LST-07 e o "Descarte com confirmação" de LST-02 continuam NÃO VERIFICADOS.
- Campos de Saúde (filtro de convênio, categorias e situação profissional de LST-05) continuam ausentes. Dúvida de classificação de `relationship` e `category` no catálogo de Saúde permanece aberta para a direção (contrato §10.4).

## 6. Inconsistências encontradas e não corrigidas (fora do escopo permitido)

- `frontend/src/App.tsx:330`: "Central de Disparos" com "Em construção" na lista de progresso, enquanto `shell.tsx:60` tem `implemented: true`. Fora do escopo; deve ser tratado em task própria de código.
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, seção 4.1, item 13 (linha de "Central de Disparos e Listas Inteligentes", classificação GATED, citando `App.tsx:177` "Em construção"): defasada, mas fora da seção permitida.
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, seção 5.3, linha "Central de Disparos" (permissões) com "AUSENTE": a permissão existe no catálogo (`backend/src/permissions.ts`, `dsp.*`, `lst.*`); a linha está defasada, fora do escopo.
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, seção 6.2 (BL-01) e seção 9: não auditadas nesta task.
- Seção 11.2 e §10.4 do contrato: não alteradas por serem fontes de decisão de revisão anterior.

## 7. Arquivos alterados por esta task

- `docs/contracts/LOCAL-DSP-LST.md` (editado).
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` (editado: seções 7, 8, 3.10 linha CPB-32 e 11).
- `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-docs-consistency-20261210.md` (este relatório, criado).
- Nenhum outro arquivo foi alterado.
