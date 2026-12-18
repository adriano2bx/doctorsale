# PRM-R6 · visão de Contatos em atribuição e convite · 2026-12-14

## Achado e correção

A criação/edição de perfis já limitava `contact_view` ao nível do gestor. Porém, `PUT /api/access/users/:id` e `POST /api/access/invitations` verificavam permissões nominais e `conversation_view`, sem comparar a visão de Contatos do perfil de destino. Um gestor com `contact_view=mine` podia atribuir ou convidar um perfil `contact_view=all` quando as permissões e visão de Conversas fossem compatíveis.

As duas rotas agora leem `contact_view` do perfil de destino e aplicam `validateContactViewGrant` antes de qualquer mutação. Os níveis e permissões disponíveis não foram alterados; o gate existente foi aplicado a dois caminhos alternativos.

Na revisão seguinte dos mesmos controles de acesso, foi encontrada outra forma de expandir a visão `group`: criação/ativação/edição de grupos Equipe por gestores sem visão global de Contatos. Agora, somente Master ou ator com `contact_view=all` pode criar ou manter um grupo com `isEquipe=true`; gestores com escopo menor ainda podem rebaixar um grupo Equipe para grupo comum, reduzindo o acesso.

## Validação

- `backend/test/access-routes.test.ts`: original **40/40** e, após a proteção dos grupos Equipe, **42/42**; novos casos provam 403 e zero INSERT/UPDATE/DELETE na criação/expansão por gestor `mine`.
- `backend/test/access-session-revocation-integration.test.ts` em PostgreSQL 16 descartável, migrations 0001–0085 e conexões com os papéis `postgres` e `doctorsale_app`: **11/11**. A tentativa cobriu recusa HTTP 403, perfil original preservado e nenhum convite criado.
- API build/typecheck passaram em Node 22; `npm ci` usou lockfile existente em filesystem efêmero, 80 pacotes e audit 0 vulnerabilidades.
- TAPs: `artifacts/qa/20261214-authz-contact-view-escalation/access-routes.tap` SHA-256 `71efad74db1e31708f9b1d91da93b0ee20558f9afc6d85916301cc08a58703dc`; `artifacts/qa/20261214-prm-r6-contact-view-postgres-retry1/access-postgres.tap` SHA-256 `b9e627ec4c30ac6eea3ce1d0a948730eb32894787dbce9344d509ada7d0cdb6b`.
- A tentativa inicial da integração encontrou declaração duplicada no fixture TypeScript antes de executar qualquer teste; corrigi a duplicação e preservei a tentativa em `artifacts/qa/20261214-prm-r6-contact-view-postgres/`. A repetição limpa é o resultado 11/11 acima.
- A regra nova de grupo Equipe passou em teste Fastify e PostgreSQL real sintético. `access-routes.test.ts` 42/42; a integração `access-session-revocation-integration.test.ts` agora 12/12 em PostgreSQL 16, incluindo criação negada para gestor mine, criação permitida para Master, expansão de membros negada e ausência de mutação. Typecheck e build Node 22 passaram.
- Evidência: `artifacts/qa/20261214-prm-r6-team-scope/README.md` registra a rodada Fastify 42/42; `artifacts/qa/20261215-prm-r6-team-postgres-case/README.md` registra a integração 12/12, hashes, ambiente isolado e sequência de cleanup.

## Limites

Dados e credenciais eram sintéticos; a rede e o container PostgreSQL descartáveis foram removidos ao fim, sem porta publicada ou volume persistente. O worktree permanece não commitado. PRM-R6 continua PARCIAL e rotulado como proposta em `docs/product/proposta-configuracoes-e-permissoes.md`; esta correção de enforcement não aprova o item nem conclui a revisão semântica global. Nada foi alterado no servidor, EasyPanel, GitHub remoto ou serviços existentes; sem commit, push ou deploy.
