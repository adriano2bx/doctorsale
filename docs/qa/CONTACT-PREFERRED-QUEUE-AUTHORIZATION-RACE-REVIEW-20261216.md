# CTT-18 / CONV-09 · revisão de autorização da fila preferencial · 2026-12-16

## Escopo

Revisão estática de `GET /api/contact-preferred-queue-options`, `POST /api/contacts` e `PATCH /api/contacts/:id` em `backend/src/app.ts`, junto ao carregamento do principal em `access-scope.ts`, à transação `withTenant` e aos requisitos aprovados CONV-09/CTT-18. Nenhum dado real ou sistema remoto foi usado.

## Resultado

Os handlers exigem `contact.write`, isolam consultas/escritas pelo tenant e restringem filas ativas de entrada com o `channelIds` e `queueIds` carregados no início da requisição. As opções de UI também aplicam esse escopo.

**Falha concorrente a corrigir:** o principal e seus escopos são carregados numa transação anterior à transação do handler. Se um administrador revogar o vínculo direto ou de grupo após `requireAuth` e antes de `validatePreferredQueue`, a transação ainda usa os IDs antigos e aceita gravar a fila preferencial em `contacts`. O `withTenant` e o lock da linha do contato não sincronizam revogação de escopo com essa gravação. O risco é uma atribuição não autorizada de fila; a conversa subsequente revalida acesso ao roteamento, mas isso não torna válida a gravação indevida no contato.

O check também consulta os IDs do principal já materializados, portanto repetir o mesmo check não fecha uma revogação concorrente ocorrida durante o handler. Uma correção completa precisa definir uma serialização comum entre leitura/uso dos grants e mutações de grants diretos, grupos, associação de membros, grupos ativos e permissões de perfil; manter o lock até commit; e cobrir revogações diretas e por grupo com regressões PostgreSQL determinísticas. Não foi feita uma alteração parcial que pudesse dar falsa garantia.

## Evidência e limites

- `requireAuth` chama `loadPrincipal`; este usa `withTenant` próprio e retorna arrays `channelIds`/`queueIds`.
- `POST/PATCH /api/contacts` chamam `validatePreferredQueue` mais tarde, em transação separada, parametrizando esses arrays previamente carregados.
- A administração altera vínculos em handlers próprios; não foi encontrado um lock compartilhado comum com essas gravações de contato.
- Esta é uma revisão estática de uma família e uma falha a validar/corrigir; não conclui a auditoria semântica global, não demonstra exploração em sistema servido e não altera requisitos ou grants.

## Estado

CTT-18/CONV-09 permanecem **PARCIAIS** para primeiro cliente até fechamento e teste do TOCTOU. `semantic_authorization_reviewed:false`; primeiro cliente **NÃO LIBERADO**. PR permanece OPEN/DRAFT. Sem deploy, servidor, EasyPanel, permissões, migrações, dados reais ou serviços existentes alterados.
