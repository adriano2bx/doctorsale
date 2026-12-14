# Verificação integrada local · CTT-22 · 2026-12-13

## Ambiente

- Worktree `codex/prod-readiness-local`, HEAD `87c9186561e1e519e121c334cdd944566b8a8f1e`, com alterações locais não commitadas.
- Node `v22.23.4`; PostgreSQL 16; Compose isolado `doctorsale-verify-ctt22-20261213`, porta `127.0.0.1:18342`, volumes exclusivos.
- Execução: `PATH=/home/adriano/.nvm/versions/node/v22.23.4/bin:$PATH DOCTORSALE_QA_BUILD=0 DOCTORSALE_QA_PROJECT=doctorsale-verify-ctt22-20261213 DOCTORSALE_QA_PGDATA_VOLUME=doctorsale-verify-ctt22-20261213-pgdata DOCTORSALE_QA_PRODUCT_FILES_VOLUME=doctorsale-verify-ctt22-20261213-product-files DOCTORSALE_QA_PORT=18342 sh scripts/verify-local.sh`.
- `DOCTORSALE_QA_BUILD=0` reutilizou imagens locais construídas no primeiro início desta rodada a partir do mesmo worktree; os IDs foram `sha256:7cd57c2db6d7e2115b721ebf90626c274affe64749d371e3c148cdf4f8e8c102` (API) e `sha256:661d5844421fffdf5cdf8bdb386f2875305ddf118ea002785b528d3fe4fa6daf` (web). Uma tentativa posterior de rebuild foi impedida por timeout de DNS ao registry Docker; esta execução valida as imagens já compiladas, sem alegar rebuild online.

## Resultados

- Migrations/seed idempotentes: passaram.
- Verificações PostgreSQL/menor privilégio: **92/92**.
- E2E API: **108 pass, 0 fail, 2 skips**. Os dois skips declarados: CTT-10 Saúde em Negócios e perda de fila/canal em fixture incompatível. CTT-22 contatos e empresas passou **2/2**, incluindo permissão, isolamento, upload/download/remoção.
- Acesso financeiro PRM-R10/D-31: **1/1**.
- UI CONV-39: **7/7**; concessibilidade BL-01: **3/3**; CONV-12: **1/1**; logout CONV-01/12: **10 cenários**.
- Persistência após restart: **1/1**; readiness com banco parado/recuperado: **503 → 200**; varredura de logs: **0 ocorrências**.
- Estado final do Compose QA: API/DB/web saudáveis no término da verificação; stack então parada, volumes preservados. `doctorsale-verify` e servidor de produção não foram tocados.

Evidência bruta sanitizada e capturas: `artifacts/qa/20261213T071326Z/`; hashes em `SHA256SUMS` dentro do diretório.

## Limites

Esta é uma regressão integrada local com dados sintéticos, não um release. Não verifica provider comercial, EasyPanel, carga, revisão independente, base legal/retenção, aceite da empresa nem funcionamento com dados reais. CTT-22 permanece PARCIAL e o primeiro cliente não está liberado. Sem commit, push, merge, deploy ou alteração no servidor.
