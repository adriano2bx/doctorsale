# Reconciliação do mapa de prontidão · LST-01..15 e DSP-01..12 · 2026-12-10

Task `task_3a860d8a3fe0` (dispatch `ctx_f22cbb54c3fa`). Especificação: `artifacts/coordination/production-loop-20261210/specs/reconcile-lst-dsp-map-20261210.md`. Origem do pedido: `artifacts/coordination/production-loop-20261210/reviews/next-approved-production-slice-20261210.md` (linha 25 e linha 108), que aponta que o mapa de 2026-12-07 classificava LST/DSP como AUSENTE apesar de haver migrações, API e tela locais.

## 1. Resultado

- As 27 linhas LST-01..15 e DSP-01..12 foram reclassificadas com evidência atual. Antes: 19 AUSENTE e 8 GATED, nenhuma PARCIAL. Depois: **15 PARCIAL**, **5 AUSENTE** e **7 GATED**. Nenhuma linha foi marcada PRONTO (ver seção 6).
- A seção 10.3 do mapa foi recalculada por script e bate linha a linha com as tabelas. Totais de REC §1: PARCIAL 69 → 84, AUSENTE 46 → 32, GATED 70 → 69; PRONTO, PENDENTE, N/A e MOCKUP não mudaram. Total geral segue 273.
- Nenhum item PROP foi promovido. Rótulos ✔ e ➕ e as marcas "decisão delegada" foram preservados onde aparecem. Nenhum item Health/Business foi alterado.
- Nenhum código, teste, migration, fonte de produto, decisão, mockup ou serviço foi tocado. Não houve execução de teste, instalação, commit, push ou deploy.

## 2. Método

1. Leitura de `PROJECT_STATE.md`, `TRACKING.md` (entradas de LST-05, paginação de LST e DSP-03), `docs/product/recursos-e-configuracoes.md` (REC §1, linhas 229–261; blocos LST-01..15 e DSP-01..12 nas linhas 1008–1125) e `docs/product/proposta-configuracoes-e-permissoes.md` (§3.5, §13 e C-03).
2. Verificação de existência no código: migrations `backend/migrations/0036`, `0037`, `0039`, `0044`; `backend/src/dsp-lst.ts`; `frontend/src/Dispatches.tsx`; `frontend/src/shell.tsx`; `frontend/src/App.tsx`; `backend/test/dsp-lst.test.ts`; `tests/e2e/dispatches-*.test.mjs`. Busca por rótulos da tela (ex.: "Ver disparo", "Exportar", "Funil", "Período", "Cross", "Miniatura", "pagamento") para confirmar ausências.
3. Evidência de QA: `artifacts/qa/lst05-company-audience-20261210/` (REPORT.md e MANIFEST-ROOT.sha256), `artifacts/qa/dsp03-closeout-20261210/REPORT.md`, `artifacts/qa/lst-pagination-20261209/`, `docs/contracts/LOCAL-DSP-LST.md`.
4. Conferência de hashes: `sha256sum -c artifacts/qa/lst05-company-audience-20261210/MANIFEST-ROOT.sha256` a partir da raiz (resultado: todos SUCESSO exceto `frontend/src/styles.css`, ver seção 7).
5. Contagem por script em biblioteca padrão do Python (`python3 -I`, sem instalação). O script conta a coluna "Classificação" das linhas de ID da seção 3 (224), 4.1 (17) e 5 (32), compara com a tabela 10.3 e verifica somas. O resultado está na seção 4. O script fica no scratchpad da sessão (`/tmp/claude-1000/s/996957713338/scratchpad/count_gap_map.py`), não no repositório.

Nota de concorrência: o mapa foi modificado em disco por outro processo às 13:27:17 (-0300), antes da minha primeira edição. As linhas LST/DSP e a tabela 10.3 estavam idênticas à minha leitura, e a contagem mecânica antes da edição estava consistente. Não sei qual alteração foi feita nem por quem. As edições foram feitas com substituições pontuais sobre o conteúdo atual, e a ferramenta sinalizou essa modificação na primeira edição. Quem fizer a próxima reconciliação do mapa deve conferir essa alteração externa.

## 3. Classificação por requisito

Status de origem: todos LST-01..15 e DSP-01..12 são **Validado** em REC §1. Os textos abaixo são resumos das evidências; o detalhe de cada linha está em `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, seções 3.6 e 3.7.

| ID | Antes | Depois | Evidência principal (refs. exatas) | Gate / dependência |
|---|---|---|---|---|
| LST-01 | AUSENTE | PARCIAL | `backend/src/dsp-lst.ts:544` (GET listas), `:571` (contagem de itens); `frontend/src/Dispatches.tsx:688`, `:704`; `dsp-lst.test.ts:264`–`:341` | Sem miniaturas, cross-sell, "Agendada", métricas por lista, "Ver landpage", "Ver disparo" (não existem no código). |
| LST-02 | AUSENTE | PARCIAL | `dsp-lst.ts:583` (POST), `:617` (PUT com `expectedRevision`); `Dispatches.tsx:141`–`:142`, `:815`; `dsp-lst.test.ts:203`, `:248`–`:257` | Visualização da landpage (LST-09). Descarte com confirmação: não verificado. |
| LST-03 | AUSENTE | PARCIAL | `backend/migrations/0036_dsp_lst.sql:123`; `dsp-lst.ts:268`, `:304` (preço de/por), `:385`; `dsp-lst.test.ts:206`, `:242` | Aprovação do supervisor acima do teto de PRD-10 não consultada em `dsp-lst.ts`; estoque (PRD-07) ausente. |
| LST-04 | AUSENTE | AUSENTE | Sem cross-sell em `lst_list_items` nem em `dsp-lst.ts` (busca por `cross` vazia). Cross-sell de produto existe: `backend/src/products.ts:990`, `:1023` (PRD-06) | PRD-06 (PARCIAL) para a fonte; LST-09 (GATED) para renderizar. |
| LST-05 | AUSENTE | PARCIAL | `dsp-lst.ts:444` (consentimento `granted`), `:648` (prévia); `backend/migrations/0044_lst_company_audience_filters.sql`; `Dispatches.tsx:297`; QA `artifacts/qa/lst05-company-audience-20261210/REPORT.md` (focal 131/131 fresh e upgrade; E2E 7/7) | Filtros de contato (categoria, relacionamento, convênio, tags, situação profissional) ausentes (`LOCAL-DSP-LST.md` §10.3). |
| LST-06 | GATED | GATED | `dsp-lst.ts:14`, `:728`–`:730` (sem token); `dsp-lst.test.ts:570`–`:581` (Telegram e e-mail bloqueados) | BL-08 (envio real), BL-10 (e-mail), decisão de hospedagem e rota com token (`LOCAL-DSP-LST.md` §10.2). |
| LST-07 | AUSENTE | PARCIAL | `Dispatches.tsx:141` (rascunho só com nome), `:1116` (lista vira campanha com `listId`); `dsp-lst.ts:918` (simulação), `:935` (`/api/dsp/launch`); `dsp-lst.test.ts:594`–`:647` | Envio real GATED (BL-08, BL-10). Envio individual ausente. Resumo de confirmação: não verificado. |
| LST-08 | AUSENTE | PARCIAL | `dsp-lst.test.ts:404`, `:411`, `:424`, `:443` (publicada não edita; 409 `list_not_draft`; gatilho da migração `0039`); `dsp-lst.ts:661` (duplicar), `:756` (encerrar); `Dispatches.tsx:850`, `:854` | Critério "Oferta encerrada" depende de LST-09. Sem aceite funcional independente. Candidato a PRONTO (seção 6). |
| LST-09 | AUSENTE | GATED | Sem página, rota ou PDF. Publicação grava snapshot privado (`dsp-lst.ts:14`, `:728`–`:749`) | Decisão de hospedagem e de rota pública com token (`LOCAL-DSP-LST.md` §10.2); PDF depende de BL-07. Reclassificado (seção 6). |
| LST-10 | GATED | GATED | Sem landpage nem chat público; CHT-01 (`backend/src/internal-chat.ts`) é interno | LST-09 e canal público (BL-08). |
| LST-11 | GATED | GATED | `artifacts/coordination/production-loop-20261210/reviews/flows-dashboards-audit.md` linha 93: `flows` sem `list_id`; sem vínculo lista→Flow no código | LST-09 (entrada pública); CONV-10 e BL-03 (roteamento). |
| LST-12 | AUSENTE | AUSENTE | `dsp-lst.ts:984` (métricas só por campanha; entrega, leitura, clique, resposta, conversão, falha e custo `null`, `LOCAL-DSP-LST.md` §4) | Acessos e pedidos: LST-09 e LST-11 (GATED). |
| LST-13 | GATED | GATED | Sem Copilot; `frontend/src/App.tsx:333` ("Copilot e IA", "Em construção") | BL-09. |
| LST-14 | AUSENTE | AUSENTE | Sem campos de cor, degradê ou tipografia em `backend/migrations/0036_dsp_lst.sql:97` (`lst_lists`) nem na tela | LST-09 (GATED). |
| LST-15 | AUSENTE | AUSENTE | Sem campo de pagamento em `lst_lists`/`lst_list_items` nem em `dsp-lst.ts` | Construível a partir de PRD-09 (PARCIAL); exibição depende de LST-09. |
| DSP-01 | AUSENTE | PARCIAL | `dsp-lst.ts:777` (GET campanhas: `bucket`, `status`, `channel`, `q`); `Dispatches.tsx:1255`–`:1282` | Período (7/30/90 dias, de/até), cards e filtros por categoria e responsável ausentes. |
| DSP-02 | AUSENTE | AUSENTE | `dsp-lst.ts:984`; `LOCAL-DSP-LST.md` §4 (métricas de provedor `null`) | Cards agregados por canal inexistentes. Métricas de provedor: BL-08. |
| DSP-03 | AUSENTE | PARCIAL | `dsp-lst.ts:777`; `dsp-lst.test.ts:1401`–`:1541`; `Dispatches.tsx:1255`–`:1310`; `TRACKING.md` (aceite focal de DSP-03, 2026-12-10) | Categoria, tipo, fonte, responsável, ordenação ausentes. Evidência de navegador e focal do fechamento é de versão anterior (seção 7). |
| DSP-04 | AUSENTE | PARCIAL | `dsp-lst.ts:873` (duplicar), `:1059`–`:1067` e `:1079` (pausar, retomar, encerrar); `Dispatches.tsx:1407`–`:1424` (com confirmação) | Funil ausente. Exportação ausente (sem rota e sem permissão no catálogo; "Exportar" é ➕ de PROP §3.5). |
| DSP-05 | AUSENTE | PARCIAL | `dsp-lst.ts:1019` (recipients, `state`, `limit`, `offset`); `Dispatches.tsx:1503` (paginação); `LOCAL-DSP-LST.md` §6 | Busca e filtro por situação além de "simulado" ausentes. Card e conversa a partir do contato ausentes. |
| DSP-06 | AUSENTE | PARCIAL | `dsp-lst.ts:808` (POST), `:837` (PUT), `:873`; `Dispatches.tsx:1250` ("Nova campanha") | Modelos prontos ausentes (dependem de Configurações §5 e de templates aprovados, BL-08). |
| DSP-07 | GATED | PARCIAL | `dsp-lst.ts:808`, `:837` (canal igual ao da lista); `dsp-lst.test.ts:565` (`channel_mismatch`); `LOCAL-DSP-LST.md` §1 | Categoria, validade e tipo ausentes e construíveis. Selo de prontidão: BL-08 e DV-12. E-mail em massa: fase 2 (C-03). Reclassificado (seção 6). |
| DSP-08 | AUSENTE | PARCIAL | `dsp-lst.ts:444`–`:470` (público com consentimento, status `Ativo` e janela de 7 dias); `LOCAL-DSP-LST.md` §5 | Fontes Flows, planilha e integração ausentes. Reclassificado em relação a §10.3 do contrato (seção 6). |
| DSP-09 | GATED | GATED | Sem passo de mensagem; `Dispatches.tsx:8` ("Nenhuma tela desta área envia mensagem") | BL-10 (fase 2, C-03), DV-12, templates (BL-08). |
| DSP-10 | GATED | GATED | `dsp-lst.ts:890` (agendamento como metadado, `automaticDispatch: false`) | BL-09 (agente de IA), BL-08 (envio). Horário comercial é ➕ de PROP §13, não promovido. |
| DSP-11 | AUSENTE | PARCIAL | `dsp-lst.ts:918` (simulação), `Dispatches.tsx:1445` ("Simular disparo — não enviado"); `LOCAL-DSP-LST.md` §3.3 | Checklist, custo estimado e data planejada de encerramento ausentes. Lançamento real: BL-08. |
| DSP-12 | GATED | PARCIAL | `dsp-lst.ts:1191`–`:1213` (`kind` "Promoção", `source` "Lista inteligente"); `Dispatches.tsx:1099`–`:1122`; `dsp-lst.ts:935` | "Ver lista" ausente. Funil de acessos e pedidos: LST-09 e LST-11 (GATED). Reclassificado (seção 6). |

## 4. Contagens da seção 10.3 (verificadas por script)

Comando: `python3 -I count_gap_map.py docs/qa/PRODUCTION-READINESS-GAP-MAP.md`

| Classificação | REC §1 (seção 3): antes → depois | PERM/PRM-R, C-01..C-16 (seção 5) | Seções REC §9 (seção 4.1) | Total: antes → depois |
|---|---:|---:|---:|---:|
| PRONTO | 14 → 14 | 5 | 0 | 19 → 19 |
| PARCIAL | 69 → **84** | 19 | 11 | 99 → **114** |
| AUSENTE | 46 → **32** | 5 | 2 | 53 → **39** |
| GATED | 70 → **69** | 3 | 3 | 76 → **75** |
| PENDENTE | 19 → 19 | 0 | 1 | 20 → 20 |
| N/A | 5 → 5 | 0 | 0 | 5 → 5 |
| MOCKUP | 1 → 1 | 0 | 0 | 1 → 1 |
| **Total** | **224 → 224** | **32** | **17** | **273 → 273** |

Saída do script após a edição: seção 3 = 224 linhas (PRONTO 14, PARCIAL 84, AUSENTE 32, GATED 69, PENDENTE 19, N/A 5, MOCKUP 1); seção 4.1 = 17 linhas; seção 5 = 32 linhas (PRONTO 5, PARCIAL 19, AUSENTE 5, GATED 3). Resultado: **CONSISTENTE**. Antes da edição, o mesmo script também retornou CONSISTENTE, o que valida o método.

Transições nas 27 linhas: AUSENTE→PARCIAL 13 (LST-01, 02, 03, 05, 07, 08; DSP-01, 03, 04, 05, 06, 08, 11); GATED→PARCIAL 2 (DSP-07, DSP-12); AUSENTE→GATED 1 (LST-09); AUSENTE→AUSENTE 5 (LST-04, 12, 14, 15; DSP-02); GATED→GATED 6 (LST-06, 10, 11, 13; DSP-09, 10).

## 5. Hashes (SHA-256) no momento da verificação

| Arquivo | SHA-256 |
|---|---|
| `backend/src/dsp-lst.ts` | `86f07ddec37a32a1598d316a90e5d188d86382e82ab124fc92c3b31b2be56840` |
| `backend/test/dsp-lst.test.ts` | `ca4c9a0e4b0fef0fd5a4f4bdc3eed86b75881e7a4ed98e295a60259763c91436` |
| `frontend/src/Dispatches.tsx` | `5c32ac4c1a002410fe57f4a5168a6ed6adaaab23974c947c871b8e5f81e6132e` |
| `frontend/src/App.tsx` | `af1f1adc9f1e21599ffc53e8cf156f0ae2ae5f44c470101537bf985b8ea46eaf` |
| `frontend/src/shell.tsx` | `97335f06311ceed949429f4e69a322fe3246622e9eb0bac537a15b0187e2e7b3` |
| `frontend/src/styles.css` | `fdf3f63ac5471dc9ff09fa1d2db6841d57183944231f61ee5aad33f238d78b6c` |
| `backend/src/permissions.ts` | `d13f47118278f5d4c2cf8904782f010d87eeebf42a0648ba46b4a815667946ac` |
| `backend/src/products.ts` | `7f09494a2aa0ead6994065373a68e66a2f4e988e8facd90737425d6f4cd92144` |
| `backend/migrations/0036_dsp_lst.sql` | `6ad52342ce7732ce6c198ca3ff69fcdae2b14e783292eb48f1d05fb30cff5f2c` |
| `backend/migrations/0037_dsp_campaign_cycle.sql` | `a5ecf5b67ded9bd905e1e41f3a8a244dce0a2a4af832e911049ecf8be47ed01c` |
| `backend/migrations/0039_dsp_lst_integrity.sql` | `9d4765cf8760727056dfda0848b31c6f3c2bbe6436f01c739840022f54769de9` |
| `backend/migrations/0044_lst_company_audience_filters.sql` | `26b9b47055a7eae5ca51af65e99806f85f6a75caea4910dfe583fe20085db11f` |
| `docs/contracts/LOCAL-DSP-LST.md` | `0a2b56cc09c294c7505a79f74b50d4bb999ab66803d7f6f0377a542bb9eb9349` |
| `tests/e2e/dispatches-lst-company-audience.test.mjs` | `dd8ba138314aa688a798bcdfa443980ced00de9dda401052c78969324325b52d` |
| `tests/e2e/dispatches-pagination-ui.test.mjs` | `8f1c3fd33b6547df5ac498f98a4d136ef2748bda9a5bbe3adb030187b2f48298` |
| `artifacts/qa/lst05-company-audience-20261210/REPORT.md` | `a1211a56395293e7a99363a4c1ed68d0132a6a41928581f46f637ba9cb4a8240` |
| `artifacts/qa/lst05-company-audience-20261210/MANIFEST-ROOT.sha256` | `1f7461f2ba770beff328b32ae2502187ab850f97315b5ec716a52711aebbdd1d` |
| `artifacts/qa/dsp03-closeout-20261210/REPORT.md` | `0caca67c81221fe3aea32b53160743841d3124a65a96210e87c795f0e0dc2eb8` |
| `artifacts/qa/lst-pagination-20261209/REPORT_FINAL.md` | `70ed29d2b1ef605e188aab2ecc07489263f813110f7927234379172a705c963c` |
| `docs/product/recursos-e-configuracoes.md` (REC) | `145ccb9d7ad4c75c784939ac53d1344741d5df1a4768015bbec4e1d2817057dd` |
| `docs/product/proposta-configuracoes-e-permissoes.md` (PROP) | `bdacbf5bab521af37ea5cddc95a7738b6dce587a9d21c2615f9540772f02ed64` |
| `docs/references/DoctorSale_v2.6.1.html` (mockup, não alterado) | `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` |
| `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, antes da edição | `08b474b8083aa32f8451d14b96d75464a7dad58b441ac08fee519de500ae5340` |
| `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, depois da edição | `0897bd17968d208096293d667e4a6a594a3c7f14111f2082958bf7daf04dbd1f` |

O mockup permaneceu com o hash registrado em `docs/references/SHA256SUMS`. REC e PROP também conferem com `docs/references/manifest.json`.

## 6. Julgamentos que o coordenador deve revisar

1. **LST-08 não foi a PRONTO.** O código cobre o critério principal (publicada não se edita; duplicar; encerrar) com teste backend e UI. Mas não há aceite funcional independente registrado para LST-08, e a legenda do mapa pede PARCIAL, AUSENTE ou GATED nesta tarefa. É o candidato mais forte a PRONTO numa revisão futura.
2. **LST-09 de AUSENTE para GATED.** O contrato local (§10.2) condiciona a rota pública a uma decisão de hospedagem e de token que ainda não foi tomada. Pela legenda do mapa, AUSENTE exige que a construção seja possível sem decisão externa.
3. **DSP-07 de GATED para PARCIAL.** Nome e canal existem; categoria, validade e tipo são construíveis. O gate fica no selo de prontidão (BL-08 e DV-12).
4. **DSP-12 de GATED para PARCIAL.** O vínculo lista→campanha existe. Só o funil de acessos e pedidos depende de LST-09 e LST-11.
5. **DSP-08 de AUSENTE para PARCIAL.** O contrato (§10.3) diz "ausente", mas o público simulado com exclusões está no código (`dsp-lst.ts:444`–`:470`).
6. **DSP-11 de AUSENTE para PARCIAL.** A simulação e o `POST /api/dsp/launch` existem localmente. Checklist e custo continuam ausentes.
7. **LST-04, LST-12, LST-14, LST-15 e DSP-02 permaneceram AUSENTE.** Os critérios principais não têm símbolo no código. Os gates que os bloqueiam estão indicados em cada linha.
8. **Classificação sem PRONTO.** Não usei PRONTO porque a tarefa restringia a PARCIAL, AUSENTE ou GATED e porque nenhum item de LST/DSP tem aceite funcional de módulo. O aceite focal de LST-05 e da paginação de LST vale para essas fatias, não para o requisito completo.

## 7. Limites e inconsistências encontradas (não alteradas)

**Evidência desatualizada ou sem correspondência com o estado atual**

- `frontend/src/styles.css` tem SHA-256 `fdf3f63a…`, diferente do registrado em `artifacts/qa/lst05-company-audience-20261210/MANIFEST-ROOT.sha256` (`5490f0b8…`). O arquivo foi modificado às 2026-12-10 12:18 (-0300), depois do QA de LST-05. Por isso a evidência visual dessa tela não cobre o CSS atual.
- O fechamento DSP-03 (`artifacts/qa/dsp03-closeout-20261210/REPORT.md`) registra `dsp-lst.ts` `3ff895…`, `Dispatches.tsx` `c94626…` e `dsp-lst.test.ts` `8576c38f…`. Os arquivos atuais têm hashes diferentes. O focal de 99/99 e o navegador de 16/16 valem para essa versão anterior. O focal de 131/131 do QA de LST-05 cobre o `dsp-lst.test.ts` atual, mas o navegador de DSP-03 não foi reexecutado sobre o `Dispatches.tsx` atual.
- `docs/contracts/LOCAL-DSP-LST.md` §10.3 diz que a interface de listas e disparos está "ausente" com `implemented: false` em `shell.tsx`, e que "não há teste de frontend". Isso não corresponde ao estado atual (`shell.tsx:55` e `:60` com `implemented: true`; `tests/e2e/dispatches-*.test.mjs` existem). O contrato precisa ser atualizado por quem é dono dele.

**Inconsistências em outras partes do mapa ou do repositório (fora do escopo, não alteradas)**

- `frontend/src/App.tsx:330`: "Central de Disparos" ainda aparece com `stateLabel: 'Em construção'` na lista de progresso, enquanto `shell.tsx:60` tem `implemented: true`.
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, seção 7: MK-45..MK-50 (LST, "AUSENTE") e MK-51..MK-53 (DSP, "AUSENTE/GATED") ficaram defasados.
- O mapa, seção 8 (sequência), coloca "Central de Disparos e Listas" no grupo G (gated). Precisa de revisão, porque parte do módulo tem implementação local.
- O mapa, linha de CPB-32 (seção 3.10), diz "LST (AUSENTE)".
- O mapa, seção 11, ainda descreve o recálculo de 10.3 como feito só para Flows, Produtos, Dashboards e permissões. Não cita a reconciliação de LST/DSP. A leitura-base de 2026-12-07 continua correta como data de origem.
- `artifacts/coordination/production-loop-20261210/reviews/flows-dashboards-audit.md` linha 93 já registra que `flows` não tem `list_id`; esse dado sustenta LST-11.

**Limites desta verificação**

- Não reexecutei testes, builds, migrações nem navegador. As referências de QA são registros de execuções anteriores, citados como tal.
- A evidência de "Resumo de confirmação" de LST-07 e de "Descarte com confirmação" de LST-02 não foi verificada no código e está marcada como NÃO VERIFICADA no mapa.
- Não verifiquei a visualização em navegador dos blocos de design (LST-14), porque não existem.
- Não foi verificada nenhuma regra normativa de consentimento ou de volume. Essas decisões estão em `LOCAL-DSP-LST.md` §7 e §10.1 e foram preservadas como gates.

## 8. Itens preservados (não promovidos)

- Permissões ➕ de PROP §3.5 e §13 mantêm seus rótulos no catálogo (`backend/src/permissions.ts`): editar e duplicar listas, aprovar acima do limite, pausar e cancelar, ver lista de destinatários e exportar.
- Horário comercial, feriados, limite de volume com aprovação do supervisor e agente de IA de campanha permanecem fora de requisito aprovado.
- Fórmula de faixas e critérios de DSB-07/08 não foram tocados.
- Saúde: o filtro de convênio (LST-05) e os campos de Saúde continuam ausentes; nada foi trazido para Business.
