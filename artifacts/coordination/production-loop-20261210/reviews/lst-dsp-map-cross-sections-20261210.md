# Correção de seções cruzadas do mapa LST/DSP · 2026-12-10

Origem: `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-docs-consistency-20261210.md`, seção 6 (duas inconsistências fora do escopo anterior). Task `task_5f4ffb601f67`.

## 1. Resultado

- Corrigidas duas inconsistências em `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`: a linha 13 da tabela 4.1 (Configurações) passou de GATED para PARCIAL, mantendo os gates de envio real e landpage; as linhas de Listas Inteligentes e Central de Disparos da tabela 5.3 deixaram de ser AUSENTE e passaram a listar as chaves presentes em `backend/src/permissions.ts`, com as ausentes identificadas.
- Nenhuma outra seção foi alterada. Seções 3.6 e 3.7, REC, PROP, contratos, mockup, status de módulo e permissões de runtime permanecem como estavam.
- Nenhum código ou teste foi alterado. Não houve instalação, execução de testes, deploy, commit, push ou chamada externa.

## 2. Verificação antes de editar

- Seções 3.6 e 3.7 conferidas: continuam "Implementação local parcial" (15 PARCIAL, 5 AUSENTE, 7 GATED nas 27 linhas LST/DSP, conforme o próprio mapa, seção 11). Não foram editadas.
- `frontend/src/App.tsx:177` não é mais a linha de "Em construção" de Central de Disparos. Hoje `App.tsx:187` e `:188` montam `ListasInteligentes` e `CentralDisparos`. A linha que ainda mostra "Central de Disparos" como "Em construção" é `App.tsx:330`.
- `frontend/src/shell.tsx:55` (`listas`) e `:60` (`disparos`) têm `implemented: true`.
- `backend/src/permissions.ts`: `lst.view`, `lst.manage`, `lst.publish` (linha 19; rótulos nas linhas 72–74); `dsp.view`, `dsp.manage`, `dsp.launch`, `dsp.pause`, `dsp.end`, `dsp.report`, `dsp.approve_volume`, `dsp.recipients.view` (linha 20; rótulos nas linhas 75–82).
- Rótulos de PROP §3.5 conferidos (`docs/product/proposta-configuracoes-e-permissoes.md`, linhas 167–177): Listas ✔ visualizar, criar e disparar, encerrar oferta; ➕ editar e duplicar, aprovar acima do limite, ver resultados e pedidos, exportar. Central ✔ visualizar módulo, detalhes, criar; ➕ aprovar acima do limite, pausar e cancelar, exportar, ver destinatários, agentes de IA de campanha.
- Rotas em `docs/contracts/LOCAL-DSP-LST.md` §3.1 (Listas) e §3.2 (Campanhas), e gate de volume em §7.
- QA referenciada: `artifacts/qa/lst05-company-audience-20261210/REPORT.md` e `artifacts/qa/dsp03-closeout-20261210/REPORT.md` existem. Os números não foram reexecutados.

## 3. Alterações em `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`

| Local | Antes | Depois |
|---|---|---|
| Tabela 4.1, linha 13 (linha 388) | GATED; evidência "`App.tsx:177`, Em construção" | PARCIAL; evidência: telas em `frontend/src/Dispatches.tsx`, ligadas em `App.tsx:187`–`:188` e `shell.tsx:55`/`:60` (`implemented: true`), API em `backend/src/dsp-lst.ts`, simulação que não envia; QA focal citada; `App.tsx:330` registrado como inconsistência. Gates: BL-08, BL-10; LST-09 e contrato §10.2 (landpage e rota com token); LST-06/10/11/13 e DSP-09/10; e-mail em massa (PROP C-03). |
| Tabela 5.3, Listas Inteligentes (linha 455) | AUSENTE; BL-01 | PARCIAL. Presentes: `lst.view` (visualizar), `lst.publish` (criar e disparar; encerrar), `lst.manage` (editar e duplicar, rótulo ➕). Ausentes sem chave: aprovar acima do limite (`dsp.approve_volume` é só da Central), resultados e pedidos, exportar. Gate: BL-01; LST-11 e envio real GATED (BL-08, BL-10). |
| Tabela 5.3, Central de Disparos (linha 457) | AUSENTE; BL-01 | PARCIAL. Presentes: `dsp.view`, `dsp.manage`, `dsp.pause` (➕), `dsp.approve_volume` (➕, sem rota), `dsp.recipients.view` (➕). Ausentes sem chave: exportar; cancelar como ação própria (`dsp.end` cobre só encerrar). Gate: BL-01; aprovação acima do limite sem rota (contrato §7); envio real GATED (BL-08, BL-10). |

Referências de linha ao catálogo, que foram conferidas: `backend/src/permissions.ts:19` e `:20`; rótulos em `:72`–`:74` (LST) e `:75`–`:82` (DSP).

Preservado: todos os rótulos ✔ e ➕ de PROP §3.5 e de REC; a classificação "Proposta"/"Sugestão" e a marcação de decisão delegada do catálogo; a classificação de 3.6 e 3.7.

## 4. Verificação

- `git diff --check`: saída vazia, código 0 (repositório inteiro). Observação: `docs/qa/` é não rastreado no momento, então esse comando não cobre o arquivo editado.
- Verificação complementar de espaço final no arquivo editado: `grep -c ' $'` = 0; sem tabulações introduzidas (`grep -c $'\t'` = 0).
- Diff com a cópia prévia confirma três linhas alteradas (388, 455, 457) e nenhuma outra.
- Hash depois da edição de `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`: `18b0ab642e06880123d9c213a90f5b2322859e661f187f1d69c98dd2835f15f1` (antes: `59908ecd0dde444d6962c3e8a61d4b3d795c0304cad9ebeb0953f3c1816b8f88`).

## 5. Limites

- PARCIAL nas linhas de LST/DSP significa existência local de parte da funcionalidade e de chaves de permissão. Não significa envio real, landpage, rota pública com token, aceite de módulo ou permissão aplicada a todas as rotas.
- Chaves ➕ (`lst.manage`, `dsp.pause`, `dsp.approve_volume`, `dsp.report`, `dsp.recipients.view`) estão no catálogo com a marcação da proposta. Nenhuma foi promovida a aprovada.
- `dsp.approve_volume` existe como chave, mas não há rota nem limiar normativo (contrato §7). Permanece gated.
- Não foi verificado se "cancelar" de Central de Disparos deve ser uma chave separada de `dsp.end`. Isso depende de decisão (BL-01).
- Não foi verificado horário comercial para disparos (linha 13, NÃO VERIFICADO).
- Fora do escopo e não alterados:
  - Tabela 5.3, "Medida objetiva" (`permissions.ts:7-19`, "19 chaves"): está defasada, porque o catálogo atual tem muito mais chaves (`products.*`, `flow.*`, `dashboard.view`, `conv.chat` etc.).
  - `frontend/src/App.tsx:330`: "Central de Disparos" com "Em construção" enquanto `shell.tsx:60` tem `implemented: true`. Deve ser tratado em task de código.
  - Tabela 5.3 para Produtos, Flows e Dashboards: não reconciliada nesta task.
  - Seções 6.2 (BL-01) e 9: não auditadas.

## 6. Arquivos alterados

- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` (linhas 388, 455 e 457).
- `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-map-cross-sections-20261210.md` (este relatório, criado).
