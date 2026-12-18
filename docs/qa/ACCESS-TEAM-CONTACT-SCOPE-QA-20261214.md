# PRM-R6 · escopo de contatos ao atribuir usuários a Equipes · 2026-12-14

## Achado

`PUT /api/access/users/:id` já impedia conceder um nível `contact_view` acima do gestor e limitava expansões de canal/fila. Porém, para um destinatário com `contact_view=group`, adicionar o usuário a um grupo ativo `is_equipe` altera quais contatos ele pode ver. A validação de grupos cobria somente canais e filas; um gestor com visão limitada podia incluir o destinatário numa Equipe fora do seu próprio escopo de contatos.

## Correção

O endpoint agora considera `contact_view`, status efetivo e associações atuais. Master ou gestor com `contact_view=all` podem administrar qualquer Equipe. Um gestor limitado pode conceder somente Equipes ativas que ele próprio enxerga. Um vínculo externo que já estava ativo pode ser preservado sem expansão; tornar efetiva uma associação antiga de usuário inativo/perfil sem visão também é bloqueado. A remoção de acesso continua permitida.

## Verificação

- Backend typecheck em Node 22: passou em container sem rede, montagem do workspace read-only.
- `backend/test/access-session-revocation-integration.test.ts`: novo cenário PostgreSQL com dois grupos Equipe, gestor `contact_view=group`, destinatário de mesmo perfil; espera 403 e nenhuma associação para a Equipe externa, e 200 ao associar à Equipe do gestor.
- A integração PostgreSQL roda no CI; resultado ainda pendente neste registro.

O teste usa apenas tenant, perfis, usuários e grupos sintéticos. Não altera migrations, fontes de produto, permissões concedíveis ou o servidor. O caso é uma correção focal; a revisão semântica global continua incompleta.
