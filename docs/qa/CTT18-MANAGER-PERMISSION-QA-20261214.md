# CTT-18 / CONV-10 — permissão para alterar gerente de contas

Data: 2026-12-14
Escopo: atribuição e alteração de gerente em contatos e empresas. Implementação local; sem deploy, escrita no servidor, push ou uso de dados reais.

## Regra implementada

- Criada a permissão concedível `contact.manager.edit`, com concessão inicial aos perfis Master e Administrador existentes e futuros. Outros perfis não recebem grant automático.
- `GET /api/account-manager-options` exige a permissão e lista apenas usuários ativos no tenant dentro da visão do ator: Só os meus, Do meu grupo ou Todos.
- `GET /api/contact-assignment-options` permanece com `contact.read` para listas de responsáveis em Flows/Atividades/Distribuições; a nova permissão usa endpoint próprio.
- Rotas dedicadas `PATCH /api/contacts/:id/account-manager` e `PATCH /api/companies/:id/account-manager` operam sem `contact.write`, aplicam visibilidade por tenant/conta e validam o candidato. Alterações efetivas geram evento de auditoria; contato também registra `accountManager` no histórico.
- Criação e edição combinada de contato/empresa bloqueiam `accountManagerId` explícito sem a permissão. A atribuição automática inicial ao próprio usuário em visão restrita permanece.
- UI de Contatos e Empresas mostra as opções e controles apenas ao perfil com a permissão.

## Verificações locais

- Backend Node 22 typecheck: aprovado.
- Frontend Node 22 build: aprovado.
- Testes focalizados Node 22 (`access-routes`, `company-contacts-permissions`, `contact-search`): **70/70** aprovados, sem skips.
- `scripts/check-permission-references.mjs`: 71 permissões declaradas, 55 concedíveis, 15 explicitamente indisponíveis; nenhuma referência de backend ausente inesperada.
- `git diff --check`: aprovado.

## Revalidação integrada — 2026-12-14

- `scripts/verify-local.sh` completou no projeto descartável `doctorsale-verify-prodready-20261214`: 102/102 verificações PostgreSQL; E2E geral 115 aprovados, 0 falhas, 2 skips; persistência 1/1; readiness 503 com banco parado e 200 após restauração; varredura de logs com 0 ocorrências sensíveis. Inclui testes de API/UI para esta permissão e migrações 0086/0087 no banco QA. Volumes QA preservados.
- Suíte backend executada em Node 22 por sete grupos para evitar encerramento do processo em uma execução longa: 903 aprovados, 0 falhas, 7 skips. Os skips são os casos específicos de login throttle, agora executados separadamente com os papéis de QA corretos: 8/8 passaram.
- Backend typecheck: aprovado. Frontend build de produção: aprovado. Checker: 71 permissões declaradas; `semantic_authorization_reviewed:false`. `git diff --check`: aprovado.
- Evidências brutas: `artifacts/qa/20261214T112453Z/`, especialmente `db-checks.json`, `e2e-1.txt`, `e2e-2.txt`, `backend-node22-batch-*.tap` e `login-throttle-node22.tap`.
- A rodada inicial encontrou três falhas de integração; foram corrigidos o grant do perfil administrador nos testes, o escopo da alteração de gerente no histórico de contatos (migração 0087) e o perfil da fixture do teste de escopo. A repetição integral do verificador passou.

## Limites

A alteração permanece no worktree local e não foi aplicada ao serviço público. A decisão funcional não fecha CTT-18 nem CONV-10 como um todo: integrações inbound reais, aceite do primeiro cliente e demais gates do mapa de prontidão continuam abertos. As migrações 0086/0087 ainda precisam passar pelo pipeline normal antes de qualquer release.
