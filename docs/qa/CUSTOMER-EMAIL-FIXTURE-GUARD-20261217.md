# Recusa de fixtures de e-mail no modo customer

Data: 2026-12-17  
Status: correção na branch; CI push e PR aprovados. Nenhum servidor foi alterado.

## Achado

O helper `insertEmailFixture` e o script `email-queue-fixture.ts` recusavam `NODE_ENV=production` e exigiam confirmação local, mas não recusavam `DOCTORSALE_DEPLOYMENT_MODE=customer` quando o runtime estava em `development`. Não há rota HTTP para chamar o helper, e o script também exige confirmação explícita; ainda assim, se executado com variáveis apontando a um banco customer, poderia gravar conteúdo sintético.

## Correção

- O helper e o script agora recusam `DOCTORSALE_DEPLOYMENT_MODE=customer` antes de gravar ou abrir conexão, independentemente de `NODE_ENV`.
- A recusa existente em produção e a confirmação explícita para execução local permanecem.
- O seed geral já tinha uma guarda customer independente de `NODE_ENV`; este ajuste alinha as fixtures de e-mail à mesma regra.

CI do commit `2d22e7a7fd8cb2b2e850bb0ac6b29e772bf6f95b`: push `50081161276` e PR `50081173590`, ambos 5/5 jobs aprovados, incluindo typecheck/build e regressão backend/PostgreSQL.

## Limites

Este é um bloqueio para a fixture identificada, não uma auditoria completa de todo o conteúdo ou de todas as fontes que podem gravar dados. O scan de código customer e GATE-03/04 seguem abertos. CI validará a branch; não houve conexão com o banco de produção nem alteração no servidor.
