# Categorias de requisição e orçamento · QA 2026-12-14

## Escopo

Implementação local da configuração CPB-27/ORC-02 para organizações de Negócios: categorias de requisição ligadas a funis de oportunidade e a designs de orçamento, com validade e apresentação editáveis. Não inclui criação de requisição, geração de proposta/PDF, landpage, envio, Copilot, notificação ou integração externa.

## Alterações

- Migration `0089_requisition_quote_categories.sql`: tabelas tenant-scoped, RLS, FK composta que restringe funil a `opportunity`, unicidade por organização e grants mínimos do runtime.
- API `requisition-settings.ts`: leitura e criação idempotente de padrões, CRUD permitido por `flow.config.manage`, organização Business, validação de cores/limites, auditoria sem conteúdo de apresentação e bloqueio de inativação de categorias padrão/em uso.
- UI `RequisitionSettings.tsx`: configuração em Configurações, visível apenas em Negócios e protegida pelo grant. Informa que o padrão precisa ser associado a um funil ativo antes de iniciar oportunidades.
- Teste de integração em `backend/test/flows.test.ts`: padrão, gate de grant, isolamento entre organizações, vínculo com funil ativo correto, validação de entrada, bloqueio de inativação e grant de exclusão.

## Verificações

- Backend TypeScript: `npm run typecheck` — passou em Node 22.
- Frontend TypeScript: `npm run typecheck` — passou em Node 22.
- Integração PostgreSQL: o cenário CPB-27/ORC-02 passou na suíte backend 985/985 com PostgreSQL 16 descartável. CI push `49384269563` e CI PR `49384281676` passaram os cinco jobs (backend, frontend, secret scan, Compose guards e imagens/SBOM). O ambiente local não tem `DATABASE_URL`/`DATABASE_APP_URL`; nenhum banco ou container de outro projeto foi usado ou alterado.
- Sem teste visual de navegador nesta fatia.

## Limites e classificação

CPB-27, ORC-01/02 e REC §9 item 10 permanecem `PARCIAL`. Este trabalho configura metadados; não torna o fluxo de Requisição e Orçamento funcional de ponta a ponta nem libera produção/primeiro cliente. A associação do funil padrão ainda depende de configuração manual em Flows. O desenho neutro inicial `Padrão` / `Sua proposta` / 7 dias é apenas um fallback local editável, não decisão de marca ou prazo comercial.

Nenhum dado real, servidor, EasyPanel, serviço em produção ou integração externa foi acessado ou alterado.
