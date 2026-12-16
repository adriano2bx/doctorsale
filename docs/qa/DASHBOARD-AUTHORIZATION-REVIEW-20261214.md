# Revisão focal de autorização · Dashboards · 2026-12-14

## Escopo

Leitura estática das oito rotas registradas em `backend/src/dashboards.ts`: Atendimento, rankings de Atendimento, séries de Atendimento, Conversão, Vendas, séries/rankings de Vendas e funil. Confronto com os testes PostgreSQL já existentes em `backend/test/dashboards*.test.ts` e com `DASHBOARD-PAGE-PERMISSION-QA-20261212.md`.

## Resultado

- Cada rota chama `requireAuth`; as rotas de página exigem `dashboard.view` e uma permissão aplicável à página, além da permissão de domínio (`conv.view`, `contact.read` ou `flow.view`).
- Atendimento, rankings e séries reutilizam `visibility(p, 'c', 2)` e limitam tenant, conversas, filtros de fila/canal/agente e visão individual/grupo. A rota recusa `conversationView=none` e organização Saúde, que não tem esse bloco.
- Conversão agrega somente contatos no período e aplica `contactVisibilitySql` (`all/mine/group/none`) no mesmo tenant. Não devolve identificadores nem campos de contato.
- Vendas usa `salesBase` nas consultas de indicadores, série, ranking e funil; filtra tenant, `kind='opportunity'`, período e escopo mine/group/global. A visão ampla depende dos grants de Flow. Valores só são consultados/devolvidos quando `flow.value.view` está efetivo.
- Testes existentes cobrem gates de página, cruzamento de tenant, mine/grupo/global, filas/canais/agentes, filtros recusados e ausência de campos monetários sem grant. Os relatórios `DASHBOARD-PAGE-PERMISSION-QA-20261212.md` e `PRODUCT-AUTHORIZATION-REVIEW-20261214.md` registram suites anteriores aprovadas.

Não identifiquei bypass de autorização nas rotas revisadas. Não executei testes nesta revisão; considerei somente o código e evidências citadas.

## Limites e status

O vínculo LST→Flow ainda não existe, então a parcela correspondente do bloco de Vendas permanece indisponível e não deve ser interpretada como zero. Esta revisão não avalia semântica de indicadores, exportação, UI, páginas futuras, privilégio mínimo do banco ou o restante dos handlers. `semantic_authorization_reviewed` permanece `false`; este resultado focal não libera o primeiro cliente. Sem alteração funcional, deploy ou acesso a servidor.

## Adendo · revogação concorrente · 2026-12-16

As oito rotas foram atualizadas para recarregar usuário ativo, perfil, permissões grantable, visão e escopos dentro da transação, sob o lock compartilhado usado pelas alterações administrativas de acesso. Os grants de página e domínio são revalidados antes da consulta. Atendimento/rankings/séries também revalidam `conversationView`; Conversão usa `contactView` atual; Vendas calcula a exposição monetária com os grants recarregados e o funil revalida `flow.value.view` dentro da transação. A intenção é serializar essas leituras com revogações concorrentes.

Revisão estática do diff e `git diff --check`; nenhum teste local foi adicionado ou executado. As suites existentes e o CI não provam por si só uma interleaving específica de revogação. A auditoria global de 262 handlers, validação independente, gates GATE-03/04 e aceites do cliente continuam abertos; o primeiro cliente segue NÃO LIBERADO. Sem deploy ou alteração remota.
