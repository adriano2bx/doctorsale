# PERM-04 · revalidação de escopo ao criar atividade de contato · 2026-12-14

## Correção

A criação de atividade agora bloqueia a linha do contato visível enquanto grava e relê o registro pela consulta que aplica `contact_view` antes de responder. Se o contato não estiver mais visível, a transação falha com 404 e reverte a atividade. Isso fecha a janela entre a checagem inicial e a resposta com dados da atividade.

O E2E instala um trigger sintético temporário que troca o gerente no mesmo transaction boundary da criação; a API retorna 404, a atividade não persiste e a troca sintética também é revertida. O trigger e a função são removidos em `finally`.

## Verificações

- `scripts/verify-local.sh`, projeto Compose QA exclusivo `doctorsale-ctt-activity-scope-race-20261214`: exit 0; PostgreSQL DB checks 102/102; E2E principal 117 testes, 115 pass, 0 fail e 2 skips declarados; demais focais e verificações integradas passaram, incluindo persistência, seed recusado em `production`, readiness 503 com DB parado e 200 após retorno, scan de logs sem ocorrências sensíveis.
- No mesmo run, CONV-40 2/2, CONV-36 API 1/1 e UI 2/2, CONV-32 API 2/2 e UI 3/3, CONV-09/10 9/9, CTT-19 7/7, CTT-27 1/1, CTT-28 12/12, além dos demais alvos listados nos artefatos.
- Artefatos: `artifacts/qa/20261214T124411Z/`; endpoint de escopo race está no `e2e-1.txt`. O projeto temporário foi encerrado com `docker compose down`; volumes sintéticos foram preservados. Nenhum outro projeto Docker ou serviço remoto foi alterado.

## Regressão concorrente adicional

Uma execução posterior integrada em `artifacts/qa/20261214T125839Z/` adicionou concorrência multi-transação real: uma conexão PostgreSQL separada atualiza o gerente e segura o row lock enquanto a requisição HTTP começa. Depois do commit do gerente concorrente, a requisição termina com 404, nenhuma atividade é gravada e o gerente novo permanece confirmado; o teste restaura o fixture sintético. A suíte integrada inteira passou com DB 102/102, E2E 115 pass/0 fail/2 skips, focais, seed guard, persistência, readiness 503→200 e scan de logs sensíveis 0.

## Limites

O cenário comprova um interleaving concorrente específico do PostgreSQL, não teste de carga/exaustão de interleavings, nem revisão semântica global dos 247 handlers. CI oficial e aceite global de PERM-04 também são separados. PERM-04 continua PARCIAL; primeiro cliente segue **NÃO LIBERADO**. Sem deploy, servidor, EasyPanel ou alteração de serviço existente.

## Complemento · conclusão de atividade · 2026-12-14

A revisão posterior encontrou que a rota de conclusão bloqueava somente a atividade, não o contato, e lia a resposta final sem repetir `contact_view`. Corrigido ao bloquear contato + atividade e reaplicar o predicado de visibilidade na consulta de resposta. Regressão PostgreSQL concorrente agora confirma 404, atividade ainda programada e gerente concorrente preservado; relatório detalhado e TAP: `docs/qa/CONTACT-ACTIVITY-COMPLETION-SCOPE-QA-20261214.md` e `artifacts/qa/20261214T172932Z/contact-activity-completion-scope.tap`. Typecheck passou; CI oficial aguarda.
