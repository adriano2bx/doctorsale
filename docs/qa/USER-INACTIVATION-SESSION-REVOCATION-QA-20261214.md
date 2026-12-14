# Inativação de usuário · revogação definitiva de sessões · 2026-12-14

## Achado

`session_resolve` rejeitava conta inativa, mas a inativação preservava as sessões não expiradas no banco. Se a conta fosse reativada mais tarde, cookies antigos ainda válidos voltariam a autenticar. Isso contrariava a expectativa de que a inativação encerra o acesso e a prática de revogar credenciais ao desligar um usuário.

## Correção

Na mesma transação de inativação e redistribuição já existente, o handler agora chama `session_revoke_user_sessions` depois da verificação/handoff. A função exige contexto do tenant, revoga apenas sessões ativas do usuário e não expõe hashes. O número revogado é incluído no evento auditado `access_user_updated`. A criação concorrente de sessão usa `FOR UPDATE` na linha do usuário: se login criar antes, a inativação espera e revoga a sessão; se a inativação bloquear primeiro, a criação recusa usuário inativo. Uma reativação exige novo login.

## Verificação

- `backend/test/access-routes.test.ts`: 44/44 passou com Node 22.
- Typecheck do backend e `git diff --check` passaram com Node 22.
- `backend/test/access-session-revocation-integration.test.ts` foi estendido para verificar revogação persistida, resposta 401 após reativação e contagem auditada. A CI mostrou que o sanitizer de auditoria descartava a chave nova `revokedSessions`; ela foi explicitamente allowlisted e coberta por teste unitário, mantendo o descarte de campos livres. A asserção seleciona o evento de inativação; nova CI aguarda.

Nenhum dado real ou ambiente de produção foi usado. A correção cobre a inativação pelo handler de acesso; não altera políticas de reativação de perfil nem decisões de MFA/recuperação. `semantic_authorization_reviewed:false` e o gate de primeiro cliente permanecem.
