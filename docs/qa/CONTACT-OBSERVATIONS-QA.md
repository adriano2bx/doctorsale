# QA local — CTT-08 · observações do contato

**Escopo:** campo de observações no cartão do contato, conforme Informações gerais do CTT-08. A implementação local usa a permissão sensível existente; não cria nem altera uma permissão de produto.

**Implementação:** migration `0026_contact_observations.sql` cria armazenamento separado do cadastro básico, com limite de 2.000 caracteres, vínculo composto contato/organização, RLS e ator da última alteração. API de criação/leitura/edição retorna o texto somente com `contact.sensitive.read`; perfis sem essa permissão recebem `null` e não fazem consulta à tabela. Escritas exigem `contact.write` e `contact.sensitive.read`. Limpar o campo remove a observação. A auditoria registra apenas o número de campos alterados, nunca o texto.

**Interface:** o cartão apresenta o texto respeitando quebras de linha; criação e edição expõem textarea limitado a 2.000 caracteres apenas aos perfis sensíveis. Sem permissão, a UI exibe a restrição. Validado em Chrome headless a 1440×900 e 760×900; o documento compacto mede 745 px para viewport de 760 px e não houve erro JavaScript.

**Validação:** backend build/typecheck e unitários 17/17; frontend build/typecheck; E2E focal 7/7 (observações, privacidade, validação de data e regressão de dados sensíveis). A suíte integrada executou 77 casos: 75 passaram, um foi ignorado conforme a suíte e o teste de persistência falhou nessa rodada por ausência de `MARKER_FILE`. Depois, com marcador sintético explícito e reinício DB/API do Compose isolado, `persistence.test.mjs` passou 1/1 e confirmou a observação após reinício. Não houve falha funcional reproduzida. API pronta em `0026_contact_observations`; PostgreSQL confirmou RLS habilitado. Runtime tem SELECT/INSERT/UPDATE/DELETE na tabela, sob política tenant-scoped.

**Dados e limites:** somente seed e valores sintéticos, sem dado real de paciente/cliente. O Compose QA usou porta 18082 e volume exclusivo; foi removido ao fim. Compose principal permaneceu no schema 0003. Não se concluem as demais seções CTT-08, CTT-10, CTT-20, CTT-22 nem integração real ou prontidão de produção. O mockup de referência não foi alterado.

**Evidências:** `artifacts/qa/2026-12-07-contact-observations/` (manifesto, saídas E2E, readiness/grants, estado visual e screenshots com hashes).
