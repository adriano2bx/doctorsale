# CTT-07, CTT-11, CTT-23 e CTT-24 · QA local

Data: 2026-12-07  
Escopo: cadastro CRM base de empresas, dados profissionais do contato e navegação contato↔empresa. Ambiente descartável, organizações e dados sintéticos.

## Implementado

- Migration `0021_companies_professional_contacts.sql`: empresas com CNPJ normalizado/validado, dados de cadastro do CTT-23, gerente da conta, status/relacionamento, vínculo profissional de contatos e chaves compostas por organização. RLS e chaves estrangeiras impedem referências entre tenants.
- API `/api/companies` para listar, buscar, filtrar, paginar, criar, editar, abrir card e excluir somente empresas ainda sem uso. Uma empresa vinculada é inativada; DELETE não remove contatos.
- API `/api/contact-assignment-options` retorna somente ID/nome dos usuários ativos da organização, sem e-mail.
- Dados profissionais no cadastro/card do contato: atividade, empresa, cargo, celular/telefone/e-mail corporativos. No card, **Ver card** abre a empresa e **Voltar ao contato** retorna ao registro.
- Se a empresa não existe, o formulário aceita o nome, oferece **Cadastrar empresa** com o nome preenchido, pede razão social/CNPJ e retorna com a empresa vinculada.
- Permissões reutilizam `contact.read` e `contact.write`; nenhuma permissão nova foi criada. Dados de saúde, mobilidade e integrações não foram incluídos.

## Verificação

- Migrations `0001`–`0021` aplicadas com seed em PostgreSQL 16 descartável (tmpfs). Migration 0021 aplicada sem erro.
- Backend: typecheck/build aprovados; unitários **17/17**.
- Frontend: typecheck/build aprovados.
- E2E serial através de Nginx com proxy same-origin e CSP: **71/71** em **22 arquivos**, 0 falhas e 0 ignorados. Inclui o novo fluxo focal, autorização/isolamento, segurança, perda de escopo, jornada, mensagens, contatos, empresas e configurações.
- Fluxo focal CTT-07/11 isolado: **1/1**. Cobre CNPJ inválido, duplicidade por organização, CNPJ repetido em outra organização, gerente, busca/paginação, associação, card, DELETE bloqueado quando em uso, inativação, vínculo cross-tenant recusado, edição e desvinculação.
- Orca Browser: cadastro visual de empresa, cadastro profissional, vínculo, **Ver card**, contatos vinculados, retorno ao contato e criação inline com o nome preenchido; console sem erros após o fluxo.
- Reinício apenas do processo da API, mantendo o Postgres ativo: empresa e vínculo profissional continuaram legíveis.
- Capturas sintéticas e hashes: `artifacts/qa/2026-12-07-ctt07-11-companies-professional/`.
- `git diff --check` e SHA-256 da referência HTML e dos dois documentos normativos conferidos.

## Limites e escopo restante

Esta validação não reiniciou o container PostgreSQL nem executou `tests/e2e/persistence.test.mjs`, cujo marcador é produzido pelo runner que reinicia o Compose principal. A fatia não conclui os módulos Contatos e Empresas: CTT-08/10 e outras informações do contato, históricos gerais, flows e documentos de empresa, linha do tempo consolidada, ações de ligação/e-mail/flow, lotes/importação/exportação e integrações seguem fora desta implementação. O CTT-23 está implementado no cadastro/card base descrito acima; seus flows, documentos e linha do tempo permanecem pendentes.

O Compose principal manteve o schema conhecido `0003_supervisao_role` e não foi iniciado, parado, reiniciado ou migrado. Nenhum dado de QA foi gravado nele. A referência `DoctorSale_v2.6.1.html` permaneceu intacta. Nenhuma integração real, dado real, deploy ou publicação foi usado.

## CTT-23 · Paginação de contatos vinculados (run 8c06d8510992)

Evidência: `artifacts/qa/2026-12-07-ctt23-pagination-run-8c06d8510992/` (manifesto, hashes e relatórios). Ambiente descartável, dados sintéticos, rede interna sem portas, removido por nome após checagem de label.

Executado e aprovado:
- Typecheck do backend e do frontend; build do frontend: aprovados.
- Teste focal novo `tests/e2e/company-contacts-pagination.test.mjs`: 3/3 (cobertura exata com 0, 3, 100, 101 e 205 contatos; continuação pelo cursor; erros de cursor, tenant cruzado e 404). Um caso de 403 está como SKIP explícito.
- Regressão `company-professional` e `company-list-pagination`: 2/2.
- Navegador (Chrome headless, respostas capturadas da API QA): 8/8. Cobre zero, três e 101 contatos em desktop 1440×900 e compacto 390×844, Negócios e Saúde, "Carregar mais", erro com retry, Ver card → contato → Voltar, e salvar/inativar sem perder a seção.

Não verificado:
- 403 sem `contact.read` nas duas rotas: não há usuário QA sem essa permissão provisionado, e a task proíbe alterar a matriz de permissões. Sem PASS para esse ponto.
- Suíte E2E completa, `persistence.test.mjs` e teste com proxy Nginx em tempo real não foram executados.
