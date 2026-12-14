# Escopo de visibilidade nas rotas de empresa · 2026-12-13

## Ajuste

As rotas da ficha, timeline, edição e exclusão de empresa agora aplicam a visão `contact_view` da organização, como já faziam a listagem, os contatos vinculados e as associações de Contatos/Flows. Uma empresa fora do escopo retorna 404 uniforme; tentativa de edição ou exclusão fora do escopo não altera o registro. A timeline continua exigindo `contact.sensitive.read` para retornar atividades.

O contrato local foi atualizado em `docs/contracts/MVP-LOCAL-HTTP.md`. Não houve promoção de proposta de produto: a mudança mantém consistência com o escopo `contact_view` já implementado e testado em Contatos & Empresas.

## Verificação

- A suíte E2E `contact-module-view.test.mjs` passou **1/1** contra a API construída do worktree. Verifica, em visão `mine`, bloqueio de detalhe, contatos, timeline, edição e exclusão de empresa alheia e preservação do registro; em visão `group`, verifica acesso autorizado à ficha e timeline.
- A suíte E2E `contact-activities.test.mjs` passou **9/9** isoladamente depois de uma falha intermitente em execução integrada.
- O Compose QA limpo executou migrations/seed e db-checks **96/96**. Duas execuções integradas não completaram: a primeira usou um nome fora da allowlist antiga do teste de logout; a segunda chegou aos E2E e teve uma falha intermitente não relacionada à mudança, no teste de lembretes de atividades (`contact-activity-reminders.test.mjs`: notificação esperada ausente). Não declarar o verificador integrado como aprovado nesta rodada.
- `git diff --check` e `sh -n scripts/verify-local.sh` passaram. O build API/web da segunda rodada passou antes dos E2E. `npm run typecheck` local não executou porque não há `tsc` instalado no workspace e Node local é 20; não foram instaladas dependências. O build Docker usa Node 22.

Evidências da execução: `artifacts/qa/20261213T162739Z/` (allowlist do nome) e `artifacts/qa/20261213T163230Z/` (falha intermitente de lembretes). O run do cenário focal usa a API/container dessa execução; logs completos dos testes estão nos respectivos artefatos. A terceira execução focal isolada `contact-module-view` foi 1/1 e `contact-activities` 9/9.

## Isolamento e estado

As stacks `doctorsale-companyscope-20261213` e `doctorsale-prm-companyscope-r2-20261213` foram removidas por nome exato, incluindo somente seus containers e redes. Os volumes QA foram preservados. Nenhum outro container, rede, servidor, EasyPanel, serviço, GitHub remoto, commit, push ou deploy foi alterado.

Este aceite é local e focal. O verificador integrado global não passou nesta rodada; prontidão para primeiro cliente, revisão cross-module PRM-R4 e gates externos continuam abertos.
