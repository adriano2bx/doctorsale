# CTT-22 · autorização do alvo antes da varredura · 2026-12-14

## Achado e correção

`POST /api/contacts/:id/documents` e `POST /api/companies/:id/documents` inicialmente validavam sessão/grants e formato no handler, depois de o Fastify materializar o corpo de até 20 MiB. Também chamavam o scanner antimalware antes de conferir se o proprietário estava visível no tenant e se o tipo documental estava ativo. Isso permitia consumir memória, scanner e storage em requisições que seriam recusadas.

O hook de rota `preParsing` agora valida sessão, grants, visibilidade do proprietário e tipo ativo antes de entregar o stream ao parser. O handler autentica novamente após o parsing (para não confiar em uma sessão revogada durante um upload lento), repete a checagem tenant-scoped antes de scanner/storage e revalida com lock do proprietário antes da persistência para cobrir mudanças concorrentes. A checagem preliminar não cria metadata nem acessa storage. O ciclo oficial do Fastify define `preParsing` antes do parsing do payload ([documentação de hooks Fastify v5](https://fastify.dev/docs/v5.0.x/Reference/Hooks/)).

## Evidência

- `backend/test/contact-documents-storage-failure.test.ts`: 5/5 passaram em Node 22; casos novos provam que sessão ausente retorna 401, proprietário fora da visão 404 e tipo inativo 400 antes do parser, scanner ou storage.
- Testes existentes de falha parcial de upload S3 e inativação concorrente do tipo continuam passando (2 cenários).
- Backend typecheck Node 22 passou.
- Typecheck passou após o hook (`tsc --noEmit`, Node 22).
- CI push `49368027161` e PR `49368044434` passaram os cinco jobs no commit `bcb74ec2d4432c1cd6afaaabfd0bdead9d1a045d`, incluindo build/typecheck e regressão completa Node 22/PostgreSQL 16.

## Limites

Sem upload real, provedor comercial, dados de pacientes ou alterações no servidor/EasyPanel. CTT-22 e o primeiro cliente continuam não liberados; este patch fecha apenas a ordem de autorização antes de scanner/storage.
