# Revisão focal de administração de acessos · 2026-12-14

## Achado e correção local

Na leitura de 16 famílias de rotas da área de acessos (catálogo/perfis, usuários, convites, grupos, prévia de visibilidade, sessões e recursos), identifiquei que um gestor podia editar o próprio perfil removendo `access.view` ou `access.manage`. Isso podia ocultar a própria interface de administração ou bloquear novas alterações. `PUT /api/access/profiles/:id` agora recusa a autoalteração que remove qualquer uma dessas chaves, além da proteção existente contra desativar o próprio perfil. A recusa ocorre antes de escrita e retorna o conflito `self_lockout`.

Regressão adicionada em `backend/test/access-routes.test.ts`: as tentativas de remover cada uma das duas permissões recebem 409 e não produzem escrita. Typecheck e build da API passaram em Node 22. A suíte de rotas passou 43/43 em container descartável Node 22; `npm ci` ficou no filesystem efêmero do container e reportou zero vulnerabilidades.

## Limites

Esta é uma inspeção focal e não encerra a reconciliação completa rota→requisito→perfil→escopo→teste positivo/negativo. O checker de referências continua declarando `semantic_authorization_reviewed:false`; não marcar a revisão semântica global como concluída. A alteração está somente no worktree local, sem CI GitHub, commit, push, merge ou deploy. Primeiro cliente segue não liberado.
