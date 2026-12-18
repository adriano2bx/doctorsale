# CTT-18 / CONV-09 · revisão de autorização da fila preferencial · 2026-12-16

## Escopo

Revisão estática de `GET /api/contact-preferred-queue-options`, `POST /api/contacts` e `PATCH /api/contacts/:id` em `backend/src/app.ts`, junto ao carregamento do principal em `access-scope.ts`, à transação `withTenant` e aos requisitos aprovados CONV-09/CTT-18. Nenhum dado real ou sistema remoto foi usado.

## Resultado

Os handlers exigem `contact.write`, isolam consultas/escritas pelo tenant e restringem filas ativas de entrada com o `channelIds` e `queueIds` carregados no início da requisição. As opções de UI também aplicam esse escopo.

**Correção local:** antes de aceitar uma fila preferencial, a transação de criação/edição toma o advisory transaction lock compartilhado `doctorsale:access-users:<org>` e relê o acesso efetivo. As mutações de usuários/perfis já tomavam a forma exclusiva desse lock; criação/edição de grupos agora também a toma. Uma revogação anterior à leitura é aplicada; uma revogação concorrente aguarda o commit da gravação. O lock serializa apenas grants dentro da organização e só é tomado por escritas que atribuem uma fila preferencial.

Foi acrescentada regressão E2E PostgreSQL determinística para revogação de fila por vínculo direto e por grupo: cada caso mantém a transação administrativa e o lock exclusivo abertos, inicia a criação com sessão autenticada já ativa, confirma que a requisição aguarda o lock compartilhado, libera a revogação e espera 404 sem cadastro de contato. O teste usa organização e dados sintéticos isolados. O script QA agora inclui essa regressão.

## Evidência e limites

- `POST/PATCH /api/contacts` mantém contrato aprovado: fila fora do tenant, inativa, incompatível ou fora do escopo continua respondendo 404.
- O primeiro ensaio QA isolado expôs que o runtime não tem privilégio `UPDATE` para `SELECT ... FOR SHARE`; a abordagem foi descartada antes de commit. A implementação usa agora advisory locks já usados pelo código de administração. O primeiro stack próprio foi removido com seus próprios volumes e redes; nenhum recurso de outro projeto foi alterado.
- Teste unitário do lock compartilhado 1/1, typecheck e `node --check` do E2E passaram. Bateria E2E base 115/115. Regressão `conv10-account-manager-routing.test.mjs` passou 11/11 em PostgreSQL descartável, incluindo os dois interleavings; dados sintéticos e volumes próprios foram removidos ao encerrar o stack. CI Node 22/PostgreSQL do commit `71fd15d` passou os cinco jobs (workflow `49707833041`), incluindo backend completo, frontend, guards, secret scan, OCI/SBOM/Trivy e proxy smoke. Node local 20 provocou SIGSEGV ao importar Argon2 em `contact-search.test.ts`; não foi usado como evidência funcional.
- Esta correção cobre a fila preferencial destas duas rotas; não conclui a auditoria semântica global, não demonstra comportamento em sistema servido e não altera requisitos ou grants.

## Estado

CTT-18/CONV-09 têm correção local, regressão PostgreSQL e CI verdes; permanecem **PARCIAIS** para primeiro cliente pelo restante da auditoria global. `semantic_authorization_reviewed:false`; primeiro cliente **NÃO LIBERADO**. PR permanece OPEN/DRAFT. Sem deploy, servidor, EasyPanel, permissões, migrações, dados reais ou serviços existentes alterados.
