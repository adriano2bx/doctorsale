# Regressão PostgreSQL do limitador de login · 2026-12-14

## Resultado

- Executei o teste original `backend/test/login-throttle.test.ts` em Node 22 contra o PostgreSQL 16 do projeto QA local exclusivo `doctorsale-firstclient-authz-final-20261214`; resultado TAP 8/8, sem falha ou skip (um teste HMAC e sete cenários PostgreSQL).
- A cobertura exercitou lease distribuído e concorrência, sequência de cinco falhas/bloqueio da sexta, clear por timestamp, negação de grants diretos, validação de chave/lote, teto concorrente de chaves, sweep/renovação e ausência de slug/e-mail em claro no armazenamento.
- TAP do teste original: `artifacts/qa/20261214T060554Z/login-throttle-original.tap`.
- SHA-256: `e394cf4167c0ea18acfa91ce32f1cf98e38c35cdb51b975e38b87ad6cdfc7cda`.
- A tentativa anterior de instalar dependências no container encontrou falha temporária de DNS; a execução final usou dependências Node 22 já presentes na imagem de QA. O teste leu secrets montados em modo somente leitura sem imprimi-los.

## Isolamento e encerramento

Somente o banco do Compose QA exclusivo foi iniciado para esta execução. Depois do teste, ele foi parado; os volumes sintéticos foram preservados. Não houve API/web ativa ao executar este caso, nem alteração em outros containers, no EasyPanel, no servidor ou em produção.

Este é um recorte do controle de login, não aprovação da prontidão integral ou substituto do CI GitHub. As demais verificações e gates continuam descritos em `INTEGRATED-VERIFY-FIRSTCLIENT-20261214.md`.
