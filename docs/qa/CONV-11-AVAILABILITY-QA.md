# CONV-11 · disponibilidade nos destinos de transferência

**Status:** fatia local implementada e validada em ambiente descartável.  
**Data:** 2026-12-07 (America/Sao_Paulo).  
**Orca:** Run `run_8c06d8510992`; implementação Task `task_ceaddfacb962` / Dispatch `ctx_e1ddc061533b`; fixture Task `task_7e228e956e29` / Dispatch `ctx_e12ea11a06a6`; execução Task `task_802061c63dd5` / Dispatch `ctx_ca1fbfe4b6b2`.

## Mudança

`GET /api/conversations/:id/transfer-targets` agora inclui `availability` (`available`, `paused` ou `offline`) para cada agente elegível. O backend lê apenas `user_id` e `availability` de `agent_presence`, no tenant atual; ausência de linha resulta em `offline`. O estado de presença não altera a elegibilidade. `pause_reason` e `pause_started_at` não são consultados nem devolvidos.

O teste focal preserva o caso negativo de perfil sem `conv.transfer`. Para os cenários positivos, concede a permissão temporariamente ao perfil Master de `clinica-demo` apenas no PostgreSQL descartável e restaura a linha ao final. A permissão não foi adicionada à matriz nem às migrations do produto.

## Execução e evidência

- PostgreSQL descartável `doctorsale-test-*`, com label `com.doctorsale.test=true`, diretório de dados em tmpfs, sem volumes persistentes e secret em bind mount somente leitura.
- API local em `127.0.0.1:18280`; imagem local existente, sem build nem pull. O backend atualizado foi compilado com `tsc` já instalado e montado read-only; migrations 0001–0030 e seed sintético foram aplicados somente ao banco temporário.
- `node --test --test-concurrency=1 tests/e2e/conversation-transfer-availability.test.mjs`: **12/12 aprovados**, 0 falhas, 0 skips.
- Backend: typecheck/build local aprovado e unitários **17/17** (relato e comandos do worker de implementação).
- `node --check tests/e2e/conversation-transfer-availability.test.mjs` e `git diff --check`: aprovados.
- Cleanup verificado: containers e rede do teste removidos; nenhum volume persistente criado. Os containers principais `doctorsale-mvp-web-1`, `doctorsale-mvp-api-1` e `doctorsale-mvp-db-1` permaneceram saudáveis; `/api/health/ready` na porta 18080 retornou 200. Nenhuma migration ou permissão foi aplicada ao Compose principal.
- Logs sanitizados: [manifesto](../../artifacts/qa/2026-12-07-conv11-availability-run-8c06d8510992/manifest.md) e [saída focal](../../artifacts/qa/2026-12-07-conv11-availability-run-8c06d8510992/reports/focal.txt).

## Limites

- A validação é da fatia local nesta árvore de trabalho; não constitui release ou aceite de produção.
- A suíte de regressão adjacente do primeiro ensaio não é considerada evidência válida: um grant manual temporário ainda estava ativo e afetou testes que verificam o padrão sem `conv.transfer`; a checagem estática de UI/CSP também não corresponde ao harness API-only. O ensaio focal final usou o fixture autocontido e passou 12/12.
- Permanecem fora deste teste: transferência efetiva para agente pausado/offline, fila inativa, atribuição exigida pelo POST versus leitura de destinos, integrações reais, cargas, observabilidade central e deploy. Esses itens não foram alterados nem promovidos a requisito por esta fatia.
- CTT-01/03 seguem em revisão de escopo. A proposta “Meus / Meu grupo / Todos” para Contatos não foi aprovada nem implementada; a busca atual aplica tenant/RLS e `contact.read`. A decisão de produto está pendente.
