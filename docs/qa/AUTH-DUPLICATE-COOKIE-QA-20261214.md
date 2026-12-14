# Autenticação · rejeição de cookie de sessão duplicado · 2026-12-14

`readCookie` agora retorna estado inválido quando há mais de uma ocorrência de `ds_session`. `requireAuth` responde 401, envia expiração do cookie e não chama `session_resolve`; cookies ausentes/vazios mantêm o comportamento anterior. Regressão sintética em `backend/test/auth-hardening.test.ts`.

CI push 49336640854 e CI PR 49336669677 passaram cinco jobs cada no commit `520465b19f8a63692a4f574acd99d4933432bca8`. Backend Node 22 + PostgreSQL 16: **965/965**, zero falhas e zero skips. Frontend, secret scan, OCI/SBOM e EasyPanel Compose guards também passaram.

Limite: não valida prefixo `__Host-`, TLS, proxy ou cookies de navegador no hosting real; isso permanece gate do ambiente publicado. Nenhum servidor foi acessado ou alterado.
