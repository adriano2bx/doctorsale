# QA · privilégio mínimo em usuários e sessões

Data: 2026-12-07  
Task Orca: `task_4d5923d566cf` · Dispatch: `ctx_7d7cb8e80ee3`

## Alteração

A migration `0030_least_privilege_users_sessions.sql` revoga o SELECT amplo de `doctorsale_app` em `users` e `sessions`. O runtime mantém leitura apenas das colunas de identidade/escopo necessárias em `users` e das colunas necessárias para contar sessões ativas. `password_hash` e `token_hash` não são selecionáveis; o runtime não tem mais UPDATE direto em `sessions`. `INSERT` de sessão permanece permitido.

A autenticação continua usando `auth_find_user`, `session_resolve` e `session_revoke` (`SECURITY DEFINER`). O contador de sessões mantém acesso a `user_id`, `revoked_at` e `expires_at`.

## Evidência

- Typecheck e build backend passaram; `npm test` passou 17/17.
- Em PostgreSQL 16 descartável com tmpfs, migrations 0001–0030 e seed sintético, `db-checks` passou 31/31.
- Login/hash, resolução e revogação de sessão e contador foram exercitados no alvo descartável.
- Controle negativo sem a migration 0030 falhou nos três checks novos esperados; reaplicada a migration, 31/31 passou.
- Container QA removido ao final; sem volume ou rede QA persistentes. O Compose principal permaneceu no schema conhecido 0003 e não recebeu migration.

## Limites

Esta é uma verificação local do papel PostgreSQL do MVP, não uma aprovação de segurança para produção. As fronteiras de dados sensíveis no banco, CPF, backups/criptografia, rede, retenção e arquitetura de produção seguem os gates registrados no roadmap.
