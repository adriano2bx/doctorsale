# DSP-02 · métricas por canal · QA local · 2026-12-13

## Escopo

Agregados da organização para WhatsApp, Telegram e e-mail em massa; autorização por `dsp.report`; interface deixa explícito que simulações não foram enviadas. Nenhum provedor ou serviço externo foi conectado.

## Evidência

- `scripts/verify-local.sh` em `doctorsale-dsp02-qa-20261213`, porta `18453`, sub-redes exclusivas `10.254.252.0/24` e `10.254.253.0/24`. Build OCI API/web aprovado; DB checks 100/100; E2E 113 pass, 0 falhas, 2 skips declarados; focais incluíram C-11 1/1, CTT-19 7/7, CTT-27 1/1, CTT-28 12/12 e CONV-39 7/7; persistência 1/1; readiness 503 com DB parado e 200 após retorno; log scan 0.
- A rota autenticada `/api/dsp/metrics/by-channel` respondeu 200 com escopo `organization_all_time`, `notSent: true`, os três canais e métricas de provedor nulas.
- Read-back autenticado em duas organizações: A recebeu uma campanha fixture própria; B recebeu zero campanhas; um agente de B sem `dsp.report` recebeu 403. A fixture sintética foi removida após a checagem.
- `tests/e2e/dsp-metrics-by-channel-ui.test.mjs`: 2/2. Chrome confirmou os três cartões, os rótulos “simulações locais · não enviadas” e que, sem `dsp.report`, não se renderizam cartões nem se chama a rota.
- TypeScript do frontend passou e build Vite passou para diretório descartável `/tmp/doctorsale-dsp02-dist-20261213` (`--configLoader runner`). O build local padrão não pôde sobrescrever `frontend/dist` por propriedade root preexistente; a imagem OCI foi compilada pelo próprio verificador e o smoke usou a build descartável. Nenhuma permissão foi alterada.
- A suíte focada `backend/test/dsp-lst.test.ts` não foi executada nesta rodada: `backend/node_modules/tsx` está vazio e instalar dependências não foi autorizado. Seu teste de integração adicionado tem cobertura correspondente ao read-back HTTP/DB manual acima.
- Artefatos integrados: `artifacts/qa/20261213T210424Z/`. Após os testes, somente a stack Compose QA com nome exato foi parada; volumes e artefatos preservados. Nenhum outro serviço foi parado ou removido.

## Resultado e limites

DSP-02 passa de AUSENTE para PARCIAL. O critério local de agregados por canal foi implementado e verificado; entrega, leitura, cliques, respostas, conversões, falhas e custo dependem de eventos de provedor e permanecem indisponíveis. Não há aceite de cliente, integração real, dados reais, release, deploy ou alteração de servidor nesta evidência.
