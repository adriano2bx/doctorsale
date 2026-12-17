# Guard de seed no modo customer · 2026-12-17

## Achado

`backend/src/seed.ts` já recusava `NODE_ENV=production` e exigia `DOCTORSALE_SEED=1`, mas não verificava `DOCTORSALE_DEPLOYMENT_MODE`. Um operador poderia executar o seed com `NODE_ENV=development` contra um banco configurado para customer e inserir tenants sintéticos no mesmo banco.

## Correção

O seed agora falha antes de ler segredo ou conectar ao banco quando `DOCTORSALE_DEPLOYMENT_MODE=customer`, independentemente de `NODE_ENV`. O modo evaluation/local permanece disponível segundo os controles existentes.

## Evidência e limite

Revisão estática do ramo de entrada e `git diff --check`; nenhum teste local foi executado. CI push/PR `50054856382`/`50054862993` passou 5/5 jobs cada, incluindo backend/PostgreSQL, frontend, Compose, containers/SBOM e secret scan. A suíte não tem caso dedicado para essa combinação de ambiente. A proteção de startup customer via migration 0093 e o bloqueio do slug evaluation no bootstrap continuam complementares.

Esta correção impede uma forma de inserção acidental de dados sintéticos; não é evidência de que o banco customer esteja vazio nem substitui a exigência de banco/volume isolado. Sem deploy ou alteração no servidor.
