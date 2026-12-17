# Revisão focal: autorização concorrente nas configurações de requisição/orçamento

## Achado

Cinco rotas em `backend/src/requisition-settings.ts` exigiam `flow.config.manage` antes de abrir a transação. As mutações usavam um lock organizacional para serializar categorias e defaults, mas isso não sincronizava com revogações de usuário/perfil/grupo. Uma revogação concorrente podia permitir leitura ou gravação baseada em acesso obsoleto; o GET também pode criar os defaults ausentes.

## Correção

As cinco rotas agora adquirem o lock compartilhado de acesso e recarregam usuário, perfil ativo e grant `flow.config.manage` dentro da transação, antes do lock de configuração, leitura ou escrita. A autorização inicial e a validação de organização Business permanecem para preservar a ordem de erros; a transação é a autoridade final.

Teste sintético focal simula a retirada do grant após autenticação e exige 403 sem consultar configurações nem criar defaults.

## Evidência e limites

- Alteração focal em preparação para commit, no worktree do PR #1; a evidência final será atualizada após CI.
- `git diff --check` passou antes dos commits.
- O teste não foi executado localmente; o CI verifica typecheck/build e regressão backend/PostgreSQL. A simulação usa pool mockado e não prova a interleaving concorrente real para estas rotas.
- A auditoria cobre apenas estas cinco rotas e não encerra o inventário semântico global.
- Sem alterações em produção, servidor, banco, DNS, EasyPanel, volumes ou deploy.
