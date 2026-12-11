# DSP-07 · nota de proveniência das migrações 0057 e 0058 · 2026-12-10

Registro read-only da decisão de coordenação e dos hashes. Não altera produto, banco, API nem UI.

## Decisão

- A restauração byte a byte da 0057 da rodada 1 não foi recuperável do workspace nem do transcript acessível.
- A 0057 não é mais alterada. Seu conteúdo atual é imutável após aplicação.
- O runner (`backend/src/migrate.ts`) registra apenas `version` e `applied_at`, sem checksum. Uma base que já registrou `0057_dsp_campaign_schedule_type` pula a 0057 e aplica a 0058.
- A barreira de `permanente` no banco passa a ser a migração aditiva `0058_dsp_campaign_permanent_gate.sql`.
- **Aceite formal do desvio pelo coordenador:** aceito manter a 0057 atual no hash registrado abaixo e prosseguir com a 0058, apesar de não recuperar o hash da rodada 1. A razão é que o runner versiona pela chave `version` sem checksum; o upgrade controlado prova que bases com 0057 permissiva pulam essa versão e aplicam apenas a 0058. O estado e a contagem de campanhas `permanente` do banco preexistente `doctorsale` continuam desconhecidos e não autorizo tocá-lo nesta task. Antes de qualquer migração nesse banco compartilhado, precisa haver inspeção read-only de existência de linhas `permanente` e planejamento explícito; se houver, 0058 falhará sem alterar linhas.

## Hashes (SHA-256)

| Arquivo | SHA-256 | Situação |
|---|---|---|
| `backend/migrations/0057_dsp_campaign_schedule_type.sql` (atual) | `8cd566797e02d05d3151cb3109feaa108a0c1094432389ecdce6b51ea1a0787c` | Fonte atual, não alterada |
| `backend/migrations/0058_dsp_campaign_permanent_gate.sql` | `64e16290f6d3844378a311385f5412c84a368c21363b016868e2acca6e9c0bd1` | Nova, aditiva |
| 0057 da rodada 1 (esperado) | `e315f5efd5d3907875112e826b873db47394caacefa4cbb05c183f2f6b2713c8` | **Não recuperado.** Divergência de proveniência registrada |

## Divergência explícita

- O hash `e315f5...713c8` **não** é o da 0057 atual. Nenhuma referência do projeto afirma que a 0057 atual tem esse hash.
- A 0057 da rodada 1 aceitava `permanente` no check de tipo. A 0057 atual já recusa `permanente`, mas bases que registraram a 0057 da rodada 1 não têm essa recusa.
- A 0058 cobre essas bases. Não há promessa de restauração exata da 0057 da rodada 1.

## Relação com a evidência

- Rodada 1: `artifacts/qa/dsp07-campaign-metadata-20261210/REPORT.md` (mantida sem alteração).
- Rodada 2: `artifacts/qa/dsp07-campaign-metadata-20261210/round2/REPORT.md`.
- Rodada 3: `artifacts/qa/dsp07-campaign-metadata-20261210/round3/REPORT.md`, com manifesto SHA-256 próprio.
