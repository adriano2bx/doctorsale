# Cookie de sessão `__Host-` — QA focal T-06 — 2026-12-14

## Mudança

Quando `AppConfig.cookieSecure` está ligado, a API emite, lê e remove o cookie `__Host-ds_session`. O cookie mantém `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, sem atributo `Domain`; a condição `cookieSecure=false` mantém `ds_session` para HTTP local. A configuração segura não reconhece `ds_session` como credencial.

## Evidência

- `backend/test/auth-hardening.test.ts`: 17/17 em Node 22; novos testes verificam os atributos de `__Host-`, a leitura/expiração do mesmo nome e rejeição de `ds_session` em configuração segura.
- `npm run typecheck` do backend passou com Node 22.
- `git diff --check` passou; testes usam conta/cookie sintéticos.

## Migração e limites

Sessões emitidas com `ds_session` não autenticam na configuração segura após a mudança. Usuários precisarão entrar novamente quando a versão for implantada; nenhuma sessão foi apagada no servidor porque o servidor não foi acessado nem alterado. Ainda não há evidência de TLS/HSTS, headers do proxy, portas expostas, nem leitura do cookie por HTTPS através do domínio publicado. T-06 permanece parcial até verificação no hosting autorizado.
