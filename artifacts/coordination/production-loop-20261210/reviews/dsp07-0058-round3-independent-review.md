# Revisão independente · DSP-07 rodada 3 · migração 0058 e upgrade/fail-closed · 2026-12-10

Task `task_efce3109b248`. Revisão somente leitura. Não editei código, testes, contrato, REC, PROP, mapa, estado, tracking ou banco. Não reexecutei testes, não iniciei containers, não instalei dependências, não acessei banco ou volume preexistente. A única escrita foi este arquivo.

## Parecer

**ACCEPT WITH GAPS**, restrito à fatia local: migração 0058 e evidência de upgrade/fail-closed da rodada 3.

- A migração 0058 está correta: aditiva, transacional e fail-closed, sem exclusão, conversão ou reclassificação de linhas.
- A evidência de upgrade e de falha por linha permanente é coerente com o runner e com o SQL.
- Não aceito DSP-07 como concluído. Categoria e validade seguem ausentes (`docs/contracts/LOCAL-DSP-LST.md` §10.5, linha 318).
- Não aceito produção global. DSP e prontidão global seguem parciais, sem deploy.
- Os gaps abaixo são de governança, cobertura e evidência. Nenhum invalida a 0058. Os gaps 1 a 3 devem ser fechados ou aceitos formalmente antes de a rodada ser tratada como acabada.

## Verificação reproduzível (somente leitura)

| Verificação | Resultado |
|---|---|
| `sha256sum -c MANIFEST.sha256` (dentro de `round3/`, 32 entradas) | Todas OK (o relatório da ferramenta sai em português, "SUCESSO") |
| `sha256sum -c source/SOURCE-SHA256.txt` (5 entradas) | Todas OK |
| `source/0057…sql` vs `backend/migrations/0057…sql` | Iguais: `8cd566797e02d05d3151cb3109feaa108a0c1094432389ecdce6b51ea1a0787c` |
| `source/0058…sql` vs `backend/migrations/0058…sql` | Iguais: `64e16290f6d3844378a311385f5412c84a368c21363b016868e2acca6e9c0bd1` |
| `source/dsp07-campaign-schedule-migration.test.ts` vs `backend/test/…` | Iguais: `8360d643403fad75a09d04d81fb9fadb4f039096a88cfdbf54cf4cbc686b16cf` |
| `source/dsp07-upgrade-check.mjs` vs `backend/scripts/…` | Iguais: `5cd460ac3ec493d00866a2e88674e43f380886bda6eb9537e23f3d6bc524dd75` |
| `source/LOCAL-DSP-LST.md` vs `docs/contracts/…` | Iguais: `5feb53f97e91b2f02f44d5876c5f8e0611f026b3bd18667b2e15663c5e3ecbe3` |
| `backend/src/migrate.ts` | Sem cópia de referência no pacote. Hash atual `940b04146f3bd379d155ded97d45fcc365a5bacea19733574ad0a79eb713febf`. O repositório não tem baseline rastreado (árvore `backend/` não rastreada), então "não alterado" não é verificável aqui |
| Busca do texto permissivo da 0057 da rodada 1 em toda a árvore | Nenhuma cópia da migração. Só aparece no script (string de simulação) e em código de aplicação |
| `evidence/db/schema-migrations-fresh.txt` | 58 versões, de `0001` a `0058` |
| `evidence/db/schedule-constraints-fresh.txt` | Dois checks: o de tipo da 0057 (`pontual`, `recorrente`) e `schedule_type <> 'permanente'` da 0058 |
| `evidence/upgrade/upgrade-check.json` | `pass: true`. Cenário A e B com todos os checks `true`. `upgrade-check.stderr.txt` com 0 bytes |
| `evidence/logs/*.exit` | Presentes só para backend (suíte, typecheck, build) e frontend (typecheck, build). Todos `0` |
| Logs TAP de backend | Run 1: 791 testes, 784 pass, 7 skipped (`backend-full-suite-run1-login-skipped.txt`). Run 2: 791 pass, 0 skipped (`backend-full-suite.txt`). Os 7 casos PostgreSQL do login-throttle aparecem sem `# SKIP` na run 2 |
| `ui-dispatches-lst-company-audience.txt` | `# fail 1`: caso LST-05 "prévia com filtro de empresa…" com `error: 'Não foi possível clicar em .dsp-item Lista com filtro salvo'` |
| `ui-dispatches-lst-company-audience-rerun.txt` | `# pass 7`, `# fail 0` |

## Separação: implementação fonte, execução e limites

- **Implementação fonte (verificada por leitura e hash):** `0058_dsp_campaign_permanent_gate.sql` (linhas 8–21 bloco `DO`; linhas 23–25 `ALTER TABLE … ADD CONSTRAINT … CHECK (schedule_type <> 'permanente')`); `src/migrate.ts` (uma transação por migração, versões já registradas são puladas, sem checksum); `dsp07-upgrade-check.mjs`; teste de migração.
- **Execução (verificada por logs e JSON, não reexecutada):** fresh 0001–0058, cenários A e B, focais, suíte, builds, E2E.
- **Limites (declarados no relatório e no contrato):** categoria e validade ausentes; sem envio nem scheduler; permanente indisponível localmente; navegador com fixtures sintéticos; banco preexistente `doctorsale` não tocado; sem commit.

## Achados priorizados

### 1. Critério de aceite da 0057 não cumprido; desvio registrado como decisão de coordenação (alta, governança)

- A spec `artifacts/coordination/production-loop-20261210/specs/dsp07-migration-immutability-followup-20261210.md` exigia, no requisito 1 e no aceite, restaurar a 0057 ao hash `e315f5efd5d3907875112e826b873db47394caacefa4cbb05c183f2f6b2713c8` e validá-lo antes e depois.
- A rodada 3 não cumpre isso. A 0057 atual é `8cd566797e02d05d3151cb3109feaa108a0c1094432389ecdce6b51ea1a0787c`, e a restauração foi declarada não recuperável.
- A spec `specs/dsp07-permanent-gate-migration-20261210.md` (linhas 3–5) registra o desvio como "Decisão de coordenação". Não posso verificar quem decidiu nem quando. O texto da spec é a única evidência disso.
- Origem do problema: a rodada 2 alterou uma 0057 que já tinha sido aplicada no banco `doctorsale` (`round2/REPORT.md`, linha 63). Esse banco ainda registra a 0057 permissiva da rodada 1 (`dsp07-campaign-metadata-20261210/REPORT.md`, linha 31). A 0058 neutraliza o efeito, mas não reverte a alteração.
- **Ação:** o coordenador deve registrar aceite formal do desvio de hash. A nota `reviews/dsp07-migration-provenance-note.md` é adequada como registro, mas não substitui essa aceitação.

### 2. Banco `doctorsale` preexistente ainda sem decisão (alta, pendência aberta)

- Pela regra da task, o banco não foi acessado, o que é correto. Continua registrando a 0057 permissiva e não tem a 0058.
- Quando a 0058 for aplicada a ele, o comportamento é o esperado: se houver linha `permanente`, a migração recusa com erro explícito. Mas ninguém verificou se há linhas `permanente` nele. Não tenho como verificar isso.
- **Ação:** a coordenação precisa decidir antes de qualquer migração desse banco (verificação somente leitura de contagem, depois aplicação ou não). O relatório deixa isso explícito, o que está certo.

### 3. Cobertura do upgrade abaixo do que a spec pedia: default `pontual` não provado (média)

- A spec de imutabilidade (requisito 3) exigia provar "o valor legado default pontual".
- O cenário A de `backend/scripts/dsp07-upgrade-check.mjs` insere a linha legada com `schedule_type` explícito `'pontual'` (insert "Campanha legada sintética", no bloco "Cenário A"). Não verifica backfill nem default de linha que não informa o tipo.
- A rodada 2 tinha backfill (`round2/REPORT.md`, linha 42). A rodada 3 perdeu essa cobertura.
- **Ação:** acrescentar ao cenário A um insert sem `schedule_type` (ou um caso de backfill) e registrar a execução, ou registrar a lacuna como gap aceito.

### 4. LST-05: a falha intermitente tem uma causa provável no próprio teste, não tratada no relatório (média)

- O relatório descreve a falha como "clique sob carga" e diz que não houve investigação. A leitura do código sugere outra causa, que é inferência e não está provada:
  - `tests/e2e/dispatches-lst-company-audience.test.mjs:130`: `openLists` espera apenas `#lists-title`, não os itens da lista.
  - A lista vem de `GET /api/lst/lists`, assíncrono (fixture em `dispatches-lst-company-audience.test.mjs` linhas 101–104).
  - O caso LST-05 (linha 244) chama `page.click('.dsp-item', 'Lista com filtro salvo', …)` sem `waitFor` prévio do item.
  - `tests/e2e/ui-harness.mjs:188` faz um único clique, sem espera, e lança "Não foi possível clicar em …". A mensagem do log é exatamente essa.
- Conclusão: o padrão do log é compatível com uma corrida entre renderização e clique no próprio teste. Isso não é prova. A reexecução verde também não prova ausência de flake.
- O diagnóstico previsto em `specs/diagnose-lst05-ui-flake-20261210.md` ainda não tem entregável em `reviews/`. Existe apenas o diretório `reviews/lst05-flake-runs/` (run-01 a run-10, criados entre 17:27 e 17:28). Não avaliei esses arquivos, porque pertencem a outra tarefa e não estão no pacote da rodada 3.
- **Ação:** antes de tratar o flake como aceito, concluir o diagnóstico. A correção provável é um `waitFor` do item antes do clique no caso LST-05. Não a apliquei, porque a revisão é somente leitura.

### 5. Evidência de exit incompleta (baixa)

- Não há arquivos `.exit` para as suítes focais, as UI, o E2E LST-05 nem o `upgrade-check`. Os exits "1" e "0" desses comandos aparecem só na tabela do `REPORT.md` (§4). O TAP dos logs é coerente com essa tabela (`# fail 1` no LST-05), mas o exit em si não foi capturado.
- O `upgrade-check.json` não registra o exit do processo. Só `pass: true`.
- O log `backend-full-suite.txt` não tem cabeçalho com comando ou variáveis de ambiente. A afirmação "com variáveis" da run 2 não se verifica só pelo log. A troca de `SKIP` por `ok` nos casos PostgreSQL é consistente com ela.
- O log `schema-migrations-fresh.txt` não identifica o nome do banco (`dsp07r3_fresh`).

### 6. Script de upgrade: operação destrutiva com nomes fixos e sem limpeza em falha (baixa)

- `backend/scripts/dsp07-upgrade-check.mjs` executa `DROP DATABASE IF EXISTS … WITH (FORCE)` em nomes fixos (`dsp07r3_upgrade`, `dsp07r3_failclosed`; linhas 24–25 e 54/65). A única barreira é o host ser `127.0.0.1` ou `localhost`. Não há verificação de dono ou de rótulo. Se um banco com esse nome existir em servidor local, será apagado sem aviso.
- Não há `try/finally`. Uma falha no meio deixa os bancos de teste criados.
- Os cenários não rodam em `npm test`. O próprio teste declara que eles ficam fora da suíte (`backend/test/dsp07-campaign-schedule-migration.test.ts`, linhas 6–7). Não há proteção de regressão no pipeline.
- O script depende de o papel `doctorsale_migrator` já existir no cluster, e isso não está documentado no cabeçalho.
- **Ação:** registrar a pré-condição, exigir que o nome não exista antes de criar, e adicionar limpeza em `finally`.

### 7. Contrato §11.6 com parágrafo corrompido (baixa, documental)

- `docs/contracts/LOCAL-DSP-LST.md`, linha 402. Depois de "…DSP e prontidão global parciais." aparece "teste de API de `PUT permanente` (409, revisão e tipo preservados); aviso explícito de simulação única…", que é texto da rodada 2 colado no meio da frase. O trecho não se sustenta sozinho.
- **Ação:** reescrever o parágrafo separando rodada 2 e rodada 3.

### 8. Concorrência na 0058 (nota, sem ação obrigatória)

- O `DO` conta linhas `permanente` antes do `ALTER`, na mesma transação. Se uma linha `permanente` for confirmada entre a contagem e o `ALTER`, o `ADD CONSTRAINT` (que valida todas as linhas sob lock de tabela) falha com `23514` genérico, sem a mensagem explícita, e reverte. A proteção se mantém. Só a mensagem pode variar.
- O runner executa sob `pg_advisory_lock(70110001)`, o que reduz a janela de corrida entre execuções do runner, mas não bloqueia escrita da aplicação.

## O que está correto (confirmado)

- A 0058 é aditiva. Não há `DELETE`, `UPDATE` nem conversão de dados. A recusa é feita por `RAISE EXCEPTION … USING ERRCODE = 'check_violation'` antes do `ALTER`, dentro da transação que o runner abre para cada migração (`migrate.ts`, linhas do loop de `listMigrations`).
- No cenário B, o JSON confirma: saída 1, mensagem explícita, snapshot idêntico antes e depois, linha `permanente` preservada, 0058 não registrada, check não criado. A reaplicação após resolução simulada aplica somente 0058.
- No cenário A, o JSON confirma: o runner aplica somente 0058, a linha legada permanece igual, INSERT e UPDATE com `permanente` recebem `23514`, 0057 registrada uma vez, segunda execução não aplica nada.
- O contrato §3.2.1 (linhas 128–132), a linha da tabela §3.2 (linha 141) e §10.3 (linha 308) estão coerentes com a 0058. Não encontrei referência remanescente afirmando que a 0057 atual bloqueia `permanente`.
- O relatório declara limites, não afirma aceite de DSP nem de produção e identifica a divergência de hash sem prometer restauração.

## Ações recomendadas, em ordem

1. Coordenador registra aceite formal do desvio de hash da 0057 (achado 1).
2. Decidir o tratamento do banco `doctorsale` antes de qualquer migração dele (achado 2).
3. Fechar a cobertura do default `pontual` no upgrade, ou registrar como gap aceito (achado 3).
4. Concluir o diagnóstico do LST-05 antes de aceitar o flake (achado 4).
5. Corrigir o §11.6 e capturar exits faltantes, nesta ordem ou junto com o próximo ciclo (achados 5 e 7).
6. Endurecer o script de upgrade (achado 6).

## Limites deste parecer

- Não reexecutei nada. As conclusões sobre o comportamento vêm de leitura do código, verificação de hashes e análise dos logs e JSON.
- Não avaliei o banco `doctorsale`, os containers nem o volume, por proibição da task.
- Não avaliei `reviews/lst05-flake-runs/`, que pertence à tarefa de diagnóstico.
- Categoria e validade permanecem ausentes. Nada aqui autoriza envio, scheduler, deploy ou declaração de DSP-07 completo.
