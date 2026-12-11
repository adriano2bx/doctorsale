# Revisão do coordenador · DSB-02 Visão rápida

**Data:** 2026-12-09 22:17-03  
**Task / Dispatch:** `task_c7ac4cb606e2` / `ctx_b41c5d047c8d`  
**Decisão:** aceite focal para contagens e receitas locais de oportunidades na Visão rápida. Não fecha DSB-02 nem o Dashboard Business.

## Evidência conferida

- `artifacts/qa/dsb02-quickview-20261210/REPORT.md` e manifesto conferidos da raiz; todos os hashes do pacote DSB-02 passaram.
- Reporte: E2E focal 9/9; regressões Vendas 9/9 e Atendimento/popup 8/8; typecheck/build exit 0. O relatório explicita fixtures sintéticas e não executa backend nesta fatia.
- Capturas desktop 1440px e mobile 390px inspecionadas: contagens e valores autorizados estão legíveis; mobile usa coluna única; sem `flow.value.view` os valores e grupo monetário não aparecem.
- Fonte `frontend/src/Dashboards.tsx`: sem `flow.view` o bloco não chama `/api/dashboards/sales`; com `flow.view`, carrega `/sales` na Visão rápida e na aba Vendas, sem filtros de fila/canal/agente; retry é isolado; os valores só são renderizados se `valueAllowed` e se a API devolve `revenue`. API de origem foi revisada anteriormente na Task DSB-05/06 e mantém o gate financeiro no servidor.
- `LOCAL-DASHBOARDS.md` agora distingue DSB-02 parcialmente implementado: oportunidades locais disponíveis, AGD e LST-11/vínculo ausentes, série de oportunidades DSB-03 ainda não implementada; regras de funil DSB-07/08 permanecem Proposta.

## Limites remanescentes

- Agendamentos seguem dependentes de AGD; conversão e receita por Lista dependem de LST-11/vínculo. Nenhum foi inventado ou convertido em zero.
- Séries de oportunidades por dia/mês (DSB-03) não implementadas; os funis DSB-07/08 não aprovados permanecem fora.
- Aviso de bundle Vite continua acima de 500 kB (647,60 kB reportados); esta Task não otimizou bundle.
- Esta evidência é principalmente UI com API controlada; não comprova novamente integração da rota ao banco para esta alteração visual.

## Integridade / incidente de proveniência

Manifesto do DSB-02: todos os itens passaram. O worker relata que, ao executar regressão, `tests/e2e/dashboards-sales-dsb05-06.test.mjs` sobrescreveu PNGs no pacote anterior DSB-05/06. Verificação do manifesto antigo agora falha exatamente em quatro itens:

1. `frontend/src/Dashboards.tsx` (alterado pela presente fatia)
2. `frontend/src/dashboards.css` (alterado pela presente fatia)
3. `docs/contracts/LOCAL-DASHBOARDS.md` (alterado pela presente fatia)
4. `artifacts/qa/dashboards-sales-dsb05-06-20261210/screenshots/mobile-390-vendas-popup.png` (reescrito pela regressão; o worker não preservou a versão anterior byte a byte)

Os outros itens do manifesto DSB-05, inclusive o HTML v2.6.1, continuam válidos. O manifesto e relatório históricos não foram sobrescritos/corrigidos. O pacote DSB-02 tem capturas próprias e manifesto íntegro; tratar a captura histórica mobile de DSB-05 como evidência visual inválida e, se necessária novamente, gerar em diretório novo e rastreável.

## Resultado

Aceitar DSB-02 apenas para os cartões locais autorizados e comportamento de visibilidade/teste UI desta fatia. Não declarar produção nem Dashboard completo. Nenhum commit, push, PR, deploy ou integração real.
