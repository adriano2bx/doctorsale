# Autorização de configurações de Requisição e Orçamento · 2026-12-14

## Escopo

Revisão estática das cinco rotas registradas por `backend/src/requisition-settings.ts`:

- `GET /api/settings/requisition-categories`
- `POST /api/settings/quote-design-categories`
- `PATCH /api/settings/quote-design-categories/:id`
- `POST /api/settings/requisition-categories`
- `PATCH /api/settings/requisition-categories/:id`

## Controles observados

- Todas passam pela função `authorize`, que chama `requireAuth`, exige `flow.config.manage` e rejeita organizações cujo `orgType` não seja `negocios` antes das consultas específicas dessas rotas.
- Cada leitura ou mutação de dados ocorre dentro de `withTenant(pool, p.orgId, ...)`; consultas e atualizações também incluem `organization_id`. Funis e designs referenciados são verificados no mesmo tenant e em estado ativo antes de criar ou ativar associação.
- A resposta contém nomes e configuração de funis/designs de orçamento da própria organização. Não consulta nem devolve contatos, dados sensíveis, mensagens, valores de oportunidades ou IDs de outras organizações.
- A rota de leitura materializa a configuração padrão se ainda estiver ausente, sob advisory transaction lock por organização. As mutações registram evento de auditoria sem copiar conteúdo de contato.
- O teste existente `CPB-27 / ORC-02` em `backend/test/flows.test.ts` cobre perfil sem `flow.config.manage` (403), isolamento de tenant e validação de funil incompatível. O CI oficial no HEAD `2fe2e4b6c9041d72dba1c72b7f81233b82ab0fa6`, run `49406204723`, executou a regressão backend PostgreSQL 16: 985/985, sem falhas ou skips.

## Lacuna de decisão e limites

REC marca CPB-27 e ORC-02 como `Validado`. Na PROP, a seção de Configurações inclui “Gerenciar flows” como `✔`, mas a linha específica “Requisição e Orçamento” no catálogo de permissões está marcada `➕`. Portanto, associar a configuração CPB-27/ORC-02 a `flow.config.manage` é uma interpretação da permissão ampla de configuração de Flows; não há decisão explícita sobre quais perfis de cliente devem receber essa capacidade para as categorias e designs de orçamento. Os perfis padrão novos recebem permissões `flow.*` somente no Master (migration `0040`), mas customizações de perfis podem conceder `flow.config.manage`. Não alterei essas regras, não inferi aprovação da proposta e não criei uma permissão nova. A matriz efetiva do cliente precisa ser definida antes de delegar esta configuração a outros perfis.

Esta leitura não é revisão independente nem auditoria dos demais handlers. Não executei testes nesta revisão. Concorrência entre desativação de um design e a associação simultânea a uma categoria não foi examinada aqui como requisito de consistência. A revisão semântica global continua incompleta; não declarar primeira liberação.

Nenhum servidor, EasyPanel ou serviço existente foi acessado ou alterado.
