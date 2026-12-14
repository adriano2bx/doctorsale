# CTT-22 · autorização do alvo antes da varredura · 2026-12-14

## Achado e correção

`POST /api/contacts/:id/documents` e `POST /api/companies/:id/documents` validavam sessão/grants e formato, mas chamavam o scanner antimalware antes de conferir se o proprietário estava visível no tenant e se o tipo documental estava ativo. Isso permitia consumir processamento de varredura com alvos que depois seriam recusados.

O handler agora executa uma checagem preliminar tenant-scoped do proprietário e do tipo ativo antes do scanner. Após a varredura, mantém as revalidações existentes (com lock do contato/empresa na finalização) para cobrir mudanças concorrentes de visibilidade/configuração. A checagem preliminar não cria metadata nem acessa storage.

## Evidência

- `backend/test/contact-documents-storage-failure.test.ts`: 4/4 passaram em Node 22; casos novos provam que proprietário fora da visão retorna 404, tipo inativo retorna 400, scanner não é chamado e nenhum objeto/metadata é criado.
- Testes existentes de falha parcial de upload S3 e inativação concorrente do tipo continuam passando (2 cenários).
- Backend typecheck Node 22 passou.
- CI PostgreSQL oficial ainda precisa validar a regressão integrada do commit.

## Limites

Sem upload real, provedor comercial, dados de pacientes ou alterações no servidor/EasyPanel. CTT-22 e o primeiro cliente continuam não liberados; este patch fecha apenas a ordem de autorização antes de scanner/storage.
