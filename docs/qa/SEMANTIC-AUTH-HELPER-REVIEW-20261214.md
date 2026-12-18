# Revisão focal dos helpers de entrada e autorização · 2026-12-14

## Escopo e método

Leitura de `contact-search-input.ts`, `login-limiter.ts`, `pending-reminder-time.ts` e `migrations.ts`, mais callsites diretos em `app.ts`, `conv-pending.ts` e `migrate.ts`. Nenhuma dependência foi instalada; não foram usados dados reais nem serviço externo.

## Achados

- `contact-search-input.ts`: valida formato e campos permitidos sem ecoar valores; proíbe query string. O handler de busca autentica e exige `contact.read` antes de parsear o corpo; filtro/ordenação por convênio exigem `contact.sensitive.read`; a consulta usa `withTenant` e visibilidade de contato. Este helper não decide autorização por si só.
- `pending-reminder-time.ts`: só aceita data/hora futura ISO com fuso explícito, calendário e offset válidos. No callsite `POST /api/conversations/:id/pending`, `conv.transfer`, visibilidade, responsável atual e status são verificados; a conversa é bloqueada antes da mutação. A data é entrada, não autorização.
- `login-limiter.ts`: não possui callsite em `backend/src`; é uma implementação legado/teste de limite em memória, não o throttle usado pelo servidor. O runtime usa `login-throttle.ts` e PostgreSQL compartilhado. Nenhuma conclusão de produção foi derivada do utilitário não usado.
- `migrations.ts`: enumera arquivos `.sql` com nome versionado e ordenação determinística; é usado pelo processo one-shot de migração como papel `doctorsale_migrator`, fora da API autenticada. O runner aplica lock advisory e transação por arquivo. O helper não abre endpoint nem executa migrações no caminho de requests.

Não encontrei bypass de autorização, tenant ou exposição sensível nesses helpers/callsites examinados. Isso não cobre todos os caminhos de cada módulo nem concorrência além das proteções observadas.

## Validação

Node 22.23.4:

```text
node --import tsx --test --test-concurrency=1 \
  test/login-limiter.test.ts test/contact-search.test.ts test/conv12-reminder-unit.test.ts
43 testes; 43 passaram; 0 falhas; 0 cancelados; 0 skips.
```

As 989 regressões backend do commit de código `efff846` também passaram no CI Node 22/PostgreSQL 16 (runs push `49428907395` e PR `49428915872`), mas não substituem cobertura semântica rota a rota.

## Limite

Uma nova contagem AST de `app.get/post/put/patch/delete` em 47 arquivos `backend/src` no commit de código `efff846` encontrou **260** registros: 254 argumentos de caminho string literal e 6 argumentos template (quatro com interpolação). A lista de templates com interpolação está registrada no inventário semântico. A revisão semântica de todos os registros contra requisito aprovado, dados retornados, estado, tenant, visão, papel e testes positivos/negativos continua incompleta; o checker mantém `semantic_authorization_reviewed:false`. Primeiro cliente continua **NÃO LIBERADO**.
