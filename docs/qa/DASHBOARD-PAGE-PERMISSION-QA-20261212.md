# QA · permissão por página de Dashboard · 2026-12-12

## Escopo

Validar migration 0064 e autorização backend das páginas presentes no runtime: Visão rápida, Atendimento e Vendas. Não inclui página futura, exportação, controle financeiro novo, UI completa ou liberação de produção.

## Execução

- Node `v22.23.4`; PostgreSQL `16-alpine` em container único temporário, nome exclusivo `doctorsale-dash64-final-20261212`, porta `127.0.0.1:55466`, banco em tmpfs.
- Migrations `0001`–`0064` aplicadas do zero pelo bootstrap. Senhas aleatórias em arquivos temporários com modo `0600`; container `--rm`, encerrado após o teste; diretório temporário removido.
- Suítes `dashboards.test.ts`, `dashboards-sales.test.ts`, `dashboards-opportunity-series.test.ts` e `dashboards-funnel.test.ts`: **150 testes, 150 pass, 0 fail, 0 skip**.
- Caso de acesso: perfil com `dashboard.quick.view` e `flow.view`, sem `dashboard.sales.view`, mantém acesso ao resumo de oportunidades exibido na Visão rápida e recebe 403 ao consultar ranking da página Vendas.
- Typecheck backend e typecheck frontend aprovados; build web Vite aprovado (bundle de entrada 255,73 kB minificado/79,45 kB gzip; chunks abaixo de 100 kB). As dependências frontend vieram de worktree existente com `package-lock.json` idêntico (SHA-256 `1fe6efae5edeef62e41eee59ff7fff97804ff482b51a10e80510f85800d98082`), ligado temporariamente e removido ao final; nenhuma instalação ocorreu. Build gravado em `/tmp` e removido.
- `git diff --check` aprovado. A listagem Docker posterior não encontrou container com prefixo `doctorsale-dash64`.

## Limites

- O primeiro resultado da regressão apontou uma expectativa incorreta no novo teste: o resumo é compartilhado com a Visão rápida. A asserção foi corrigida e a execução final passou 150/150.
- Smoke visual não foi executado nesta fatia. O typecheck/build frontend foi executado com o lockfile idêntico já instalado no worktree vizinho, sem instalação.
- Evidência é local e sintética. Sem commit, push, merge, deploy, acesso ao servidor ou alteração nas demais stacks QA.
- A feature permanece local e a categoria Dashboards continua PARCIAL: controles de dados existentes seguem em vigor, mas exportação, permissão separada para valores financeiros e páginas futuras não estão cobertas.
