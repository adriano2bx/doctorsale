# QA · Histórico de alterações do contato (CTT-26)

**Data:** 2026-12-07  
**Escopo:** mudanças efetivas salvas pelo PATCH de Contatos em QA local; todas as entradas são sintéticas.

## Resultado

A migration `0029_contact_change_history.sql` cria histórico tenant-scoped com RLS. A API registra ator, horário e nomes canônicos dos campos alterados; não persiste valores anteriores ou novos. A tabela é append-only para o papel de runtime. O GET exige `contact.read`, retorna até 100 eventos visíveis mais recentes e filtra campos sensíveis antes do limite. CPF, observações e dados de Saúde são omitidos sem `contact.sensitive.read`; eventos apenas sensíveis também são omitidos. Em Negócios, campos Health nunca são retornados.

A edição continua usando validações e permissões existentes. O histórico cobre os campos gravados via PATCH. Fluxos especializados de consentimento, primeiro contato e status mantêm seus históricos próprios; este endpoint não os consolida.

## Validação

- Migrations `0001`–`0029` e seed sintético aplicados em PostgreSQL 16 descartável/tmpfs.
- Backend build; testes unitários 17/17.
- Frontend build/typecheck aprovado.
- E2E CTT-26 focal 11/11: ator/horário, alterações efetivas e no-op, privacidade dos valores, campos sensíveis, permissões, isolamento entre tenants, ordenação e limite de 100.
- Suíte E2E integrada 90/90, 0 falhas/0 ignorados; cenário `persistence.test.mjs` excluído porque exige ciclo dedicado com marcador e reinício.
- `db-checks` 25/25, incluindo RLS e ausência de UPDATE/DELETE/TRUNCATE no histórico.
- Orca visual: desktop 1603×884 e iPhone 12 390×844. A seção mostrou o campo alterado, ator e horário; larguras do viewport/documento/corpo móvel foram 390/390/390, sem overflow horizontal.

## Ambiente e limites

QA rodou em Compose isolado `doctorsale-test-ctt26`; PostgreSQL em tmpfs com label de teste. Imagens locais existentes foram reutilizadas, com `dist` e migrations montados somente para leitura. O Compose principal não foi migrado, reiniciado ou acessado por esta execução e permaneceu no schema 0003. Nenhum dado real, integração, envio externo ou deploy foi usado.

Contrato HTTP: `docs/contracts/MVP-LOCAL-HTTP.md`. Capturas: `artifacts/qa/2026-12-07-ctt26-change-history/screenshots/`.
