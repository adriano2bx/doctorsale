# Organização e catálogo de atividades · autorização transacional · 2026-12-16

## Escopo

Rotas de leitura/edição da organização, unidades de negócio e departamentos em `backend/src/company.ts`, e leitura/CRUD de tipos de atividade em `backend/src/activity-types.ts`.

## Correção

Cada handler recarrega usuário ativo, perfil, grants e escopos sob lock compartilhado na própria transação. Leituras exigem o `org.view`/`access.view` atual; gravações exigem `org.manage`/`access.manage` atual. Auditoria e consultas usam o ator/tenant recarregados. Regras de catálogo, tipos, aliases e comportamento não foram alteradas.

## Evidência e limites

Revisão estática e `git diff --check`; nenhum teste local foi adicionado ou executado. O CI do commit `8e1f7a9` passou (push/PR 5/5); o commit integrado `5aa77e0` passou CI push/PR 5/5 (runs `49771634118`/`49771647948`). A suíte existente não demonstra especificamente a interleaving de revogação. Esta revisão não converte propostas em requisitos nem conclui a auditoria dos 262 handlers.

Sem merge, deploy ou alteração em servidor/EasyPanel/DNS/banco/volumes. `semantic_authorization_reviewed:false` permanece.
