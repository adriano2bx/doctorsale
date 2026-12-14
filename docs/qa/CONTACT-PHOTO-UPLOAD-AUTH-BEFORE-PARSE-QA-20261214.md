# Upload de foto de contato antes do parse — QA focal — 2026-12-14

## Achado e correção

`PUT /api/contacts/:contactId/photo` usa parser que aceita corpos até 20 MiB, embora a validação funcional aceite fotos de no máximo 5 MiB. Antes da mudança, Fastify parseava o corpo antes de validar sessão, `contact.write` e `contact_view`; além disso, o scanner podia ser usado antes de confirmar novamente a visibilidade do contato.

- O hook `preParsing` exige sessão/grant, valida UUID e verifica o contato por `contactVisibilitySql` dentro de `withTenant` antes de o parser materializar até 20 MiB.
- Depois do parse e da validação sintática da imagem, o handler reautentica e revalida a visibilidade antes de chamar o scanner.
- As verificações existentes antes de criar metadados e na finalização (com lock) permanecem, cobrindo alterações concorrentes posteriores.

## Evidência local

- `backend/test/contact-photos-upload-preparse-auth.test.ts`: 4/4; 401, 403 e 404 não chegam ao parser, scanner ou storage; contato removido do escopo entre os checks é recusado após parse e antes do scanner/storage.
- Typecheck do backend com Node 22 passou.
- CI push `49371687766` e PR `49371700021` concluíram verdes nos cinco jobs, inclusive regressão completa Node 22/PostgreSQL 16, frontend, secret scan, Compose guards e OCI/SBOM.
- CI push `49372341860` e PR `49372357515`, para o HEAD documental atual com esta evidência reconciliada, também passaram os cinco jobs.
- CI push `49372954830` e PR `49372971797`, com o follow-up de autorização de fotos e a documentação reconciliada, passaram os cinco jobs.
- CI push `49373615639` e PR `49373627888`, com a varredura documental dos parsers binários, também passaram os cinco jobs.
- Fixture PNG e identificadores são sintéticos; nenhum dado de paciente/cliente real.

## Limites

O commit passou a CI oficial, mas os checks focais não simulam proxy real, scanner comercial, S3 nem stress concorrente. Não houve leitura/escrita em servidor, EasyPanel ou serviços de produção. CTT-13 continua PARCIAL e primeiro cliente NÃO LIBERADO enquanto os gates gerais persistirem.
