# Verificação local de persistência e readiness · 2026-12-13

**Código:** worktree local `codex/prod-readiness-local`, HEAD `87c9186561e1e519e121c334cdd944566b8a8f1e`; Node 22.23.4; PostgreSQL 16 descartável.

## Resultado focal

Em projeto Compose QA exclusivo `doctorsale-verify-persist-r8-20261213`, com porta loopback 18483 e volumes próprios, migrations/seed concluíram. A jornada E2E sintética passou **14/14** e gerou fixture de contato/conversa/requisição. DB, API e web foram reiniciados; os três voltaram a healthy; o teste de persistência passou **1/1**, confirmando a busca do contato e leitura da requisição com versão 2 após o reinício. Readiness retornou **503** com DB parado e **200** após a recuperação. Scan de logs não encontrou os segredos configurados, padrões de sessão/hash ou os padrões sintéticos definidos pelo verificador.

Evidências e hashes: `artifacts/qa/20261213-persistence-r8/`; `MANIFEST.sha256` conferido. O marker que continha o telefone sintético foi apagado. Containers, imagens, redes, volumes e porta foram removidos e conferidos ausentes.

## Verificação ampla relacionada

A execução `artifacts/qa/20261213T042608Z/`, no mesmo HEAD e Node 22, registrou migrations/seed, DB checks **80/80**, E2E **84 pass / 0 fail / 2 skips**, CONV-39 **7/7**, BL-01 **2/2**, CONV-12 **1/1**, logout CONV-01/12 **10 cenários PASS** e seed recusado em `NODE_ENV=production`. O processo não produziu resumo final durante a etapa de reinício para persistência; não conto essa execução como verificador integrado completo. A etapa de persistência/readiness foi repetida focalmente no projeto R8 acima. Tentativa anterior `042436Z` parou em uma asserção do teste de logout porque o projeto de QA escolhido não seguia o prefixo permitido; não representa falha funcional.

## Limites

Este conjunto de verificações locais não prova restauração a partir de backup, carga, integração com provedor real, revisão independente, aceite da empresa, aprovação de privacidade/base legal ou prontidão para dados reais. O produto segue **não pronto para o primeiro cliente**. Não houve commit, push, deploy ou alteração em servidor/serviços existentes.
