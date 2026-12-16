# D-02 · conclusão do checklist atribuído sem `flow.move` · 2026-12-15

## Achado

O backend já autorizava conclusão/reabertura somente ao destinatário atualmente atribuído, validando organização, item, etapa e estado do Flow enquanto mantém a linha do Flow bloqueada. O handler não exige `flow.view` nem `flow.move`. A interface contrariava esse contrato e desabilitava as ações quando faltava `flow.move`, permissão que a matriz atual mantém indisponível para concessão.

## Correção

Em `frontend/src/Flows.tsx`, ações de checklist atribuído agora dependem da autorização de atribuição validada pela API. Tarefas manuais continuam exigindo `flow.task.manage`; nenhuma permissão proposta foi concedida ou alterada.

## Evidência

- Teste de frontend comprova que ator sem `flow.view`/`flow.move` pode agir em checklist atribuído, mas não em tarefa manual; perfis com `flow.task.manage` mantêm as ações de tarefas manuais.
- Teste de integração PostgreSQL comprova que ator sem `flow.view` pode concluir e reabrir o item a ele atribuído, enquanto o detalhe do Flow responde 403.
- `node --test tests/frontend/flows-tabs.test.mjs`: 12/12; `tsc -p tsconfig.json --noEmit`: passou; `git diff --check`: passou.
- CI do commit `689ea4e`: push `49683454377` e PR `49683461107`, ambos 5/5 jobs, incluindo regressão backend PostgreSQL, frontend, Compose, builds OCI, SBOM, scans HIGH/CRITICAL e smoke do proxy.
- Build local via Vite não concluiu por `EACCES` preexistente ao gravar em `frontend/node_modules/.vite-temp`; build equivalente de avaliação/cliente passou na CI isolada.

## Limites

Isso corrige somente a affordance das ações de checklist e não aprova outras permissões ou funcionalidades. FLW-08 continua PARCIAL por modal/anexos e aceite, e a revisão semântica global segue incompleta. Nenhum dado real, servidor/EasyPanel, merge ou deploy foi utilizado.
