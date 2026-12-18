# GATE-03 · chaves desconhecidas no limitador de login

## Problema

A revisão de capacidade de 2026-12-16 identificou que o limitador compartilhado guardava uma chave HMAC para cada combinação de slug/e-mail antes de consultar se a conta existia. Um fluxo de tentativas com identidades inexistentes poderia consumir `max_keys` e fazer o login responder 503 para todos.

## Alteração

- Migration `0094_login_throttle_confirmed_accounts.sql` adiciona `known_account`. Linhas preexistentes recebem `true`, preservando bloqueios e falhas já armazenados; linhas novas começam como `false`.
- Depois que `auth_find_user` encontra a conta, a API marca a chave como conhecida apenas se ainda detém o lease daquela tentativa. Se a marcação falhar, o login falha fechado.
- Ao atingir o teto, a reserva remove uma chave não confirmada sem lease ativo e insere a nova chave. Chaves de contas confirmadas e tentativas em andamento não são removidas; falhas da chave descartada são apagadas pela FK `ON DELETE CASCADE`.
- O checker de privilégios de banco agora exige execução de `login_throttle_mark_known` e valida argumentos inválidos.

## Verificação

- Typecheck backend e `git diff --check`: passaram.
- Node 22.23.4: testes focais de autenticação e limitador, 18 passaram, 0 falhas; 7 testes PostgreSQL foram pulados nessa execução sem DB configurado.
- PostgreSQL 16.16 descartável, com papéis runtime/migrator e migrations `0041` + `0094`: `backend/test/login-throttle.test.ts` passou 8/8, sem skips. O teste de teto concorrente confirmou que uma falha de conta conhecida permanece protegida, enquanto uma chave não confirmada é substituída e `key_count` continua correto.
- Containers descartáveis foram removidos; nenhuma outra aplicação/container foi alterado.

## Limites e estado do gate

Isto reduz o vetor de exaustão por slugs/e-mails inexistentes; não é rate limit por origem e não mitiga sozinho abuso distribuído ou brute force direcionado a contas existentes. GATE-03 continua aberto até validar limiter confiável no proxy/origin, impedir bypass direto à origem e configurar monitoramento/alertas no hosting. A mudança ainda precisa de CI da branch e não foi publicada.
