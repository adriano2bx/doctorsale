# QA · verificação local isolada

Data: 2026-12-08 00:05:25 UTC  
Task Orca: `task_250df4f691fe` · Dispatch: `ctx_9a59b70b42c2`  
Follow-up dos casos pulados: Task `task_ed96be1604fe` · Dispatch `ctx_01d82980239e` (em andamento)

## Execução

`sh scripts/verify-local.sh` foi executado em espelho temporário do workspace, fora da raiz canônica, com segredos QA sintéticos. A configuração renderizada confirmou projeto `doctorsale-verify`, volume `doctorsale-verify-pgdata`, porta loopback 18280 e imagens próprias de QA. Nenhum arquivo do projeto canônico foi alterado pelo worker.

## Resultado

- `db-checks`: 31/31 aprovados.
- E2E principal: 82 testes, 80 aprovados, 0 falhas, 2 pulados. Os skips são os testes de isolamento Health→Business CTT-10 e de perda de escopo em canal/fila; o script não define `DOCTORSALE_TEST_DB_CONTAINER`. Ambos foram executados separadamente em API/DB descartáveis com tmpfs e passaram 3/3, ver seção seguinte. A saída direta do script ainda conserva os skips protegidos.
- Persistência após reinício de DB/API: 1/1 aprovada.
- Readiness: 503 com DB parado e 200 após recuperação.
- Varredura de logs: zero ocorrências dos padrões sensíveis conferidos.
- Seed sintético recusado em `NODE_ENV=production`, como esperado.

## Isolamento e limpeza

O worker relatou que a cópia temporária excluiu segredos do repositório e gerou segredos sintéticos próprios; nenhum valor de segredo foi preservado na evidência. Após a execução, removeu a cópia e os recursos QA criados. Readback do coordenador: nenhum container, volume, rede ou imagem `doctorsale-verify` permaneceu; os containers `doctorsale-mvp-web-1`, `doctorsale-mvp-api-1` e `doctorsale-mvp-db-1` estavam saudáveis. Migration nenhuma foi aplicada ao Compose principal.

### Follow-up dos dois skips

Em 2026-12-08 00:13 UTC, `contact-health.test.mjs` (incluindo CTT-10 em Negócios) e `scope-loss.test.mjs` foram executados em espelho temporário com PostgreSQL 16, `/var/lib/postgresql/data` em tmpfs, label `com.doctorsale.test=true`, segredos sintéticos em bind somente leitura e API em `127.0.0.1:18381`. A conexão API→DB foi confirmada pelo DNS do único banco na rede e por mudança de `org_type` observada na resposta da API. Resultado: 3/3 pass, 0 falhas, 0 skips; inclui prova CTT-10 pós-persistência já executada.

O worker removeu containers, redes, imagem e espelho. O readback do coordenador confirmou ausência de recursos `doctorsale-test` e que os IDs dos containers `doctorsale-mvp-web-1` (`f39cee110e7b`), `doctorsale-mvp-api-1` (`28333faf0708`) e `doctorsale-mvp-db-1` (`274e56bb1d23`) permaneceram iguais aos registros anteriores; volume e redes do Compose principal também permaneceram iguais. Evidência sanitizada em `artifacts/qa/2026-12-08-verify-local-specialized/`.

**Desvio de procedimento:** o relatório do worker registra que o build da imagem consultou o registro npm, apesar da proibição de rede externa na tarefa. A rede `doctorsale-test-edge` não foi marcada `internal`; a API ficou publicada só em loopback, porém o isolamento de saída não foi estabelecido. Os testes foram feitos com código e dados sintéticos, sem integrações reais, mas esta rodada não comprova execução offline. Não repetir build com download de dependências sem autorização específica.

## Evidência preservada

Resumo sanitizado em `artifacts/qa/2026-12-08-verify-local/`. Evidência original do worker: `/tmp/claude-1000/s/441711457199/scratchpad/evidence-keep/20261208T000525Z/` (gerada a partir do workspace com arquivos locais não commitados; `HEAD` observado `df75e95962545d382905c2c448c2264950f9cf36`). Os hashes do resumo estão no manifesto em `artifacts/qa/2026-12-08-verify-local/manifest.md`.

## Limites

O script direto conserva os dois skips porque não prepara o container especial com tmpfs que os testes exigem; a execução suplementar prova esses casos para esta versão do espelho. A validação cobre a versão local capturada, não uma release nem operação de produção. Integrações reais, dados reais e deploy não foram usados. O desvio de rede descrito acima impede classificar a rodada suplementar como offline.

## Revalidação integrada do snapshot local · 2026-12-11

- Execução: `scripts/verify-local.sh`, stack `doctorsale-verify`, banco `doctorsale-verify-pgdata`, arquivos `doctorsale-verify-product-files`, porta `18280`; evidência em `artifacts/qa/20261211T124349Z/`.
- Resultado: serviços `api`, `db` e `web` healthy; migrations/seed idempotentes (`applied: []`, `already_present`); db-checks 68/68; E2E principal 81 pass, 0 fail e 2 skips conhecidos; persistência pós-restart 1/1; seed recusado em `NODE_ENV=production`; readiness 503→200; varredura de logs com 0 ocorrências sensíveis. As duas jornadas que falharam na primeira tentativa passaram 19/19 após corrigir as expectativas de teste, preservando o fail-closed de perfis legados e contando valores canônicos por `systemCode`.
- Os logs/configuração brutos desse run permanecem ignorados pelo Git; apenas este resumo e hashes foram registrados. Nenhuma migration foi aplicada ao Compose principal e nenhum volume existente foi removido.
- Limites: Compose local com dados sintéticos; EasyPanel real, TLS, provedores externos, backups/restores, credenciais de produção e operação com clientes não foram verificados. O aceite global segue **parcial**; os dois skips estão cobertos pela execução suplementar histórica descrita acima.

### Reexecução após ajustes de empacotamento · 2026-12-11 13:28 BRT

- O mesmo script foi executado de novo no stack QA exclusivo. Resultado: API/banco/web healthy; db-checks 68/68; E2E 83 testes, 81 pass, 0 fail, 2 skips; persistência pós-restart 1/1; seed recusado em production; readiness 503 com DB parado e 200 após retorno; 0 ocorrências sensíveis nos logs. Evidência bruta: `artifacts/qa/20261211T132836Z/`.
- A rodada não removeu volumes nem migrou o Compose principal. O teste foi feito depois de remover da interface a referência ao caminho do arquivo de senha. O harness conv12 legado foi avaliado, segue sem uso, foi excluído do pacote Git e não é declarado funcional.
- O resultado é QA local com dados sintéticos. Não é aceite de produção e não cobre EasyPanel real, TLS, armazenamento/antimalware externo, provedores, backup/restore nem controles organizacionais de LGPD.
