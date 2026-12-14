# CTT-21 · concorrência entre varredura e inbox de lembretes · 2026-12-13

## Falha e correção

O teste integrado encontrou uma notificação ausente de forma intermitente. O `GET /api/notifications` executava uma varredura imediata com `pg_try_advisory_xact_lock`. Se o scheduler periódico já possuía o lock, essa varredura retornava zero imediatamente e a rota podia consultar a inbox antes do commit da transação concorrente.

`sweepActivityReminders` agora aceita a opção `waitForLock`. A rota de inbox chama `runNow` com `pg_advisory_xact_lock`, aguardando a transação que já está processando aquela organização; o scheduler periódico mantém o modo não bloqueante. Após adquirir o lock, a rota varre novamente e então lê as notificações persistidas. O comportamento externo da API não mudou.

Foi adicionado `backend/test/contact-activity-reminders.test.ts` para verificar que `runNow` usa o lock bloqueante. Esse unit test não pôde ser executado neste worktree porque seus `node_modules` estão incompletos (`tsx` e o executável TypeScript ausentes); não foram instaladas dependências.

## Evidência

- Compose exclusivo `doctorsale-prm-reminderlock-20261213`, porta loopback 18424, volumes QA próprios e redes privadas QA; API e web foram construídas com o Dockerfile Node 22.
- Migrations/seed completaram e os db-checks passaram **96/96**.
- E2E principal: **111 aprovados, zero falhas e 2 skips declarados**.
- O cenário completo `contact-activity-reminders.test.mjs` foi repetido três vezes contra a mesma API e passou **1/1 em cada execução**. TAP e `SHA256SUMS`: `artifacts/qa/20261213T164046Z/reminder-reruns/`.
- `git diff --check` passou.

O script integrado parou durante o teste de UI CONV-39, após o segundo caso de sete, sem produzir `summary.txt`; portanto, não classifico essa execução como integração completa aprovada. Também não atribuo causa à interrupção. Os resultados E2E/backend listados acima permanecem evidências válidas de seus escopos.

Uma nova tentativa limpa, com projeto/volumes/porta/sub-redes exclusivos, verificou a configuração Compose e construiu as imagens Node 22. A subida falhou antes de iniciar a suíte: o daemon Docker respondeu `network … not found` ao iniciar o banco. O Compose do projeto recém-criado foi encerrado por nome exato; seus volumes de QA foram preservados. Nenhum container ou rede de outro projeto foi removido ou alterado. Essa tentativa não valida nem invalida o código da aplicação.

## Revalidação integrada concluída

Execução limpa posterior, `artifacts/qa/20261213T165127Z/`: migrations/seed idempotentes; db-checks **96/96**; E2E principal **111 pass / 0 fail / 2 skips declarados**; roteamento CONV-09/10 **9/9**; CTT-19 **6/6**; custo/margem **1/1**; UI CONV-39 **7/7**; BL-01 **5/5**; importação de Produtos **1/1**; CONV-12 **1/1**; logout desktop/mobile **10 cenários PASS**; CTT-27 **1/1**; seed corretamente recusado em `production`; persistência após reinício **1/1**; readiness **503→200**; scan de logs **0**. Manifesto `SHA256SUMS` validado.

O projeto Compose QA `doctorsale-firstclient-rerun-20261213` foi desmontado por nome exato; containers/redes ausentes confirmados e volumes QA preservados. Nenhum serviço preexistente foi alterado. Esta evidência fecha a revalidação integrada local dos fluxos cobertos; não constitui aceite do primeiro cliente, teste de provedor/produção, revisão integral de requisitos ou autorização de go-live. O unit test isolado do lock segue sem execução válida por dependências locais incompletas; o comportamento foi coberto pelo E2E focal 3/3 e pela integração completa acima.

**Errata de validação do unit test:** após a integração, o unit test isolado foi executado em container temporário Node 22, com `package.json`/lockfile e fonte montados somente leitura; `npm ci` ocorreu apenas no filesystem efêmero do container. Resultado: **1/1 pass**. Nenhuma dependência foi instalada no worktree. Assim, a pendência de unit test registrada acima foi fechada.

## Isolamento e limites

A stack Compose desta execução foi removida pelo nome exato, com containers e redes ausentes confirmados; somente os volumes QA foram preservados. Servidor, EasyPanel, serviços existentes, GitHub, commit, push e deploy não foram alterados. CTT-21 e a prontidão do primeiro cliente continuam sem aceite global; a matriz de produto e os gates externos seguem abertos.
