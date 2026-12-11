# DoctorSale · gerente de contas no contato · QA local

Data: 2026-12-07  
Escopo: atribuição inicial e leitura do gerente de contas em contatos (CTT-06/08/18). PostgreSQL descartável em tmpfs; somente usuários e cadastros sintéticos.

## Implementado

- Migration `0023_contact_account_manager.sql`: coluna `account_manager_id`, FK composta usuário/organização e índice tenant-scoped.
- Criação de contato aceita gerente opcional somente se ativo e da mesma organização; atribuir exige `contact.write` e `contact.read`. As opções existentes expõem somente ID/nome de usuários ativos, sem e-mail.
- Card e busca exibem o nome do gerente associado.
- Alterar um gerente existente retorna `403 manager_change_forbidden`. A proposta de permissão específica para CONV-10 continua marcada ➕; nenhuma permissão nova foi criada nem inferida.

## Verificação

- Migrations `0001`–`0023` + seed aplicadas em PostgreSQL 16 descartável.
- Backend typecheck, build e testes unitários 17/17 executados com Node 22.
- Frontend typecheck/build aprovados.
- E2E focal: atribuição, exibição no card e busca, ausência de e-mail nas opções, alteração bloqueada e tentativa cross-tenant recusada.
- Suíte E2E serial final: **73/73** em **24 arquivos**, zero falhas e zero ignorados; API Node 22 atrás de proxy same-origin com CSP. Inclui CTT-08 data de nascimento, empresas/profissional e perda de escopo.
- Persistência adicional em PostgreSQL 16 com volume descartável nomeado: jornada **14/14**, reinício do Postgres e da API, `persistence.test.mjs` **1/1**; atribuição do gerente de um contato criado antes dos reinícios foi lida corretamente depois deles.
- Revisão visual Chrome headless, com capturas inspecionadas em 1440×900 e 760×900: nome do gerente legível no cartão, layout em pares de campos no desktop, sem overflow horizontal no compacto; campo de edição continua somente leitura. Manifesto e capturas em `artifacts/qa/2026-12-07-ctt08-manager-visual-r2/`.
- `git diff --check` e hashes dos documentos normativos conferidos.

## Limites

A edição de gerente depende da decisão de permissão específica ainda pendente. CONV-09/fila preferencial continua bloqueado pela ausência de regra para contato cuja fila preferencial pertence a canal diferente do canal de entrada. A atribuição automática do gerente em chamadas PABX depende do módulo/provedor de telefonia. A revisão foi feita em Chrome headless, sem sessão manual interativa. Migration 0023 não foi aplicada ao Compose principal; a verificação de reinício ocorreu somente no ambiente descartável isolado.
