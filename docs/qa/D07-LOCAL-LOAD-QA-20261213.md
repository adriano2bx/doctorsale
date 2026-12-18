# D-07 — ensaio de carga local QA (2026-12-13)

## Resultado

**Aprovado para o critério local de piloto D-07.** Dez usuários sintéticos mantiveram uma busca somente de leitura por 901 segundos. A API respondeu às 9.000 requisições com HTTP 200; não houve 5xx, timeout ou outro erro. O p95 agregado foi 30,7 ms, abaixo do limite de 1.000 ms.

| Medida | Resultado | Critério | Estado |
|---|---:|---:|---|
| Usuários virtuais | 10 | 10 | Passou |
| Duração | 901 s | 900 s | Passou |
| Requisições | 9.000 | — | — |
| Respostas HTTP 200 | 9.000 (100%) | — | Passou |
| Erros 5xx | 0 (0%) | < 0,5% | Passou |
| Outros erros/timeouts | 0 | 0 esperado | Passou |
| Latência p50 | 13,4 ms | — | — |
| Latência p95 | 30,7 ms | < 1.000 ms | Passou |
| Latência p99 | 45,1 ms | — | — |
| Latência máxima | 65,5 ms | — | — |

## Método e escopo

- Executado em 2026-12-13, em contêiner auxiliar conectado exclusivamente à rede Docker da stack `doctorsale-qa-load-20261213`.
- Dez contas e registros sintéticos, em tenant de QA local; cada usuário fez uma busca de contato por segundo em `POST /api/contacts/search`.
- Não foram usados dados reais, provedores externos ou o servidor de produção.
- As imagens foram construídas a partir do worktree local em Node 22 e PostgreSQL 16; serviços API, web e DB estavam saudáveis durante a coleta.
- `artifacts/qa/20261213T085157Z/load-test.mjs` é o roteiro executado. `load-test-results.ndjson` contém os intervalos e resumo. A soma SHA-256 dos arquivos está em `artifacts/qa/20261213T085157Z/load-test-SHA256SUMS`.
- Após o ensaio, removi somente os contêineres e redes identificados com `doctorsale-qa-load-20261213`; os volumes dessa stack foram preservados. A stack `doctorsale-verify` permaneceu saudável.

## Limites

Este resultado verifica o critério de carga local definido para o piloto, para uma rota de leitura e dados sintéticos. Não mede TLS/proxy do EasyPanel, Cloudflare, tráfego de internet, carga de escrita, volume de dados de cliente, provedores externos, disponibilidade contínua ou SLA de produção. Não é autorização para uso de dados reais ou go-live.
