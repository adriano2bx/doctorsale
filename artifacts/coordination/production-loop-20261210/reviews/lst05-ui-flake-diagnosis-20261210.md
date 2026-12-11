# Diagnóstico do flake LST-05 no navegador · rodada 3 DSP-07 · 2026-12-10

Escopo: somente leitura do E2E `tests/e2e/dispatches-lst-company-audience.test.mjs`, do harness `tests/e2e/ui-harness.mjs`, dos componentes de Listas em `frontend/src/Dispatches.tsx` e dos dois logs da rodada 3. Nenhum arquivo de fonte, teste, manifesto, contrato, REC, PROP, estado, tracking ou banco foi alterado. Não houve Compose, container, API, banco ou dependência instalada. Os logs das 10 execuções desta análise estão em `artifacts/coordination/production-loop-20261210/reviews/lst05-flake-runs/`.

## Veredito

- **Não reproduzido.** Em 10 execuções seriadas do arquivo E2E, todas tiveram 7/7 (0 falhas). O critério de parada "reproduzir a falha duas vezes" não foi atingido. Isso **não prova ausência de flake**: 10 execuções verdes em uma máquina sem carga controlada não excluem uma corrida que depende de tempo.
- **Causa provável (inferência, não reproduzida):** condição de corrida no próprio teste. O caso "prévia com filtro de empresa…" clica em `.dsp-item` sem esperar que a lista seja carregada pelo `GET /api/lst/lists`. O clique pode ocorrer antes da renderização dos itens.
- **Recomendação:** adicionar uma espera explícita por `.dsp-item` com o texto `Lista com filtro salvo` antes do clique. Nenhuma alteração foi feita.

## 1. Ambiente e versões (observado)

| Item | Valor |
|---|---|
| Node | v22.23.4 |
| npm | 10.9.9 (não usado; nenhuma dependência instalada) |
| Chrome (usado pelo harness via CDP) | Google Chrome 156.0.8078.79 em `/usr/bin/google-chrome` |
| Build de UI | `frontend/dist/index.html` presente, mtime 2026-12-10 17:22; não reconstruído |
| Arquivo E2E e harness | untracked no git (`??`), iguais aos da rodada 3 |
| Carga da máquina antes das execuções | processos Firefox ESR (~87% CPU), Orca e agentes Claude em execução. A carga não foi zerada nem controlada, e não é a carga da rodada 3, que a `REPORT.md` diz ser a suíte backend em paralelo |

## 2. Comandos executados

```sh
# Repetido 10 vezes, em série, cada uma com saída em lst05-flake-runs/run-NN.txt
node --test tests/e2e/dispatches-lst-company-audience.test.mjs
```

Não houve execução em paralelo com outra suíte. Não foram executadas as suítes backend nem outros E2E.

## 3. Resultados

### 3.1 Execuções desta análise (10 seriadas)

| Execução | Exit | pass/fail | Duração do caso "prévia com filtro" (ms) |
|---|---|---|---|
| 01 | 0 | 7/0 | 390 |
| 02 | 0 | 7/0 | 380 |
| 03 | 0 | 7/0 | 377 |
| 04 | 0 | 7/0 | 376 |
| 05 | 0 | 7/0 | 382 |
| 06 | 0 | 7/0 | 370 |
| 07 | 0 | 7/0 | 371 |
| 08 | 0 | 7/0 | 435 |
| 09 | 0 | 7/0 | 380 |
| 10 | 0 | 7/0 | 378 |

Duração total de cada arquivo: entre 3,6 s e 4,1 s.

### 3.2 Logs da rodada 3 (observados, sem reexecução)

| Log | Resultado | Detalhe relevante |
|---|---|---|
| `ui-dispatches-lst-company-audience.txt` | 6/7, exit 1 | Caso 4 "prévia com filtro…" com `not ok`, erro `Não foi possível clicar em .dsp-item Lista com filtro salvo`, duração 249 ms. A falha é no clique (`ui-harness.mjs:188`), na linha 244 do teste. |
| `ui-dispatches-lst-company-audience-rerun.txt` | 7/7, exit 0 | Mesmo arquivo, sem alteração entre as execuções (a `REPORT.md` não registra mudança de código). |

Observação: no log da falha, o caso 4 durou 249 ms. Nas 10 execuções desta análise, o mesmo caso durou entre 370 e 435 ms. A falha terminou mais cedo, o que é compatível com um clique que não encontrou o elemento porque a lista ainda não tinha sido renderizada (observado; a interpretação é inferência).

## 4. Análise (observação versus inferência)

### Observado no código

1. `openLists()` (linhas 87–131 do teste) termina após `waitFor` de `#lists-title`. Esse título é um `<h2>` fixo, renderizado pelo componente antes de qualquer resposta de API (`frontend/src/Dispatches.tsx:684`).
2. Os itens `.dsp-item` só existem depois que `loadLists` recebe `GET /api/lst/lists` e chama `setLists` (`Dispatches.tsx:417–427`, renderização em `Dispatches.tsx:717`). Antes disso, a tela mostra "Carregando listas…" ou nada.
3. O caso 4 (linhas 237–244) faz `openLists({ seed, audienceFail })` e, sem nenhuma espera intermediária, executa `page.click('.dsp-item', 'Lista com filtro salvo', { exact: false })`. É o único caso do arquivo que clica em `.dsp-item` sem um `waitFor` antes. Os demais casos esperam o elemento antes de clicar ou preencher (por exemplo, a espera por "Gerente Sintético Um" antes de marcar o checkbox, linha 161 e seguintes).
4. `Page.click` (`ui-harness.mjs:174–189`) não espera: avalia uma única vez `querySelectorAll` e lança erro se o elemento não existir naquele instante.
5. O harness responde às chamadas `/api/*` por CDP `Fetch.requestPaused`, de forma assíncrona. A ordem entre a resposta de `/api/lst/lists` e o clique depende do escalonamento do Chrome e do Node. Sob carga, a resposta pode atrasar.

### Inferido (não reproduzido)

- **Causa provável:** a corrida descrita nos itens 1–5. O teste assume que a lista está pronta quando só o título está. Com carga na máquina (como registrado na rodada 3), o `GET` pode terminar depois do clique, e a falha aparece no caso 4 e não nos demais, porque só ele depende de um item já presente.
- **Por que não reproduziu aqui:** nas 10 execuções, o `GET` provavelmente terminou antes do clique porque a máquina estava com folga relativa; não foi medido o intervalo entre eles. Isso é inferência.
- **Carga da rodada 3:** a `REPORT.md` afirma que a suíte backend rodava em paralelo. Os logs não têm marcação de tempo, então essa simultaneidade não pode ser confirmada a partir dos arquivos. Se for verdadeira, reforça a hipótese de corrida, mas não a comprova.
- **Descartado como causa principal, com base na leitura:** seletor ambíguo (o `exact:false` pode casar com outro item, mas só há um item com esse nome no fixture); fixture de lista inconsistente (o `seed` é sempre aplicado antes da abertura da tela); mudança de ordenação (não há ordenação no fixture nem no componente para esses itens).

## 5. Recomendação (não aplicada)

1. **Correção mínima no teste:** antes do clique do caso 4, esperar pelo item, no mesmo padrão dos demais casos do arquivo:

   ```js
   await page.waitFor('[...document.querySelectorAll(".dsp-item")].some((b) => b.textContent.includes("Lista com filtro salvo"))', { label: 'lista com filtro salvo' });
   await page.click('.dsp-item', 'Lista com filtro salvo', { exact: false });
   ```

2. **Verificação após a correção:** executar o arquivo em série 20 vezes, com registro de cada resultado, e uma rodada com carga controlada e declarada (por exemplo, a suíte backend em paralelo, como descrito na rodada 3), sempre fora de execução concorrente acidental. Só depois disso tratar o flake como fechado.
3. **Padrão a revisar, fora do escopo deste diagnóstico:** `page.click` do harness não espera o elemento. Vários outros E2E (por exemplo `contact-list-create-flow.test.mjs`, `dispatches-pagination-ui.test.mjs`, `dispatches-campaign-type-ui.test.mjs`, `products-lifecycle-ui.test.mjs`, entre outros, cerca de 20 arquivos clicam em `.dsp-item` ou `.nav`) podem ter o mesmo risco. Não foram lidos um a um; recomenda-se uma varredura. Uma correção mais ampla seria fazer `click` aguardar o seletor por um tempo limitado, o que muda o harness compartilhado e precisa de aprovação própria.
4. **Não tratar como resolvido** apenas com a execução verde desta análise. A evidência de série verde é fraca para um flake de corrida.

## 6. Limites

- Nenhuma execução reproduziu a falha; a causa é inferência a partir do código e dos logs.
- Não foi possível medir o intervalo real entre a resposta de `/api/lst/lists` e o clique, porque isso exigiria instrumentar o teste, o que está fora do escopo.
- Os logs da rodada 3 não têm marcação de tempo e não permitem confirmar a simultaneidade descrita na `REPORT.md`.
- Chrome 156 e Node 22.23.4 foram os da máquina; a falha original pode ter ocorrido em outro ambiente, com outra versão. Não foi verificado.
