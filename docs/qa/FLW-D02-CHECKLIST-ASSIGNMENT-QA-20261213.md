# FLW-08 / FLW-15 · Atribuição automática D-02

## Escopo

Implementação local da decisão aprovada D-02: itens padrão do checklist são atribuídos ao responsável atual do flow, usuários atribuídos à etapa e membros ativos de grupos ativos atribuídos. Os destinatários recebem aviso interno e veem os itens em Minhas Tarefas, sem prazo individual. O destinatário pode alterar somente o item que lhe foi atribuído; isso não concede leitura do flow, acesso a contato, movimento de etapa ou outras tarefas.

## Implementação

- Migration `0080_flow_checklist_assignments.sql`: tabelas de associação e notificações, RLS por tenant, grants mínimos e backfill de flows já abertos.
- `backend/src/flows.ts`: atribuições no início/entrada de etapa; sincronização após mudança de responsável, configuração, checklist e grupos; API de tarefas/notificações; controle de item limitado a atribuição corrente.
- `backend/src/app.ts`: reavaliação de destinatários após mudanças de membro/status de grupo ou usuário.
- `frontend/src/Flows.tsx`, `frontend/src/shell.tsx`, `frontend/src/ActivityNotifications.tsx`: tarefas sem prazo individual, navegação de Minhas Tarefas independente do acesso geral a Flows, aviso interno e conclusão do item.
- Contrato local em `docs/contracts/LOCAL-FLOWS.md`; checks RLS/grants em `backend/src/db-checks.ts`.

## Verificação isolada

Rodada integrada em `artifacts/qa/20261213T201816Z/`, projeto exclusivo `doctorsale-qa-d02d-20261213`, porta local `18444`, volumes exclusivos de QA. O Compose foi encerrado por nome de projeto depois da rodada, sem remover os volumes. Nenhum outro projeto/serviço, servidor ou domínio foi alterado.

- API + PostgreSQL + Chrome no contrato CTT-19/FLW: 7/7, incluindo cenário D-02 para responsável e usuário adicional sem `flow.view`; lista e aviso chegaram ao destinatário, título foi ocultado e ele concluiu o item atribuído.
- Reexecução focada do teste FLW: 7/7 após ampliar D-02 para adicionar o usuário da etapa depois da abertura do flow ativo; sincronização de atribuições existentes também passou.
- `db-checks`: 100/100; RLS dos dois registros novos e grants de menor privilégio passaram.
- E2E geral: 115 testes, 113 aprovados, 0 falhas, 2 skips existentes.
- CONV-09/10 9/9; UI FLW-19 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 13/13 cenários; logout 10/10; CTT-27 1/1; CTT-28 UI 12/12; persistência 1/1.
- Seed recusado em produção; readiness 503 com DB parado e 200 após retorno; varredura de logs 0 ocorrências.
- TypeScript do backend e bundle web foram compilados no build OCI. O `npm run build` local do web passou pelo typecheck, mas Vite não conseguiu gravar em `frontend/node_modules/.vite-temp` por permissão local; o build OCI isolado passou.

## Limites

FLW-08/FLW-15 continuam PARCIAIS no mapa de prontidão: anexos/modal/histórico completo do checklist (FLW-22/24), operação multi-instância de notificações e aceite do primeiro cliente ainda não estão fechados. Este relatório não libera dados reais, deploy nem go-live. Código não foi publicado.
