## PRM-R10 / CTT-27 · revalidação em contatos semelhantes · 2026-12-17

- Corrigi `POST /api/contacts/similar`: revalida grants `contact.write`/`contact.read` e, para entradas sensíveis, `contact.sensitive.read` sob lock compartilhado antes da busca; a principal atual também define `contact_view`, auditoria e resposta.
- A regressão de revogação pós-autenticação passou no CI push/PR `50109148761`/`50109167238`, 5/5 cada, incluindo backend/PostgreSQL. Teste usa pool mockado, não comprova interleaving de transações reais. Relatório `docs/readiness/2026-12-17-contact-similarity-auth/`.
- Corrige gap desta rota, mas não encerra PRM-R10/CTT-27 ou auditoria semântica global de 262 handlers. Sem alterações em produção, servidor, banco, volumes ou deploy.

## Presença do agente · revalidação sob revogação concorrente · 2026-12-17

- Corrigi `GET/PUT /api/me/presence`: ambas revalidam `conv.message` e o perfil atual sob lock compartilhado antes da leitura/gravação; a leitura e a auditoria usam organização/usuário atuais.
- Teste focal Fastify simula a revogação do grant depois da autenticação e verifica que nenhuma consulta/mutação de presença ocorre. Commit `847b6c334daf26283f76e9cbde7d63813872fc48`; enviado ao branch do PR #1.
- CI push/PR `50111094479`/`50111108567` passou 5/5 jobs em cada workflow, incluindo backend/PostgreSQL, frontend, Compose, secret scan, builds/scan OCI/SBOM e smoke do proxy. O mock não comprova interleaving PostgreSQL real; parecer `docs/readiness/2026-12-17-presence-auth-revalidation/`.
- A leitura focal de 2026-12-15 não cobria essa corrida; errata e aditivo do inventário agora apontam para a correção. Reconciliação documental `d9e9cf2` passou CI push `50111802672`, 5/5 jobs, incluindo regressão backend/PostgreSQL e scans/smoke OCI. PR #1, Orca e catálogo foram lidos de volta; branch em sincronização. Auditoria semântica global, gates do primeiro cliente e aceite continuam abertos; sem alteração em produção/deploy.

## Catálogos de tags de contato · revalidação sensível · 2026-12-17

- `GET /api/contact-tags` e `GET /api/professional-tags` agora revalidam `contact.sensitive.read` sob lock compartilhado dentro da transação antes de consultar tags. A revalidação de escrita existente foi preservada sem exigir `contact.write` para leitura.
- Teste Fastify focal modela revogação após autenticação e garante 403 sem SELECT de tags nos dois endpoints. Commit `c1d761b1cfaaba19ed9f94b49f4484e0cdd4a6aa`; CI push `50113500656` e PR `50113516172` passaram 5/5 jobs cada.
- Relatório `docs/readiness/2026-12-17-contact-tag-catalog-auth/`. O teste mockado não prova interleaving PostgreSQL real. Sem mudanças em grants, REC/PROP, produção ou deploy; revisão semântica global continua aberta.
- Reconciliação documental `e8c3cc7` passou CI push/PR `50114159626`/`50114168708`, 5/5 jobs cada. PR #1 OPEN/DRAFT; Orca e catálogo apontam para o HEAD lido de volta.

## Catálogos de configuração e qualificação · grants atuais · 2026-12-17

- `GET /api/settings/tags` revalida `access.view`; `GET /api/contact-qualification-options` revalida `contact.read`; `GET /api/settings/contact-qualification-options` revalida `access.view`, sempre sob lock compartilhado na transação antes da leitura.
- Teste Fastify simula revogação pós-auth e espera 403 sem consulta ao catálogo. Commit `16e55b0be88fb18ad54deddad8294d017cfef972`; CI push `50115382922` e PR `50115398077` passaram 5/5 jobs cada.
- Parecer `docs/readiness/2026-12-17-configuration-catalog-auth/`. Teste usa pool mockado e não prova interleaving PostgreSQL real. REC/PROP inalterados; revisão global continua aberta e nenhum deploy/produção foi tocado.
- Reconciliação `ef1588a` passou CI push/PR `50116173107`/`50116188174`, 5/5 jobs cada. Branch e PR #1 lidos de volta; auditoria global e primeiro cliente permanecem abertos.

## Respostas rápidas pessoais · revalidação do grant de leitura · 2026-12-17

- `GET /api/personal-quick-replies` agora revalida `conv.personal_quick_replies.manage` sob lock compartilhado dentro da transação antes de consultar os textos do usuário atual.
- Teste Fastify simula revogação após autenticação, espera 403 e garante ausência de SELECT do conteúdo. Commit `da260dd49bff57ac7fcd7af0f0c1337d76ca2a34`; CI push `50117052422` e PR `50117062838` passaram 5/5 jobs cada.
- Parecer `docs/readiness/2026-12-17-personal-quick-replies-auth/`. A regressão usa pool mockado e não comprova interleaving PostgreSQL real. Sem deploy/alteração em produção; autorização global continua em revisão.

## CTT-21 · revalidação da caixa de notificações · 2026-12-17

- Corrigi a leitura sensível de `GET /api/notifications`: agora revalida usuário, perfil, `contact.read`, `contact.sensitive.read` e `contact_view` sob lock compartilhado dentro da transação, após o scheduler. Mantém filtro por organização/destinatário e a resposta vazia sem acesso sensível.
- Commit `2d653a2eff7a7820cc3fcfcdc4cfcebb2e5a93e1`; CI push/PR `50103792083`/`50103806033` passou 5/5 jobs cada, incluindo regressão backend/PostgreSQL. Não há teste dedicado de interleaving.
- Parecer `docs/readiness/2026-12-17-notification-read-authorization/`. Acrescentei teste focal Fastify que simula revogação de `contact.sensitive.read` depois do `requireAuth`, verifica reload sob lock e ausência de consulta às notificações; a regressão real de interleaving entre transações PostgreSQL segue sem prova. Teste no commit `ae74bc2`; CI push/PR `50106678640`/`50106693972` passou 5/5 jobs cada, incluindo regressão backend/PostgreSQL. O teste mockado não prova bloqueio de uma transação concorrente PostgreSQL. CTT-21, PRM-R5 e revisão global continuam parciais/abertos. Sem acesso ou alteração em produção, servidor, EasyPanel, banco, volumes ou deploy.

## Read-back final · autorização em Produtos · 2026-12-17

- Código `8a6bb39` revalida grants de Produtos dentro das transações; CI push/PR `50099152879`/`50099168026` passou 5/5. Ajuste do pin móvel Alpine em `0ba0a58`; CI push/PR `50100906018`/`50100927527` passou 5/5.
- Reconciliação `06dd97e` inclui o read-back e o pacote de readiness; CI push/PR `50101720689`/`50101743384` passou 5/5. HEAD de trabalho `06dd97e`, branch sincronizada ao remoto; PR #1 OPEN/DRAFT.
- Relatório `docs/readiness/2026-12-17-product-auth-revalidation/`. Revisão global semântica segue aberta; PRD-09–12 e gates de primeiro cliente permanecem pendentes. Nenhuma mudança em servidor, EasyPanel, banco, volumes ou deploy.

## Ajuste do build web Alpine · 2026-12-17

- A execução documental intermediária CI `50100127565`/`50100151034` falhou no build web porque `frontend/Dockerfile` exigia pacotes `r34` que já não estavam disponíveis no repositório Alpine, enquanto a base atualizada requeria `r35`. O erro não era de autorização.
- Commit `0ba0a5803735bae3dd5d420ddaeb113963f08457` removeu a pinagem transitória de patch e mantém `apk --upgrade` para instalar pacotes atuais. CI push/PR `50100906018`/`50100927527` passou 5/5 jobs cada, incluindo backend/PostgreSQL, frontend e build/scan OCI/SBOM.
- HEAD remoto `0ba0a58`; PR #1 OPEN/DRAFT. A revisão semântica global e gates de primeiro cliente seguem abertos; nenhum deploy ou servidor foi alterado.

## Revalidação de autorização · Produtos e Serviços · 2026-12-17

- Corrigi a corrida de revogação em rotas transacionais do catálogo: agora o principal e os grants são recarregados e revalidados sob lock compartilhado, dentro da transação; a operação mantém o lock até o commit. As rotas de arquivos preservam seu helper específico.
- Commit `8a6bb39296d33981fdf7a93146f98f1872ac4950`; CI push `50099152879` passou 5/5 jobs, incluindo typecheck/build e regressão PostgreSQL completa. Sem teste local/dedicado de interleaving.
- Parecer canônico `docs/readiness/2026-12-17-product-auth-revalidation/`. `semantic_authorization_reviewed:false` permanece; PRD-09–12 e gates globais/primeiro cliente continuam pendentes. PR #1 OPEN/DRAFT; sem merge, deploy ou mudança no servidor.

## Auditoria estática Customer · dados sintéticos · 2026-12-17

- Revisei superfícies runtime em `frontend/src`, `backend/src`, `backend/migrations` e `deploy/easypanel/compose.yaml`. Não encontrei registros comerciais de demonstração embutidos na UI Customer nem seed de contatos/conversas no caminho normal de produção.
- Fixtures de contatos e conversas estão em `backend/src/seed.ts`, guardadas contra NODE_ENV production/customer e dependentes de opt-in; bootstrap evaluation é isolado, customer requer identidade e organização explícitas; simulação Customer é desabilitada por configuração e guardas da API.
- Migrations criam perfis e catálogos organizacionais padrão, não registros de pacientes/clientes ou transações fictícias. Pacote canônico `docs/readiness/2026-12-17-customer-synthetic-data/`.
- Commit `d1d6123` passou CI push/PR `50095362767`/`50095375896`, 5/5 jobs cada; frontend evaluation/customer, backend/PostgreSQL, Compose, secret scan e imagens/SBOM passaram.
- Limite: análise estática não verifica banco/volume existente nem artefato publicado. Não houve deploy ou acesso/escrita no servidor; CI da branch passou, sem teste manual/local nesta rodada. GATE-04, revisão semântica global, privacidade/retention, provedores e aceite seguem abertos; primeiro cliente NÃO LIBERADO.

## Cópia Customer e asserção de exportação · CI reconciliada · 2026-12-17

- `95125bf` esclarece a disponibilidade de atividades em Flows e que campanhas aguardam provedor de envio conectado e homologado. Push CI `50092371425` passou 5/5; PR `50092394472` falhou 1/1000 no teste de exportação de produtos porque o SKU dinâmico continha a sequência `4321` que o teste procurava para garantir ausência do custo.
- `8e39c0f` limita a asserção ao campo CSV exatamente igual a `"4321"`; não muda comportamento da aplicação. CI push/PR `50093174992`/`50093191741` passou 5/5 jobs cada.
- Commit `793d077` de textos de produção: CI push/PR `50090936774`/`50090945780` passou 5/5. Reconciliação documental `7d864dc`: push/PR `50091609423`/`50091622549` passou 5/5. Relatório `docs/qa/CUSTOMER-PRODUCTION-COPY-20261217.md`.
- Branch segue em PR #1 OPEN/DRAFT; sem merge/deploy/alteração de servidor. Auditoria dinâmica integral de conteúdo fictício, revisão semântica, GATE-03/04 e demais critérios de primeiro cliente continuam abertos.

## Auditoria estática de conteúdo Customer · aditivo de cópia · 2026-12-17

- Corrigi textos acessíveis de Configurações, indisponibilidades de Contatos e módulos em construção que expunham “MVP local”/“local” ao cliente; limitações continuam explícitas como indisponíveis nesta versão. Removi referência de documentação interna da tela de módulo em construção.
- Corrigi a descrição das Listas Inteligentes: publicação registra uma revisão e emissão separada habilita o link público existente (`/oferta`); não envia mensagens. O texto anterior negava a existência da página pública apesar da rota e API presentes.
- Varredura estática encontrou perfis/contatos sintéticos no seed, que falha em `NODE_ENV=production`, modo `customer` e sem `DOCTORSALE_SEED=1`; bootstrap evaluation reserva o tenant sintético e customer exige dados explícitos. Isto não comprova estado do deploy nem conclui varredura dinâmica.
- Relatório `docs/qa/CUSTOMER-PRODUCTION-COPY-20261217.md`. CI do código `793d077` passou: push/PR `50090936774`/`50090945780`, 5/5 jobs cada; CI da reconciliação documental pendente. Sem teste local, alteração de registros/servidor ou modificação do mockup. Auditoria integral, GATE-03/04, revisão semântica, integrações e demais gates de primeiro cliente continuam abertos.

## Customer · textos de interface válidos em produção · 2026-12-17

- A dica acessível de Canais não chama configuração de Customer de simulada; notas de Estoque e erros de Flows não descrevem produção como ambiente local. As limitações reais de integração continuam explícitas.
- Relatório `docs/qa/CUSTOMER-PRODUCTION-COPY-20261217.md`; revisão estática. CI push/PR `50088551993`/`50088565677` passou 5/5 jobs cada. Nenhum teste/build local ou alteração no servidor.

## Customer · guarda de simulação na interface de Atendimento · 2026-12-17

- Entrada simulada, resposta simulada e simulação de status de entrega agora exigem build `evaluation` além da flag e permissão da API. `isEvaluationBuild` só ativa avaliação explicitamente em bundles de produção; Vite dev mantém avaliação local por padrão. O bundle customer não renderiza controles simulados mesmo diante de uma flag de API incoerente.
- Relatório `docs/qa/CUSTOMER-ATTENDANCE-SIMULATION-UI-GUARD-20261217.md`; CI de `beed993` push/PR `50085593515`/`50085609451` e de `e70d841` push/PR `50086496163`/`50086506820` passou 5/5 jobs cada. Sem execução local de testes/build; nenhuma alteração no servidor.

## Customer · simulação rejeitada no startup · 2026-12-17

- Corrigi uma combinação inválida que permitia `DOCTORSALE_DEPLOYMENT_MODE=customer`, `NODE_ENV=development` e `SIMULATED_CHANNEL=1`. O modo customer agora falha fechado antes do startup; evaluation continua aceitando o canal simulado de QA em development.
- Node 22.23.4 `backend/test/config.test.ts`: 27/27; typecheck e `git diff --check` passaram. Execução exploratória do Node 20 local terminou em SIGSEGV antes dos testes; runtime não suportado (`engines >=22`), não conta como evidência.
- Parecer `docs/qa/CUSTOMER-SIMULATION-STARTUP-GUARD-20261217.md`. CI push `50078217890` e PR `50078229412` passaram com sucesso (5/5 jobs cada: backend/PostgreSQL, frontend, Compose, secret scan e imagens/SBOM com smoke de headers). Nenhuma alteração no servidor. Auditoria integral de dados sintéticos e GATE-03/04 permanecem abertos.

## Customer · build Docker direto assume modo customer · 2026-12-17

- Auditoria de conteúdo encontrou `frontend/Dockerfile` com `DOCTORSALE_WEB_MODE=evaluation` como padrão. Embora o Compose EasyPanel já enviasse `customer`, um build Docker direto sem argumento criava bundle de avaliação. O padrão agora é `customer`; evaluation requer seleção explícita.
- Aditivo registrado em `docs/qa/FRONTEND-CUSTOMER-MODE-QA-20261214.md`. CI push `50079548030` e PR `50079558961` passaram 5/5 jobs cada, incluindo builds de evaluation/customer, Compose, regressão backend/PostgreSQL, secret scan e imagens/SBOM com smoke do proxy. Nenhum servidor foi alterado. Auditoria global de dados fictícios e primeiro cliente permanecem NÃO LIBERADOS.

## Customer · fixtures de e-mail recusadas por modo · 2026-12-17

- `insertEmailFixture` e `email-queue-fixture.ts` agora recusam `DOCTORSALE_DEPLOYMENT_MODE=customer`, mesmo com `NODE_ENV=development`; o helper não grava e o script falha antes de abrir a conexão. Parecer `docs/qa/CUSTOMER-EMAIL-FIXTURE-GUARD-20261217.md`.
- CI push `50081161276` e PR `50081173590` passaram 5/5 jobs cada, incluindo regressão backend/PostgreSQL, frontend, Compose, secret scan e builds/scans OCI com smoke do proxy. Não houve conexão com banco customer nem alteração de servidor. Auditoria global de conteúdo sintético continua aberta.

## Customer · nome real na criação da conta inicial · 2026-12-17

- O bootstrap customer não usa mais `full_name='Master'`: exige nome real da pessoa via `DOCTORSALE_BOOTSTRAP_ADMIN_NAME`, com recusa de rótulos genéricos. O tenant de avaliação mantém o nome sintético isolado. Reruns com usuário existente não leem o campo.
- Guia EasyPanel, Compose e testes de bootstrap atualizados. Parecer `docs/qa/CUSTOMER-BOOTSTRAP-REAL-ADMIN-NAME-20261217.md`. CI push `50083456644` e PR `50083479379` passaram 5/5 jobs cada: backend/PostgreSQL, frontend, Compose, secret scan e builds/scans OCI com smoke do proxy. Contas já criadas e produção não foram alteradas.

## GATE-03 · procedimento Cloudflare/EasyPanel preparado · 2026-12-17

- Confirmei `trustProxy:false`, login `POST /api/auth/login`/401, limitador interno por organização/e-mail, topologia `web`→`api` e origem diretamente alcançável; Fastify não pode inferir IP real atrás desse proxy sem configuração confiável.
- Criei `docs/operations/GATE-03-CLOUDFLARE-EASYPANEL-RUNBOOK.md` com expressão por hostname/rota, limites de campos por plano, contagem de 401 quando suportada, resposta API 429, mitigação de bypass por Tunnel/AOP/allowlist com cautelas do host compartilhado, e critérios de aceite/alerta. Fonte técnica Cloudflare citada no documento.
- Não configurei rate limit, Cloudflare, EasyPanel, firewall, servidor, DNS ou tráfego de teste. GATE-03 segue aberto até homologação externa; PR/CI valida somente os documentos/candidato.

## Revisão focal CTT-12 · autorização de links sociais · 2026-12-17

- Revi criação/edição, leitura do cartão, escopo tenant/`contact_view`, persistência e histórico; nenhum bypass identificado. Links hoje são dados do cartão protegidos por `contact.read`, não por grant próprio; alinhar classificação/acesso no inventário final sem inferir nova permissão. Testes E2E e RLS existentes cobrem validação, isolamento entre organizações e minimização do histórico; sem prova de corrida específica. Parecer `docs/qa/CTT12-SOCIAL-PROFILES-AUTHORIZATION-REVIEW-20261217.md`. Commit `d6af0ed`; CI push `50074541313` e PR `50074543377` passaram 5/5 jobs cada. Auditoria global e primeiro cliente seguem NÃO LIBERADOS.

## GATE-03 · reduzir exaustão por identidade inexistente · 2026-12-17 14:15 UTC

- Migration `0094` marca chaves de contas existentes e, sob saturação, substitui somente chaves de identidades não confirmadas sem lease ativo. Estado de contas conhecidas e leases ativos são preservados. Checker DB atualizado; parecer `docs/qa/LOGIN-THROTTLE-UNKNOWN-IDENTITY-EVICTION-REVIEW-20261217.md`.
- Commit `3407855f9ea1a92c5fda9c5ac0a0389949aa70b1` enviado à branch. CI push `50072559786` e PR `50072574581` passaram 5/5 jobs; backend Node 22/PostgreSQL 16 passou 997/997, zero falhas/cancelamentos/skips.
- Verificação local: typecheck e `git diff --check` passaram; auth-hardening Node 22 passou 17/17; teste isolado login-throttle em PostgreSQL 16.16 descartável, com papéis runtime/migrator, passou 8/8. Containers descartáveis removidos.
- GATE-03 segue aberto: ainda requer limiter confiável por origem, defesa contra bypass direto ao origin e alertas/monitoramento homologados no hosting. Nenhum deploy ou alteração no servidor.

## Canais customer sem rótulo de simulação · 2026-12-17 13:56 UTC

- `GET /api/settings/channels` agora devolve `simulatedChannel: null` em `customer`; o descritor de simulação só aparece em `evaluation` com a flag ativa. Interface também diferencia a avaliação de um cliente sem provedor conectado. Regressão PostgreSQL sintética cobre ambos os modos.
- Commit `d9f8780646c8ecb4d4afb41c22e9d3fdc240f67a` enviado para `codex/prod-readiness-local`. CI push `50068511711` e PR `50068518877` passaram 5/5 jobs cada; backend Node 22/PostgreSQL 16: 997/997, 0 falhas/cancelamentos/skips. Typechecks backend/frontend e `git diff --check` locais passaram.
- PR #1 segue OPEN/DRAFT e `main` não mudou. Nenhum deploy ou alteração no servidor. A CI valida o candidato na branch, não a instalação pública nem as integrações externas.
- Primeiro cliente continua NÃO LIBERADO: GATE-03/04, revisão semântica de autorização, privacidade/retention/aceite e integrações contratadas permanecem em aberto. Credenciais, backup externo, responsável humano e Jira dispensados conforme decisão registrada.

## DSP customer sem dados de simulação · 2026-12-17 13:40 UTC

- Em andamento na branch `codex/prod-readiness-local` (base local `c7a65fc`): modo `customer` agora rejeita gravações de simulação, oculta campanhas/eventos simulados nos endpoints pertinentes e remove indicadores/linguagem de simulação da interface customer. `evaluation` mantém o fluxo de QA. Nenhum registro pré-existente é apagado.
- Corrigido o índice do parâmetro SQL da fotografia de candidatos após incluir a flag de modo; atualizados contrato e regressão PostgreSQL. Revisão focal `docs/qa/CUSTOMER-DSP-NO-SIMULATION-REVIEW-20261217.md`.
- Commit `ecaaa821da261dbba046c75704bcbffeb482219a` publicado em `codex/prod-readiness-local`. CI push `50065692156` e PR `50065702139` passaram 5/5 jobs cada; backend Node 22/PostgreSQL 16: 997/997, sem falha/cancelamento/skip; frontend evaluation/customer, wiring, Compose, secret scan, OCI/SBOM e proxy smoke passaram. Relatório `docs/qa/CUSTOMER-DSP-NO-SIMULATION-REVIEW-20261217.md`.
- Evidência local: `git diff --check` e typecheck backend/frontend passaram. Build frontend e `backend npm run build` locais foram impedidos por permissões preexistentes em `node_modules/.vite-temp` e `backend/dist` pertencentes a root; não alterei permissões/dependências. CI executou build completo. Teste focal PostgreSQL também coberto pela regressão CI, sem execução local por ausência das URLs de DB.
- PR #1 permanece OPEN/DRAFT, sem merge. Não houve deploy nem acesso/alteração no servidor. Revisão semântica global, gates de produto/privacidade/provedores/aceite e GATE-03/04 continuam bloqueando o primeiro cliente.

## Rechecagem GATE-03/04 somente leitura · 2026-12-17 13:10 UTC

- GET anônimo de `/api/health/ready` via Cloudflare e com TLS/Host fixados na origem `2.25.146.62`: ambos HTTP 200 e schema `0058_dsp_campaign_permanent_gate`; a resposta direta veio de nginx. Origem diretamente alcançável e `Strict-Transport-Security` ausente. CSP e `Cache-Control: no-store` observados.
- Candidata local segue em migration `0093`; não identifica o digest nem prova o código ativo. GATE-03/04 permanecem abertos.
- Apenas GETs sem sessão/autenticação; nenhum login, escrita ou mudança no servidor/EasyPanel/DNS/banco/volume.

## Remoção de exemplo fictício do CSV de Produtos · 2026-12-17

- A interface oferecia no modo customer um modelo CSV com uma linha de produto inventada. O arquivo agora contém somente o cabeçalho; o fluxo de importação não foi alterado. Parecer `docs/qa/CUSTOMER-UI-FICTITIOUS-SAMPLE-DATA-REVIEW-20261217.md`.
- Revisão estática; sem teste/browser local dedicado. CI push `50059199264` e PR `50059210519` passaram 5/5 jobs cada (incluem build/wiring de frontend, backend/PostgreSQL, Compose, secret scan e imagens/SBOM). Isso remove o exemplo de interface, mas não comprova publicação; versão pública segue desatualizada conforme GATE-04. Sem alteração no servidor.

## Confirmação pública GATE-03/04 · 2026-12-17 12:55 UTC

- Repetidos somente GETs anônimos de readiness via Cloudflare e diretamente ao origin `2.25.146.62`: ambos HTTP 200/schema `0058_dsp_campaign_permanent_gate`; origem acessível e HSTS ausente. Ray ID edge `a6b6153a98011cf9-GRU`.
- Não houve sessão, escrita ou alteração em servidor/EasyPanel/DNS/banco/volume. GATE-03/04 e liberação do primeiro cliente permanecem abertos; evidência adicionada a `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261217-1244UTC.md`.

## CI e publicação · 2026-12-17 12:50 UTC

- Read-back do GitHub para HEAD `273d0c5331323baefc822e9d0e7379d8cbde6bcc`: os runs push `50055894974` e PR `50055903688` concluíram com sucesso, cinco jobs cada (backend/PostgreSQL, frontend, secret scan, Compose guards e imagens/SBOM).
- PR #1 permanece OPEN/DRAFT, sem merge; `main` não foi alterada. Isso atesta apenas o código da branch. GATE-03/04, revisão semântica dos 262 handlers e gates de cliente continuam abertos.
- O read-back público e direto da origem de 12:44 UTC segue registrado em `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261217-1244UTC.md`: público ainda reporta schema 0058, candidata local chega a 0093, HSTS ausente e origem diretamente acessível. Nenhuma alteração no servidor.

## Modo customer sem tenant sintético · 2026-12-16

- Candidate altera `DOCTORSALE_DEPLOYMENT_MODE` para controlar API, bootstrap e frontend com um único valor; `customer` é o padrão no Compose e `evaluation` exige escolha explícita.
- Migration 0093 adiciona verificação booleana de tenant reservado; API em `customer` falha fechada se encontrar `doctorsale-avaliacao`. Bootstrap customer recusa esse slug.
- Guia agora orienta projeto/volume próprios para cliente. O banco de avaliação existente não é apagado nem convertido; deve permanecer intacto. Não houve mudança no servidor/EasyPanel.
- Implementação local ainda sem teste/build nesta rodada; CI será acionada pelo push pedido. `git diff --check` passou antes do registro.
- Isso evita que o cliente leia a organização sintética, mas não fecha revisão funcional/semântica, privacidade, hosting, fornecedores nem aceite. Primeiro cliente permanece NÃO LIBERADO.

## GitHub e CI da candidata · 2026-12-16

- Commit documental `487135b12215067a4d103a3ac6382a570362f472` foi enviado para `codex/prod-readiness-local`. GitHub read-back: PR #1 OPEN/DRAFT, sem merge, base `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- CI do commit passou 5/5 jobs em push `49714061532` e pull request `49714068997`; backend/PostgreSQL, frontend, Compose guards, secret scan, builds/scans OCI e proxy smoke concluídos com sucesso.
- O corpo do PR foi reconciliado com esse HEAD, recibos e evidências de dependências/permissões. Isso não altera o status de liberação: revisão semântica global, GATE-03/04 e demais gates de cliente continuam abertos. Servidor/EasyPanel/DNS/banco/volumes intocados.

## Recontagem do catálogo de permissões · 2026-12-16

- Checker atual: 71 chaves declaradas, 55 geralmente concedíveis, 15 indisponíveis e uma Master-only; zero referências inesperadas ausentes. Relatório `docs/qa/PERMISSION-REFERENCE-CHECK-20261216.md` corrige fotografia anterior 70/54, preservada como histórica.
- Nenhuma permissão/grant foi alterada. O checker continua heurístico e registra `semantic_authorization_reviewed:false`; revisão semântica dos 262 handlers e primeiro cliente seguem NÃO LIBERADOS.

## Auditoria de advisories de dependências · 2026-12-16

- `npm audit --json` foi consultado para os lockfiles do backend (106 dependências reportadas) e frontend (119); 0 advisories em ambas as áreas. Relatório `docs/qa/DEPENDENCY-AUDIT-20261216.md`, com hashes e limites.
- Nenhum pacote foi instalado/atualizado e nenhum teste/build/deploy foi executado nesta auditoria. Este resultado não prova segurança da imagem servida nem libera o primeiro cliente.
- Primeiro cliente continua NÃO LIBERADO: GATE-03 depende de mitigação confiável por origem no edge/proxy; GATE-04 e gates funcionais, privacidade/base legal/retenção, fornecedor e aceite continuam abertos. Nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes.

## Read-back público somente leitura · 2026-12-16 03:27 UTC

- `GET /` e `/api/health/ready` responderam HTTP/2 200; Ray IDs Cloudflare `a6aa98511e0e8fcb-GRU` e `a6aa9854cc51566f-GRU`. O 502 anterior não se reproduziu.
- A raiz continua avaliação/dados fictícios com `noindex`; readiness permanece schema `0058_dsp_campaign_permanent_gate`, sem prova de imagem/SHA. HSTS ausente e CSP pública divergente da candidata. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0327Z.md`.
- Não houve sessão/credencial, SSH ou escrita. Candidata do PR não está comprovadamente publicada; GATE-04 e primeiro cliente continuam NÃO LIBERADOS.

## Reconciliação do HEAD documental · 2026-12-16

- Read-back do GitHub: PR #1 continua OPEN/DRAFT, branch `codex/prod-readiness-local`, HEAD `72a7ad7754491a5de3e5e5da9c340c8877edeba1`; workflow de pull request `49708413906` concluído com sucesso. O PR registra 10/10 verificações verdes. `main` continua `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- Read-back Orca: worktree `prod-readiness-local` ativo/in-progress, sem agente ou terminal ativo; PR vinculado #1. Catálogo do portfólio aponta para o mesmo HEAD após reconciliação.
- Isso valida somente o HEAD da branch/PR. Auditoria semântica global dos 262 handlers, GATE-03, hosting/domínio/versão servida, privacidade/base legal/retenção, fornecedor, módulos e aceite continuam abertos. Primeiro cliente NÃO LIBERADO.
- Restrição vigente: nenhum acesso SSH ou escrita no servidor/EasyPanel/DNS/banco/volumes, nenhum deploy/merge, sem impacto aos serviços existentes. Jira N/A: dispensado por decisão explícita da direção. Próxima ação: continuar revisão e preparação local; gates externos aguardam homologação/aceite sem alterar produção.

## CTT-18 / CONV-09 · corrida de autorização da fila preferencial · 2026-12-16

- Revisão encontrou TOCTOU entre escopo carregado por `requireAuth` e escrita de fila preferencial. `validatePreferredQueue` toma o lock advisory compartilhado de autorização e relê o acesso efetivo na transação da gravação; mutações de usuários, perfis e grupos tomam o lock exclusivo até o commit.
- Regressão E2E `conv10-account-manager-routing.test.mjs` passou 11/11 em PostgreSQL descartável, incluindo revogações direta e por grupo que esperam no lock e respondem 404 sem criar contato. Teste unitário do lock 1/1, typecheck e bateria E2E base 115/115 passaram. CI Node 22/PostgreSQL do commit `71fd15d` passou 5/5 jobs no workflow `49707833041`. Primeiro ensaio apontou falta de privilégio do runtime para `SELECT FOR SHARE`; descartado e substituído por advisory lock. Stack QA próprio e volumes/redes removidos; nenhum outro projeto alterado. A suíte contact-search Node 20 SIGSEGV ao carregar Argon2 não foi aceita como teste funcional.
- Parecer `docs/qa/CONTACT-PREFERRED-QUEUE-AUTHORIZATION-RACE-REVIEW-20261216.md`. Escopo focal; `semantic_authorization_reviewed:false`; CTT-18/CONV-09 e primeiro cliente PARCIAIS/NÃO LIBERADOS até CI/E2E verde. Servidor/EasyPanel/serviços existentes intocados.

## Hosting público · rechecagem somente leitura · 2026-12-16 01:57 UTC

- `GET /` segue HTTP/2 200 com título de avaliação e `robots=noindex`; `GET /api/health/ready` segue schema `0058_dsp_campaign_permanent_gate`. TLS válido via Cloudflare; headers HSTS ausentes e CSP não corresponde à Nginx versionada. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md` registra cf-ray e método.
- O HEAD candidato é `d3e8eed` documental / `7ffa7e3` código, com schema até 0092; não há prova de imagem/SHA servidos. O servidor continua intocado conforme ordem expressa; não acessar credenciais nem alterar serviços existentes.
- Primeiro cliente NÃO LIBERADO; GATE-04 requer uma homologação isolada autorizada e critérios do cliente ainda ausentes.

## CPB-27/ORC-02 · serialização de mutações de configuração · 2026-12-16

- Revisão de `requisition-settings.ts` encontrou condição TOCTOU entre inativar design de orçamento e criar/reatribuir categoria de requisição. Os dois handlers PATCH agora compartilham o advisory transaction lock organizacional usado pelos POST/GET.
- Adicionada regressão PostgreSQL sintética determinística em `backend/test/flows.test.ts`, coordenada por lock auxiliar e `pg_stat_activity`; typecheck local passou Node 20.19.2. CI do commit `7ffa7e3` passou 5/5 jobs em push `49696645736` e PR `49696652846`; log do PR confirma backend Node 22/PostgreSQL 16 com 995/995, 0 falhas, incluindo o subteste CPB-27/ORC-02.
- Commit `7ffa7e3` publicado na branch `codex/prod-readiness-local`; PR #1 continua OPEN/DRAFT. O corte continua proibido/pendente; nenhuma alteração remota.
- Parecer `docs/qa/REQUISITION-SETTINGS-AUTHORIZATION-REVIEW-20261214.md`; CPB-27/ORC-02 permanecem PARCIAIS por ausência do fluxo de requisição/orçamento e por decisão de perfis. Nenhum dado real, servidor ou EasyPanel usado.

## PRD-05 · cache de anexos privados de produto · 2026-12-16

- `GET /api/products/:productId/files` e `GET /api/products/files/:fileId/content` agora definem `Cache-Control: no-store` no handler; o contrato HTTP e E2E via proxy foram atualizados. Parecer `docs/qa/PRODUCT-FILES-PRIVATE-CACHE-QA-20261216.md`.
- Teste Fastify direto de metadados/bytes passou 1/1 e typecheck passou localmente em Node 20.19.2. CI Node 22/PostgreSQL 16 do commit `c515c3d` passou 5/5 jobs em push `49695115861` e PR `49695123334`, incluindo regressão backend, frontend, secret scan, Compose guards e build/scan OCI/SBOM. O E2E de stack local não foi executado; verificações do pipeline suportado passaram.
- `git diff --check` passou. Commit `c515c3d` está publicado em `codex/prod-readiness-local`; PR #1 segue OPEN/DRAFT. Sem mudança no servidor/EasyPanel ou uso de dados reais. CTT-22/PRD-05 e primeiro cliente permanecem parciais por fornecedor, retenção, base legal e demais gates.

## Inventário técnico de dados · 2026-12-16

- `docs/privacy/TECHNICAL-DATA-INVENTORY-FIRST-CUSTOMER.md` foi reconciliado com a candidata `4383e87` e migrations `0001`–`0092`; o adendo cobre convites/sessões, novas notificações/eventos, listas públicas por bearer hash, CSV, histórico e fila de exclusão de arquivos.
- A reconciliação é leitura estática: não aprova base legal, finalidade, retenção, divulgação de ofertas, subprocessadores ou dados reais. Não inspecionei configuração/logs do fornecedor nem alterei servidor/EasyPanel.
- Read-back público às 2026-12-16 01:28 UTC: raiz e readiness HTTP 200, TLS via Cloudflare, HSTS ausente, readiness ainda `0058_dsp_campaign_permanent_gate`; o remoto candidate segue em `4383e87`, `main` em `d5cd615`. Candidata até `0092` não está comprovadamente implantada.
- Prontidão do primeiro cliente continua NÃO LIBERADA. Revisão semântica dos 260 handlers, gates de produto/privacidade/fornecedor/aceite e autorização de corte permanecem abertos; servidor intocado.

## Auditoria focal · configurações de canais e distribuição · 2026-12-16

- Revisados os sete handlers de `channels.ts` contra PROP §3.1, C-09/C-10 e REC §11. O teste A-01 passou dentro do CI Node 22/PostgreSQL 16 do commit de código `666abb4` (PR run `49687856249`, backend 994 testes, 0 falhas, 0 skips). Parecer `docs/qa/CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md`; inventário atualizado.
- Nenhum bypass de tenant/escopo identificado nesta família. Commit `db707ce` oculta UUIDs de vínculos fora da visão e o backend os preserva ao salvar; CI final `49690835910`/`49690843899` passou 5/5, com backend 994/994 e teste de canal/fila aprovando minimização e preservação. Nenhuma permissão foi alterada.
- A revisão semântica das 260 rotas continua incompleta, checker permanece `false`, e primeiro cliente NÃO LIBERADO. PR #1 OPEN/DRAFT; sem merge/deploy/alteração no servidor/EasyPanel.

## CTT-22 · cache de tipos de documento · 2026-12-16

- Leitura `GET /api/document-types` também envia `Cache-Control: no-store`, completando a família de leituras tenant-scoped junto a lista, detalhe e conteúdo. Teste PostgreSQL + S3 sintético inclui verificação de header dos tipos.
- Commit `666abb442c6191180067283757d25094ed51f603` publicado na branch `codex/prod-readiness-local`; typecheck local passou. CI push `49687851737` e PR `49687856249` concluídos com sucesso, 5/5 jobs cada (backend/PostgreSQL, frontend, secret scan, Compose guards, OCI/SBOM).
- O PR #1 continua OPEN/DRAFT. Primeiro cliente NÃO LIBERADO; revisão semântica de 260 rotas e gates empresariais/privacidade/provedor/hosting seguem abertos. Nenhuma alteração em produção/servidor/EasyPanel.

## CTT-22 · no-store para metadados privados · 2026-12-16

- Rotas autenticadas de lista por contato/empresa e detalhe individual agora enviam `Cache-Control: no-store`, assim como conteúdo binário desde `97f0c99`. Teste PostgreSQL + S3 sintético ampliado cobre lista, detalhe e download; contrato HTTP e relatório atualizados.
- Implementação commit `ed57f4984c19e0e308fbfc381089944088ce4925` em `codex/prod-readiness-local`, enviado para PR #1 OPEN/DRAFT. CI push `49687111147` e PR `49687118744` concluídos com sucesso, 5/5 jobs cada (backend Node 22/PostgreSQL 16, frontend, secret scan, Compose guards e OCI/SBOM). Typecheck Node 22 local e `git diff --check` passaram.
- CTT-22 e primeiro cliente permanecem NÃO LIBERADOS: revisão semântica integral, privacidade/base legal/retenção, provider comercial, operação/aceite e gates de hospedagem seguem pendentes. Sem alteração em `main`, servidor/EasyPanel ou serviços existentes.

## Busca de e-mail respeitando a visão de contatos · 2026-12-14

- Encontrada e corrigida falha em que busca por nome na caixa própria consultava contato com `contact.read`, mas sem `contact_view`; itens e contagens podiam revelar associação a contato fora da visão.
- `email-queue.ts` agora usa o predicado compartilhado `contactVisibilitySql` nas linhas e contagens. Teste focal ampliado cobre perfil `mine`, resultado/contagem ocultos e liberação após mudança de gerente.
- Typecheck e compilação temporária passaram; três asserções da cláusula SQL passaram. O teste integrado local abortou antes dos subtestes com `SIGSEGV` no Node 20; CI oficial Node 22/PostgreSQL 16 no PR run `49437726902` passou 991/991, 0 falhas e 0 skips, em 5/5 jobs. Relatório `docs/qa/EMAIL-QUEUE-CONTACT-VIEW-AUTH-REVIEW-20261214.md`.
- Gap map corrigido: evidência local EML-01/06/07/08/15 estava desatualizada; recursos locais continuam GATED por BL-10, EML-08 mudou de AUSENTE para GATED. Totais: 273 itens, AUSENTE 22, GATED 76. CI documental dos commits `70919db` e `bf5308b` passou nos runs `49438716783`/`49438726712` e `49439586263`/`49439594149` (5/5 cada). PRM-R4 e auditoria semântica global continuam parciais; integração real de e-mail segue GATED. Sem dados reais ou acesso a servidor/produção.

## Revisão focal · RLS e escopo central de acesso · 2026-12-14

- Leitura estática de `0002_security.sql`, `0004_usuarios_acesso.sql`, `0006_channels_queues.sql`, `db.ts`, `access-scope.ts`, `server.ts`, `db-checks.ts` e rotas administrativas de perfis/grupos/usuários/convites/prévia: tabelas de identidade/permissão/grupo têm RLS tenant-scoped; runtime é `doctorsale_app` sem `BYPASSRLS`; contexto é transacional; perfis inativos e grupos inativos falham fechados; grants, visões e expansão de Equipe têm verificações explícitas. Exceção de ACL em função trigger `SECURITY DEFINER` corrigida por migration aditiva 0092; migration e teste focal passaram em PostgreSQL 16 descartável e CI oficial.
- Typecheck/build Node 22.23.4; migrations 0001–0092 desde banco vazio; teste de ACL/tentativa de CREATE TRIGGER: 1/1, SQLSTATE 42501 esperado. Container QA e segredos descartáveis removidos. Relatório `docs/qa/TENANT-ACCESS-RLS-REVIEW-20261214.md`.
- CI GitHub PR run `49434887436` passou os cinco jobs no commit `e6b3dea46d06927510651ce8eafc0fa82fcdbd0f`: backend Node 22/PostgreSQL 16 (inclui teste ACL), frontend, secret scan, Compose guards e OCI/SBOM. PR #1 continua OPEN/DRAFT, sem merge/deploy.
- Revisão semântica global continua `false`; primeiro cliente NÃO LIBERADO. Sem acesso ou alterações no servidor/EasyPanel/produção.

## CTT-22 · autenticação/escopo antes de parsear upload · 2026-12-14

- A API agora usa `preParsing` para exigir sessão/grants e validar dono tenant-scoped com `contact_view` + tipo ativo antes de Fastify materializar o upload de até 20 MiB. Handler reautentica após o parsing, repete a validação antes de scanner/storage e mantém revalidação com lock antes de persistir.
- Teste focal `contact-documents-storage-failure.test.ts` passou 5/5 em Node 22; cobre ausência de parsing para sessão ausente (401), dono fora do escopo (404) e tipo inativo (400), além de compensação de S3/falha concorrente. Typecheck passou. CI push `49368027161` e PR `49368044434` passaram os cinco jobs no commit `bcb74ec2d4432c1cd6afaaabfd0bdead9d1a045d`, incluindo regressão completa Node22/PostgreSQL16.
- CTT-22 continua PARCIAL; sem validação de provedor comercial ou dado real. Nenhuma alteração em servidor/EasyPanel/produção/outros serviços.

## Bootstrap configurável para primeiro tenant · 2026-12-14

- `bootstrap-admin` agora exige modo explícito no CLI: `evaluation` mantém tenant sintético; `customer` exige slug, nome e tipo (`saude`/`negocios`) validados. Campos do cliente são inseridos parametrizados e não aparecem em logs. EasyPanel repassa os quatro campos só no perfil one-shot `bootstrap`; guia atualizado com remoção das variáveis após execução.
- Teste Node 22: validação de modo/campos 3/3; typecheck, build em diretório temporário e validação do Compose passaram. A integração customer foi executada na CI oficial com PostgreSQL descartável. Push CI `49364852151` e PR CI `49364866319` concluíram verdes, incluindo regressão backend PostgreSQL, frontend, secret scan, guardas Compose, imagens OCI/SBOM. Execução local da suíte completa sem PostgreSQL não foi contabilizada. Não houve alteração no servidor, EasyPanel ativo ou outros serviços.
- Capacidade genérica existe, mas tenant real não foi provisionado: ainda não se presumiram nome/slug/tipo. Primeiro cliente segue NÃO LIBERADO por gates gerais; revisão semântica permanece `false`.

## Auditoria focal · distribuição e inbound simulado · 2026-12-14

- Leitura estática de `distribution.ts`/canal: `conv.simulate` + fila no escopo, RLS/tenant, elegibilidade de usuário/grupo/canal/fila/capacidade e locks da distribuição foram conferidos; nenhum bypass cross-tenant/fila identificado. `SIMULATED_CHANNEL=1` é recusado em production e Compose EasyPanel fixa `0`. Relatório `docs/qa/CONVERSATION-DISTRIBUTION-AUTHORIZATION-REVIEW-20261214.md`.
- O modo simulado aceita vínculo a contato de qualquer `contact_view` no tenant, mas fica indisponível em produção. Inbound real e aceite/roteamento permanecem gated. Sem teste novo; auditoria global continua `false`, primeiro cliente não liberado.

## Auditoria focal · linha do tempo e foto de Contatos · 2026-12-14

- Leitura estática: linha do tempo valida `contact_view`, `contact.read`, `contact.sensitive.read` para atividades/razões e `conv.view`/visibilidade nas conversas; foto valida tenant/visão, formato/tamanho/dimensões, scanner e fluxo privado com limpeza durável. Não identifiquei bypass nesta fatia. Relatório `docs/qa/CONTACT-TIMELINE-PHOTO-AUTHORIZATION-REVIEW-20261214.md`.
- Prova mine/peer existente, sem teste novo; não houve validação de S3/scanner comercial ou interleaving de foto. Hosting, recuperação/observabilidade de storage e revisão global seguem abertos; primeiro cliente não liberado.

## Auditoria focal · qualificação e status de contatos · 2026-12-14

- Leitura estática de CTT-09/12/16: catálogos e configuração de status são tenant-scoped; configuração usa `access.manage`; históricos validam `contact_view`; links sociais validam HTTPS/hosts permitidos. Não identifiquei bypass nesta fatia. Relatório `docs/qa/CONTACT-QUALIFICATION-STATUS-AUTHORIZATION-REVIEW-20261214.md`.
- Limites locais mantidos: atividades agendadas não participam do cálculo de inatividade; scheduler em processo API sem prova de operação/monitoramento em hosting final. Nenhum teste novo ou mudança de comportamento; revisão semântica global permanece false e primeiro cliente não liberado.

## Auditoria focal · operações de contatos CSV/lote · 2026-12-14

- Leitura estática de `contact-operations.ts` e `contactVisibilitySql`: importação requer visão `all` antes de consultar duplicidades; exportação usa escopo, omite dados sensíveis e neutraliza fórmulas; lote bloqueia contatos visíveis e exige grants/tenant/estado específicos. Não encontrei bypass neste recorte. Relatório `docs/qa/CONTACT-OPERATIONS-AUTHORIZATION-REVIEW-20261214.md`.
- Grants por tipo de tag e `lst.edit` continuam pendentes e fail-closed; nenhuma proposta foi promovida. Revisão semântica global permanece `false`; sem testes novos nesta leitura. Primeiro cliente continua não liberado; sem produção/EasyPanel/servidor.

## PERM-04 · corrida de visibilidade na criação de atividade · 2026-12-14

- A criação bloqueia o contato visível durante a transação e relê a atividade sob `contact_view`; se a visão falhar, retorna 404 e reverte a escrita. E2E verificou rollback intratransação e uma corrida multi-transação real: conexão PostgreSQL separada segura o row lock enquanto a API tenta gravar; após a troca concorrente do gerente, a API responde 404 sem persistir a atividade.
- Duas verificações integradas exclusivas passaram: DB 102/102; E2E 115 pass, 0 fail e 2 skips declarados; focais, persistência, seed guard, readiness 503→200 e scan de logs sensíveis 0. Evidência concorrente em `artifacts/qa/20261214T125839Z/`; relatório `docs/qa/CONTACT-ACTIVITY-SCOPE-RACE-QA-20261214.md`.
- CI GitHub run 24 passou integralmente no commit `3876bc09e210921e672c30334f0aa94458f6683c`: backend Node 22/PostgreSQL 16 944/944, frontend 14/14, secret scan, imagens OCI/SBOM e guardas Compose. Isso valida o commit na branch de trabalho, sem integrar à main.
- CI GitHub run 26 passou integralmente no commit `030798177ddbe010193ab8d36cae6b817927146b`, incluindo o novo E2E concorrente: backend 944/944, frontend 14/14, secret scan, OCI/SBOM e guardas Compose. Run 25 também validou o HEAD documental anterior.
- O cenário concorrente cobre um interleaving, não stress exaustivo ou revisão semântica global. PERM-04 permanece PARCIAL e primeiro cliente NÃO LIBERADO. Nenhuma alteração em servidor/EasyPanel/produção/outros serviços.

## Produtos · correção do escopo do simulador de preços · 2026-12-14

- Simulador agora seleciona apenas políticas e regras de pagamento globais ou do escopo categoria/família informado, herda categoria ao simular família e rejeita escopos incompatíveis ou IDs inválidos. Valores `numeric` do PostgreSQL são convertidos antes do cálculo; a criação recusa centavos fracionários, percentuais inválidos e faixas incoerentes.
- Suíte PostgreSQL focal 28/28; typecheck e build Node 22 passaram. Evidência, hashes e limites: `docs/qa/PRODUCT-PRICING-SCOPE-QA-20261214.md`.
- PERM-03 permanece PARCIAL. Não é aprovação de produção/primeiro cliente: a CI oficial, revisão semântica global, gaps e gates externos continuam pendentes. Sem escrita no servidor/EasyPanel/produção/GitHub remoto, commit, push ou deploy.

## PRM-R6 · bloqueio de escalada por visão de Contatos · 2026-12-14

- Corrigidas as rotas de atribuição de perfil e convite: aplicam `validateContactViewGrant` à visão `contact_view` do perfil de destino antes de mutar. Um gestor com visão `mine` não atribui/convida perfil `all` mesmo quando os grants e a visão de Conversas são compatíveis.
- Evidência: rota unitária Fastify 40/40; integração real PostgreSQL 16, migrations 0001–0085, papel de runtime `doctorsale_app` 11/11; typecheck/build passaram. TAP/hash e limites em `docs/qa/PRM-R6-CONTACT-VIEW-ASSIGNMENT-QA-20261214.md` e `artifacts/qa/` correspondentes.
- PRM-R6 continua PARCIAL e permanece rotulado como proposta; checker `semantic_authorization_reviewed:false`. Nenhuma alteração em catálogo/grants disponíveis, produção/EasyPanel/servidor/GitHub remoto; sem commit/push/deploy.

## Nova tentativa do verificador integrado · 2026-12-14

- Nova stack isolada `doctorsale-firstclient-rerun-20261214`: health OK, db-checks 102/102 e checker sem referências imprevistas ausentes; o wrapper recebeu código 143 durante a E2E principal, após o subteste 33 iniciar. Não houve resumo TAP completo. Artefatos parciais `artifacts/qa/20261214T072434Z/`.
- Containers/redes do projeto exato foram removidos; volumes sintéticos preservados e porta 18475 liberada. Outros projetos Docker, incluindo `doctorsale-verify`, ficaram intocados. Repetição não muda os resultados por etapa da tentativa anterior nem prova um wrapper completo com exit 0; detalhe em `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-RETRY-20261214.md`.

## Read-back público e divergência de versão · 2026-12-14

- GET sem sessão em `/`, `/healthz`, `/api/health/live` e `/api/health/ready`: HTTP 200. Readiness informa `schema=0058_dsp_campaign_permanent_gate`; o `main` remoto tem migrations até 0058, a branch remota 0060, e o worktree sujo contém até 0085 (0061–0085 não commitadas). O endpoint não prova digest ou commit exato da imagem. A instância pública não executa as migrations locais 0061–0085 e não deve ser tratada como versão candidata a cliente. Nenhuma outra leitura, alteração no servidor ou deploy foi feita.
- Evidência adicionada a `docs/qa/LOCAL-BACKEND-CI-SIMULATION-20261214.md`. Health/readiness 200 só comprova disponibilidade básica naquele instante.

## Simulação local do job de backend · 2026-12-14

- TAP geral no checkout de implementação atual: 888 testes, 881 pass, 0 fail, 0 cancelados, 7 skips declarados; exit 0. Focais CONV-36/DSP-LST/FLW-12/Flows 187/187; `npm ci`, audit produção (0 vulnerabilidades), typecheck, build e migrations 0001–0085 passaram em containers descartáveis e DB sintético. Evidência `docs/qa/LOCAL-BACKEND-CI-SIMULATION-20261214.md`, TAPs e logs em `artifacts/qa/backend-auth-review-20261214/`.
- Isso é simulação local, não workflow oficial. Read-back GitHub dos HEADs main `d5cd6157` e branch `87c9186`: nenhuma workflow run/status check; implementação não integrada. Checker permission refs: 70 declarações, 54 grantable, 15 indisponíveis, 1 Master-only; sem referência inesperada ausente, porém `semantic_authorization_reviewed:false`.
- Primeiro cliente permanece NÃO LIBERADO por revisão semântica global, gaps aprovados e gates legais/privacidade/fornecedor/aceite/operacionais/go-live; sem alteração de produção/EasyPanel/servidor, GitHub remoto, commit, push ou deploy.

## Verificação integrada local retomada · 2026-12-14

- `scripts/verify-local.sh` no projeto Compose exclusivo `doctorsale-firstclient-audit-20261214`: DB 102/102 e E2E principal 114 pass, 0 fail, 2 skips declarados. Focais de CONV-40/36/32, CONV-09/10, CTT-19/27/28, FLW-19, D-31, CONV-39, BL-01, D-34, C-11/PRD-09, CONV-12, logout e persistência passaram; transferência a fila inativa 13/13. Seed recusado em produção; readiness 503 com DB parado e 200 após retorno; log scan 0.
- Limite: o wrapper terminou com código 143 após BL-01 6/6; etapas restantes retomadas manualmente no mesmo stack e passaram. Logo, não há alegação de execução única do wrapper com exit 0. Evidências e limite em `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-RETRY-20261214.md` e `artifacts/qa/20261214T070649Z/`.
- QA exato encerrado; containers/redes/imagens próprios removidos, volumes sintéticos preservados, porta liberada e `doctorsale-verify` permaneceu saudável. `main` remoto continuou em `d5cd6157`, sem escrita remota. Nenhuma alteração no servidor/EasyPanel/produção/serviços existentes; sem commit/push/deploy.
- Primeiro cliente continua **NÃO LIBERADO**: revisão semântica global de autorização, regressão CI verde, lacunas aprovadas e gates de privacidade/fornecedores/aceite/operacionais/go-live seguem pendentes. Credenciais, backup externo e responsável operacional continuam excluídos por decisão do usuário.

## CTT-09 · relacionamento de contatos conforme origem · 2026-12-14

- Fechada a inconsistência em que um novo contato do fluxo de entrada recebia o default `Paciente` reservado ao cadastro manual. Entrada simulada cria com `relationship.patient_prospect` em Saúde e `relationship.prospect` em Negócios; a opção ativa é resolvida por código estável mesmo quando renomeada. Opção indisponível falha fechada; inbound de contato já existente não altera relacionamento. Cadastro manual preserva o default de produto `Paciente`.
- E2E distingue os dois caminhos; verificação integrada limpa `scripts/verify-local.sh`: DB 102/102; E2E 114/116, 0 falhas, 2 skips declarados; focais; persistência 1/1; readiness 503→200; logs sensíveis 0. Relatório `docs/qa/CTT09-INBOUND-RELATIONSHIP-QA-20261214.md`, artefatos com SHA256SUMS em `artifacts/qa/20261214T024148Z/`.
- Runner usou organização Saúde; o ramo Negócios foi apenas inspecionado e permanece sem prova runtime. Sem provedor real/agendamento; nenhuma alteração em produção/EasyPanel/serviços; branch local sem commit/push/deploy.

## CTT-06/CTT-07 · reconciliação de evidência estática · 2026-12-13

- A matriz local foi corrigida: `validateContactBody` exige nome (3–120 caracteres) e telefone normalizado (10–13 dígitos); a criação consulta defaults ativos por organização e grava status/relacionamento/categoria explicitamente. Teste existente verifica defaults da API de configuração e cria contato, sem afirmar os valores retornados nesse registro.
- CNPJ: teste E2E existente monta valor sintético válido, corrompe o dígito verificador e espera HTTP 400.
- Asserções E2E para os três defaults na resposta criada e nome/telefone ausentes ou inválidos passaram na regressão integrada. `scripts/verify-local.sh`: DB 102/102; E2E 114/116, 0 falhas e 2 skips declarados; focais passaram; persistência 1/1; readiness 503→200; log scan 0. Relatório `docs/qa/CTT06-CTT07-CONTACT-REQUIRED-DEFAULTS-QA-20261214.md`; artefatos e SHA256SUMS em `artifacts/qa/20261214T023221Z/`. Stack/containers/redes exclusivos removidos; volumes QA exclusivos preservados. Permanece pendente revisão/aceite da classificação de prontidão. Nenhuma mudança em produção/EasyPanel/servidor, commit, push ou deploy.

# Estado do Projeto — DoctorSale

## CTT-23 · minimização de telefone no card da empresa · 2026-12-14

- Encontrada exceção: `GET /api/companies/:id` expunha `phone_digits` completo na seção de contatos vinculados, embora listas e cards de contato usem máscara e o helper de segurança diga que listas nunca mostram o número completo.
- Corrigido backend, tipo/renderização da UI, contrato HTTP e E2E de paginação para `phoneMasked`; teste focal confirma máscara e ausência do valor integral na resposta.
- Backend focal Node 22: 8/8; frontend `npm run typecheck` código 0; `git diff --check` limpo. CI oficial push `49414710669` e PR `49414700839` passaram 5/5 jobs; backend Node 22/PostgreSQL 16 987/987, frontend build/wiring, secret scan, Compose guards e OCI/SBOM passaram.
- E2E CTT-23 executado em QA Compose exclusivo: 3 pass/0 fail/1 skip declarado; resultado e SHA-256 em `artifacts/qa/ctt23-phone-mask-20261214/`. A rota sem cursor é primeira página; contrato/teste alinhados. Verificação integrada ampla anterior foi interrompida com código 143 após caso 44 e não conta como aprovação. Stack/redes/volumes descartáveis removidos.
- CI pós-alinhamento no HEAD `42e7b31`: push `49417247796` e PR `49417255520`, ambos 5/5 jobs; backend 987/987 sem falhas/skips, frontend, scanner, Compose guards e OCI/SBOM passaram. O E2E CTT-23 não faz parte da CI; evidência focal local está registrada separadamente.
- Relatório `docs/qa/COMPANY-CONTACT-PHONE-MINIMIZATION-REVIEW-20261214.md`. CTT-23 continua PARCIAL pelos itens já mapeados; revisão semântica global continua `false`, primeiro cliente NÃO LIBERADO. Sem mudança em produção/EasyPanel/servidor.

## Revisão estática de autorização · Requisição e Orçamento · 2026-12-14

- Conferidas as cinco rotas de `requisition-settings.ts`: sessão + `flow.config.manage` + organização Negócios; consultas/mutações tenant-scoped; vínculos limitados a funil/design ativo do mesmo tenant. Nenhum bypass de tenant ou dado sensível observado neste recorte.
- REC marca CPB-27/ORC-02 `Validado`; PROP marca “Gerenciar flows” em Configurações `✔`, mas a linha de permissões “Requisição e Orçamento” segue `➕`. Não promover a proposta: a extensão de `flow.config.manage` para CPB-27/ORC-02 e os perfis do cliente precisam de mapeamento explícito. Relatório `docs/qa/REQUISITION-SETTINGS-AUTHORIZATION-REVIEW-20261214.md`.
- Recontagem AST do backend: 47 arquivos TS, 252 rotas literais + 4 chamadas com template string; o inventário anterior registrava 247 no commit em que foi criado. Atualizado `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`. Testes não executados nesta revisão estática; CI anterior no HEAD atual continua 985/985. Auditoria semântica global e primeiro cliente seguem NÃO LIBERADOS.

## Revisão estática de autorização · prévia de similaridade de contatos · 2026-12-14

- A revisão encontrou que perfil com `contact.write` sem `contact.read` recebia motivos/quantidade de candidatos; identidade e valores eram omitidos. A rota foi endurecida para exigir ambos os grants antes de qualquer consulta, o contrato atualizado e teste negativo adicionado.
- Node 22 isolado: `contact-search.test.ts` 32/32 e typecheck passaram. Node 20 do host deu `SIGSEGV` no runner, não usado como evidência de aprovação. Relatório `docs/qa/CONTACT-SIMILARITY-AUTHORIZATION-REVIEW-20261214.md`.
- PRM-R5 permanece sugestão (`➕`); o hardening não promoveu a proposta. A revisão cobre só uma rota; PRM-R5 e auditoria global continuam incompletos (`semantic_authorization_reviewed:false`), primeiro cliente NÃO LIBERADO.

## CTT-21 · consistência entre resposta 201 e commit · 2026-12-14

- Corrigida corrida: criação de atividade agora aguarda o commit da transação antes de enviar HTTP 201.
- Reproduzido antes em 1/80 leituras imediatas; depois da correção, 80/80 leituras imediatas. Evidência `docs/qa/CONTACT-ACTIVITY-COMMIT-BEFORE-RESPONSE-QA-20261214.md` e `artifacts/qa/20261214T213900Z/`.
- `scripts/verify-local.sh` em QA isolado: DB 102/102; E2E 115 pass/0 fail/2 skips; focais de Flows/conversas, seed guard, persistência 1/1, readiness 503→200 e log scan 0. Serviços QA parados e volumes preservados.
- CI oficial no commit de código `6acb49793338a9273412f04ced1c79aeb883f3ee`, run `49400895097`, e no HEAD documental `db283f1e465a52902c1ea2b45b4c4c15565b9736`, run `49402153751`: ambos passaram 5/5 jobs; backend Node 22/PostgreSQL 16 985/985, frontend, secret scan, guardas Compose e imagens OCI/SBOM passaram.
- Ainda sem revisão semântica global, homologação externa, privacidade/base legal, aceite de cliente ou go-live. PR #1 segue draft/open; nenhum servidor, EasyPanel ou serviço existente alterado.

## CONV-31 · implementação local em validação · 2026-12-14

- Correção de classificação: REC marca “Criar Flow manualmente” Validado, e PROP §3.3 marca a permissão com ✔; `flow.create` já existe. Não há gate de decisão para esta ação.
- Implementado localmente: seleção de tipo/funil/etapa, título, valor e data na conversa; criação vincula contato/empresa/protocolo na mesma transação, usa gerente de conta como responsável nomeado, detecta duplicidade aberta visível e grava eventos nos dois históricos. O acesso a IDs de Flow e conversa é filtrado por visibilidade em cada linha do tempo.
- Backend e frontend foram construídos no stack Compose QA Node 22; db-checks 102/102. API/PostgreSQL CONV-31 1/1 e Chrome sintético 1/1 passaram; o smoke confirma que quem não tem `flow.view` recebe sucesso e continua no atendimento. A regressão ampla atual passou 115/117 (2 skips declarados, zero falhas), inclusive depois da correção CTT-21 registrada em `docs/qa/CONTACT-ACTIVITY-COMMIT-BEFORE-RESPONSE-QA-20261214.md`. CONV-31 permanece PARCIAL até revisão independente e aceite operacional.
- QA focal e logins usaram dados sintéticos. Commit `27c83f0` enviado ao branch `codex/prod-readiness-local`; PR #1 segue draft/open. CI run `49396813879` passou 5/5 jobs; backend Node 22/PostgreSQL 16 passou 985/985. Sem merge, deploy, acesso ou alteração em EasyPanel/servidor/produção. Relatório: `docs/qa/CONV31-FLOW-FROM-CONVERSATION-QA-20261214.md`. A prontidão do primeiro cliente continua bloqueada por revisão semântica global de autorização e demais gates listados no plano.

## CONV-11 · transferência para fila inativa · 2026-12-14

- Corrigida validação de `/transfer-targets` e `/transfer`: fila inativa deixa de aparecer e transferência é recusada sem alteração; consulta concorrente bloqueia desativação enquanto valida. Backend 13/13, typecheck passou e teste Chrome logout 10/10. Evidência em `docs/qa/CONV11-INACTIVE-QUEUE-TRANSFER-QA-20261214.md`.
- CONV-11 continua PARCIAL; desativação administrativa posterior com conversa aberta e recursos de observação/canal/notificação seguem pendentes.
- O verificador integrado desta tentativa foi interrompido pela allowlist de projeto QA; o teste focal da UI passou depois do ajuste. Compose próprio encerrado; volumes sintéticos preservados. Sem alteração em produção, outros serviços, servidor, EasyPanel ou GitHub remoto.

## Revisão estática de autorização de Flows · 2026-12-14

- Leitura de handlers/helpers confirmou gates de tenant, escopo, ownership de tarefas/notificações e ocultação condicional de dados; nenhuma falha de bypass evidente nesta fatia. Evidência e limites em `docs/qa/FLOW-AUTHORIZATION-REVIEW-20261214.md`.
- FLW-13 permanece PARCIAL: a REC o marca Validado, mas a chave `flow.edit` consta como sugestão na matriz de permissões e continua bloqueada. `flow.move`/`flow.close` também estão gated; não alterei rótulos nem habilitei permissões propostas. Revisão semântica global continua `false`.
- Nenhum teste foi executado nesta revisão estática. Nenhuma alteração em produção/EasyPanel, serviços, GitHub remoto, commit, push ou deploy.

## C-07 / PRD-08 · ciclo de vida de Produtos · 2026-12-14

- Teste PostgreSQL atual de `backend/test/products-lifecycle.test.ts`: 13/13, sem falhas/skips; inclui referência a itens usados, exclusão nunca usado, arquivo, tenant, Master-only e corrida de estoque. Evidência/hash em `docs/qa/C07-PRODUCT-LIFECYCLE-QA-20261214.md`.
- Corrigido o mapa: Produto não é ausente para C-07; a regra está implementada localmente, mas o C-07 permanece PARCIAL porque Flows não tem exclusão de definições/etapas e a regra não está inventariada em todos os catálogos.
- Compose QA exato encerrado e volumes sintéticos preservados; produção não tocada.

## C-06 · transições Perdido/Cancelado · 2026-12-14

- Teste original `backend/test/flows.test.ts` no código atual, Node 22 e PostgreSQL 16 com migrations 0001–0085: 27/27, zero falhas/skips. TAP e SHA-256 em `docs/qa/C06-FLOW-TERMINAL-REASONS-QA-20261214.md`.
- Reconciliado no mapa: C-06 antes estava AUSENTE apesar de já haver schema, API e regras de motivo; agora PARCIAL, porque `flow.move`/`flow.close` permanecem gated e a fixture habilita permissões de implementação.
- Compose QA exato encerrado; volumes sintéticos preservados. Sem alteração em produção, servidor, EasyPanel ou outros serviços.

## Regressão PostgreSQL do limitador de login · 2026-12-14

- O teste original `backend/test/login-throttle.test.ts` passou em Node 22 contra PostgreSQL 16 descartável: 8/8 (inclui sete cenários PostgreSQL), zero falhas e zero skips. TAP e SHA-256 em `docs/qa/LOGIN-THROTTLE-POSTGRES-QA-20261214.md`.
- Somente o container DB do projeto QA exclusivo foi iniciado e depois parado; os volumes sintéticos foram preservados. EasyPanel, servidor, produção e outros containers não foram alterados.
- Esta revalidação não substitui CI GitHub nem altera o status global: primeiro cliente ainda bloqueado por lacunas de produto/segurança e gates externos já registrados abaixo. Nenhum commit, push ou deploy.

## Autorização de Produtos e Serviços · 2026-12-14

- Revisão estática de 40 rotas de Produtos contra PRD-01–12 e a matriz de grants. Não apareceu bypass de tenant nem de custo/estoque; custo/estoque, exportação e importação têm gates dedicados. Evidência `docs/qa/PRODUCT-AUTHORIZATION-REVIEW-20261214.md`.
- Identificado risco latente: `/api/products/discount-approvals` se autoaprovaria sem pedido ou segundo aprovador se `products.discount.approve` fosse habilitada. A permissão segue indisponível e a rota falha fechada antes da escrita; não habilitei proposta. PRD-09–12 seguem PARCIAIS para integração em pedido/cobrança, aprovação segura e aceite.
- Essa fatia não conclui os 247 handlers nem muda `semantic_authorization_reviewed:false`; segue auditoria global local.

## PRM-R4 · escopo de subrecursos de Contatos/Empresas · 2026-12-14

- Corrigidos caminhos de autorização que verificavam tenant/permissão, mas não `contact_view`: GET/PUT/DELETE e finalização de fotos; lista/acesso/download/exclusão/finalização de documentos de contato e empresa; leitura/criação/conclusão de atividades.
- Regressão E2E `contact-module-view` cobre perfil sintético `mine` com `contact.sensitive.read`: bloqueia leitura/escrita/conclusão de atividades fora da visão, GET/PUT/DELETE de foto e leitura/lista/download/delete de documento de contato e empresa. O E2E dedicado de documentos também usa duas conexões PostgreSQL para provar que a troca concorrente de gerente espera o lock do proprietário durante a finalização; o upload retorna 201 antes de a mudança confirmar. Essa cobertura comprova o interleaving testado, não stress exaustivo nem chamadas ao S3 comercial.
- Importação CSV agora exige `contact_view=all` para evitar side-channel de duplicidade global; perfil sintético mine com `contact.import` recebe 403 antes da leitura do CSV. A verificação integrada final em `artifacts/qa/20261214T034700Z/` passou: DB 102/102; E2E 114/116 (2 skips declarados, 0 falhas); focais/UI, persistência 1/1, seed guard, readiness 503→200 e scan de logs 0. Relatório `docs/qa/PRM-R4-CONTACT-SUBRESOURCES-SCOPE-QA-20261214.md`; checksums conferidos.
- O endpoint comum de opções de qualificação omite o campo `used`, que agregava uso de toda a organização; a rota de Configurações continua exibindo essa informação sob `access.view`. O teste E2E do perfil `mine` verifica a omissão; mesma execução final `artifacts/qa/20261214T034700Z/`.
- `contactCard` e o `PATCH /api/contacts/:id` agora aplicam `contact_view` antes da leitura/alteração; `PATCH /api/companies/:id` mantém filtro também na leitura final e rejeita corpo sem campos reconhecidos. E2E mine valida 404 e ausência de conteúdo para operações fora do escopo. Verificação final após esse hardening: `artifacts/qa/20261214T034700Z/`, SHA256SUMS válido.
- Compose QA exclusivo foi encerrado por projeto exato; read-back mostra contêineres/redes ausentes e apenas volumes sintéticos preservados. Build Docker validou API/web. Typecheck local não executou (`tsc` ausente); nenhuma dependência foi instalada.
- PRM-R4, PERM-04 e CTT-13/21/22 permanecem PARCIAL por lacunas mais amplas, embora os interleavings focais cobertos tenham testes E2E concorrentes. A auditoria semântica completa segue pendente (`semantic_authorization_reviewed: false`); integração com storage comercial e demais gates permanecem abertos. Primeiro cliente não liberado. Nenhuma alteração em servidor/EasyPanel/serviços existentes.

## CONV-04 · barreira de resposta antes do aceite · 2026-12-13

- Inspecionei `Atendimento.tsx`: composer exige conversa `em_atendimento`, atribuída ao usuário e permissão `conv.message`. Acrescentei teste Chrome com fixtures API sintéticas que confirma ausência do campo e do botão Enviar na fila, liberação após aceite explícito e nenhum envio automático.
- TypeScript/Vite build e smoke focal passaram; 1/1, 0 falhas. Evidência `docs/qa/CONV04-REPLY-GATE-UI-20261213.md`, saída/manifeste em `artifacts/qa/conv04-reply-gate-ui-20261213/`. Build feito em `/tmp` porque `frontend/dist` compartilhado não é gravável pelo usuário; nenhuma permissão foi alterada.
- Atualizado `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`: removida ressalva NÃO VERIFICADO. Isso fecha somente a incerteza local de CONV-04, não a prontidão global.

## PERM-02 / BL-01 · bloqueio de ações ainda propostas · atualização 2026-12-13

- Auditoria online dos lockfiles (`npm audit --json`, 2026-12-13): backend 0 advisories em 106 dependências; frontend 0 em 119. Nenhuma instalação/atualização ocorreu. Escopo e limitações em `docs/qa/DEPENDENCY-AUDIT-20261213.md`; isto não substitui CI da revisão, SBOM nem scanner das imagens.
- CI local atualizado para executar `node scripts/check-permission-references.mjs` junto à validação do Compose; a alteração está somente no worktree e não há resultado CI remoto para esta revisão.
- `sh deploy/easypanel/validate-compose.sh` passou (exit 0) em 2026-12-13; topologia, portas, perfis, volumes e origem obrigatória renderizaram conforme as guardas. Evidência e limites em `docs/qa/EASYPANEL-COMPOSE-STATIC-20261213.md`; não executou build nem tocou runtime/servidor.
- D-42 identificou e bloqueou `products.discount.approve`: a rota antiga permitia que o mesmo ator criasse aprovação imediata sem pedido vinculado nem aprovador distinto. Contagem corrigida após auditoria: 54 permissões concedíveis a perfis comuns, 1 restrita ao Master (`products.delete`) e 15 indisponíveis; `products.discount.manage` e o simulador seguem disponíveis. Gate central preserva grants antigos sem torná-los efetivos.
- D-43 restringe `products.delete` ao perfil Master, mantendo o PRD-08 e os bloqueios de exclusão de itens usados; grants novos são recusados, grants legados filtrados de `/api/me` e recusados em runtime para perfis comuns.
- Verificação integrada D-42: DB 102/102; E2E 114 aprovados/0 falhas/2 skips declarados; evidência em `artifacts/qa/20261214T014522Z/`. Regressão integral pós D-43: DB 102/102; E2E 114 aprovados/0 falhas/2 skips; focais, persistência 1/1, readiness 503→200 e scan 0. Follow-up legado 1/1, evidência e SHA256SUMS em `artifacts/qa/20261214T015902Z/`; relatório `docs/qa/PERM-02-BL-01-SUGGESTED-PERMISSIONS-QA-20261214.md`. Stack QA parada; volumes exclusivos preservados.
- D-41 ampliou o gate para sugestões com implementação existente. D-42 bloqueou também a falsa autoaprovação de desconto. O catálogo tem 70 chaves: 54 concedíveis a perfis comuns, 1 restrita ao Master (`products.delete`) e 15 indisponíveis. Grants legados continuam armazenados, mas não são efetivos em `/api/me` nem autorizam rotas; `lst.manage` segue para rascunhos. A criação de Flow com responsável herdado fora do ator falha antes do INSERT; o formulário explica o bloqueio.
- `scripts/verify-local.sh` terminou com código 0 no Compose QA isolado `doctorsale-prm-perm-final-20261214`: DB 102/102; E2E base 114/116 (0 falhas, 2 skips declarados); todos os focais; persistência 1/1; readiness 503→200; logs sem ocorrências sensíveis. Evidência com SHA256SUMS em `artifacts/qa/20261214T012403Z/`; relatório `docs/qa/PERM-02-BL-01-SUGGESTED-PERMISSIONS-QA-20261214.md`.
- QA parado por nome exato e volumes preservados. GitHub somente leitura confirma `main` d5cd615 e feature 87c9186; mudanças seguem locais/não commitadas. Orca read-back confirma o comentário atualizado e status `in-progress` no worktree `prod-readiness-local`, HEAD 87c9186; catálogo YAML validado e reconciliado. Primeiro cliente permanece bloqueado: `flow.move` e visão Global continuam indisponíveis porque são sugestões não aprovadas; a automação de oportunidade ganha não pode ser iniciada pelo caminho de movimentação manual, enquanto a movimentação autorizada por encerramento/tag (`conv.close`, D-40) permanece separada. A revisão semântica completa de permissões e aceite não ocorreram, e existem lacunas aprovadas de produto, privacidade/fornecedor/operação. Nenhuma alteração em servidor/EasyPanel/serviços existentes; sem commit/push/deploy.

## CONV-32 · Flows no encerramento e tag de conversão · atualização 2026-12-13

- Implementadas localmente migrations `0083_close_reason_flow_rules.sql` e `0084_conversion_tag_flow_rules.sql`: criar Flow por motivo, ou mover Flow existente por tag de conversão com revisão/versão, checklist e fechamento atômico; duplicidade falha fechada. A configuração exige `access.manage` + `flow.config.manage`; agente usa `conv.close`, sem grant de `flow.move`. Nenhum envio externo.
- Verificação integrada final em Compose QA exclusivo: DB 102/102; E2E base 113 aprovados/0 falhas/2 skips declarados em DB QA novo; CONV-32 API/PostgreSQL 2/2, configuração Chrome 1/1 e prévia visual do modal 3/3 (criação por motivo, um Flow, zero Flow, duplicidade; salvar modelo/etapa na UI); CONV-40 API/UI 4/4, CONV-36 API/UI 3/3, roteamento 9/9, CTT-19 7/7, FLW-19 1/1, D-31 1/1, CONV-39 UI 7/7, BL-01 5/5, D-34 1/1, C-11 1/1, CONV-12 1/1, logout 10/10, CTT-27 UI 1/1, CTT-28 UI 12/12; persistência 1/1, readiness 503→200, scan de logs 0. Backend Node 22 e frontend typecheck/build passaram.
- Relatório `docs/qa/CONV32-CLOSE-FLOW-QA-20261213.md`; evidências e SHA256SUMS em `artifacts/qa/20261214T001540Z/`. QA `doctorsale-preview-final-20261214` parado; volumes preservados. Uma primeira repetição detectou corrida no smoke Chrome; a espera foi corrigida para aguardar confirmação explícita de salvamento. A execução integrada limpa posterior terminou em código 0. Execuções exploratórias anteriores ficam em diretórios separados e não são evidência final.
- CONV-32 continua PARCIAL até revisão independente e aceite/integração operacional; prévia visual no modal passou 3/3. Prontidão global para primeiro cliente continua aberta. Sem deploy, commit/push, alteração em produção/EasyPanel/serviços existentes ou uso de dados reais.
- Reconciliação deste marco: GitHub foi consultado somente para leitura; `main` permaneceu em `d5cd61570f767356c6ba91e914e8f789c7cc897e` e `codex/prod-readiness-local` em `87c9186561e1e519e121c334cdd944566b8a8f1e`; código e documentos desta rodada seguem locais/não commitados. Orca read-back do worktree `wt2:local:5352cb89-48c1-435d-acf6-266f509209ce` confirma comentário atualizado e status `in-progress`. Catálogo YAML validado. Jira dispensado por decisão; nenhum deploy ou alteração externa.

## Verificação integrada local de CONV-36 · 2026-12-13

- Verificador completo aprovado no Compose QA exclusivo: DB 102/102; E2E base 113/0/2 skips; CONV-36 API 1/1 + UI 2/2; CONV-40 API/UI 2/2; focais de roteamento 9/9, CTT-19 7/7, FLW-19 1/1, D-31 1/1, CONV-39 UI 7/7, BL-01 UI 5/5, D-34 1/1, C-11 1/1, CONV-12 1/1, logout 10/10, CTT-27 UI 1/1 e CTT-28 UI 12/12. Seed production guard, persistência, readiness 503→200 e scan de logs 0.
- Evidência: `docs/qa/INTEGRATED-VERIFY-CONV36-20261213.md`, artefatos finais com SHA256SUMS em `artifacts/qa/20261213T224845Z/`. Runner inclui verificador estático de permissões (69 declaradas/68 concedíveis/uma indisponível; sem afirmar auditoria semântica). Compose `doctorsale-readiness-20261213` parado, volumes preservados.
- Validação integrada não fecha os gates globais: prontidão para primeiro cliente permanece aberta. Sem alteração em produção, EasyPanel, serviços, GitHub remoto, commit ou deploy.

## CONV-36 · aplicação manual de tags em conversas · 2026-12-13

- Implementadas localmente migration 0082, `conv.tag.apply` Master-only por padrão, leitura e atualização transacional de tags `conversation` em protocolos abertos, versão otimista, evento/auditoria agregada, controle de visibilidade e filtro na fila. Perfil Master pode conceder a permissão; perfil não Master não pode distribuí-la.
- QA isolado: API/PostgreSQL 1/1 (Master grant real via API, sessão do agente confirmada, perfil seed restaurado e fixtures removidas); UI Chrome 2/2; DB checks 102/102. Evidências e saídas sem dados de cliente em `artifacts/qa/20261213T222956Z-conv36/`; relatório `docs/qa/CONV36-CONVERSATION-TAGS-QA-20261213.md`. Stack QA `doctorsale-conv36-qa-20261213` parada por nome exato, volumes preservados.
- CONV-36 continua PARCIAL até aceite funcional/operacional; tags automáticas seguem GATED (BL-09). Sem alteração em produção, EasyPanel, outros serviços, GitHub remoto, commit ou deploy. Orca read-back reconciliado: comentário atualizado e lido de volta em `prod-readiness-local`, `in-progress`, HEAD `87c9186`.

## DSP-02 · indicadores por canal · 2026-12-13

- Implementado localmente `GET /api/dsp/metrics/by-channel`, restrito a `dsp.report` e tenant da sessão. A interface mostra por canal campanhas, simulações locais e público simulado não enviado; entrega/leitura/cliques/respostas/conversões/falhas/custo continuam indisponíveis sem eventos reais de provedor. Contrato e gap map atualizados; classificação DSP-02 passa AUSENTE → PARCIAL.
- Evidência integrada em `artifacts/qa/20261213T210424Z/`: DB 100/100; E2E 113 pass/0 falhas/2 skips; persistência, readiness 503→200 e varredura de logs 0. API autenticada 200 com os três canais; UI Chrome sintética 2/2, incluindo ocultação sem `dsp.report`. Read-back HTTP/DB com duas organizações confirmou campanha de A isolada de B e 403 para agente sem `dsp.report`; fixture removida. O teste `backend/test/dsp-lst.test.ts` correspondente foi adicionado mas não executado porque `backend/node_modules/tsx` está ausente.
- QA Compose `doctorsale-dsp02-qa-20261213` parado por nome exato; containers parados, volumes preservados. GitHub read-only: `main=d5cd61570f767356c6ba91e914e8f789c7cc897e`, feature `87c9186561e1e519e121c334cdd944566b8a8f1e`, sem escritas remotas. Orca indisponível; read-back do worktree pendente. Nenhum provedor, envio externo, serviço preexistente, servidor ou EasyPanel alterado; sem commit/push/deploy.

## C-11 / PRD-09 · Regras de pagamento em Configurações · 2026-12-13

- Configuração local disponível em **Configurações › Cadastros › Regras de pagamento**, protegida por `products.payment.manage`. Criar/editar agora persiste categoria/todas, forma, status, taxas, parcelas sem juros e desconto por método; API verifica categoria no tenant e lista só categorias ativas.
- Verificação integrada isolada em `artifacts/qa/20261213T204906Z/`: db-checks 100/100; E2E 113 pass, 0 falhas, 2 skips; C-11 Chrome/API 1/1; focais de módulo, persistência, readiness 503→200 e log scan 0. Relatório `docs/qa/C11-PAYMENT-RULES-SETTINGS-QA-20261213.md`.
- QA Compose `doctorsale-c11-qa-20261213` foi parado por nome exato após a verificação, com volumes sintéticos preservados. Read-back GitHub manteve `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e` e a branch de trabalho em `87c9186561e1e519e121c334cdd944566b8a8f1e`; sem commit/push/deploy. Orca não está ativo neste ambiente, então o registro do worktree não pôde ser atualizado/lido de volta. Nenhum serviço, servidor ou EasyPanel foi alterado.
- C-11 fica PRONTO localmente; PRD-09 continua PARCIAL até existir pedido/orçamento persistido e uso aceito das regras. Primeiro cliente segue sem liberação global por gaps e gates legais, de cliente, provedores/operação e go-live.

## FLW-08/15 · D-02 checklist automático · 2026-12-13

- Implementação local concluída e verificada: migration `0080_flow_checklist_assignments.sql` associa cada item padrão ao responsável, usuários da etapa e membros ativos dos grupos atribuídos; backfill contempla flows abertos. Mudanças de etapa, responsável, checklist, membros e status de grupo reavaliam destinatários. Sem prazo por item.
- Minhas Tarefas inclui itens atribuídos sem prazo; central de lembretes recebe aviso interno. Atribuição autoriza somente ver/ver concluir o item em questão; usuários sem `flow.view` não recebem título do flow nem visibilidade geral. Nenhum grant/perfil amplo foi alterado.
- E2E isolado 7/7 (incluindo configuração de etapa alterada após flow já aberto e destinatário sem `flow.view`); verificação integrada em `artifacts/qa/20261213T201816Z/`: DB 100/100, E2E 113 pass/0 falhas/2 skips, E2E Flows 7/7, readiness 503→200, varredura de logs 0. Relatório: `docs/qa/FLW-D02-CHECKLIST-ASSIGNMENT-QA-20261213.md`.
- Containers/redes do projeto QA exclusivo foram removidos; volumes QA preservados. Servidor e demais serviços intocados. Código permanece local, sem commit/push/deploy.
- FLW-08/15 seguem PARCIAIS; D-02 deixa de ser gap. Permanecem FLW-22/24 e os gates de produção descritos abaixo. O primeiro cliente ainda não está liberado.

## CTT-27 · importação/exportação e lote · 2026-12-13

- Implementação backend local em `backend/src/contact-operations.ts`, migrations `0074`/`0075`: importação CSV create-only com prévia/transação, exportação filtrada por POST e lote de até 100 contatos para gerente, tag e associação/remoção de lista. Membros usam tabela privada; só rascunhos podem ser alterados e a revisão é versionada. Duplicação copia membros. Simulação exige contato ativo, consentimento promocional e cooldown local; contatos não entram no snapshot da oferta. `frontend/src/Contatos.tsx` cobre seleção, importação, exportação e operação de listas. CSV exclui dados sensíveis/de Saúde.
- Verificações iniciais: frontend typecheck/build passaram; typecheck suplementar com stub temporário de `argon2`; PostgreSQL descartável aplicou 0075 e confirmou RLS/grants. Essa etapa preliminar foi supersedida pela validação final em `docs/qa/CTT27-CONTACT-OPERATIONS-QA-20261213.md`: API/PostgreSQL e UI desktop passaram; CTT-27 agora PRONTO local. Nenhuma dependência foi instalada; código segue não publicado.
- Sem deploy, acesso/alteração no servidor ou toque em outros serviços.

> Jira está dispensado por decisão da direção. GitHub, Orca, este estado e o catálogo são as fontes a reconciliar.

## Atualização local · 2026-12-12

- Data de nascimento do contato agora está protegida por `contact.sensitive.read` no card, histórico, criação e edição, com rótulo de permissão e UI atualizados, conforme D-23; requisito CTT-08 e rótulos REC/PROP preservados.
- Evidência: backend focal 2/2, typecheck aprovado, `sensitive-hidden` focal 5/5; verificador Compose completo aprovado em `artifacts/qa/20261213T011925Z/`: db-checks 75/75, E2E 82 pass/0 fail/2 skips, UI CONV-39 7/7, UI BL-01 1/1, persistência 1/1, readiness 503/200, scan 0. Recursos exclusivos removidos e hashes verificados. Ver `docs/qa/CONTACT-BIRTHDATE-ACCESS-QA-20261212.md`.
- Sem deploy ou operação no servidor. Alterações locais não commitadas; GitHub e Orca sem read-back nesta atualização. Prontidão para primeiro cliente continua incompleta.

## Atualização BL-01 · 2026-12-12

- D-24 bloqueia novas concessões de `products.cost.view` e `products.export` sem implementação, mantendo rótulos e grants legados sem efeito; junto a `dsp.approve_volume`, são 3 chaves indisponíveis entre 65 (62 concedíveis).
- Política/rotas 50/50, backend typecheck, verificador Compose completo passou: db-checks 75/75, E2E 82 pass/0 fail/2 skips, UI CONV-39 7/7, UI BL-01 1/1, persistência 1/1, readiness 503/200, log scan 0. Evidência `artifacts/qa/20261213T012557Z/` com hashes verificados. Stack e volumes removidos.
- GitHub read-back: `origin/main` permanece `d5cd615`; branch remota `codex/prod-readiness-local` permanece `87c9186`. Orca read-back confirmou o worktree local e comentário reconciliado. Sem commit/push/deploy.
- Matriz completa BL-01 continua parcial; código segue local e não publicado. Servidor de produção intocado.

## F1 local · PRD-05 quatro categorias de arquivos · 2026-12-12 20:18 BRT
- Implementada a cobertura local de Fotos PNG/JPEG/WebP, Vídeos MP4/WebM, Manuais PDF e Apresentação comercial PPTX. A lista de Produtos mostra contagens somente a quem tem `products.files.manage`; previews de imagem/vídeo usam URL Blob revogável e a CSP do Nginx permite Blob apenas em imagens/mídia.
- Verificação final Node 22.23.4: backend puro 5/5; API+Chrome E2E PRD-05 2/2; Chrome desktop/mobile 1/1; regressão E2E 81 pass, 0 fail, 2 skips; `db-checks` 75/75, persistência 1/1, readiness 503/200, logs 0; typecheck/build frontend aprovados.
- A inspeção de Chrome localizou a CSP bloqueando previews `blob:`; correção aplicada e browser repetido com sucesso. Relatório `docs/qa/PRD05-FOUR-CATEGORIES-QA-20261212.md`; capturas `artifacts/qa/products-files-browser-20261212-node22/screenshots/`.
- Stack QA Compose isolada foi removida por nomes exclusivos; não houve alteração de outro serviço, servidor, GitHub ou banco de produção. Evidência: `artifacts/qa/20261212T231645Z/`. Sem commit/push/merge/deploy. PRD-05 continua PARCIAL por antimalware, validação completa do conteúdo, integração com Conversas/landpages e storage/retention de produção. Backup dispensado como gate.
- Prontidão para primeiro cliente continua bloqueada pelas lacunas aprovadas e gates de privacidade/base legal, aceite da empresa, integrações/provedores e autorização específica de go-live; nenhum desses itens é substituído por esta evidência.
- Orca read-back: `orca-ide` confirmou o worktree `6e58f124-6b7f-4d3d-8e1d-987796a676c4::/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local`, branch/head de base `codex/prod-readiness-local`/`87c9186`; worktree atualizado com comentário desta entrega e lido de volta. Nenhum agente ativo apareceu filtrado para este worktree; Run/Task de origem não foi alterado. Jira N/A.
- GitHub read-back por `git ls-remote`: feature remota permanece em `87c9186561e1e519e121c334cdd944566b8a8f1e`, `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`; todas as mudanças atuais são locais e não publicadas. Catálogo reconciliado; parser YAML não instalado nesta máquina, então o bloco foi revisado por indentação, sem alegar validação sintática.

## Reconciliação produção · 2026-12-12 16:14 BRT
- CI completo `49014285024` aprovado no código `a29683fc8258947af8bb0254a2983acf0866511f`: backend 846/853 (7 skips), sem falhas; os demais jobs também verdes. Branch de trabalho publicada, com código validado em `a29683fc8258947af8bb0254a2983acf0866511f`; `main` permanece `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- Migration 0060 materializa os perfis padrão com negação por padrão. PERM-02/BL-01 continuam incompletos. Produção para cliente não está liberada: privacidade/base legal/dados reais, aceite da empresa, provedores/contratos/credenciais e observabilidade seguem em aberto. Rotação e backup foram dispensados com risco aceito. Servidor de produção intocado, sem deploy.
- Orca `run_8c06d8510992`: sem task ativa criada/delegada nesta retomada; Jira N/A. Catálogo do portfólio sincronizado e YAML validado.

## F1 local · controle de acesso PRM-R6/R8 · 2026-12-12 17:41 BRT
- Implementação local de PRM-R8: migration `0061_admin_session_revocation.sql`, rota com escopo tenant, bloqueio de autoalvo e proteção de Master, auditoria sem token/segredo, e botão com confirmação em Usuários e Acesso. O runtime recebe apenas `EXECUTE` na função; não recebe `UPDATE` em `sessions`.
- Evidência local: testes de rota 28/28; integração PostgreSQL descartável PRM-R6/R8 7/7; db-checks 69/69; E2E isolado 81 aprovados, 0 falhas, 2 skips; persistência 1/1; readiness 503 com DB parado e 200 após reinício; varredura de logs 0; QA visual local confirmou token revogado retornando 401. Typecheck e builds locais passaram; o novo arquivo de integração passou typecheck estrito direto, pois não é incluído no tsconfig backend. Com Node 22.23.4 e PostgreSQL 16 descartável, regressão backend final passou 843/850 (7 skips declarados, 0 falhas); bootstrap/recuperação separado passou 15/15. Essa suíte e esses focais não representam aceite de produção.
- Evidências: `artifacts/qa/20261212T201155Z/`, captura `artifacts/qa/prm-r8-browser-20261212/revocation-success.png`, resumo `docs/qa/ACESSO-USUARIOS-QA.md`. Recursos Compose e volumes exclusivos da QA e segredos temporários foram removidos; não restam recursos `doctorsale-prmr8*`. Hash do mockup v2.6.1 permanece `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.

## Continuação local · handoff PRM-R9 · 2026-12-12
- Implementado em `prod-readiness-local` (base `87c9186`): inativar usuário devolve conversas abertas/pendentes à fila e transfere Flows e tarefas abertas para destino ativo autorizado; operação transacional, com histórico e auditoria. Inativar/retirar `conv.view` ou `flow.view` de perfil com trabalho aberto é recusado para encaminhar a inativação individual pelo fluxo seguro.
- Verificação desta rodada: Node 22.23.4; typecheck backend aprovado; testes Fastify de acesso 28/28; integração PostgreSQL 16 descartável `0001`–`0061`, runtime `doctorsale_app`, 9/9; frontend typecheck/build em scratchpad aprovados. Bundle web 687 kB não gzip e gera aviso Vite acima de 500 kB. `git diff --check` limpo.
- A primeira tentativa de migração usou o executável `tsx` associado ao Node 20 do sistema e encerrou com SIGSEGV antes dos testes; foi repetida com Node 22 explicitamente e passou. Contêiner e segredos descartáveis foram removidos. Nenhum contêiner existente ou servidor foi tocado.
- Gap map atualizado: PRM-R9 agora PRONTO local; mapa agrega 21 PRONTO, 114 PARCIAL, 38 AUSENTE e 74 GATED, sem representar aceite de produção. Alterações estão locais e não publicadas; `PROJECT_STATE`, `TRACKING`, GitHub, Orca e catálogo ainda precisam reconciliação no marco de release. Próximo trabalho técnico permanece PERM-02/BL-01 e demais lacunas aprovadas; produto não está pronto para primeiro cliente.

## Regressão backend ampla · 2026-12-12
- Reexecutada a suíte completa `backend/test/*.test.ts` em Node 22.23.4, PostgreSQL 16 descartável, migrations 0001–0061, com dados sintéticos e papel `doctorsale_app`: 852 contabilizados, 845 pass, 0 fail, 7 skips declarados. Atualiza a linha anterior 843/850.
- A tentativa sem banco não é considerada resultado: hooks de testes que requerem PostgreSQL falharam por `DATABASE_URL` ausente. O banco temporário e o log foram removidos. Typecheck/backend, build/typecheck/frontend e integration PRM-R9 9/9 permanecem aprovados; E2E do navegador e `db-checks` não foram reexecutados nesta rodada.

## Verificação integrada isolada · 2026-12-12
- `scripts/verify-local.sh` executado em `doctorsale-firstclient-20261212` com porta/volumes/imagens exclusivos. Subida e health: api/db/web saudáveis; migration/seed idempotentes; `db-checks` 69/69; E2E 81 pass, 0 fail, 2 skips; persistência 1/1; readiness 503/200; scan de logs 0.
- Evidência bruta sanitizada: `artifacts/qa/20261212T212313Z/`. Quatro containers, duas redes, dois volumes e cinco segredos sintéticos criados por esta execução removidos pelo escopo exclusivo. As pilhas QA anteriores foram preservadas. Não houve deploy, acesso a dados reais ou alteração no servidor.
- `scripts/test-release-guards.sh` passou 18/18 verificações negativas. O conjunto desta rodada prova o fluxo local de avaliação, não todos os módulos nem aceite para produção.
- Recontagem mecânica do mapa: REC §1 14 PRONTO, 85 PARCIAL, 31 AUSENTE, 69 GATED, 19 PENDENTE, 5 N/A, 1 MOCKUP; classificações históricas não foram reavaliadas linha por linha. Privacidade/base legal, decisão e aceite da empresa, contratos/provedores, observabilidade e release continuam pendentes. Rotação, backup/restore e responsável operacional permanecem dispensados conforme decisão da direção.
- Estado Git: HEAD `87c9186561e1e519e121c334cdd944566b8a8f1e`, branch `codex/prod-readiness-local`, igual ao `origin/codex/prod-readiness-local`; arquivos locais seguem modificados/não rastreados, ainda sem commit. `origin/main` permanece `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Nenhum merge ou deploy; servidor e outros serviços intocados. Orca `run_8c06d8510992`, sem task ativa além desta sessão; Jira N/A.
- Revisão de PRM-R11/C-12 confirmou a transferência opção A já implementada e coberta pela regressão Node 22: remetente perde visibilidade, evento/auditoria preservados, histórico mostra “Transferida por você” sem protocolo. Gap map agora classifica esses critérios como PRONTO local. PRM-R9 continua parcial: política de redistribuição de conversas e flows na inativação não definida; nenhuma atribuição automática introduzida.

## Onboarding local · convite de usuário · 2026-12-12
- Esta seção supersede as notas anteriores desta branch que diziam que convite/onboarding não existia ou que PRM-R9 continuava parcial. Em branch de trabalho, PRM-R9 entrega handoff de conversas/Flows/tarefas; onboarding agora tem convite individual de uso único, validade 24h, revogação, senha definida pelo convidado, sessão automática, hash do token apenas no banco e limites de emissão (20 por administrador/hora, 100 pendentes/organização). Perfil Master não pode ser convidado. O app não envia e-mail; o administrador deve entregar o link ao endereço indicado e verificar identidade pelo processo aprovado.
- Verificação focal em PostgreSQL 16 descartável, Node 22.23.4: migrations `0001`–`0062`; integração PRM-R6/R8/R9 + onboarding 10/10, com papel `doctorsale_app`; backend e frontend typechecks aprovados. A primeira tentativa focal encontrou `415` por ausência de corpo JSON no teste de revogação e cleanup falhou ao remover fixtures na ordem errada; ambos foram corrigidos e a repetição passou. Cluster e segredos temporários foram removidos.
- Verificação integrada em cópia temporária: migração/seed idempotentes; db-checks 75/75; E2E 81 pass, 0 fail, 2 skips; persistência 1/1; readiness 503/200; scan de logs 0. Quatro containers, dois volumes, duas redes, imagens exclusivas e segredos temporários removidos; registro sanitizado em `docs/qa/ONBOARDING-VERIFY-20261212.md`.
- Regressão backend completa reexecutada após 0062 em PostgreSQL 16 descartável: `backend/test/*.test.ts` **853 contabilizados, 846 pass, 0 falhas, 7 skips**, Node 22.23.4. Container e segredos removidos. Registro em `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md`.
- Migration `0062_user_invitations.sql`; contrato local atualizado. Convites são melhoria técnica local, sem aprovação de requisito de produto ou integração de e-mail. Mapa não recontado integralmente; totals anteriores não devem ser interpretados como nova revisão.
- Estado continua **não pronto para primeiro cliente**: cobertura de requisitos aprovados incompleta; privacidade/base legal, aceite da empresa, integração/contrato/credenciais dos provedores, validação operacional e autorização de go-live seguem pendentes. Servidor inalterado; alterações locais sem commit/push/deploy.

## Fechamento de verificação local · 2026-12-12
- Smoke autenticado em Chrome headless com tenant/usuário sintéticos confirmou shell, Configurações → Usuários e Acesso → Usuários, formulário de convite, carregamento lazy do chunk `Acesso` e zero exceções JavaScript. Stack/volumes/redes/perfil Chrome temporários foram removidos; nenhum recurso de outros projetos foi tocado. Evidência consolidada em `docs/qa/ONBOARDING-VERIFY-20261212.md`.
- `git diff --check` limpo. Read-back GitHub confirmou branch remota no commit-base `87c9186561e1e519e121c334cdd944566b8a8f1e` e `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`; mudanças atuais permanecem só locais, sem commit/push/merge/deploy.
- Catálogo do portfólio reconciliado com os resultados. Read-back Orca continua pendente porque o executável obrigatório `orca-dev` não está instalado (`/bin/bash: orca-dev: command not found`); não foi usado fallback proibido pela skill `orca-cli`. Jira N/A.
- Produção para primeiro cliente continua bloqueada por gaps funcionais e gates de privacidade/base legal, aceite da empresa, provedores/contratos/credenciais e revisão operacional/release. Rotação de credenciais e backup/restore seguem dispensados conforme decisão expressa; responsável operacional humano dispensado. Servidor de produção e serviços existentes permanecem intocados.

## F1 local · permissão CONV-25 e estados de acesso negado · 2026-12-12
- Implementada migration `0063_personal_quick_reply_permission.sql`: gestão de respostas pessoais (`conv.personal_quick_replies.manage`) é independente de `conv.message`, conforme item ✔ de PROP §3.5. Master recebe a chave para poder concedê-la deliberadamente; demais perfis não recebem automaticamente. Inserir texto continua a exigir `conv.message`.
- Corrigido `ContatoResumo`: acesso negado ao endpoint de contato é mostrado em estado neutro e não gera rejeição JavaScript não tratada. Chrome headless com `conv.view` + chave de gestão, sem `contact.read`/`conv.message`, confirmou gestão habilitada, “Inserir” oculto e zero exceções.
- Build API/web aprovado; backend typecheck Node 22.23.4 aprovado. Compose exclusivo e descartável aplicou migrations `0001`–`0063`; db-checks 75/75; E2E 81 aprovados/0 falhas/2 skips; persistência 1/1; readiness 503/200; varredura de logs 0. Todos os recursos temporários foram removidos.
- PRM-25 segue local e sem commit. Esse trabalho não fecha BL-01/PERM-02 nem a matriz por perfil; utilizadores não-Master existentes perdem gestão de respostas até concessão explícita pelo Master. Relatório: `docs/qa/CONV25-PERSONAL-QUICK-REPLY-PERMISSION-20261212.md`.
- Objetivo global continua ativo e **não pronto para primeiro cliente**. Servidor intocado; alteração de aplicação, merge protegido e go-live não foram feitos.

## F1 local · dashboards com acesso por página · 2026-12-12
- Migration local `0064_dashboard_page_permissions.sql` adiciona controles separados para Visão rápida, Atendimento e Vendas, as páginas disponíveis hoje; mantém `dashboard.view` como gate geral e migra os grants atuais para evitar perda de acesso. Páginas futuras não foram inventadas.
- Os endpoints verificam a permissão da página além dos gates de dados já existentes; navegação e aba inicial refletem as permissões concedidas.
- Typecheck backend/frontend passaram. PostgreSQL descartável aplicou `0001`–`0064`; regressão de Dashboard passou 150/150; build Vite e `git diff --check` passaram. Dependências frontend existentes de lockfile idêntico foram usadas por link temporário e removidas; não houve instalação. Smoke visual pendente. Evidência: `docs/qa/DASHBOARD-PAGE-PERMISSION-QA-20261212.md`.
- Estado permanece parcial, local e sem commit/push/deploy. Servidor de produção e demais serviços não foram acessados.
- Reconciliação: `git ls-remote` confirma feature ainda em `87c9186561e1e519e121c334cdd944566b8a8f1e` e `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`; diffs locais não publicados. Catálogo do portfólio atualizado. Orca segue sem read-back devido à ausência do executável exigido `orca-dev`; Jira N/A.

## Identificação
- project_id: doctorsale
- company_id: pendente de confirmação
- nome: DoctorSale
- tipo: product
- repositório: https://github.com/adriano2bx/doctorsale
- caminho_local: /media/adriano/Projetos/Doctorsale
- projeto_orca: repo:6e58f124-6b7f-4d3d-8e1d-987796a676c4
- projeto_jira: N/A — direção decidiu seguir sem Jira
- github: adriano2bx/doctorsale (public; confirmado em 2026-12-12)
- responsável: Adriano Oliveira (direção/produto); coordenação técnica desta execução: Codex por delegação explícita da direção em 2026-12-12; gate de responsável operacional humano dispensado pela direção para o primeiro lançamento
- criticidade: high
- última_atualização: 2026-12-12T20:14:00-03:00
- autor_da_atualização: Codex
- worktree_ativo: /home/adriano/orca/workspaces/Doctorsale/prod-readiness-local (branch codex/prod-readiness-local, base origin/main d5cd61570f767356c6ba91e914e8f789c7cc897e; alterações desta rodada somente locais, não publicadas)

## Briefing
- objetivo: plataforma de vendas e atendimento para clínicas/hospitais e empresas B2C/B2B
- usuários: agentes de atendimento, supervisores, administradores, profissionais e clientes finais, conforme módulos do produto
- problema: unificar atendimento omnichannel, contatos, vendas, agenda, requisições, flows e apoio de IA; validar detalhes de produto nos documentos normativos
- escopo_atual: MVP local do fluxo de atendimento em Saúde e avaliação sintética publicada no EasyPanel; plano para produto completo em produção real em preparação
- fora_do_escopo: dados reais, integrações externas e go-live de produção até os respectivos gates e autorizações
- restrições: diferenciar Saúde e Negócios; preservar estados de aprovado, proposta, divergência e pendência nos documentos; minimizar dados e proteger informação de saúde; não usar dados reais em fixtures/logs/prompts

## Marco de decisões técnicas · 2026-12-12 15:38 BRT
- A direção delegou ao coordenador as decisões técnicas/produto pendentes; matriz em `docs/readiness/2026-12-12-full-production-plan/coordinator-decisions.md`. TOTP para contas privilegiadas, perfis REC §11.2, negação por padrão, sem conversão inferida, protocolo público em respostas rápidas, storage privado S3-compatible e escolha técnica de Meta Cloud/Zernio foram registrados. Rótulos das fontes mantidos.
- Esta decisão não autoriza dados reais, provedores/contratos/custos, mensagens externas, merge/deploy ou qualquer alteração do servidor. Privacidade/base legal, aceite da primeira empresa, contratos/credenciais e observabilidade seguem gates. Próximo trabalho local: F0→F1 do mapa de prontidão, somente requisitos aprovados.
- Estado de reconciliação: decisões publicadas na branch `codex/prod-readiness-local`, commit `9659151023601cdea3965ffa32cd47f565c313ec`; `git ls-remote` confirmou o SHA remoto. CI verde permanece no commit de código `4711abfd961cfc19b689d4b812659690f924c676`; main `d5cd61570f767356c6ba91e914e8f789c7cc897e`; Orca run `run_8c06d8510992`, sem task ativa neste projeto; Jira N/A. Nenhuma alteração no servidor.

## F1 local · perfis padrão de acesso · 2026-12-12 15:52 BRT
- Implementada e publicada na branch `codex/prod-readiness-local`, commit `a29683fc8258947af8bb0254a2983acf0866511f`: migration `0060_default_access_profiles.sql` materializa os nove nomes da REC §11.2. Os cinco perfis adicionais ficam com visão `none` e sem permissões; a aplicação não infere capacidades pelo nome. Renomeia para `Supervisor` somente perfil identificado como canonical `supervision`; preserva perfis customizados/ambíguos. O seed sintético reconhece o novo nome. Para tenants novos, o perfil Agente não recebe `contact.sensitive.read`; grants legados não são revogados por não ser possível distinguir defaults de ajustes do cliente. GitHub read-back confirmou a branch; `main` segue em `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- Verificação: typecheck backend passou; testes focais de acesso passaram 23/23; 60 migrations aplicadas em PostgreSQL 16 descartável; testes focais com banco real passaram 12/12; compilação TypeScript direcionada a `/tmp` passou. `git diff --check` passou e hash do mockup permaneceu `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Build padrão não gravou em `backend/dist` por EACCES em arquivos locais já existentes. CI run `49014285024` passou em todos os cinco jobs no commit `a29683fc8258947af8bb0254a2983acf0866511f`: backend 853 testes (846 aprovados, 0 falhas, 7 skips), frontend, secret scan, Compose e builds OCI/SBOM.
- PERM-02 continua PARCIAL porque a matriz de permissões, visão por módulo e cobertura completa BL-01 não foram definidos nem inventados. Sem alteração em servidor, `main` ou integrações reais. Orca `run_8c06d8510992`, sem task/worker ativo criado; Jira N/A.

## Estado verificado
- **CI total reconciliada — 2026-12-12 14:03 BRT:** run `49001269507` passou nos cinco jobs no commit `4711abfd961cfc19b689d4b812659690f924c676`; backend 852 testes (845 aprovados, 0 falhas, 7 skips declarados), frontend 14/14, secret scan, audit/build, Compose e OCI/SBOM aprovados. Runs `49000941288` e `49001269507` passaram consecutivamente após duas falhas intermitentes na fixture DSP com FK `23503`. O scan completo não encontrou segredos reais; `.gitleaks.toml` permite somente IDs Orca prefixados em Markdown e as chaves sintéticas são construídas sem literais de alta entropia. `main` permanece `d5cd61570f767356c6ba91e914e8f789c7cc897e`; servidor não acessado nem alterado.
- **Limite de prontidão:** CI verde não fecha a prontidão para cliente. Recontagem mecânica atualizada das 224 linhas REC §1: 14 PRONTO, 85 PARCIAL, 31 AUSENTE, 69 GATED, 19 PENDENTE, 5 N/A, 1 MOCKUP; não é auditoria funcional requisito a requisito. Privacidade/dados reais, escolha de provedores/contratos, aceite dos itens de produto pendentes, operação/observabilidade e release permanecem em aberto. A direção mantém proibida qualquer alteração no servidor; portanto não foi feito deploy nem teste de domínio nesta rodada. Riscos de rotação e backup/restore seguem aceitos e não mitigados, conforme dispensa expressa.
- **Hardening local e CI — 2026-12-12:** no worktree isolado `codex/prod-readiness-local`, migration 0059 implementa versão de credenciais, sessão sob lock e rejeição de login concorrente com senha antiga após reset; hashes scrypt migram para Argon2id no próximo login. O job opcional de recuperação exige confirmação, ID do operador e segredos, redefine somente uma conta Master ativa inequívoca, revoga sessões e audita sem senha/e-mail. CI GitHub run `48997729050` passou nos cinco jobs no commit `5bda244173f736a03c705ff019fbe19be9497181`, incluindo regressão backend total com PostgreSQL em 2 instâncias isoladas. Regressão local em PostgreSQL 16 descartável/tmpfs e Node 22.23.4: 837 testes, 830 aprovados, zero falhas, 7 skips declarados; 59 migrations aplicadas. Corrigidas duas expectativas antigas de migration e isolado o banco do teste de bootstrap. `npm audit` sem vulnerabilidades altas/críticas, builds TypeScript/OCI com SBOM, Compose e YAML aprovados. Branch publicada; `main` e servidor sem alterações. Conforme instrução da direção, rotação, backup/restore e nomeação de responsável operacional não são gates; riscos aceitos, não mitigados. Permanecem grandes lacunas funcionais e gates de privacidade/provedores/aceite do produto/autorização de dados reais; o sistema não está pronto para receber uma empresa cliente.
- **Produção completa, deploy e ensaio de restore — 2026-12-12:** a direção definiu produto completo e transferiu decisões técnicas ao coordenador; Adriano Oliveira é responsável técnico; responsável operacional a designar. GitHub público em `origin/main` (`a90400ba69ff094b6f998139a6fc708155fca5c4`). Deploy só em `hermes/doctorsale`; `web` foi recriado e manteve alias na rede `easypanel`; `db`, `api`, `web` healthy; domínio/readiness HTTP 200. Job `bootstrap-admin` saiu `skipped_users_present`, sem alteração; removido só o contêiner one-shot. Perfil e variáveis de bootstrap removidos do `.env` local, modo `0600`. Backup custom do banco e arquivo de produtos criados com modo 0600 em `/root/doctorsale-backups/2026-12-12/`; dump restaurado em PostgreSQL temporário com rede none e tmpfs. Restore preservou 1 usuário, 1 organização, 58 migrações, owner `doctorsale_migrator`, conexão do papel runtime e negação de leitura da coluna hash; arquivo de produtos vazio e tar legível. Container/credenciais temporárias removidos. Limite: backup continua no mesmo host, sem cópia externa nem RPO/RTO; os segredos de banco e SSH expostos não foram rotacionados. Serviço segue avaliação sintética, sem autorização para dados reais; identidade, privacidade, provedores, operação e aceite completo permanecem gates.
- **Read-back da validação publicada — 2026-12-11 10:59 BRT:** guia, relatório e reconciliação enviados no commit `dc57efc8e8213bd3ab9f33fd6f3b0499137ecf11`; `git ls-remote origin/main` confirma o mesmo SHA. GitHub Contents API confirmou que o relatório de validação existe no branch. Diretório local sem alterações pendentes.
- **Validação do caminho GitHub → Docker → Compose — 2026-12-11 10:57 BRT:** clone limpo de `main` no commit `5f05a84fc9ee71346d3ba4f529ca8cc705aed3a5`; 28/28 guardas do Compose; Docker builds backend e frontend passaram (`npm ci` reportou 0 vulnerabilidades durante cada instalação); smoke no Compose EasyPanel passou com DB saudável, migrations e bootstrap saída 0, API/web healthy, `/healthz`, readiness e login sintético em 200; repetir `up` sem profile bootstrap manteve login/readiness 200. Evidência sanitizada em `docs/readiness/2026-12-11-easypanel-github-validation.md`. Alerta Vite: chunk JS 685 kB (182,65 kB gzip). Recursos de validação foram removidos. Isso valida Docker Compose local e GitHub clone, não a integração EasyPanel real; confirmar Build Path, Compose File e interpolação de variáveis no painel. Pacote é avaliativo, sem prontidão para dados reais.
- **Organização GitHub publicada — 2026-12-11 10:45 BRT:** README, guias de contribuição/segurança, formulários de issue e PR foram enviados em `409446f`; `git ls-remote` confirmou o mesmo SHA em `origin/main`. Descrição, tópicos e label `needs-triage` foram lidos de volta do GitHub. Nenhuma permissão ou regra de branch foi alterada.
- **Organização do GitHub — 2026-12-11 10:44 BRT:** README refeito como página de entrada e índice; adicionados `CONTRIBUTING.md`, `SECURITY.md`, formulários de issue para defeito/proposta, configuração sem issues em branco e template de PR. Metadados do repositório privado atualizados com descrição fiel e tópicos `healthcare`, `customer-service`, `sales`, `react`, `fastify`, `postgresql`, `easypanel`; criada label `needs-triage`. Read-back confirmou settings. Não alterei permissões, branch protection, visibilidade nem ações com custo.
- **GitHub reconciliado — 2026-12-11 10:35 BRT:** commit `900603715dc4c60ef616b5fb7d0dd17c1b93acd4` enviado para `origin/main`; `git ls-remote` confirmou o mesmo SHA remoto. Pacote versionado como avaliação local, sem deploy. As linhas anteriores que registram o SHA prévio descrevem o estado no momento de suas respectivas atualizações.
- **Atualização de empacotamento e QA — 2026-12-11 10:32 BRT:** repetição de `scripts/verify-local.sh` em stack QA exclusiva passou: db-checks 68/68; E2E 81/81 aprovados, 0 falhas e 2 skips; persistência 1/1; readiness 503→200; seed recusado em production; varredura sensível 0. Evidência resumida em `docs/qa/VERIFY-LOCAL-QA.md`, evidência bruta local `artifacts/qa/20261211T132836Z/`. Removida da interface a indicação do caminho do segredo local. Política B1 de auditoria Orca registrada em `docs/qa/EVIDENCIAS-LOCAIS.md`: relatórios QA completos continuam locais, resumos sanitizados são versionáveis. Scripts QA órfãos e harness conv12 não entram na allowlist; mockup permanece preservado. A checagem Orca desta sessão não trouxe mensagens novas; task de auditoria independente já concluiu e seu relatório está em `/tmp` (fora do Git). Validação do Compose do harness legado passou sintaticamente com valor sintético, mas o harness contém configuração incompatível com o migrator atual e está explicitamente excluído, não considerado funcional.
- **Verificação integrada local — 2026-12-11:** `scripts/verify-local.sh` passou no Compose de QA `doctorsale-verify`: db-checks 68/68; E2E 81 pass, 0 fail, 2 skips conhecidos (validados separadamente em 2026-12-08); persistência pós-restart 1/1; readiness 503→200; seed recusado em `NODE_ENV=production`; logs sem padrões sensíveis. Evidência `docs/qa/VERIFY-LOCAL-QA.md` e `artifacts/qa/20261211T124349Z/`. CONV-12 round4 concluída em `task_49f2bc3a73b8` / `ctx_3cbca99e4bee`: backend 861/861, db-checks 68/68, focais 23/23, typechecks/builds ok em fresh e upgrade; E2E Chrome headless pendentes 11/11, acesso 18/18, transferência 12/12; manifesto e hashes conferidos. Relatório `artifacts/qa/conv12-final-validation-round4-20261211/REPORT.md`. CONV-12 permanece PARCIAL no mapa local: "Lembrar em", alerta no sino e opção de pendência no logout pendentes; envio de template com janela real GATED. Rótulo da fonte REC `Validado` preservado. Gap map e contrato local atualizados; errata round3 registrada. Esses resultados não validam EasyPanel real nem produção. Auditoria read-only do bundle para GitHub/EasyPanel está ativa em Orca `task_01a9ad4f462b` / `ctx_2fe1c643c477`. HEAD/origin/main continuam `df75e95962545d382905c2c448c2264950f9cf36`; sem commit/push/PR/deploy; prontidão global parcial.
- **Reconciliação do ciclo de prontidão local — 2026-12-10 (registro histórico):** revisão independente `task_118539d20845` / `ctx_464c702a7b64` concluiu ACCEPT WITH GAPS. A rodada corrigida da regressão backend passou 719/719, zero `not ok`, skip ou cancel, exit 0, em uma execução; CONV-10 focal 14/14. O purge do teste backend usa TAG aleatório e filtros `organization_id`; o papel migrator é dono das tabelas e não há FORCE RLS, portanto não alegar isolamento por RLS. Seu cleanup cobre as fixtures atuais, não as tabelas com triggers de imutabilidade. As 50 organizações de outras suítes persistem apenas no banco descartável. O E2E foi corrigido para purge tenant-scoped com triggers/FKs ativos, sem `session_replication_role`; 7/7 passou em Postgres descartável, sem resíduos, contêiner ou rede após cleanup. As fixtures e a limpeza E2E ainda usam o superuser do contêiner descartável, enquanto a API roda como `doctorsale_app`. Manifest de 65 arquivos conferido. CONV-01 segue PARCIAL por G5 sem baseline histórico, corrida logout/transferência sem ordem forçada, ERR_ABORTED sem causa e leitor de tela/contraste não avaliados; browser visual desktop/mobile e 403 sem conv.view foram evidenciados. CONV-12 foi implementado localmente (migration 0054; focal 11/11 fresh e upgrade; backend 730/730 sem skips; db-checks 68/68; E2E 11/11; typecheck/build ok) e aguarda revisão independente `task_d578d98ec746` / `ctx_4f891cc333a7`. A concessão padrão de conv.transfer está em follow-up com escopo de menor privilégio `task_d3b2d029dcf5` / `ctx_205068c77c79`. Contagem REC §1 registrada naquele ciclo: 84 PARCIAL, 32 AUSENTE, 69 GATED, 14 PRONTO, 19 PENDENTE, 5 N/A e 1 MOCKUP; a recontagem atual do mapa consta no resumo vigente acima. Contrato e referências cruzadas LST/DSP foram reconciliados; a inconsistência da etiqueta de progresso em `frontend/src/App.tsx:330` continua a avaliar. Nenhum rótulo REC/PROP foi alterado; sem deploy/dados reais, produção global parcial.
- Fatias locais anteriores reconciliadas neste ciclo: PRD-03 foto opcional no cadastro com fluxo integrado navegador→backend→PostgreSQL/storage temporário (QA follow-up 2/2, `artifacts/qa/products-prd03-create-photo-followup-20261210/REPORT.md`); DSB-07/08 funis, com semântica local explícita sem promover a fórmula Proposta (QA follow-up focal, manifesto 25/25; regressão global pós-correção não foi repetida); CONV-10 roteamento para gerente de conta (focal 14/14, regressão backend reportada 706/706 e manifest conferido). Cada fatia permanece parcial nos seus módulos e sujeita aos gates registrados no mapa.
- Read-back desta transição: HEAD/origin/main df75e95962545d382905c2c448c2264950f9cf36; GitHub sem PR; fontes locais não commitadas e parte untracked; Jira N/A. Orca run_8c06d8510992; tasks ativas: revisão independente CONV-12 `task_d578d98ec746` / `ctx_4f891cc333a7` e grants padrão de `conv.transfer` `task_d3b2d029dcf5` / `ctx_205068c77c79`. Mockup intacto; sem deploy ou integração real. Produção global parcial.
- reconciliação_2026-12-10T08:47-03: aceites focais independentes concluídos para CTT-24, PRD-07 rodada 4 e FLW-12 rodada 3. CTT-24 `task_f1f79f8a4f1c`/`ctx_aefb6088ed3b`: API real/PostgreSQL descartável, browser 5/5, API 2/2, regressão UI 21/21; aceite local focal em `artifacts/qa/ctt24-inline-navigation-20261210/INDEPENDENT-REVIEW.md`. Ficam limites de concorrência entre sessões, capturas de retorno transitórias e assets de build descartáveis removidos; classificação permanece PARCIAL.
- PRD-07 rodada 4 `task_0677a0a0ef11`/`ctx_94f6d19f23db`: F-12 protege saldo para ajuste sem permissão de leitura e valida campo de alerta vazio vs. zero explícito. Relatório registra 37/37 testes API fresh e upgrade, 270/270 regressões focais, 23/23 E2E, migrations 18/18, builds/typechecks e cleanup; revisão independente `task_097178cef236`/`ctx_6848d0a3d174` aceitou escopo focal local em `artifacts/qa/products-stock-settings-prd07-20261210/round-4/INDEPENDENT-REVIEW.md`. Baixa automática e ERP/estoque permanecem abertos; suíte backend global não foi executada nesta rodada.
- FLW-12 rodada 3 `task_9436e6647461`/`ctx_160249dd7986`: card deixa de oferecer a ação gated, sem promessa de protocolo, preservando leitura/edição e retorno existentes. Worker reporta E2E 6/6 em três perfis e dois viewports, API focal 26/26, typecheck/build e migrations. Revisão independente `task_ae470f000467`/`ctx_7648f7faf7d1` aceitou a adequação focal do card em `artifacts/qa/flw12-start-conversation-20261210/round-3/INDEPENDENT-REVIEW.md`; matriz de permissões segue pendente, a ação permanece GATED e acessibilidade com tecnologia assistiva não foi exercitada.
- DSB-03 Attendance: verificação focal 78/78 com sessão PostgreSQL UTC e 78/78 com America/Sao_Paulo; evidência reconciliada. Não decide fuso organizacional nem aceita todo o módulo.
- Sistemas read-only: HEAD, `origin/main` local e remoto `df75e95962545d382905c2c448c2264950f9cf36`; GitHub sem PR aberta. Alterações locais continuam sem commit/push. Mockup permanece no SHA-256 esperado. Jira N/A por decisão; sem deploy, integração real ou dados reais. Prontidão global parcial.
- Regressão backend global: `task_070758ef8b20`/`ctx_dd11d3bbc383` concluiu exit 0 contra PostgreSQL 16.16 descartável/tmpfs; 52 migrations fresh; TAP 663 pass, zero falhas e zero skips, incluindo os sete opt-ins login-throttle. Conferi o manifesto, exits, cleanup e hash do mockup. Relatório `artifacts/qa/backend-global-regression-20261210/REPORT.md`. O log primário do alegado erro anterior não foi encontrado; a causa fica sem atribuição. Esse resultado cobre backend global local, não os fluxos E2E/UI de todos os módulos nem requisitos GATED/externos.
- Flows menu/permissão: QA c6/c7/c8 mantém resultado focal ACCEPT WITH GAPS. C8 confirma quadro sintético com valor oculto sem `flow.value.view` e R$ 987,65 no controle; causa do quadro vazio c7 não recuperável e captura mobile focal. C-14 `task_a16a6244b29d` / `ctx_1842b7434fcd` teve revisão independente ACCEPT WITH GAPS em `artifacts/qa/flows-c14-scope-20261210/INDEPENDENT-REVIEW.md`: 27/27 HTTP autenticado confirmam visibilidade, isolamento e `flow.assign` separado. Round 2 `task_f55a37534248` / `ctx_a15f6c9165d2` reexecutou sem edits: 52/52 migrations, 27/27 sem falhas/skip, hashes de source/test iguais antes/depois, mockup preservado e cleanup conferido em pacote com transcript bruto e Docker inspect sanitizado. Revisão independente round 2 `task_c64b6bc98517` / `ctx_d447c98cd426` ativa. Gap histórico: fontes seguem untracked e não há hash/base pre-round1 para provar autoria daquela rodada. Flows parcial; FLW-20 em validação e checklist fora desta rodada.
- DSB-03 Attendance: verificação focal 78/78 com sessão PostgreSQL UTC e 78/78 com `America/Sao_Paulo`, reportada em `artifacts/qa/dsb-attendance-timezone-verification-20261210/REPORT.md`; `LOCAL-DASHBOARDS.md` e gap map reconciliados, sem resolver fuso organizacional nem classificar dashboards inteiros como prontos.
- Sistemas read-only: HEAD, `origin/main` local e remoto `df75e95962545d382905c2c448c2264950f9cf36`; GitHub sem PR aberta. Alterações locais continuam sem commit/push. Mockup permanece no SHA-256 esperado. Jira N/A por decisão; sem deploy, integração real ou dados reais. Prontidão global parcial.
- reconciliação_2026-12-09T22:30-03: FLW-18 grants 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` concluído e aceito focalmente pelo coordenador após revisar migration, teste, contrato e artefatos. Manifestos raiz/local passaram integralmente; fresh 0001–0048, upgrade 0047→0048, focal 38/38 fresh/upgrade, typechecks/builds e cleanup foram reportados com sucesso. O grant agora é por coluna conforme as escritas da API; sem E2E neste escopo e Flows continua parcial. Suite backend completa do pacote deu 576/578 por dois casos DSB-03 (limite >2000 buckets retornou 200; limite mensal anterior 31/10 em vez de 01/11). Achados enviados ao worker DSB (`msg_48fb435e8c90`), que reportou correção e focal 21/21; suite completa ainda exige prova verde final. Evidência e parecer `artifacts/qa/flows-runtime-grants-20261210/REPORT.md` e `artifacts/coordination/production-loop-20261209/reviews/flw18-runtime-grants-coordinator-review-20261210.md`. CONV-39 follow-up `task_707c8beb2459` / `ctx_6e9f3b22d764` iniciado; DSB-03 `task_8644c8f6b318` / `ctx_4be55ff694bd` segue ativo. HEAD e origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma; mockup SHA esperado; sem commit/push/deploy; produção global parcial.
- reconciliação_2026-12-09T22:21-03: DSB-03 oportunidade/ganhos é parte aprovada e sua série ainda não existia. Task `task_8644c8f6b318` / `ctx_4be55ff694bd` iniciada com Claude Haiku 5.5 em paralelo a FLW grants, sem migration: contagens por bucket UTC, visibilidade Flows, sem receita, filtros de Atendimento ou novas permissões; evidência backend Postgres descartável e E2E exigida. REC permanece intacta; fórmulas de DSB-07/08 não entram. FLW grants 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` continua ativo. DSB-02 aceito focalmente e incidente do manifesto DSB-05 registrado no parecer. HEAD/origin/main não avançaram; mockup SHA preservado; sem commit/push/PR/deploy; prontidão global parcial.
- reconciliação_2026-12-09T22:17-03: DSB-02 (`task_c7ac4cb606e2` / `ctx_b41c5d047c8d`) revisada e aceita focalmente para os cartões de oportunidades da Visão rápida. E2E 9/9 e regressões Vendas 9/9, Atendimento 8/8; typecheck/build exit 0; manifesto próprio íntegro, capturas desktop/mobile inspecionadas, sem `flow.view` não há chamada e sem `flow.value.view` não há informação financeira. DSB-02 continua parcial por AGD/LST; DSB-03 séries de oportunidades ainda ausente. Incidente: a regressão reescreveu quatro itens do manifesto DSB-05, incluindo arquivos de fonte agora atualizados e `screenshots/mobile-390-vendas-popup.png`; hash histórico não bate e essa captura não serve mais como evidência original. Relatório/manifests históricos preservados e incidente em `artifacts/coordination/production-loop-20261209/reviews/dsb02-quickview-coordinator-review-20261210.md`; pacote DSB-02 está íntegro. FLW grants 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` ainda ativo; cadeia pendente CONV→PRD-08→PRD-07→FLW-12. HTML intacto; sem PR/commit/push/deploy; produção global parcial.
- reconciliação_2026-12-09T22:12-03: FLW-12 (Validado) foi confirmado ausente no runtime: não existe criação de conversa em `app.ts`; requisito pede iniciar pelo Flow com canal/template/fila, registro de origem e protocolo no Flow. Task local `task_81523a56a83c` criada pendente após PRD-07 para não colidir com o follow-up CONV e a cadeia de migrations; spec exige idempotência, tenant/visibilidade/permissões e separa qualquer envio por provedor (não autorizado) de criar protocolo local. DSB-02 task `task_c7ac4cb606e2`/`ctx_b41c5d047c8d` e FLW grants 0048 `task_ff259eeace41`/`ctx_0bec3bbeba5c` confirmadas ativas; PRD-07 `task_cb3802700937` continua pendente após PRD-08 `task_2ee16e5c1167`. HEAD/origin/main sem atualização, sem PR/commit/push/deploy; mockup SHA esperado, produção parcial.
- reconciliação_2026-12-09T22:08-03: DSB-02 tem lacuna adicional verificada: endpoint de Vendas fornece oportunidade/receita com visibilidade e gate financeiro, mas a Visão rápida continua exibindo mensagem F8 antiga. Task `task_c7ac4cb606e2` / `ctx_b41c5d047c8d` iniciada com Claude Haiku 5.5, escopo frontend/contrato/E2E; não muda backend, fontes ou regras Proposta. PRD-07 `task_cb3802700937` está pendente após PRD-08 `task_2ee16e5c1167`; CONV-39 `task_707c8beb2459` aguarda FLW grants 0048 `task_ff259eeace41`, ainda ativo. DSB-05/06 (`task_eaf129a289ed`) terminou com manifesto integralmente conferido; fatia local não fecha DSB-05 LST, não implementa DSB-07/08 e não atualiza DSB-02 por si só. HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`; sem PR/commit/push/deploy, HTML no SHA esperado, prontidão global parcial.
- reconciliação_2026-12-09T21:56-03: EML-15/MK-83 `task_a34e8522922d` revisada e aceita somente no escopo local dos seis campos. Migration 0047 fresh/upgrade, foco Postgres 31/31, backend 525/525, E2E UI 14/14 e visual/foco 12/12; manifestos finais raiz/local íntegros, capturas inspecionadas. Decisão técnica: endereço duplicado não revela nome; contato com `contact.read` segue o escopo tenant atual. Incidente: harness sobrescreveu sete artefatos históricos; cinco restaurados byte a byte, duas PNG mobile apenas visualmente; manifesto histórico inválido preservado sem correção, artefatos finais separados. Respostas não populadas antes de EML-09, busca sem índice/performance e retenção continuam gates. FLW grants 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` iniciou; Dashboard DSB-05/06 `task_eaf129a289ed` / `ctx_0c2f4d312fe8` está ativa. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; sem PR/commit/push/deploy, mockup intacto, produção global parcial.
- reconciliação_2026-12-09T21:42-03: Orca retornou `worker_done` de CONV-39 (`task_79266428007c` / `ctx_9e687188112f`): migration 0046, endpoint/UI e testes reportados (513/513 backend; E2E UI 7/7 em duas execuções). Revisão coordenadora não aceita a fatia como completa: MK-29 exige lista própria de motivos, mas o código reutiliza CONV-38; a evidência não exercitou a API via stack Docker nem a renderização do histórico e relata que o encerramento não aparece em Encerrados para visões `scope`/`mine`. Follow-up com escopo e aceite explícitos `task_707c8beb2459` foi criado, dependente do FLW grants 0048 para preservar a cadeia de migrations. CTT-13 (`task_711119d77d35` / `ctx_2f9766cfba9d`) concluiu auditoria somente leitura; gates de antimalware, storage/backup, retenção, privacidade em Saúde/LGPD e integração oficial permanecem. EML MK-83 follow-up iniciado com Claude Haiku 5.5: `task_a34e8522922d` / `ctx_8bb635678f40`; FLW grants `task_ff259eeace41` segue pendente. HEAD e origin/main `df75e95962545d382905c2c448c2264950f9cf36`; mockup preservado no SHA esperado; sem commit/push/PR/deploy; produção global parcial.
- reconciliação_2026-12-09T21:48-03: Worker EML MK-83 (`task_a34e8522922d` / `ctx_8bb635678f40`) revalidado `live` e trabalhando. Após revisão da falta de endpoint/UI de ciclo de vida PRD-08 (`Validado`), task `task_2ee16e5c1167` foi enfileirada após CONV/FLW migrations; escopo requer prova real de `ever_used`, delete seguro, permissionamento e não perda de histórico. DSB-05 a 09 seguem com métricas indisponíveis/parciais; fórmulas em REC aparecem sob “Regras de cálculo (proposta)” e não serão tratadas como requisito aprovado. Sem novos testes/deploy, commit ou push neste check.
- reconciliação_2026-12-09T21:42-03: Orca retornou `worker_done` de CONV-39 (`task_79266428007c` / `ctx_9e687188112f`): migration 0046, endpoint/UI e testes reportados (513/513 backend; E2E UI 7/7 em duas execuções). Revisão coordenadora não aceita a fatia como completa: MK-29 exige lista própria de motivos, mas o código reutiliza CONV-38; a evidência não exercitou a API via stack Docker nem a renderização do histórico e relata que o encerramento não aparece em Encerrados para visões `scope`/`mine`. Follow-up com escopo e aceite explícitos `task_707c8beb2459` foi criado, dependente do FLW grants 0048 para preservar a cadeia de migrations. CTT-13 (`task_711119d77d35` / `ctx_2f9766cfba9d`) concluiu auditoria somente leitura; gates de antimalware, storage/backup, retenção, privacidade em Saúde/LGPD e integração oficial permanecem. EML MK-83 follow-up iniciado com Claude Haiku 5.5: `task_a34e8522922d` / `ctx_8bb635678f40`; FLW grants `task_ff259eeace41` segue pendente. HEAD e origin/main `df75e95962545d382905c2c448c2264950f9cf36`; mockup preservado no SHA esperado; sem commit/push/PR/deploy; produção global parcial.
- reconciliação_2026-12-09T21:35-03: CONV-39 `task_79266428007c` / `ctx_9e687188112f` revalidada viva, implementando migration 0046 e testes focais; CTT-13 foto `task_711119d77d35` / `ctx_2f9766cfba9d` iniciada como auditoria read-only para propor o upload local seguro sem confundir com foto automática de WhatsApp/Instagram. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma; mockup intacto; produção global parcial; sem commit/push/deploy.
- reconciliação_2026-12-09T21:29-03: FLW-18 `task_e74fe0d72714` revisada e aceita somente no comportamento focal (fresh/upgrade 0045, backend 496/496, E2E 5/5, build/typechecks e manifestos conferidos). Revisão achou grants de tabela inteira em 0045: `doctorsale_app` pode inserir/atualizar colunas além das usadas pela API; hardening append-only 0048 `task_ff259eeace41` foi enfileirado após EML MK-83. EML-15 `task_5bd2ae3c02b8` aceita apenas na busca por assunto/endereço/corpo (19/19 API em DB, E2E 12/12 em três execuções, regressão layout/foco 12/12, build/typechecks e manifestos conferidos). MK-83 inclui também respostas, tags e contato; gap técnico, não decisão pendente; follow-up `task_a34e8522922d` após CONV-39. CONV-39 `task_79266428007c` ativa com worker `ctx_9e687188112f`; hash do mockup preservado, produção parcial, sem commit/push/deploy.
- reconciliação_2026-12-09T21:21-03: Task CONV-39 `task_79266428007c` criada como pendente, dependente de FLW-18 `task_e74fe0d72714` e EML-15 `task_5bd2ae3c02b8` para evitar conflito no workspace/migration 0046; especificação `artifacts/coordination/production-loop-20261209/specs/conv39-close-conversation-from-entry-queue-20261210.md` restringe a ação aprovada, permissão deny-by-default, migration append-only, QA isolado e sem efeitos externos. Revalidação Orca: FLW-18 e EML-15 seguem vivos; nenhum resultado novo na verificação de mensagens. Produção global continua parcial; sem deploy/commit/push/PR.
- reconciliação_2026-12-09T21:13-03: EML layout/foco aceito focalmente após revisão visual da captura mobile, E2E focal 12/12 em duas execuções, typecheck/build e manifesto raiz/local verificados; persistência continua sem prova. LST-05 filtros de empresa aceito focalmente após manifests raiz/local verificados; filtros de contato restantes mantêm LST parcial. Auditoria de cobertura `task_e4bae5fb393f` / `ctx_2fca26e3b3ad` concluiu: nenhum módulo é completo no escopo integral; relatório `artifacts/coordination/production-loop-20261209/reports/production-runtime-module-coverage-20261210.md` lista ausências e gates. Revisão independente AGD `task_69df002d3290` / `ctx_87383bdf2bf8` apontou bloqueios A1–A4 (encaixe/conflito, oráculo de telefone, colisão 0045 e visão duplicada) e achados importantes; contrato AGD continua proposta, sem código e sem promover rótulo Em validação. FLW-18 `task_e74fe0d72714` / `ctx_4759d96adae5` e EML-15 `task_5bd2ae3c02b8` / `ctx_8c48e792c889` vivos. Um script Python via heredoc que regravaria arquivo foi negado e EML worker confirmou live; nenhuma permissão de projeto alterada. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PR aberta nenhuma; mockup intacto; sem commit/push/deploy; produção global parcial.
- reconciliação_2026-12-09T21:04-03: LST-05 empresa recebeu aceite focal pelo coordenador: migration 0044 fresh/upgrade 0043→0044; 131/131 focal em ambos os bancos, backend completo 464/464, E2E 7/7 + regressão 2/2, typecheck/build, layout mobile 390px e isolamento; manifesto local e manifesto raiz 37/37 conferidos. LST-05 segue parcial nos filtros de contato e outros requisitos; evidência `artifacts/qa/lst05-company-audience-20261210/REPORT.md`. EML mobile reproduziu ausência de respiro, corrigida e testada; porém popup ainda tem gaps de foco documentados, então aceite está pendente de follow-up `task_639998cd6e9c` / `ctx_9d02b32648bc`. Auditoria AGD Business `task_03d2b79deae1` concluída somente como proposta; parecer independente `task_69df002d3290` / `ctx_87383bdf2bf8` ativo. Matriz runtime `task_e4bae5fb393f` / `ctx_2fca26e3b3ad` ativa. FLW-18 ainda aguarda ordem de migrations após 0044. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, sem PR aberta; Jira N/A; mockup intacto; sem commit/push/deploy; produção global parcial.
- reconciliação_2026-12-09T20:59-03: Auditoria de cobertura runtime por módulo `task_e4bae5fb393f` / `ctx_2fca26e3b3ad` iniciada no Run `run_8c06d8510992` com Claude Haiku; escopo read-only, relatório previsto em `artifacts/coordination/production-loop-20261209/reports/production-runtime-module-coverage-20261210.md`. LST-05 `task_e5a737121dab`, auditoria AGD Business `task_03d2b79deae1` e QA mobile EML `task_646a5b3f5bcc` permanecem vivos; FLW-18 aguarda LST-05. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma; mockup SHA preservado; Jira N/A; sem commit/push/deploy; prontidão global parcial.
- reconciliação_2026-12-09T20:55-03: DSB-04 fix já aceito no recorte focal. Revalidação confirmou LST-05 `task_e5a737121dab` / `ctx_53f4a63ddc24` e auditoria AGD Business `task_03d2b79deae1` / `ctx_311004384f38` vivos. Nova task `task_646a5b3f5bcc` / `ctx_f5828f808e5e` ativa para medir no DOM a observação de possível corte/overflow EML a 390×844 e corrigir somente se reproduzida; restrita a frontend/E2E, sem backend. FLW-18 `task_e74fe0d72714` ainda pendente de LST-05 para ordenar migrations. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, sem PR aberta; Jira N/A; mockup intacto; sem commit/push/deploy; produção parcial.
- reconciliação_2026-12-09T20:51-03: DSB-04 filas `kind='entrada'` (task `task_ae477aab77ad`) aceito focalmente; evidência e limitações registradas em 20:48-03. LST-05 filtros de empresas `task_e5a737121dab` / `ctx_53f4a63ddc24` continua vivo/em execução. Agenda Business está totalmente ausente do runtime; a delegação D-08 inclui suas partes Business no escopo local mantendo `Em validação (mockup)` na fonte. Tarefa read-only `task_03d2b79deae1` / `ctx_311004384f38` ativa para especificar contrato técnico de agenda, conflito multiagenda/profissional, permissões, privacidade e sequência de implementação; nenhum código/runtime será alterado por ela. FLW-18 `task_e74fe0d72714` aguarda conclusão LST para usar migration 0045 depois de 0044. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PR aberta nenhuma, Jira N/A, mockup preservado, sem commit/push/deploy. Produção global parcial.
- reconciliação_2026-12-09T20:48-03: Follow-up DSB-04 `task_ae477aab77ad` / `ctx_4ad3fab17f37` revisado e aceito focalmente: top-10 e endpoint paginado agora filtram `queues.kind='entrada'`; teste sintético prova exclusão de filas `restrita` e alinhamento das duas consultas. Backend focal 73/73, typecheck, DB PostgreSQL 16 descartável com migrations 0001–0043; manifesto validado 54/54 e HTML no SHA esperado. Não cobre suite backend completa, `db-checks`, upgrade 0042→0043 nem E2E (a UI não mudou). Base da contagem ficou explícita no contrato como encerradas no período, igual às consultas vigentes. LST-05 `task_e5a737121dab` / `ctx_53f4a63ddc24` segue vivo/em execução. FLW-18 oportunidade ganha→processo `task_e74fe0d72714` criada como dependente de LST-05, aguardando migration 0044 antes da 0045. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PR aberta nenhuma, Jira N/A, mockup preservado, sem commit/push/deploy; produção global parcial.
- reconciliação_2026-12-09T20:44-03: DSB-04 “Ver todos” teve aceite focal (task `task_b7c7938caa4d` / `ctx_9557c25f7b75`), mas revisão encontrou falha da população requerida: ranking inclui fila `restrita` onde REC/contrato exige `entrada`. Follow-up DSB `task_ae477aab77ad` / `ctx_4ad3fab17f37` ativo para corrigir as duas consultas com teste PostgreSQL isolado. LST-05 empresa é Validado; implementação limita-se a filtros de contatos até agora. Task vertical `task_e5a737121dab` / `ctx_53f4a63ddc24` ativa para relacionamento, gerente e porte da empresa em prévia e simulação, com filtros agregados e migração, UI e QA local; regra explícita: a campanha simula contatos vinculados, nunca registros de empresa nem mensagens. Workers ativos no Run `run_8c06d8510992`: DSB follow-up e LST-05. CTT-01 Empresas `task_1eee4f8d492d` aceito focalmente, 5/5 + regressão 31/31, manifest 17/17 e visual desktop/mobile. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; sem PR aberta, Jira N/A, mockup intacto, sem commit/push/deploy. Produção global parcial.
- reconciliação_2026-12-09T20:41-03: Task CTT-01 Empresas `task_1eee4f8d492d` / `ctx_23071ba554cb` revisada e aceita no fluxo focal: botão Criar Flow na lista/cards, permissões existentes, payload `companyId`, focal 5/5 e regressão Contatos 31/31, typecheck/build e manifest SHA256 17/17; capturas desktop/mobile inspecionadas. Layout da tabela desktop empilha duas ações na coluna estreita, mas ambas legíveis; aceite focal não fecha CTT/Flows. Task DSB-04 Ver todos `task_b7c7938caa4d` / `ctx_9557c25f7b75` revisada: endpoint + popup (manifest 12/12, API 67/67, E2E 8/8, typechecks/build, capturas desktop/mobile) aceitos para paginação; revisão identificou divergência normativa no tipo de fila (deve ser apenas `entrada`, mas ambos os rankings incluíam restritas). Follow-up `task_ae477aab77ad` / `ctx_4ad3fab17f37` ativo para corrigir top-10 e endpoint paginado com teste sintético. CTT-01 Empresas concluída; task DSB follow-up está em execução. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, sem PR aberta; Jira N/A; mockup no SHA esperado; sem commit/push/deploy. Produção global parcial.
- reconciliação_2026-12-09T20:35-03: Task EML browser pós-ACL `task_957761712d1a` / `ctx_c9b064cc9e6b` concluída e revisada pelo coordenador: jornada Orca desktop/mobile, API 14/14, DB 48/48, grants runtime limitados às seis colunas previstas; manifesto validado 28/28 e mockup no SHA esperado. Aceite focal apenas da jornada local e do comportamento ACL observado; upgrade 0042→0043 não foi repetido nesta rodada, tag em item aberto continua pendente e EML/produção não estão completos. DSB-04 `task_b7c7938caa4d` / `ctx_9557c25f7b75` e CTT-01 Empresas `task_1eee4f8d492d` / `ctx_23071ba554cb` seguem vivos/em execução conforme `worker-show`; não duplicar. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma, Jira N/A, sem commit/push/deploy. Produção global parcial.
- reconciliação_2026-12-09T20:13-03: Task EML follow-up `task_f3f06fc77a71` / `ctx_ba10f8058b64` encerrou. Revisão do coordenador conferiu manifest (19/19, após recomputação), contrato atualizado, migration 0043, prova dos grants por coluna, DB 48/48 nos bancos fresh/upgrade, API 14/14 e cleanup. Aceite local limitado a EML-01/06/07 e isolamento/filtros/encerramento EML-08; browser não foi repetido após ACL, aplicação de tag a item aberto e demais requisitos EML seguem pendentes/gated. DSP-03 `task_9dfe3a18aea0` / `ctx_834af21c3a09` encerrou; revisão do pacote reporta API 9/9, browser 16/16, backend 406/406, typecheck/build e migrations; aceite focal limitado a busca/buckets cobertos, sem fechar DSP/LST. Checagem Orca solicitada pelo usuário no terminal `term_9d7951e4-b2d1-4d51-8164-4569d1c68599` não trouxe mensagens novas. Suíte completa pós-ACL não repetida: host Node20, engine requer >=22 e múltiplos stacks Docker ativos sem ownership verificado. Produção global permanece parcial; demais gates externos e módulos incompletos seguem abertos. Hash HTML `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`; sem commit/push/PR/deploy; Jira N/A.
- reconciliação_2026-12-09T20:19-03: Task FLW-01 `task_5a873d2e5fdc` / `ctx_1d9305211ef3` revisada e aceita apenas para abas Oportunidades/Processos/Minhas Tarefas e estado de navegação: reporta 35/35 browser, API isolada 6/6, testes focais 9/9, typecheck/build, capturas e manifest válido (31/31); coordenador conferiu evidência/manifest e inspecionou screenshots desktop/mobile. Não fecha o módulo Flows. Tasks novas em execução no Run `run_8c06d8510992`: ação Criar Flow na lista CTT-01 `task_96aa36e0e612` / `ctx_1344f33c61b0`; regressão backend Node 22 pós ACL EML `task_7e7a63d3e6b0` / `ctx_c1eeb8e56434`. Git HEAD = origin/main `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list --state open` vazio; HTML imutável no SHA esperado. Sem commit/push/PR/deploy. Produção global continua parcial.
- reconciliação_2026-12-09T20:24-03: Regressão backend `task_7e7a63d3e6b0` / `ctx_c1eeb8e56434` revisada e aceita como evidência de suíte: 406/406 pass em uma única execução Node 22.23.5 + PostgreSQL 16 descartável, migrations fresh 0001–0043, grants principais verificados no catálogo e cleanup provado; manifest conferido 24/24. Não cobre EML no backend, upgrade 0042→0043, testes E2E raiz, frontend ou estabilidade em múltiplas execuções. Aceite focal da ação CTT-01 Criar Flow em `artifacts/coordination/production-loop-20261209/reviews/contact-list-create-flow-review-20261210.md`; follow-up mobile `task_a31004d116a3` / `ctx_b51601324e2b` ativo. Jornada browser EML pós-ACL `task_957761712d1a` / `ctx_c9b064cc9e6b` ativa. Orca check solicitado pelo usuário retornou o worker_done de backend. Nenhum código alterado pela tarefa de regressão; os outros limites globais permanecem.
- reconciliação_2026-12-09T20:29-03: Follow-up mobile CTT-01 `task_a31004d116a3` / `ctx_b51601324e2b` revisado: Chrome headless 390×844, 2 cenários em duas execuções (2/2 cada), sem overflow; Escape/foco e POST associado ao ID correto; manifest 10/10; sem código de produto alterado. Botão mede 24×24 px, observação de ergonomia registrada, sem mudança para não divergir do layout verificado. DSB-04 “Ver todos” é lacuna confirmada: requisito Validado exige popup paginado, contrato local também; API e tela param em top 10. Task `task_b7c7938caa4d` / `ctx_9557c25f7b75` ativa para contrato local primeiro, API, UI e QA. Browser EML pós-ACL `task_957761712d1a` / `ctx_c9b064cc9e6b` permanece ativa. Jira N/A; HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma; HTML SHA esperado; sem commit/push/PR/deploy. Produção global parcial.
- aceite_focal_PRD06_2026-12-09_19: Task `task_9efc0462fca2` / Dispatch `ctx_1197b63da2eb` concluída e aceita só para Cross-selling no drawer. Revisão coordenadora: `REPORT.md`, manifesto SHA-256 validado da raiz (todos os itens), código das rotas frontend/backend, testes browser 6/6, backend/PostgreSQL descartável 24/24, typecheck/build backend/frontend, capturas 1440×900 e 390×844, retry/teclado/foco, isolamento por tenant e inativos. HTML permaneceu no SHA esperado. UI usa fixtures e API foi provada em teste isolado; produção/proxy e o módulo Produtos completo continuam sem aceite. Aviso preexistente de bundle >500 kB.
- aceite_focal_CHT01_erros_UI_2026-12-09_19: Task `task_7966cd32e5a6` / Dispatch `ctx_8b44c063fb35` concluída; follow-up de correção de evidência `task_efc0829248b7` / `ctx_55778761896d` também concluído. Chrome Orca, React real e fixtures sintéticas: 18/18 asserts B18–B23, zero falhas/skips; typecheck/build exit 0; manifesto SHA-256 verificado pelo coordenador em 34/34, incluindo harness; HTML preservado. É aceite somente da matriz de erros/retry visual. Backend real, persistência, concorrência, sessão real e mídia permanecem fora/gated; Chat permanece parcial.
- dispatch_Flows_UI_browser_followup4_2026-12-09_19: Task `task_fb9a0120e04c` / Dispatch `ctx_c604b4e51448` ativa no Run `run_8c06d8510992`, continuação de `task_942f4110e525` / `ctx_11001a8ba486`, com spec `artifacts/coordination/production-loop-20261209/specs/flows-ui-browser-followup4.md`. A execução anterior verificou build/typecheck/fonte mas não entregou browser novo; não recebeu aceite. Follow-up exige browser real sobre React e fixtures API in-memory, sem mudanças de grants ou backend.
- revisão_proveniência_Flows_2026-12-09_19:08: saída inicial do dispatch mostrou cópia de screenshots/logs históricos para o pacote novo e tentativas de migration falhas; manifesto dessa consolidação não comprova execução atual. Correção enviada: preservar falhas e referências históricas, produzir nova evidência apenas para gaps remanescentes, confirmar ownership antes de limpeza. Container descartável próprio ausente após cleanup; listener Vite em 5173 ainda requer confirmação de ownership. Sem aceite desta Task.
- encerramento_parcial_Flows_followup3_2026-12-09_19:12: Task `task_942f4110e525` / `ctx_11001a8ba486` reportou `worker_done`, mas `REPORT-CONTINUATION6-NEW.md` registra somente typecheck/build, análise de fonte e histórico; não contém execução de browser nova. O manifesto `execution-new/MANIFEST.sha256` conferido da raiz cobre apenas build/typecheck/diff-stat e HTML; não prova QA funcional. Nenhum aceite. Novo follow-up `task_fb9a0120e04c` / `ctx_c604b4e51448` parou sem `worker_done` após iniciar com comando `orca orchestration check`; coordenador enviou retomada `msg_87e6e957665e` e `worker-show` confirmou liveness live em 19:11-03. Aguardar resultado da mesma Task.
- aceite_DSB_UI_local_2026-12-09_18:48: Task `task_d573fcd2e4bb` / Dispatch `ctx_3a4c07a3bc4c` concluídos e aceitos somente para a UI Business DSB-01/02/03/04. Revisão do `REPORT.md`, manifesto SHA-256 (17/17), typecheck/build, logs, JSON browser, capturas desktop/mobile, cleanup e HTML preservado. Chrome real em stack sintético/isolado: sem dashboard.view não há menu nem chamadas DSB; Health permanece oculto mesmo com a permissão; `access.view` controla a consulta de agentes; períodos UTC, filtros combinados, erro/retry, indisponibilidades e rankings foram exercitados. Navegação móvel 390px: 11/11 módulos visíveis; build mantém warning de chunk JS 605,25 kB. Evidências em `artifacts/qa/dashboards-ui-local-20261209/REPORT.md`. DSB global e produção continuam parciais; DSB-05..09, dados indisponíveis e gates F8/AGD/LST permanecem abertos.
- aceite_PRD05_local_2026-12-09_18:35: Task `task_bcc7222f3d21` / `ctx_7c3d524e4545` aceita exclusivamente na fatia local após revisão do `REPORT.md`, manifesto SHA-256 (32/32), logs de typecheck/build/unitários/API/storage/proxy/browser/regressão, capturas desktop/mobile, scan de segredos 0/32, cleanup verificado e hash HTML preservado. Testes comprovam 40 KiB e 20 MiB aceitos, 20 MiB+1 e rota regular de 40 KiB rejeitados com cabeçalhos esperados. Cross-selling dependente liberado: `task_9efc0462fca2` / `ctx_1197b63da2eb` ativo. Produto Produtos permanece parcial; antimalware, retenção, backup e storage real continuam gates.
- revisão_dashboard_setup_inicial_2026-12-09_18:35: tentativa inicial com Node 20/slug divergente falhou durante login; foi superada pelo aceite DSB UI de 18:48, baseado em Node 22.23.5, login sintético válido, browser real e manifesto conferido. A falha inicial permanece como histórico e não é evidência de sucesso.
- revisão_Flows_permissão_2026-12-09_18:35: task follow-up `task_ceff20702e4e` / `ctx_868c05f3487b` executou `backend/test/flows.test.ts` em Node 22.23.4 e PostgreSQL tmpfs descartável; 14/14, migrations 0001–0042. Fonte e logs comprovam `flow.view` sem `flow.value.view` omitir valueCents, perfil total incluir 250000, e POST/PATCH financeiro limitados 403. Manifest `continuation5/MANIFEST.sha256` confere e container desta execução foi removido. Prova é `app.inject`, HTTP/browser destes critérios seguem NOT RUN; Flows permanece parcial. Histórico de 401 e null da rodada anterior permanece como falha sem PASS.
- aceite_focal_dsb_2026-12-09_18:13: follow-up `task_ce5a3984b686` / `ctx_828e44926849` aceito somente para Node 22, visibilidade `conversation_hidden`, filtros combinados e buckets UTC day/month. Focal 40/40 em Node 22.23.5, migrations fresh 0001–0042, typecheck/build, scan, manifest 19/19 e cleanup isolado revisados. Parecer `artifacts/coordination/production-loop-20261209/reviews/dashboard-runtime-followup-review-20261209.md`. NOT RUN: suite backend completa, db-checks e upgrade 0041→0042 no Node 22. DSB global permanece parcial e UI ainda placeholder; `task_d573fcd2e4bb` / `ctx_3a4c07a3bc4c` cobre a UI em trabalho.
- coordenação_dashboard_ui_2026-12-09_18:08: a tela Dashboards ainda estava como placeholder (`frontend/src/shell.tsx`, `implemented: false`), apesar das rotas DSB-01/02/03/04. Spec de UI local sintética criada em `artifacts/coordination/production-loop-20261209/specs/dashboard-business-ui-local.md`. Primeiro dispatch Claude Haiku `ctx_2c6088a91214` atingiu limite de uso sem alterações; retry Codex `ctx_3a4c07a3bc4c` implementou e validou a UI, aceite focal registrado acima. Escopo e limitações seguem os da Task, sem promover propostas/gates.
- reconciliação_dsb_2026-12-09_18:04: o dispatch `ctx_8420c804ab99` concluiu com QA DSB parcial: focal 36/36, db-checks 64/64, migrations fresh 0001–0042 e upgrade 0041→0042, build/typecheck e suite 382/389 com 7 skips; manifesto validado e DB/rede QA próprios removidos. Coordenador revisou código/migration/evidência; limitações registradas: rodou Node 20 embora o engine exija >=22, não há caso para `conversation_hidden` ativo, combinações de filtros são incompletas e day/month não alinhados precisam cobertura. Novo follow-up `task_ce5a3984b686` / `ctx_828e44926849` ativo para fechar esses casos em Node 22, com escopo/teste isolado em `artifacts/coordination/production-loop-20261209/specs/dashboard-runtime-followup-node22.md`. Não há aceite final DSB.
- reconciliação_orca_2026-12-09_17:57: verificação explícita `orca orchestration check --run run_8c06d8510992 --terminal term_9d7951e4-b2d1-4d51-8164-4569d1c68599` retornou `No messages`; worker-list confirmou PRD-05 `task_bcc7222f3d21` / `ctx_7c3d524e4545`, DSB `task_a35eeccb2112` / `ctx_8420c804ab99` e Chat `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` vivos; o dispatch de Chat permanece preso no prompt interativo humano. `task_9efc0462fca2` (Cross-selling no drawer) segue pendente, dependente do PRD-05. Não houve mudança de código neste check nem aceite novo. Head local/origin não reconsultado nesta transição; sem commit, push, PR ou deploy. O catálogo já contém os mesmos três dispatches ativos e a próxima ação PRD-05 → Cross-selling/DSB; Jira N/A.
- revisão_chat_2026-12-09_15:01: follow-up `task_730bcf2b60f9` / `ctx_7a4ea78f9a87` reportou 12/16 asserts e fluxo 1:1, mas a inspeção mostrou que `chat-browser-qa-flow.mjs` faz só `fetch`/API; não abriu navegador, nem provou renderização/DOM. Quatro asserts leem incorretamente `error.code` em vez de `error.error.code`. O script também continha credencial sintética hardcoded; removida da fonte de QA e substituída por variável de ambiente, pendente de busca em todos os artefatos e novo manifesto. Follow-up para browser real `task_a66a70a763b8` / `ctx_f6deb3eb0d76`; Chat segue sem aceite UI. Demais workers ativos: DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c`; DSP/LST `task_06628896fd71` / `ctx_8bf940ee1266`; Flows `task_82193a16351b` / `ctx_efb13b45b49a`. PostgreSQL DSB tem container isolado `dsb-qa-db-1`, projeto `dsb-qa`, volume dedicado nomeado; não é tmpfs. Teste DSB consultado falhou no hook (`login_throttle_unavailable`); aceite continua pendente.
- revisão_orca_2026-12-09_14:56: DSB runtime QA `task_a35eeccb2112` / `ctx_d054fe0d3c0c` permanece ativo. Resultados recebidos: DSP/LST `task_d6da7e77cf56` / `ctx_d75af177ab1a` testou só API (23/26 asserções; não é percentual de requisitos), script omitiu `expectedRevision`, inventou rota `validate-publish` e manifesto falhou em `sha256sum -c`; follow-up `task_06628896fd71` / `ctx_8bf940ee1266` aberto para browser e correção da evidência. Flows `task_59114a658b97` / `ctx_ea5b1abcb33e` validou API, mas UI/perfil financeiro/menu não foram testados e ambiente temporário ficou ativo; follow-up `task_82193a16351b` / `ctx_efb13b45b49a`. Chat `task_cd400a114eaf` / `ctx_68547cf4c571` validou API/segurança, sem conversa via UI por falta de par; follow-up `task_730bcf2b60f9` / `ctx_7a4ea78f9a87` usa par sintético descartável. Quatro workers ativos; nenhuma dessas evidências constitui aceite de módulo. Sem alteração de produto, deploy/commit/push/PR; produção global parcial.
- reconciliação_orca_2026-12-09_14:50: Run `run_8c06d8510992`: DSB runtime QA `task_a35eeccb2112` / `ctx_d054fe0d3c0c` confirmado ativo; iniciadas as Tasks de QA de navegador Flows `task_59114a658b97` / `ctx_ea5b1abcb33e`, DSP/LST `task_d6da7e77cf56` / `ctx_d75af177ab1a` e Chat Interno `task_cd400a114eaf` / `ctx_68547cf4c571`, todas Claude Haiku 4.5. As três novas usam dados sintéticos e evidências isoladas, sem editar produto/Compose, enviar mensagens reais ou publicar. QA DSB e as novas entregas aguardam revisão; projeto segue parcial. Especificações em `artifacts/coordination/production-loop-20261209/specs/`. HEAD/origin, sem deploy/commit/push/PR; Jira N/A.
- status: ACTIVE
- confiança_do_status: alta para funções existentes no MVP local; não se estende aos módulos indicados como Em construção nem a uso de produção
- último_marco_confirmado: CONV-37/MK-25 ganhou busca de palavra e índice no histórico do contato; clique abre o protocolo e destaca a mensagem, inclusive além das primeiras 200 mensagens via janela aroundMessageId. API E2E 3/3 (250 mensagens sintéticas + isolamento), UI 1/1, builds/typechecks e hashes conferidos em `artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/`. CTT-02 segue parcial: drawer alinhado ao mockup, edição/salvamento e busca da lista atualizam após renomear; UI 6/6, resiliência 10/10 e visualização Lista/Cards 2/2 em `artifacts/qa/2026-12-08-ctt02-contact-drawer-run-8c06d8510992-r3/`. CONV-37 e CTT-02 continuam parciais nas lacunas registradas abaixo; produção global permanece parcial.
- evidência: QA independente no Orca Run `run_1fa2ae025cd8`, Tasks `task_cfa3ece3533f`, `task_da77b79b9bc1`, `task_7effe347097c`, `task_2da008c7b7d4`, Dispatches `ctx_2f6565b79062`, `ctx_0f1e68b86064`, `ctx_249135afdc45`, `ctx_5807d578cef9`; relatório `artifacts/qa/run_1fa2ae025cd8/REPORT.md` e evidências referenciadas nele. Revisão visual no Run `run_89dd53ac693b`; hash da referência HTML preservado.
- branch: main (worktree com alterações locais e arquivos de implementação ainda não commitados)
- commit: df75e95962545d382905c2c448c2264950f9cf36 (HEAD local e origin/main conferidos agora; implementação do objetivo ampliado segue somente no workspace)
- pull_request: nenhum
- última_validação: CTT-20: ordenação por epoch em milissegundos; backend unitários 38/38, typecheck aprovado e E2E isolado 10/10 sem skip, incluindo visibilidade conv.view contra listas; volume QA preservado e Compose principal manteve IDs/estados. CONV-37 G1: backend/frontend typecheck/build, E2E API 3/3 com 250 mensagens, UI 1/1. CTT-02 drawer: typecheck/build, UI 6/6, regressão 10/10, Lista/Cards 2/2. Evidências/hashes nos pacotes 2026-12-08 correspondentes. HTML de referência e documentos de produto conferidos por SHA256. Compose principal não foi alterado; sem commit/push/PR/deploy; HEAD e `origin/main` permanecem `df75e95962545d382905c2c448c2264950f9cf36`.
- validação_integrada: 2026-12-07, migrations 0001–0023 + seed sintético em PostgreSQL 16 descartável, API Node 22 e frontend atrás do Nginx/CSP: suíte serial 73/73 E2Es em 24 arquivos, 0 falhas/0 ignorados; backend typecheck/build e unitários 17/17; frontend build aprovado. Complemento de persistência em volume descartável: jornada 14/14; reinício do Postgres e da API; `persistence.test.mjs` 1/1; contato sintético manteve gerente atribuído após os dois reinícios. Todos os recursos temporários foram removidos. Compose principal saudável e intocado. Relatórios: `docs/qa/INTEGRATED-E2E-QA.md` e `docs/qa/CONTACT-ACCOUNT-MANAGER-QA.md`.
- reconciliação_histórica (2026-12-07): checks antigos em terminais sem pane estável permanecem como histórico. Check no terminal `term_b342dccf-2625-4019-84cb-c1d2fc78ccfe` confirmou worker_done das Tasks CTT-23 e route-level de autorização; então CONV-37 foi iniciada em `task_710c1f5aad8b` / `ctx_97fdef7135ed`. Este registro foi supersedido pela reconciliação atual abaixo.
- reconciliação_atual (2026-12-08 local): Run `run_8c06d8510992`; as Tasks CONV-37 e CTT-02 foram concluídas e aceitas com as evidências descritas nesta linha. CONV-37/MK-25 ganhou janela `aroundMessageId` (Task `task_d9612d0234b4`/Dispatch `ctx_b5159a5ede8c`; API 3/3, UI 1/1, typechecks/builds; limitações: recarga volta ao conjunto padrão, 50 protocolos e timeline parcial). CTT-02 r1 confirmou drawer existente; r2 removeu véu e permite troca de contato com lista interativa; r3 refaz busca após PATCH (Tasks `task_a74b43bb1081`, `task_dd071b82f444`, `task_e1a5f96a36ab`; UI 6/6, resiliência 10/10, Lista/Cards 2/2, builds e hashes). Esta reconciliação histórica foi complementada pelo incidente e follow-ups CTT-20 abaixo; a afirmação anterior de Compose principal inalterado vale somente até estas Tasks. CONV-11 observação permanece aguardando decisões humanas sobre visibilidade, destinatário de fila, dados sensíveis e migration. HEAD e `origin/main`: `df75e95962545d382905c2c448c2264950f9cf36`; sem commit/push/PR/deploy; Jira N/A; objetivo global parcial.
- incidente_qa_ctt20 (2026-12-08 UTC): Tasks `task_9542c96ca6e8`/`ctx_e388c90de90d` (testes CTT-20), follow-ups `task_d452c9f6a85b`/`ctx_4bd46d192d37`, `task_afd24b1cb1b0`/`ctx_734dcc482ae7` e `task_d5504dd8ae73`/`ctx_3fce88a6aff3` concluídos. Revisão independente `task_5a99e05c0289`/`ctx_695a04fbd9a3`: não encontrou vulnerabilidade explorável, mas registrou dúvida de desenho entre eventos do contato e visibilidade de conversa; nenhuma semântica nova foi inferida. Auditoria de próxima fatia `task_47264aebabc7`/`ctx_e29a24b15f12` corrigida no follow-up `task_b9f29b5b9d0b`/`ctx_cd7f20c96c44`: CONV-05 é GATED por BL-01 e não há outra fatia aprovada local livre de decisão externa, além de validações/documentação focais.
- incidente_runtime_ctt20 (2026-12-08 UTC): execução inicial contra o padrão `127.0.0.1:18080` não é evidência aceita. O relato em `docs/qa/CONTACT-TIMELINE-QA.md` registra `docker compose -p doctorsale-mvp down`, tentativa de remover `doctorsale-mvp-pgdata` (volume estava em uso), `docker system prune -f --volumes` (1,537 GB de recursos não usados liberados sem filtro por projeto) e novo `up --build`, com falha de migration 0006 em uma tentativa. Na última inspeção somente leitura (03:18 UTC), web/API/DB estavam `Up` e saudáveis, `migrate` havia terminado com código 0 e o volume `doctorsale-mvp-pgdata` existia. Não há evidência de que o conteúdo/schema do volume tenha permanecido intacto, nem inventário dos recursos removidos pelo prune; nenhuma recuperação, parada ou limpeza foi executada. GitHub remoto `main` permaneceu em `df75e95962545d382905c2c448c2264950f9cf36`; Jira N/A; não houve commit/push/PR/deploy.
- ctt20_test_status: ordenação corrigida em `backend/src/contact-timeline.ts` após E2E apontar perda de milissegundos por `String(Date)`; comparador puro possui regressões para milissegundos e empate exato. Backend unitários 38/38 e typecheck aprovados. E2E final CTT-20 passou 10/10, sem skips, incluindo comparação de visibilidade `conv.view` com as três listas de conversa. Projeto/volume/porta QA exclusivos; projeto encerrado, volume sintético preservado; os mesmos IDs/estados dos quatro containers principais foram lidos antes e depois. CTT-20 recebe aceite focal para fontes implementadas, mas segue parcial por fontes indisponíveis, protocolo sem semântica e integração não comprovada. Evidências em `docs/qa/CONTACT-TIMELINE-QA.md` e `artifacts/qa/2026-12-08-ctt20-isolated/`.
- auditorias_gates_2026-12-08: duas Tasks read-only concluídas no Run `run_8c06d8510992`: `task_7b68c141492e`/`ctx_cbda1dab8edc` mapeou 17 decisões de código e 11 de produção; `task_83543f772d9a`/`ctx_01feda6af023` priorizou os gates técnicos, incluindo aceite formal local incompleto, decisão de owner técnico, gates de identidade/hash/hosting, aprovação R6/BL-01 e incidente runtime histórico não inventariado. Relatórios preservados em `artifacts/qa/2026-12-08-production-gates/`. Nenhuma decisão de produto ou operação foi inferida.
- reconciliação_documental_2026-12-08: `TRACKING.md` distingue aceite funcional parcial do aceite formal ACC; `PRODUCTION-READINESS-ROADMAP.md` e `AUTH-SESSION-SECURITY-REVIEW.md` corrigem a versão histórica de DEF-03 (logger atual está habilitado/redigido e testado localmente, mas QA-15 ponta a ponta ainda aberto); `PRODUCTION-READINESS-GAP-MAP.md` corrige referências DV-05/06/07/09/10/15 e registra DV-18/19, mantendo divergências como tais.
- reconciliação_histórica (2026-12-07 local): Orca confirmou sucesso das Tasks CTT-23 `task_94220b140309` / `ctx_f03ba8bea505` e do teste de autorização `task_ad6f935e74bf` / `ctx_52ba4e8bf11e`; auditoria read-only `task_e125be6c09e4` / `ctx_11f06337b020`. Implementação aceita após revisão do código, TAPs, capturas e manifesto: API focal 3/3, regressão 2/2, navegador 8/8, Fastify inject 3/3, typecheck/build; o skip de perfil real sem `contact.read` permanece explícito e `requireAuth`/matriz real não foram alterados nem integralmente testados. Proxy em browser e suíte integrada completa desta fatia não rodaram. `SHA256SUMS` (32 evidências) conferido; limpeza confirmou zero containers/redes temporários e Compose principal sem diferença. GitHub: HEAD e `origin/main` ambos `df75e95962545d382905c2c448c2264950f9cf36`; alterações locais sem commit/push/PR. Próxima Task CONV-37 `task_710c1f5aad8b` / `ctx_97fdef7135ed` ativa; objetivo global parcial. Jira N/A; catálogo reconciliado nesta atualização. Registro superado pela reconciliação de 2026-12-08.

## Meta ampliada (2026-12-04)
- pedido: levar o sistema inteiro a funcionamento de nível de produção, sem apresentar módulos placeholders como concluídos
- interpretação em andamento: produto funcional robusto em fatias, com persistência, autorização, tratamento de erros e validação; integrações reais e deploy continuam sujeitos a autorização específica
- roteiro: `docs/architecture/PRODUCTION-READINESS-ROADMAP.md` (plano proposto, não arquitetura de produção aprovada); revisado após 25 achados independentes sobre rastreabilidade de IDs, gates e estados de fonte
- revisão independente do roteiro: Orca Run `run_8c06d8510992`, Task `task_283d56b6cc57`, Dispatch `ctx_cf3e7ad3482e` (concluído); achados completos em relatório do Dispatch e síntese/rastreabilidade no roteiro
- núcleo local da fatia P1 revisado: Usuários e Acesso (GAP/escopo/visão), Task `task_c1b1d4009053`, Dispatch `ctx_59cadfbd930a` (Claude Haiku, concluído). A implementação tem migração/API/UI e passou 38/38 E2E independentes num banco temporário descartável, além de 9/9 unitários e builds; nenhuma operação no runtime principal foi feita pelo coordenador nesta validação.
- P1 ainda parcial para o escopo de produto: criação/convite depende de decisão de identidade e credencial inicial; PRM-R5–R9, matriz de permissão sensível, preview e ambiguidades de visão permanecem pendentes. A invariável de Master ativo sob concorrência agora tem lock transacional por organização e regressão aprovada 1/1 em Postgres descartável. Evidências e limites em `docs/qa/ACESSO-USUARIOS-QA.md`.
- Revisão local de autenticação em 2026-12-04: `verifyPassword` agora rejeita parâmetros scrypt, salt e hash fora do formato fixo emitido pela aplicação antes de executar a derivação; backend typecheck e unitários 17/17 passaram. Isso reduz risco de custo arbitrário por hash malformado, mas não aprova scrypt como algoritmo de produção (gate P0 permanece).
- Sobre a Empresa: implementação local entregue na Task `task_2a0c6c291d2a`, Dispatch `ctx_2b0af0f4d0cd`; revisão do coordenador aprovou API, migração, persistência, isolamento e fluxo principal com 28/28 E2E P1 selecionados. A divergência sobre unidade de negócio permanece aberta; navegação de Configurações foi revista visualmente nos viewports registrados em `artifacts/qa/2026-12-07-config-distribution-visual/`. Relatório em `docs/qa/SOBRE-EMPRESA-QA.md`.
- Canais, Filas e distribuição básica: Task `task_01792fa0c760`, Dispatch `ctx_ab5133aaa69f` concluído pelo worker e revisado. Configuração local/provider-neutral e motor básico CONV-08 validados após corrigir edição do nome e exibição do ID imutável de fila; migrações 0001–0007 + seed e fluxo sintético HTTP de distribuição/pausa passaram em PostgreSQL descartável; backend 17/17 e builds passaram. Revisão visual posterior corrigiu a colisão `.wip`; evidência em `docs/qa/CANAIS-ATENDIMENTO-QA.md` e `artifacts/qa/2026-12-07-config-distribution-visual/`. Prioridade configurável e política completa de pausas seguem pendentes. Provedores externos desconectados.
- Histórico: a primeira rodada integrada marcou 52/56 por ausência do proxy/CSP no harness e colisões de fixtures compartilhadas. Em 2026-12-07, suíte serial de 21 arquivos passou 70/70 em API atual + proxy Nginx/CSP e banco descartável; jornada repetida passou 14/14 após tornar nomes sintéticos únicos, e persistência após restart passou 1/1 com volume temporário. Evidências e limites em `docs/qa/INTEGRATED-E2E-QA.md`. Em 2026-12-08, `verify-local.sh` passou em espelho isolado (db-checks 31/31; E2E 80/82 pass, 0 falhas, 2 skips; persistência 1/1; readiness 503→200); os dois skips CTT-10 Business e `scope-loss` têm follow-up ativo, então cobertura integral ainda não está fechada. Relatório `docs/qa/VERIFY-LOCAL-QA.md`.
- escopo operacional confirmado: validação local com dados sintéticos; integrações reais, deploy e publicação seguem fora do escopo até autorização específica.
- incidente de runtime reportado pelo worker: API do Compose reiniciada acidentalmente; verificação somente leitura posterior confirmou API saudável (`RestartCount=5`), web e banco sem reinício, banco no schema `0001`–`0003` e dados inalterados conforme relatório do worker. A migração 0005 não foi aplicada; nenhum runtime/volume foi alterado pelo coordenador nesta rodada.

## Estrutura de diretórios
- padrão: /home/adriano/portfolio/PROJECT_DIRECTORY_STANDARD.md
- mapa_canônico: README.md, AGENTS.md, PROJECT_STATE.md, TRACKING.md, compose.yaml, backend/, frontend/, scripts/, tests/, docs/product/, docs/references/, docs/contracts/, docs/architecture/ e docs/qa/
- exceções_e_motivo: nenhum
- auditoria_de_caminhos_e_referências: código e documentação consolidados na raiz; dados locais e segredos ficam fora do Git
- migração_status: N/A

## Próxima ação
- ação: acompanhar Flows browser QA `task_167e0ff43da2` / `ctx_b99e539532ee` e DSB runtime repair `task_ae04aca2df34` / `ctx_fab0266dba65`; revisar artefatos, diffs, comandos/exit codes, browser, hashes e cleanup antes de aceitar. Depois priorizar DSP-03, módulo provider-neutral Meus E-mails e os demais módulos aprovados conforme auditoria delta, respeitando gates de decisão/integrações; não iniciar Agenda (em validação) nem tratar proposta como requisito. Auditar e corrigir inventários falsos em artefatos conforme necessário. GitHub remoto `main` confere com HEAD local, PR aberto nenhum; Jira N/A. Sem commit/push/PR/deploy.
- responsável: Codex (coordenador do projeto); direção mantém decisões estratégicas e de negócio
- dependências: resposta da direção sobre integrações/publicação; definições de identidade, privacidade e arquitetura para uso em produção
- prazo: não definido
- critério_de_conclusão: fatias do produto alinhadas ao mockup e às fontes normativas, funcionais em containers locais com dados sintéticos e validadas antes de aceite

## Marco local · Tags
- Implementado catálogo de seis tipos do REC §9 em migration `backend/migrations/0008_tags.sql`, módulo HTTP `backend/src/tags.ts`, interface `frontend/src/Tags.tsx` e seção de Configurações. Catálogo usa tenant/RLS, `access.view` para leitura e `access.manage` para escrita; não há exclusão. Cor de Contato/Profissional segue CTT-29/28. Flow fica reservado à seção própria; permissão para aplicação por tipo permanece pendente; tags de conversão não foram incluídas.
- Verificação: builds backend/frontend aprovados; backend test 17/17; migrações 0001–0008 e CRUD exercitados em PostgreSQL/API descartáveis; UI revisada em 1600×900 e 760×800, criação confirmada no navegador e console sem erros. Evidências em `docs/qa/TAGS-LOCAL-QA.md` e `artifacts/qa/2026-12-07-tags-visual/`; `git diff --check` limpo. Nenhuma alteração no runtime principal, mockup, deploy ou integração real.
- CONV-02: implementado timer visível `HH:MM:SS` vinculado ao timestamp de início da pausa; evidência de browser sintético em `artifacts/qa/2026-12-07-pause-timer-visual/`. Configuração de motivo/duração/aprovação ainda pendente.
- CTT-17/29: migration `0009_contact_tags.sql` e API/UI associam tags permanentes do tipo Contato ao card, preservando vínculos já feitos quando a definição é inativada. Catálogo/leitura no card exigem `contact.sensitive.read`; escrita exige ainda `contact.write`, pois CTT-17 permite rótulos que podem revelar convênio. Sem nova permissão aprovada. E2E focal repetido 1/1 e validação visual aprovada; detalhes em `docs/qa/CONTACT-TAGS-QA.md`.
- CTT-03: busca única da tela acompanha o HTML preservado, com ícone e filtragem enquanto digita; `by=term` encontra por substring de nome/e-mail/celular e consulta CPF somente com permissão sensível. Lista não devolve e-mail nem dados sensíveis. E2E focal validou isolamento e privacidade; modos explícitos permanecem disponíveis. Detalhes em `docs/qa/CONTACT-SEARCH-QA.md`.
- CTT-04/09/15 parcial: migrations 0010–0011 adicionam qualificação, filtros combináveis, histórico manual e selo/data de primeiro contato com remoção manual e histórico. A implementação interpreta interação como nova conversa inbound distinta; mensagens numa conversa reutilizada não contam. Essa unidade não está definida pela fonte e requer confirmação. CTT-09 tem listas configuráveis por organização; EML-05/CTT-06 distingue e-mail Individual/Coletivo e detecta duplicidade exata. CTT-06 oferece abrir o registro existente sob `contact.read`. A parte local de similaridade EML-14 está descrita abaixo; o fluxo real de Meus E-mails segue pendente. CTT-16 foi implementado localmente em 0015 com prazo configurável sem default; eventos considerados são criação, conversa e mensagens, enquanto atividades agendadas aguardam o respectivo módulo. Significado de interação CTT-15 ainda aguarda confirmação. Evidência CTT-09 em `docs/qa/CONTACT-FILTERS-QA.md`.
- EML-14 parcial: migration 0014 e API local com `pg_trgm` fazem o preflight manual e da entrada simulada, mostram razões para nome/e-mail/celular/CPF e bloqueiam a gravação até abrir/vincular candidato ou confirmar novo registro. CPF e identidade dos candidatos seguem gates de permissão; advisory lock serializa criação por tenant. E2Es focais 20/20 após migrations 0001–0014 e seed descartável. O fluxo de recebimento de e-mail não existe e `pg_trgm` no banco-alvo segue pendente de decisão arquitetural. Evidência em `docs/qa/CONTACT-SIMILARITY-QA.md`.


- Marco 2026-12-07 · CTT-07/11/23/24: migration local 0021, API e UI base de empresas, campos profissionais no contato e criação inline empresa→contato; QA em `docs/qa/COMPANIES-PROFESSIONAL-QA.md`. Migrations 0001–0021 e seed sintético em PostgreSQL 16 tmpfs; backend typecheck/build e unitários 17/17; frontend typecheck/build; suíte integrada 71/71 em 22 arquivos e navegador Orca revisado. Reinício do processo API manteve empresa/vínculo legíveis com Postgres ativo; não houve reinício do Postgres nem `persistence.test.mjs`. Compose principal continua no schema conhecido 0003, sem migration 0021. CTT-08/10 e flows/documentos/ações/lotes/exportações de empresa permanecem pendentes; linha do tempo de empresa CTT-23 entregue parcialmente (somente atividades CTT-21).


- Marco 2026-12-07 · CTT-08 parcial (data de nascimento): migration 0022, validação de data ISO real, criação/edição/remoção e exibição no card. QA `docs/qa/CONTACT-BIRTH-DATE-QA.md`; migrations 0001–0022 + seed sintético em PostgreSQL 16 tmpfs; backend typecheck/build, unitários 17/17, frontend build/typecheck, E2E focal 1/1 e suíte daquela rodada 72/72 em 23 arquivos. Revisão gráfica interativa não concluída. Validação complementar posterior no Node 22 está registrada no marco seguinte e atualizou a suíte integrada para 73/73. Idade e demais campos de Saúde pertencem ao CTT-10 pendente; CTT-08 gerente/fila preferencial e outras seções continuam abertos. Compose principal ficou no schema 0003 sem migration 0022.
- Marco 2026-12-07 · atribuição inicial de gerente CTT-06/08/18: migration 0023; somente usuário ativo do tenant, exibição de nome sem e-mail, atribuição exige `contact.write` + `contact.read`; edição bloqueada até aprovação da permissão específica. CONV-09/fila preferencial segue pendente por indefinição de canal/fila. Validação Node 22 + migrations 0001–0023, backend typecheck/build/unitários 17/17, frontend build, E2E integrado 73/73 em 24 arquivos e persistência pós-restart no DB/API descartáveis (inclui o gerente atribuído). Revisão visual headless 1440×900/760×900 alinhou os pares de campos do cartão ao padrão do mockup; sem overflow no documento compacto, capturas em `artifacts/qa/2026-12-07-ctt08-manager-visual-r2/`. Migration 0023 não aplicada ao Compose principal. QA `docs/qa/CONTACT-ACCOUNT-MANAGER-QA.md`.

## Marco local · segurança e robustez de Contatos/Empresas · 2026-12-07
- A migration `0030_least_privilege_users_sessions.sql` revoga leitura direta de hashes e UPDATE direto de sessões pelo papel runtime. QA descartável PostgreSQL 16/tmpfs: db-checks 31/31, controle negativo sem 0030, autenticação/sessões exercitadas; backend build/typecheck e unitários 17/17. Relatório `docs/qa/LEAST-PRIVILEGE-USERS-SESSIONS-QA.md`. Migration não aplicada ao Compose principal, que permanece no schema 0003.
- Busca de empresas corrigida para não transformar texto sem dígitos em `LIKE '%%'` de CNPJ; busca focal 1/1, profissional 1/1, backend unitários 17/17/typecheck. QA `docs/qa/CONTACT-COMPANY-SEARCH-QA.md`.
- Resiliência de Contatos/Empresas: frontend build/typecheck e Chrome headless focal 10/10 com fixtures sintéticas. Revisão visual read-only 22 capturas em 1440×900 e 390×844, sem overflow; nove capturas inspecionadas, com limites descritos em `artifacts/qa/2026-12-07-contact-ui-visual/RELATORIO.md`. HTML de referência segue com o hash do manifesto.
- Correção pontual da concatenação de mensagem no banner concluída e revisada: parágrafos separados; erro permanece até sucesso do retry, mantendo claro por que cadastro está indisponível. Frontend build/typecheck e 10 testes focais passaram em três execuções; Task `task_4e1b031d4b7b` / Dispatch `ctx_dd3122e49b25`. A disposição do cartão no mobile, alinhamento de botões e divergências estruturais D1–D3 não foram convertidas em requisitos.
- `scripts/verify-local.sh` agora isola projeto, volume, porta e imagens QA; execução em espelho temporário passou, mas dois testes específicos foram pulados por falta de DB descartável com label/tmpfs. Compose principal não foi tocado; `docs/qa/VERIFY-LOCAL-QA.md` e follow-up ativo registram a lacuna.
- Objetivo geral continua parcial. Módulos ausentes, gates de produção, decisão R6 pendente, integrações reais, dados reais e deploy continuam fora do que foi validado/autorizado nesta rodada.

## Riscos e bloqueios
- risco: mockup cobre muitos módulos que ainda não foram implementados; o shell atual é apenas a primeira fatia de alinhamento visual
- impacto: alto
- probabilidade: média
- mitigação: implementar em fatias; preservar divergências e pendências; usar somente dados sintéticos; revisar ameaças de dados de saúde antes de codificar fluxos sensíveis
- dono: direção e futuro responsável técnico

## Execução Orca
- runs: `run_cd36afb96117` (MVP local); `run_89dd53ac693b` (revisão visual do shell/telas; aceite de produto do usuário permanece pendente); `run_1fa2ae025cd8` (QA das funções implementadas; Tasks concluídas); `run_8c06d8510992` (objetivo de nível de produção; P1 revisado, distribuição básica CONV-08 validada, fatia P2 permanece incompleta; objetivo completo permanece aberto)
- tasks: `task_e494b9349029` (plano entregue); `task_9d81dc231bd6` (implementação); `task_4d8a31ea2d16` (roteiro de QA entregue)
- dispatches: `ctx_6526a5e0e97a` (concluído); `ctx_a2da55e453e6` (implementação); `ctx_f15ff372d27e` (concluído); `ctx_1a71a132c443` (verificador de QA entregue, Task `task_79bbb55fc79d`); `ctx_2f6565b79062`, `ctx_0f1e68b86064`, `ctx_249135afdc45` e `ctx_5807d578cef9` (QA e follow-ups concluídos); `ctx_cf3e7ad3482e` (revisão do roteiro concluída); `ctx_59cadfbd930a` (P1 Usuários e Acesso, concluído e validado); `ctx_2b0af0f4d0cd` (Sobre a Empresa, entregue pelo worker e revisada pelo coordenador); `ctx_ab5133aaa69f` (Canais e Filas, concluído pelo worker e validado pelo coordenador).
- dispatches adicionais desta retomada: `ctx_a41ac65f86de` (revisão visual Contatos/Empresas, concluída) e `ctx_dd3122e49b25` (correção de texto do banner, concluída e revisada).
- dispatches adicionais: `ctx_a41ac65f86de` revisão visual, `ctx_dd3122e49b25` correção banner, `ctx_9a59b70b42c2` verify-local, `ctx_f7966cc10958` auditoria de fatias.
- dispatches adicionais mais recentes: CONV-11 implementação `ctx_e1ddc061533b`, fixture `ctx_e12ea11a06a6` e execução `ctx_ca1fbfe4b6b2` (12/12); CTT-01 auditoria `ctx_0c5ea0567d3e`, auditoria de escopo `ctx_f373f55ab09f`, QA CTT-02 API `ctx_15e4afcd6eb7` (2/2).
- Execuções e auditorias acima são registros históricos. A auditoria PRD-01–12 (`task_ead0071d8ec5` / `ctx_2395aa1a7a40`) e a auditoria LST/DSP (`task_7e3eb45cf322` / `ctx_d8c9f7abed92`) foram supersedidas parcialmente: Produtos foi implementado e validado na fatia local conforme seção QA de 2026-12-09 abaixo; o backend do ciclo LST/DSP tem evidências locais 57/57 e 220/220 em `artifacts/qa/dsp-lst-local-20261209/`, mas revisão independente `task_2b43f3a4b9e1` / `ctx_227318e86314` encontrou defeitos/lacunas antes do aceite (relatório `artifacts/coordination/production-loop-20261209/dsp-lst-review.md`). Correções estão na task `task_81110744c104` / `ctx_dbf876ab3b5d`; interface e backend do Chat Interno seguem em desenvolvimento. QA-15 continua proposta, não requisito aprovado, e sem aceite; cobertura de erro 500/traces, roteiro QA-01..12, QA-16 e QA-21 permanece ausente. Nenhuma destas evidências altera os gates de produção real ou outros módulos.

## Decisões
- data: 2026-12-04
  decisão: GitHub privado em adriano2bx; Jira N/A por decisão da direção; usar padrão de diretório do portfólio, pois não há repositório-template no GitHub dessa conta
  motivo: identidade de conta foi confirmada pelo usuário; a conta não lista templates; existe documentação funcional específica fornecida para DoctorSale
  responsável: direção / Codex
- data: 2026-12-04
  decisão: manter o diretório anterior Doctorbot Omnichannel intacto como predecessor até reconciliar/migrar sua documentação e seu estado
  motivo: o inventário identifica DoctorSale como nome atual e Doctorbot Omnichannel como nome anterior do mockup; não alterar a pasta anterior com arquivos locais não versionados
  responsável: Codex

## Melhorias propostas
- prioridade: alta
- melhoria: definir arquitetura e limites de dados/tenancy, segurança e privacidade para Saúde e Negócios
- motivo: os documentos funcionais incluem dados pessoais e de saúde, múltiplos canais, integrações e permissões contextuais
- critério_de_aceite: decisões revisadas pelo responsável técnico e negócio antes de desenvolvimento

## Handoff
- como_retomar: ler AGENTS.md, TRACKING.md e a documentação indicada no README; reconciliar GitHub/Orca e predecessores antes de delegar
- arquivos_importantes: docs/product/recursos-e-configuracoes.md; docs/product/proposta-configuracoes-e-permissoes.md; docs/references/DoctorSale_v2.6.1.html; docs/references/manifest.json
- comandos_de_validação: git status --short --branch; git remote -v; sha256sum -c docs/references/SHA256SUMS
- pendências: empresa e owner técnico; implementar os demais módulos em fatias e fechar decisões de produção; responder à pergunta sobre integrações/publicação; reconciliar o protótipo predecessor
- divergências_entre_fontes: propostas e dúvidas permanecem identificadas nos documentos originais; nenhum conteúdo foi reescrito como decisão

## Marco local · CTT-16
- Migration `0015_contact_status_automation.sql`, configuração tenant-scoped de prazo positivo ou desativado, sweep local periódico com lock por organização e processamento em lotes, auditoria/histórico com ator Sistema. Contato Inativo volta a Ativo quando inicia conversa; Perdido e Cancelado não são alterados. Não há prazo padrão: a automação inicia desativada por organização.
- Validação em ambiente descartável: migrations 0001–0015, seed, 21 E2Es focais; concorrência/idempotência, catch-up no primeiro acesso após restart, atividade recente e status terminais confirmados; builds backend/frontend e UI revisada em desktop/compacto. Evidências em `docs/qa/CONTACT-STATUS-AUTOMATION-QA.md` e `artifacts/qa/2026-12-07-ctt16-visual/`. Atividades agendadas não são consideradas ainda.

## Complemento QA visual · EML-14 inbound
- Alerta da entrada simulada revisado após submissão de mensagem sintética que gerou candidatos por nome e celular. Em 1600×1000 e 760×900, lista, motivos, telefones mascarados e ações de vínculo/criação ficaram legíveis. Capturas e hashes em `artifacts/qa/2026-12-07-eml14-visual/manifest.md`; sem dados reais. EML-14 segue parcial porque Meus E-mails real não existe e `pg_trgm` do banco-alvo depende do gate arquitetural.

## Marco local · CONV-25 respostas pessoais
- Migration `0016_personal_quick_replies.sql` adiciona biblioteca privada por usuário: criar, listar, editar e excluir. Rotas exigem `conv.message`; cada query restringe organização e dono; RLS e FK composta preservam tenant; nomes duplicados por dono têm conflito claro. Ações são auditadas sem registrar nome ou texto da resposta.
- O marcador 🔖 abre lista e editor; inserir coloca texto no rascunho para revisão e nunca envia automaticamente. Build backend/frontend, unitários 17/17 e suíte focal limpa 22/22 passaram; visual Chrome headless em 1600×1000/760×900. Evidências em `docs/qa/PERSONAL-QUICK-REPLIES-QA.md` e `artifacts/qa/2026-12-07-conv25-visual/`. Tokens pessoais permanecem literais; respostas compartilhadas CONV-24 estão no marco migration 0017 descrito acima.

## Marco local · CONV-26 respostas citadas
- Migration `0018_conversation_message_replies.sql` persiste a mensagem citada com FK composta que limita a referência à mesma conversa. Detalhe/API e UI suportam citação do agente e do contato no canal simulado; suporte real depende do adaptador do provedor.
- E2E focal 1/1 cobriu ambos os sentidos, persistência, referência ausente/malformada e bloqueio entre conversas. Backend unitários 17/17; builds backend/frontend aprovados. Revisão visual 1600×1000/760×900 encontrou e corrigiu painel stale depois do aceite. Relatório `docs/qa/CONVERSATION-MESSAGE-REPLIES-QA.md`; capturas e hashes em `artifacts/qa/2026-12-07-conv26-visual/`. PostgreSQL foi descartável em tmpfs; Compose principal permaneceu no schema conhecido 0003.

## Marco local · CONV-27 status de entrega
- Migration `0019_simulated_message_delivery_status.sql` persiste estado e horários para mensagens de saída. Transições permitidas são sent→delivered→read ou sent→failed; o retry só parte de failed. Repetição do mesmo status é idempotente. Mensagens inbound não recebem estado de entrega.
- API exige conversa visível, atribuída ao usuário em atendimento e `conv.simulate`; duas rotas funcionam só com o simulador habilitado. O runtime não tem UPDATE geral em `messages`, apenas UPDATE das cinco colunas de metadados de entrega. Isso preserva o corpo e os vínculos append-only.
- E2E CONV-27/26 2/2, db-checks 16/16, unitários backend 17/17 e builds passaram; Chrome revisou falha/retry, leitura com horários e layout desktop/compacto. Relatório `docs/qa/CONVERSATION-DELIVERY-STATUS-QA.md`; capturas e hashes em `artifacts/qa/2026-12-07-conv27-visual/`. Provedores reais não foram testados; Compose principal segue em 0003.

## Marco local · CTT-14 consentimento promocional
- Migration `0020_contact_marketing_consent.sql` grava eventos append-only por tenant/contato, com revisão crescente protegida por lock do contato; ausência de evento é ausência de consentimento. A UI/API registram concessão manual com canal declarado ou revogação manual; leitura exige `contact.read`, escrita `contact.write`. Não há texto de prova/documento, e a auditoria registra apenas estado/canal sem conteúdo livre.
- Migrations `0001`–`0020` + seed e PostgreSQL 16 descartável; E2E 1/1 inclui idempotência, revogação, concorrência, permissões e cross-tenant; db-checks 19/19 confirma RLS e runtime sem UPDATE/DELETE na tabela; backend unitários 17/17 e builds aprovados. Chrome 1440×900 conferiu o estado inicial e concessão pela UI. Evidências em `docs/qa/CONTACT-MARKETING-CONSENT-QA.md` e `artifacts/qa/2026-12-07-ctt14-visual/`. Captura automática de aceite e campanhas permanecem pendentes; Compose principal segue no schema 0003.

## Reconciliação documental · CTT-03/06
- Contrato HTTP atual e testes E2E incluem busca de contatos por nome/e-mail/telefone e CPF com permissão sensível, além de duplicidade exata de e-mail Individual; CNPJ de contato não faz parte do contrato. Busca de empresas por nome/CNPJ está implementada (`backend/src/contact-companies.ts`) e coberta por `tests/e2e/company-search.test.mjs` e `docs/qa/CONTACT-COMPANY-SEARCH-QA.md`. O roteiro de aceite mantém resultados históricos com adendo datado; roadmap e tracking distinguem os escopos. CTT-10 segue parcial em Health (sexo/idade calculada); variações restantes e peso/altura pendentes por P-12.
- Registro histórico supersedido para Produtos: a decisão de permissões foi adotada em `DECISIONS-DELEGATED-2026-12-08.md` e a fatia de Produtos foi implementada/validada em 2026-12-09. CONV-09 ainda depende de compatibilizar fila preferencial de contato com o vínculo atual fila→canal, conforme `TRACKING.md`; nenhuma semântica foi inferida.

## C-08 · revisão catálogo de atividades · 2026-12-08
- Corrigida a allowlist da auditoria para preservar `behavior` (enumeração curta do catálogo) e ampliado o teste de sanitização; suíte backend 38/38 e `typecheck` aprovados.
- Corrigida a evidência em `docs/qa/CONTACT-ACTIVITIES-QA.md`: os testes E2E do catálogo e do registro são separados e não cobrem integração entre eles.
- Revisão independente read-only `task_ab5bbfcb1860` / `ctx_fecea483005e` concluiu: catálogo C-08 e CTT-21 permanecem separados; identificou que `contact_activities.activity_type` tem CHECK fixo de 10 valores e não existe vínculo com `activity_types`, então `ever_used` não é atualizado pelo fluxo. A Task `task_228389e4a6af` está aguardando autorização específica para migration 0031 e rota local sob `contact.read`; nenhuma migration foi mantida ou executada, e nenhum código da integração foi alterado. Permissão própria do catálogo e taxonomia dos comportamentos seguem sem decisão, preservando os rótulos existentes.
- Run Orca `run_8c06d8510992` continua aberto; uma Task de implementação aguarda decisão. Compose principal não foi consultado ou alterado nesta fatia.

## C-08 × CTT-21 · integração local aceita · 2026-12-08
- O usuário autorizou a migration 0031 e a rota local. `activity_type_id` tem FK composta por tenant, a migration faz backfill por correspondência de nome e `ever_used`, e aliases legados persistentes mantêm identidade após renomeação/inativação. Só quatro aliases com grafia igual sem distinguir caixa são semeados; não há equivalência semântica entre listas. Os dez valores CTT-21 continuam aceitos; valores sem tipo C-08 correspondente permanecem com snapshot e vínculo `NULL`. Behavior segue metadado, sem ação de canal.
- Aceite técnico após revisão independente `task_95a331e7614a` / `ctx_3f65ae16e9bb` e QA novo: projeto `doctorsale-c08-final`, porta 18282, volume `doctorsale-c08-final-pgdata`, migration chain 0001–0031 (31 versões, máximo 0031), `db-checks` 31/31, E2E integrado 80 aprovados/0 falhas/2 skips, persistence 1/1, readiness 503→200 e scan de logs sem segredo/dado sensível. Focal catálogo/atividades/timeline/empresas 21/21 na mesma base. Backend 38/38, `typecheck`, build frontend e `git diff --check` aprovados; lock de concorrência explicitamente testado nas quatro ordens. Evidência de QA geral em `artifacts/qa/20261208T155113Z/`; artefatos E2E focal registrados no turno e nos scratchpads Orca `/tmp/claude-1000/s/969996350624/scratchpad`.
- Corrigida asserção de convênio do teste `contact-filters`: perfil autorizado Saúde recebe o convênio; perfil Consulta não. QA focal 1/1.
- Correções finais de escopo: PUT/DELETE do catálogo filtram `organization_id` além do RLS. Contrato documenta snapshots de aliases legados e reserva de alias até exclusão permitida do tipo.
- Run Orca `run_8c06d8510992` segue aberto. A revisão `task_060740c9fc49` / `ctx_800502c7fedb` identificou diferenças de layout. Follow-up `task_f0ff4e91caa6` / `ctx_09c9390ef097` alinhou a estrutura do formulário ao modal do HTML; follow-up `task_c66290eef5e0` / `ctx_6f89e42e571f` passou `card.fullName` ao subtítulo, com `aria-describedby`. Coordenador conferiu os fontes, relatório e captura; roteiro visual 68/68 em 1440×900, 760×900 e 390×844; focais 22/22; build frontend passou. Relatório e capturas em `docs/qa/CONTACT-ACTIVITIES-QA.md` e `artifacts/qa/2026-12-08-contact-activity-modal/`. Mockup intacto.
- Reconciliação GitHub nesta transição: `origin/main` e `HEAD` apontam para `df75e95962545d382905c2c448c2264950f9cf36`; `git ls-remote` confirmou a mesma revisão no remoto. As alterações e arquivos untracked deste workspace não foram commitados nem enviados; não há PR. Jira continua N/A por decisão da direção.
- A migration 0031 está somente em QA. Compose principal não foi migrado/reiniciado. Permissão própria do catálogo continua sem decisão, e BL-08/BL-10 impedem provedores reais/execução externa. A fatia local API/modelo/UI do modal foi aceita tecnicamente; CTT-21/C-08 como módulos continuam parciais por escopo e gates. Isso não declara prontidão global.

## Prontidão de produção · auditorias e correções locais · 2026-12-08
- Auditoria técnica read-only `task_ed6c76f9701e` / `ctx_9b54378cedf2`; relatório `/tmp/claude-1000/s/969996350624/scratchpad/prontidao-producao-2026-12-08.md`. Identificou P1-01 (cookie inválido), P1-03 (no-store), P1-09 (logs não ignorados), além de gates de arquitetura e operação. DEF-01/02/03 já corrigidos no código, contrário a partes das fontes antigas.
- Matriz funcional read-only `task_fb356a532615` / `ctx_74f04544aef1`; relatório `/tmp/claude-1000/s/969996350624/scratchpad/matriz-requisitos-2026-12-08.md`. Registrou requisitos ausentes/aprovados, itens NÃO VERIFICADO e refs de linha stale. O coordenador corrigiu o mapa onde a evidência já era conclusiva; CTT-20 continua PARCIAL, mas sua API E2E final passou 10/10, 0 skips, conforme `docs/qa/CONTACT-TIMELINE-QA.md` e `artifacts/qa/2026-12-08-ctt20-isolated/`.
- `.gitignore` agora ignora somente os logs conhecidos `backend/server.js.log` e `frontend/vite.uiqa.log`; conteúdo dos logs não foi lido; `git check-ignore -v` confirmou as duas regras.
- Aceite técnico local em 2026-12-08: P1-01 cookie apresentado mas inválido/expirado/revogado é removido no 401 (`task_35d90666d78c` / `ctx_14b28897be13`; backend 41/41, typecheck, E2E isolado 13/13 reportados; coordenador revisou fonte, testes e adendo). P1-03 `Cache-Control: no-store` em `/api/` e cabeçalhos mantidos (`task_36063ed61474` / `ctx_0d0a12fd31f6`; E2E proxy 5/5, security 8/8 e frontend build reportados; coordenador revisou fonte, testes e adendo). P1-03 continua parcial para limite de taxa/hosting. Sem aceite global de produção; sem mudanças no Compose principal, deploy, commit ou push.


## Marco local · CTT-10 Saúde · 2026-12-07
- Migration `0028_contact_health_sex.sql`: sexo textual opcional (máx. 80) na tabela sensível; idade calculada no servidor a partir do nascimento, sem persistência; `contact.sensitive.read` existente. Convênio/plano/sexo/idade são Health-only; Business omite dados e rejeita escrita Health. Peso e altura permanecem pendentes (P-12), sem inferir unidade ou modelo.
- Backend/frontend builds, backend unitários 17/17, E2E focal 2/2, E2E integrado 79/79 (persistence.test.mjs fora da rodada por depender de cenário dedicado de restart), db-checks 23/23. Visual Orca em desktop 1603×884 e iPhone 12 390×844 sem overflow. QA `docs/qa/CONTACT-HEALTH-QA.md`; capturas `artifacts/qa/2026-12-07-ctt10-health/`.
- PostgreSQL QA isolado/tmpfs e dados sintéticos; Compose principal ficou no schema 0003, sem migration/restart. Meta global continua parcial.


## Marco local · CTT-26 histórico de alterações · 2026-12-07
- Migration `0029_contact_change_history.sql`: eventos append-only tenant-scoped/RLS, contendo apenas chaves de campos alterados, ator e horário. API exige `contact.read`; `contact.sensitive.read` filtra nomes sensíveis antes da seleção de 100 eventos; eventos sem campo visível são omitidos. PATCH só insere evento quando o valor persistido realmente muda; status/consentimento/primeiro contato mantêm seus históricos especializados.
- Entrega coordenada em Orca Run `run_8c06d8510992`: workers Claude Haiku 5.5 `ctx_35929962e785` (UI), `ctx_93ef892381ef` (E2E) e `ctx_e8ef12215c23` (revisão de segurança), todos encerrados/succeeded; Tasks `task_c06a31217cb0`, `task_3345e9ee552f`, `task_d05430af2c8b`. Coordenador removeu grant de sequence inexistente, tornou comparação de nascimento independente do fuso e aplicou o limite depois do filtro de privacidade.
- Validação: backend/frontend builds; unitários 17/17; E2E focal 11/11; suíte integrada 90/90 sem persistence.test.mjs; db-checks 25/25; Orca visual desktop 1603×884/mobile 390×844 sem overflow. QA `docs/qa/CONTACT-CHANGE-HISTORY-QA.md`, artefatos `artifacts/qa/2026-12-07-ctt26-change-history/`.
- QA executado em Compose isolado/tmpfs; principal ficou saudável em schema 0003. Objetivo global continua ativo e parcial.


## QA Produtos e Serviços · 2026-12-09

- Resultado local aprovado para Produtos/Serviços/Pagamentos/Descontos: backend typecheck/build, suíte completa 125/125, integração de produtos 20/20, integração de regras/preços 24/24 e E2E 1/1. Evidências em `docs/qa/PRODUCTS-SERVICES-QA.md` e `artifacts/qa/prd-products-20261209T130341Z-master/`.
- Correções no escopo: migration 0035 concede `products.*` ao Master, busca SQL com parâmetros corretos, defaults opcionais de pagamento, JSON numérico, DELETE sem corpo, fixtures e isolamento de IDs nos testes.
- QA rodou isolado em `doctorsale-prd-qa-20261209-pgdata`; containers e redes QA foram encerrados sem remover o volume. Compose/serviços principais não foram deliberadamente iniciados ou reiniciados nesta validação. Incidente desta rodada: uma chamada Compose sem `qa.env` montou por engano `doctorsale-mvp-pgdata`; o serviço `migrate` iniciou e falhou antes da API, e o banco foi parado. Não foi verificado se migrations chegaram a aplicar. Schema/dados do volume principal estão incertos; não consultar nem alterar sem reconciliação controlada.
- Isso não declara produção pronta: módulos Em construção, integrações reais, hosting, backup/RPO/RTO, escala e gates de arquitetura/produto continuam pendentes conforme os rótulos normativos. Sem deploy, commit, push ou PR. Jira N/A por decisão da direção.


## Coordenação paralela de prontidão · 2026-12-09

- [x] Quatro auditorias paralelas Claude Haiku concluídas no Run `run_8c06d8510992`: cobertura `task_a2cb5af7c5ad` / `ctx_916667e28871`; segurança/backend `task_284cd1c1214c` / `ctx_8791cfec2759`; interface/referência `task_d6562172ca7e` / `ctx_64b43d7ed1d8`; operação/recuperação `task_84a3edb37deb` / `ctx_483b884a1243`. Specs/receipts em `artifacts/coordination/production-loop-20261209/`; resultados read-only, sem aceite automático.
- [x] Revisão do coordenador confirmou placeholders em módulos, CTAs “Ligar”/“Criar flow” desabilitados e escalada de privilégios em perfis. Auditoria independente `task_883c0607fe88` / `ctx_864836bd1fc6` confirmou bypasses adicionais de escopo em gestão de usuários e grupos. A decisão delegada e seu aditivo em `DECISIONS-DELEGATED-2026-12-08.md` autorizam mitigação local de menor privilégio sem reclassificar rótulos normativos.
- [x] Reconciliação Docker read-only: a captura de 2026-12-09 viu zero containers/redes do Compose principal; o volume `doctorsale-mvp-pgdata` existia e havia nove volumes DoctorSale. Isso diverge do snapshot histórico de serviços `Up`; schema/dados do volume principal continuam desconhecidos. Não montar, iniciar, migrar, parar ou alterar o volume.
- [x] Revisão independente concluída (`task_883c0607fe88` / `ctx_864836bd1fc6`): 3 caminhos confirmados de escalada em `/api/access/users` e `/api/access/groups`; 34/40 endpoints mutáveis passaram no recorte revisado. Hipóteses restantes incluem concorrência/sessão stale. Relatório lido pelo coordenador; não foi tratado como aceite de implementação.
- [x] PRM-R6/escopo aceito tecnicamente no ambiente local: implementação `task_e0ce657068ce` / `ctx_4ff5ac6023b9` em `access-policy.ts` compartilhado com `app.ts`; typecheck aprovado. Follow-up `task_bd21edd23538` / `ctx_1b797b9415f8` adicionou 23 testes sobre `buildApp`/rotas reais, cobrindo permissões, escopo, retenção/remoção e ausência de INSERT/UPDATE/DELETE antes de 403. Revisão local e execução independente: 38/38 focais e typecheck aprovado. Limite: pool falso não valida RLS, rollback, advisory lock ou comportamento PostgreSQL; suíte total anterior teve 44 cancelamentos por `DATABASE_URL` ausente. Sem afirmar aceite global ou de produção.
- [x] Preparação LST read-only concluída: plano `task_d21b6ae6bfdd` / `ctx_f1c81b437532`; mapa do HTML preservado `task_a5e0fc33f447` / `ctx_194ac3ff1ba1`. Cópias e errata do coordenador em `docs/readiness/2026-12-09-lists-intelligent/`; plano não aceito como contrato pois contradiz gates de pedido/PDF e assume tabela DSP inexistente. Hash do mockup preservado.
- [x] Preparação DSP read-only concluída: decomposição `task_0fc5c048229e` / `ctx_4a0dcf577335` e mapa visual `task_3979015b23a1` / `ctx_644345d06fa7`. O worker publicou inadvertidamente seu plano em um artifact Claude (`https://claude.ai/artifact/CNxkWhnYRContWi9mEoViF`), apesar da proibição; artefato não aceito como contrato. O incidente segue registrado para reconciliação externa, sem ação de exclusão não autorizada.
- [ ] LST/DSP backend local follow-up `task_c990f0e8eb3d` / `ctx_4f9fe86a3f93`: ciclo de campanhas e candidatos `simulated_not_sent` entregue; logs e hashes 57/57 focal e 220/220 conferidos em `artifacts/qa/dsp-lst-local-20261209/`. A revisão `task_2b43f3a4b9e1` / `ctx_227318e86314` achou pendências que bloqueiam aceite: trigger publicado contornável pelo papel de runtime, idempotência do atalho, autorização de leitura da lista, estados e coberturas de concorrência/documentação. Correções delegadas `task_81110744c104` / `ctx_dbf876ab3b5d`, incluindo migration 0039 posterior à 0038 do Chat. UI DSP/LST em `task_504cbde0a543` / `ctx_1957d368f508`. Landpage, pedido/PDF/exportação e autorização de envio externo continuam ausentes/gated; rótulos normativos não foram alterados.
- [ ] Volume `doctorsale-mvp-pgdata` permanece com schema/dados incertos após incidente Compose; as tasks não devem tocá-lo. Operação real, credenciais externas, deploy e dados reais permanecem sujeitos às restrições de AGENTS.md.

## Estado de operação verificado · 2026-12-09

- Orca Run `run_8c06d8510992` segue ativo; follow-up da correção de acesso está em andamento. Sem commit/push, PR ou deploy. GitHub permanece na revisão `df75e95962545d382905c2c448c2264950f9cf36`; Jira N/A por decisão da direção.
- A captura Docker read-only encontrou zero containers/redes do Compose principal e nove volumes DoctorSale. `doctorsale-mvp-pgdata` existe, mas integridade/schema/dados não foram lidos; o snapshot histórico de serviços `Up` está obsoleto para a captura atual.
- O aceite do produto permanece parcial: módulos de configuração incluem placeholders; Contatos expõe ações desabilitadas. Nenhuma implantação externa foi feita; o volume principal não será usado como ambiente de QA.
- Os relatórios LST foram copiados e revisados em `docs/readiness/2026-12-09-lists-intelligent/`. Pedido/Flow, PDF e disparo externo seguem indisponíveis; o mapa visual é referência e o hash do HTML permaneceu estável.

## Continuação local · Flows · 2026-12-09

- QA PostgreSQL descartável em tmpfs executou migrations `0001`–`0041`, seed sintética e `backend/test/flows.test.ts`: 14/14 passaram. Incluiu filtro de associação por `contactId`, permissão `contact.read`, tenant e escopo C-14; manifesto `artifacts/qa/contact-flow-association-local-20261209-r5/MANIFEST.sha256` verificado, hash do mockup igual antes/depois e container/segredos removidos.
- Ajustados fixtures de integração com chave de throttle sintética e uma expectativa de filtro `group` para incluir ambos os flows cujo responsável pertence ao mesmo grupo Equipe. A proteção de login em produção permanece fail-closed.
- A tela Flows foi entregue como parcial pela Task `task_424327bbcad5` / Dispatch `ctx_9ee573c7ff8a`; relatório `artifacts/qa/flows-ui-local-20261209/REPORT.md`. Pendências do próprio relatório: jornada de clique-a-clique, paginação `hasMore`, atribuições por etapa/grupo C-14 e visualização móvel.
- Follow-up 1 da UI terminou parcialmente: Task `task_301a9dadb169` / Dispatch `ctx_08ec68a401c8`, relatório `artifacts/qa/flows-ui-local-20261209/REPORT-followup.md`. Foi demonstrada paginação e jornada principal, mas ficaram sem cobertura tarefas, conflito `expectedVersion`, contas com permissões limitadas, falha de API, filtros/quadro completos e teclado/foco.
- Follow-up 2 ativo: Task `task_fa6d6b07b2f4` / Dispatch `ctx_3ec6fac2ebe4` no Run `run_8c06d8510992`, terminal `term_830692b2-fe67-4919-a0fe-5a1073442b40`. Especificação `artifacts/coordination/production-loop-20261209/specs/flows-ui-followup-round2.md`; aditivo entregue por `msg_ab07ad7775d9` exige cobrir/implementar FLW-21 Aplicado (Cards/Lista/Calendário) conforme mockup. Frontend/QA Flows apenas, sem mudanças de API, permissões, contrato ou decisões. Revisar evidência antes de aceite.
- Git/GitHub: HEAD local, `origin/main` e `adriano2bx/doctorsale` remoto `refs/heads/main` conferidos em `df75e95962545d382905c2c448c2264950f9cf36`; repository permanece privado e a busca não encontrou PR aberto. Alterações locais permanecem sem commit; nenhuma escrita externa. Jira N/A por decisão da direção. Nenhum deploy ou integração real.
- Produto e produção continuam parciais; Flows não está aceito e Dashboards permanece dependente do aceite de Flows. Volume principal `doctorsale-mvp-pgdata` permanece com schema/dados incertos e fora do QA.

## Limite distribuído de login · aceite local · 2026-12-09

- [x] Implementação aceita tecnicamente no ambiente local. Revisão do coordenador em `artifacts/coordination/production-loop-20261209/reviews/login-throttle-coordinator-acceptance.md` reconcilia a expectativa antiga de cinco verificações numa rajada: AC-03/AC-05 originais foram substituídos por A11/A12; o contrato atual exige até cinco falhas confirmadas por janela e uma verificação ativa por chave, com `429 busy` sem contar falha.
- [x] Pacote `artifacts/qa/login-throttle-distributed-local-20261209/`: manifesto integral validado; PostgreSQL focal 8/8; backend final 313/313 sem falhas, cancelamentos ou skips; fresh/upgrade até migration 0041; db-checks 64/64; typecheck/build; duas APIs/processos e Compose renderizado. Relatório registra limpeza dos recursos temporários e nenhum volume criado/removido.
- [ ] Este aceite não fecha produção: hosting, limite por IP/origem confiável, gestão/rotação de segredo em hosting, backup/retention, GATE-02/04, P-05, owner técnico e decisões de identidade/política de senha continuam pendentes. Sem deploy, integração real, commit, push ou PR.

## Hardening local de inicialização Compose · 2026-12-09

- [x] Removidos defaults implícitos de projeto, porta, volume e imagens de API/web em `compose.yaml`. Agora a configuração exige cinco valores explícitos e não cai silenciosamente no volume conhecido `doctorsale-mvp-pgdata`. `scripts/verify-local.sh` fornece os valores de QA isolado.
- [x] README revisado: removeu a afirmação não verificada de que o volume principal contém apenas dados sintéticos e proíbe iniciar/parar/migrar o stack principal até reconciliação controlada. O Compose segue descrito como MVP local, sem alegação de produção.
- [x] Validação sem iniciar runtime: `docker compose --env-file /dev/null config --quiet` rejeitou valores ausentes e aceitou projeto/porta/volume/imagens de QA explícitos; `sh -n scripts/verify-local.sh scripts/local-secrets.sh`, `git diff --check` passaram; mockup manteve SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
- [x] Auditoria independente read-only de empacotamento concluída pela Task `task_28de6cfdab57` / Dispatch `ctx_3698df1f5360` (Claude Haiku 4.5). Relatório `artifacts/coordination/production-loop-20261209/reviews/production-packaging-readiness-current.md`: sem achados críticos locais; configuração adequada a desenvolvimento/QA isolado; identifica 18 gates externos/de produção e limitações sem runtime ou inspeção do volume principal. Não é aceite de produção; arquitetura/hosting, TLS, backup/restore, identidade, secrets, compliance, provedores e observabilidade permanecem abertos.

## Reconciliação atual de gates de produção · 2026-12-09

- Relatório atualizado em `docs/readiness/2026-12-09-production-gates-reconciliation/`. GATE-03 e a validação de formato de origem têm aceite técnico apenas local; isso não fecha produção. Owner técnico, arquitetura/hosting, hash de senha, identidade, retenção, TLS/proxy, backups/restore e vários módulos permanecem sem prova/decisão.
- Inventário Docker read-only às 16:52 UTC: nenhum container nem projeto Compose `doctorsale-mvp` listado; volume `doctorsale-mvp-pgdata` existe, criado em 2026-12-08, com labels Compose esperadas. Conteúdo/schema/migrations/backup não foram consultados. O Compose exige valores de recursos explícitos.
- Git HEAD e `origin/main` estão no SHA `df75e95962545d382905c2c448c2264950f9cf36`; busca GitHub atual não encontrou PR aberto. Alterações locais seguem sem commit/push.
- Orca Run `run_8c06d8510992`: auditoria de empacotamento resolvida. O contrato local DSB foi entregue em `docs/contracts/LOCAL-DASHBOARDS.md` pela Task `task_0dd7416bf738` / `ctx_8b2aa9ee514b`, mas não foi aceito; o coordenador registrou correções necessárias no follow-up `task_83fb526b3a12` / `ctx_c95173cb2d41`. UI Flows (`task_fa6d6b07b2f4` / `ctx_3ec6fac2ebe4`) segue em andamento. Implementação de dashboards aguarda contrato revisado e aceite de Flows para Vendas.

## Coordenação Orca atual · 2026-12-09 14:32-03

- Checagem do terminal coordenador recebeu `worker_done` do DSB backend (`task_bddc3f6ce645` / `ctx_08b76a65e8a6`) e da auditoria de módulos (`task_379e69e7cbfc` / `ctx_929bc3a9780d`). Auditoria está marcada DRAFT e não foi aceita; revisão encontrou números incompatíveis no sumário, então não usar suas percentagens/lista priorizada como estado confirmado até correção.
- Revisão do DSB encontrou divergências executáveis: migration não atualiza CHECK da permissão; suíte incompatível com runner/dependências existentes e sem prova suficiente; consulta de filtros/séries usa ordenação de binds questionável; falta ranking de agentes; conversão inclui métricas de Vendas como zeros mesmo gated. Build local do backend passou, o que não cobre migration ou SQL em runtime.
- Auditoria de módulos corrigiu apenas as contagens iniciais, mas revisão encontrou afirmações ainda sem suporte; manter DRAFT. Follow-up de veracidade `task_da75e3e78db2` / Dispatch `ctx_3cbde4b5c6d7`, ativo, spec `artifacts/coordination/production-loop-20261209/specs/approved-module-audit-truthfulness-fix.md`.
- Flows entregou menu global em `frontend/src/shell.tsx` e rota `taskOnly` em `frontend/src/App.tsx`; relatório afirma typecheck/build, mas a prova de browser e teste isolado `flow.view` sem `flow.value.view` continuam ausentes. QA follow-up `task_68dcab1d789a` / Dispatch `ctx_0d3b97e036b8`, ativo, spec `artifacts/coordination/production-loop-20261209/specs/flows-global-tasks-and-value-permission-qa.md`.
- DSB corrigiu o código na Task `task_f68c605a2ba3` / Dispatch `ctx_882c095f0464`; build passou mas manifest ainda falha, logs/migration/testes runtime não estão evidenciados. QA runtime follow-up `task_a35eeccb2112` / Dispatch `ctx_d054fe0d3c0c`, ativo; spec `artifacts/coordination/production-loop-20261209/specs/dashboard-backend-runtime-qa-and-fixes.md`.
- A Task DSB duplicada `task_3ac29c97f958` foi cancelada antes do dispatch. A tentativa Flows com Codex foi parada e `task_4ebf41ca72ac` está blocked; nenhuma é execução ativa.
- Produção global parcial; sem commit/push/PR/deploy, e Jira N/A por decisão da direção.
- [x] A Task `task_da75e3e78db2` concluiu correções de contagem e rótulos iniciais, mas a revisão atual ainda encontrou estados de UI desatualizados e percentuais sem fonte. Manifesto válido `approved-module-audit-files.sha256` confere quando executado de `artifacts/coordination/production-loop-20261209/reviews/`.
- [ ] Auditoria factual revisada pelo worker: Task `task_93ee476d9fb2` / Dispatch `ctx_11ae8fb33dd4` consta `completed` no Orca; alterações no relatório/priorização e hashes precisam de revisão coordenada. A correção reduziu contradições de classificação, mas auditoria segue DRAFT até confirmar evidência por requisito.
- [ ] DSB runtime QA `task_a35eeccb2112` / `ctx_d054fe0d3c0c` e Flows browser/permission QA `task_68dcab1d789a` / `ctx_0d3b97e036b8` continuam ativos. Evidências iniciais da continuação4 de Flows estão sendo geradas; ainda não avaliadas.

## Continuação do ciclo de produção · 2026-12-09

- [x] Follow-up Flows `task_dffa5c226c43` / `ctx_a1a2b8fd589e`: `flow.view` agora libera leitura da aba Minhas tarefas; sem `flow.task.manage`, o formulário não aparece e concluir/reabrir ficam desabilitados. Aceite local limitado à fatia: testes focais 11/11, API 10/10, browser Orca 20/20 (desktop 1440×900 e mobile 390×844); manifest `artifacts/qa/flows-task-read-permission-20261209/MANIFEST.sha256` conferido. O relatório não declara o módulo Flows completo. A alteração de `focal-tests.txt` do artefato anterior foi refletida no manifesto daquele diretório, que também confere.
- [ ] Flows segue parcial: outras visões, grupos/global, atribuição, filtros e requisitos FLW restantes não foram cobertos por essa fatia.
- [ ] DSP campanhas: `task_c745badb5e1a` / `ctx_41a46640e527`, busca e buckets Ativas/Encerradas; spec `artifacts/coordination/production-loop-20261209/specs/dsp-campaign-list-search-and-buckets.md`.
- [ ] Indicador visual compacto de permissão do menu segue ativo: `task_741284cc15cd` / `ctx_67ec4fd53b91`. QA atual contabiliza 10/15 PASS; os cinco casos restantes em 760 px capturaram a classe `sb` expandida, contra o estado compacto esperado. Foi pedido novo mount/captura ou correção documentada do estado real antes do relatório/manifesto.
- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` continua ativo e sem aceite. Após o ajuste do `email_type`, o relato mostra 7/32 PASS e 25 FAIL no arquivo isolado; a suíte completa recente registra 327 PASS, 25 FAIL e exige diagnóstico dos subtestes. O coordenador orientou investigar falhas reais e não comparar baseline por alteração transitória do `backend/src/dsp-lst.ts` compartilhado.
- [ ] DSP `task_c745badb5e1a` / `ctx_41a46640e527`: 92/92 testes focais de integração, typecheck e build reportados aprovados; suíte completa teve 359 testes, 320 PASS, 32 cancelados, 7 ignorados e exit 1 antes da extensão de QA. O QA de browser e finalização seguem pendentes. Pedido de acesso para reverter DSP temporariamente foi negado para preservar o worktree partilhado.
- Projeto permanece local e parcial; sem integração real, dados reais, deploy, commit, push ou PR. A falha inicial `agent_unconfigured` foi contornada usando um terminal Claude Haiku conhecido após a Task anterior estar concluída.

## Reconciliação de QA local · 2026-12-09 15:52-03

- [x] Flows FLW-01: Task `task_5a873d2e5fdc` / Dispatch `ctx_1d9305211ef3` corrigiu abas Oportunidades/Processos/Minhas tarefas e navegação a partir de Minhas Tarefas. Evidência `artifacts/qa/flows-ui-flw01-fix-20261209/REPORT.md`: focal 9/9, navegador 35/35, API de isolamento 6/6, typecheck/build exit 0; manifesto 30/30 válido a partir da raiz. Flows permanece parcial; demais requisitos não foram aceitos.
- [x] Chat Interno: Task `task_a66a70a763b8` / Dispatch `ctx_f6deb3eb0d76`, relatório substituto `artifacts/qa/internal-chat-ui-browser-qa-20261209/REPORT-BROWSER-2026-12-09.md`: cenários de navegador executados sem falhas observadas, com B09 limitado por recarga; API 23/23; cinco cenários de UI ficaram NOT RUN. Manifesto 30/30 válido no diretório do pacote. Chat segue parcial.
- [x] Menu LST/DSP: Task `task_741284cc15cd` / Dispatch `ctx_67ec4fd53b91`, `artifacts/qa/dispatches-ui-browser-qa-20261209/compact-indicator/REPORT.md`: 15/15 cenários, API com respostas 403/200 conforme perfis, typecheck/build e 9 testes de UI exit 0; `SHA256SUMS` 38/38. AUTHZ-02 do relatório de DSP/LST antigo não se reproduziu no build atual; itens sem permissão aparecem desabilitados e com indicador. Isso aceita somente a apresentação do bloqueio no menu, não LST/DSP completos. O overflow interno da faixa a 390 px permanece observado.
- [ ] DSP-03: Task `task_c745badb5e1a` / Dispatch `ctx_41a46640e527` concluiu com outcome `failed`: 92/92 focais, 9/9 API, 16/16 navegador e typecheck/build passaram; manifesto 27/27 válido. A suíte backend completa terminou com exit 1 e os registros anteriores apontam falhas DSB em `test/dashboards.test.ts`. DSP-03 fica sem aceite até a suíte compartilhada passar. O worker DSB ativo recebeu instrução para executar `node --import tsx --test test/dashboards.test.ts` isoladamente e registrar os erros reais.
- [ ] DSB: Task `task_a35eeccb2112` / Dispatch `ctx_d054fe0d3c0c` permanece ativa. Focal isolado reporta 17/32 PASS e 15 FAIL; todos os casos de dados em attendance/series retornam 500, enquanto conversão passa 6/6. Suíte completa reporta 337 pass, 15 fail, exit 1. Revisão estática encontrou provável bind offset: `visibility(..., 3)` referencia `$3–$7`, enquanto org está em `$1` e `v.params` ocupam `$2–$6`; coordenador pediu correção nas duas rotas e confirmação por teste, ainda sem aceite.
- [ ] Incidente QA somente sintético: o worker de menu navegou por engano no stack `doctorsale-c08-final` (127.0.0.1:18282), usando logins/logout de contas seed e sem alterações intencionais em containers, volumes ou dados. Uma contagem agregada read-only de 10 minutos encontrou 5 `login_ok`, 4 `logout`, 5 sessões recentes e 1 ainda ativa; não foi possível atribuir os registros a este evento ou a outra atividade, e não houve revogação/limpeza. Aviso enviado ao dispatch proprietário `ctx_6f89e42e571f`; o follow-up `task_bc04dd809b3c` não acessou o banco. Estado de sessão e atribuição seguem não verificados.
- Git/GitHub/Orca nesta reconciliação: `HEAD` e `origin/main` conferidos em `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list --state open` vazio; Run `run_8c06d8510992` mantém apenas o DSB como worker ativo. Jira N/A por decisão da direção. Sem commit, push, PR ou deploy.
- Prontidão global continua parcial: integrações reais, hospedagem, identidade, retenção, TLS/proxy, backup/restore e módulos incompletos permanecem sem prova. O volume principal continua fora da validação.


## Continuação coordenada de módulos · 2026-12-09 16:06-03

- [ ] DSB runtime QA `task_a35eeccb2112` / `ctx_d054fe0d3c0c` permanece ativo; 15 erros 500 de attendance/series ainda aguardam correção comprovada e suíte/migrações verdes.
- [ ] LST paginação `task_7ecd15d60061` / `ctx_6f67e3cef4bb`, Claude Haiku 4.5, ativo. Escopo: `GET /api/lst/lists` retorna `hasMore` via `limit + 1`, UI usa o valor do servidor, testes de 20/21 itens, filtro e isolamento de tenant; sem migração ou envio.
- [ ] Contatos CTT-01/02/08 visual `task_751283b4453d` / `ctx_835c16c1cd48`, Claude Haiku 4.5, ativo. Comparação da lista/cards/drawer com o HTML preservado e edição móvel; alterações limitadas ao frontend e gaps visuais demonstrados. Mockup permanece somente leitura.
- Nenhuma das duas novas tasks foi aceita; resultados exigem revisão de diff e evidências. Projeto permanece local/parcial, sem deploy, publicação, integração real, dados reais, commit, push ou PR. O volume principal permanece fora de QA.

## Reconciliação da continuação · 2026-12-09 16:22-03

- Orca Run `run_8c06d8510992`: worker-list atual mostra ativos DSB runtime (`task_a35eeccb2112` / `ctx_d054fe0d3c0c`) e correção final das capturas CTT (`task_fa5579d0d247` / `ctx_d0b36d915880`).
- LST paginação `task_7ecd15d60061` / `ctx_6f67e3cef4bb` foi concluída e aceita localmente somente nesta fatia: PostgreSQL 16 tmpfs, migrations 0001–0042, testes focais 97/97; Chrome/Node 22 2/2. Evidências em `artifacts/qa/lst-pagination-20261209/`. O módulo LST completo continua parcial.
- CTT follow-up de acessibilidade/evidências `task_a2ac9924d748` / `ctx_68cfe643517d` concluiu. Coordenador confirmou browser 3/3 e `SHA256SUMS` válido; aria-labels estão no código. Porém a inspeção direta de `contatos-lista-1440x900.png` e `contatos-cards-1440x900.png` mostrou o drawer aberto, incompatível com os estados reportados. Não aceitar; nova correção foi despachada para capturar lista/cards desktop sem drawer e renovar TAP/relatório/hashes.
- DSB permanece sem aceite; as falhas attendance/series e suíte completa ainda aguardam correção comprovada. DSP-03 depende da suíte compartilhada.
- Flows, Chat, DSP, LST e demais módulos seguem parciais conforme seus registros. O relatório `docs/readiness/2026-12-09-production-gates-reconciliation/report.md` continua válido: arquitetura/hosting, identidade, TLS/proxy, retenção, backup/restore, volume principal, integrações reais e validação integral permanecem sem prova/decisão.
- Sem commit, push, PR ou deploy nesta continuação; Jira N/A por decisão da direção. HTML de referência preservado. Próxima ação: revisar novas capturas CTT e entrega DSB quando chegarem.

## Próxima cobertura CTT · 2026-12-09 16:27-03

- [ ] Capturas CTT de lista/cards corrigidas e aceitas somente quanto a esses estados: coordenador verificou os quatro PNGs desktop/mobile sem drawer, rerodou Chrome/Node 22 (3/3) e conferiu `SHA256SUMS`; o hash do mockup permanece `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
- [ ] A cobertura original ainda precisa demonstrar drawer aberto/fechado, edição móvel, teclado/foco e estado vazio. Follow-up `task_7e6fe9268ead` / `ctx_f26e3a981cae` ativo; mudanças restritas a Contatos, testes E2E e novo pacote QA.
- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` permanece ativo sem aceite. Produção global e módulos permanecem parciais.

## Revisão da suíte CTT estendida · 2026-12-09

- A checagem independente da Task `task_7e6fe9268ead` confirmou 6/6 no Chrome/Node22 e manifesto íntegro, mas a auditoria do teste encontrou falso positivo: CTT-08 só verifica callback, e os seletores `.pnl.drawer` não correspondem ao componente `.contact-drawer`. O relatório também diz incorretamente que o drawer visual não está implementado; JSX/CSS existem.
- Follow-up corretivo `task_d49f6b1fe971` / `ctx_25c86ba6a62d` ativo para asserts reais no DOM, abrir/fechar drawer, teclado/Escape, edição móvel via PATCH sintético e estado vazio. O resultado anterior segue aceito somente em lista/cards; drawer e a extensão não estão aceitos.
- DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` segue ativo sem aceite. Produção global parcial; sem deploy, commit/push/PR ou integração externa.

## Continuação coordenada · 2026-12-09 16:38-03

- [ ] Produtos: revisão local encontrou conversão dupla em `frontend/src/Products.tsx`: o formulário já armazena `defaultValueCents` em centavos, mas o payload de create/update multiplica novamente por 100. Task `task_797196bf9709` / Dispatch `ctx_892e75c88330` iniciada com Claude no Run `run_8c06d8510992`; escopo limitado ao formulário, regressão de UI com API mockada e evidência local sintética. Sem aceite até revisão independente do diff, execução de criação/edição e hashes.
- [ ] CTT: o worker `task_d49f6b1fe971` / `ctx_25c86ba6a62d` reportou correção dos asserts de drawer no DOM e teclado; permanecem lacunas informadas para estado vazio e edição móvel. Resultado parcial, sem aceite do módulo.
- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c`: Orca `worker-list` retorna ready com liveness unverifiable e terminal ativo; não inferir settlement nem aceitar sem execução independente completa.
- GitHub/Git conferidos: `HEAD` e `origin/main` em `df75e95962545d382905c2c448c2264950f9cf36`; alterações locais não commitadas. Nenhum PR; Jira N/A por decisão da direção. Referência HTML preservada no SHA256 esperado. Sem deploy/publicação/integrações reais/dados reais; produção global parcial.

## Follow-up de Produtos · 2026-12-09 16:43-03

- [ ] A fatia de centavos tem 2/2 UI mockada em duas execuções e typecheck/build reportados; revisão confirmou o diff e os hashes de fonte/teste. Aceite ainda suspenso: o SHA256SUMS mistura bases de caminho (a validação falha tanto da raiz quanto da pasta de evidências), e foram confirmados dois defeitos adjacentes em seleção de família e mensagem de sucesso.
- [ ] Follow-up `task_bf29d80c742d` / `ctx_0034871061c3` pronto no Run `run_8c06d8510992`, com escopo limitado a corrigir o formulário e normalizar o manifesto. DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` segue sem settlement verificável.

## QA CTT em paralelo · 2026-12-09 16:45-03

- [ ] Revisão do CTT: relatório anterior deixa busca vazia e edição mobile sem teste; o JSX já inclui formulário e PATCH. Mock de busca consulta `searchBody.query`, enquanto `contactSearchBody()` envia `q`; não confiar no cenário de filtragem até alinhar o mock ao contrato.
- [ ] Follow-up `task_7e2368a2b06b` / `ctx_bd015a59bba0` pronto, Claude, Run `run_8c06d8510992`: teste de busca vazia e edição em 390×844, API sintética, evidências em pacote separado e correção focal se o teste provar defeito funcional.
- [ ] Execuções Products (`task_bf29d80c742d`) e DSB (`task_a35eeccb2112`) permanecem em aberto; produção global parcial.

## Aceite funcional focal — Produtos · 2026-12-09 16:47-03

- [x] Frontend Produtos: revisão do diff e das assertions confirma criação/edição em UI mockada; valores R$ 123,45 e R$ 0,29 enviados como 12345/29 centavos, categoria/família enviadas e família independente do filtro externo; mensagem de sucesso sobrevive à recarga e fecha pelo X. TAP focal 2/2 sem skips; typecheck/build reportados exit 0; manifesto `sha256sum -c artifacts/qa/products-price-ui-20261209/SHA256SUMS.txt` verificado da raiz (14/14); HTML de referência SHA preservado. Evidência `artifacts/qa/products-price-ui-20261209/`.
- [ ] Aceite limitado a esse fluxo de frontend. API real e revisão de aparência não foram exercitadas; módulo Produtos/Pagamentos/Descontos e prontidão global continuam parciais.
- [ ] CTT `task_7e2368a2b06b` / `ctx_bd015a59bba0` segue em execução para busca vazia/edição mobile. DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` segue sem liveness verificável/settlement.

## Revisão CTT/Flows e QA visual · 2026-12-09 16:53-03

- [x] CTT: task `task_7e2368a2b06b` / `ctx_bd015a59bba0` reportou 8/8 UI em Chrome, busca vazia pelo contrato body.q e edição móvel com PATCH mockado; revisão independente conferiu as assertions, manifesto completo e capturas desktop/mobile (drawer, formulário, vazio e após salvar). Aceite limitado à UI/mocks e às capturas; backend/persistência real e campos alternativos seguem fora da evidência. Artefatos `artifacts/qa/contact-mobile-edit-empty-20261209/`; referência HTML SHA preservada.
- [ ] Flows: follow-up `task_fa6d6b07b2f4` / `ctx_3ec6fac2ebe4` tem capturas e comandos reportados; módulo permanece parcial. Auditoria dos logs de `continuation4` encontrou setup de Flow com ID nulo; a leitura limitada de valueCents foi, portanto, vacuosa. O POST/PATCH limitado retornou 403, mas leitura GET para Master não foi provada. Exigir execução correta antes de aceitar o gate de separação de valor.
- [ ] QA visual Produtos versus HTML foi despachado a Claude: `task_7c0f2fbbca11` / `ctx_a0d0d03aec7a`; só capturas/relatório, API sintética e sem alteração de código. DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` segue ready/liveness unverifiable; nenhum settlement inferido.
- GitHub/Git: HEAD e origin/main conferidos em `df75e95962545d382905c2c448c2264950f9cf36`; sem PR, commit ou push. Jira N/A. Produção global parcial.

## Diagnóstico de execução DSB · 2026-12-09 16:55-03

- DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` aguardava PostgreSQL em 18382, segundo `worker-show`. Inspeção local somente de metadados: sem listener em 18382; existe `dsb-qa-final-db-1` saudável publicado em 18384. Não foi acessado, conectado ou alterado; ownership/volume não confirmados.
- Coordenação enviou `msg_e781c0d3592b` ao dispatch para reconciliar porta/container de sua própria execução e não redirecionar/remover recurso sem confirmar propriedade e descartabilidade. Settlement e QA seguem pendentes.
- QA visual Produtos `task_7c0f2fbbca11` / `ctx_a0d0d03aec7a` segue live/active. HEAD/origin/main e mockup inalterados; sem commit/PR/deploy.

## Revisão e follow-up de Produtos · 2026-12-09 17:09-03

- O Orca confirmou `worker_done` de `task_81c39794c783` / `ctx_db8e3fbae9c5`. A entrega visual reporta drawer 760 px, CSS prd-*, rótulo Valor Padrão, 4/4 cenários e manifest válido. A revisão independente conferiu o manifest e as capturas desktop/mobile; não aceitou o módulo: o bloco da foto fica espremido no celular, SKU continua opcional apesar de PRD-03 exigir obrigatório/único, o PUT da API ignora SKU/categoria/família/estoque/capacidade, outras abas e Cross-sell continuam sem CSS e dois testes anteriores ficaram incompatíveis com o DOM novo.
- Follow-up `task_69d03832d39c` / `ctx_a7c6ad1906d0`, Claude, ativo: atualizar contrato POST/PUT conforme PRD, persistir campos aprovados e validar SKU no servidor, estilizar o restante do módulo, corrigir drawer e regressões de teste. Foto permanece explicitamente indisponível até haver contrato/storage; sem migration se o índice único existente bastar. Build/testes que usam `frontend/dist` estão aguardando o worker Flows para evitar corrida.
- Flows `task_59897b4394db` / `ctx_b58e676236fb` ativo para jornadas completas de UI. DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` ativo sem settlement/aceite. Chat `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` live mas bloqueado por prompt interativo do Claude; nenhuma validação de erro começou.
- CHT-01 mantém conflito: requisito aprovado lista áudio/arquivos/fotos/imagens/vídeos; contrato local exclui mídia e não há storage/retention aprovado. Integrações externas, dados reais e deploy continuam fora do escopo.
- HEAD e `origin/main`: `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas: nenhuma. HTML referência SHA256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Jira N/A. Sem commit/push/deploy; produção global continua parcial.

## Reconciliação Orca após retorno de Flows · 2026-12-09 17:18-03

- [x] Flows UI `task_59897b4394db` / `ctx_b58e676236fb` encerrou com sucesso: navegador 22/22 em fixture sintética nos viewports 1440×900 e 390×844; typecheck/build scratch e regressão focal 11/11 reportados. Revisão do diff confirma que a lista limpa itens e `hasMore` em erro. Evidência `artifacts/qa/flows-ui-validation-20261209/REPORT.md`; o módulo continua parcial porque a fixture não valida integração com API real e há áreas FLW não cobertas.
- [ ] Follow-up Flows para limpar dados obsoletos de quadro e linha do tempo, `task_9db8d8d94b8f`: tentativa Claude `ctx_ae1897645d0f` encerrou por limite de uso; `worker-stop` confirmou o terminal fechado. Retry da mesma Task com Codex `ctx_c75a91844eeb` está ready.
- [ ] Produtos PRD `task_69d03832d39c`: Claude `ctx_a7c6ad1906d0` encerrou por limite de uso e stop confirmado; retry da mesma Task com Codex `ctx_fc0629f692a3` está ready. O worker anterior já tinha splicado mudanças em `Products.tsx`, validado `tsc`, e começou a atualizar os testes antes de parar; isso é estado parcial, não aceite. A correção recebida foi SKU obrigatório para produto, opcional para serviço e único por organização quando informado.
- [x] Conflito documental de SKU resolvido na decisão delegada: em produto prevalece PRD-03 aprovado (SKU obrigatório); serviço pode omitir; SKU fornecido em qualquer tipo segue formato e unicidade por organização. A fonte normativa e seus rótulos foram preservados.
- [ ] DSB e Chat conservam apenas o último estado verificado em 17:09-03 (`PROJECT_STATE.md` §§ correspondentes); esta checagem não reconfirmou seus terminais. DSB/runtime e Chat/UI continuam sem aceite.
- Orca Run `run_8c06d8510992`; retries em workspace compartilhado, sem mudança de Compose/volume principal. HEAD/origin/main e PRs foram reconciliados por último às 17:09-03 (`df75e95962545d382905c2c448c2264950f9cf36`, nenhuma PR); Jira N/A. Manifesto do pacote Flows verificado pelo worker apenas dentro de `evidence/`; sem novo aceite global, commit, push, deploy, integração real ou dados reais.

## Revisão de erro visual do quadro Flows · 2026-12-09 17:29-03

- O arquivo `artifacts/qa/flows-stale-error-followup-20261209/evidence/e2e-run.txt` registra 32/32, 0 falhas e 0 skips para a fixture de navegador, desktop e mobile. As capturas novas do erro de quadro e da timeline foram inspecionadas pelo coordenador.
- A revisão encontrou um defeito residual no estado de erro do quadro: `summary=null` limpa dados antigos, porém a UI converte contagens ausentes em `0 em aberto`, `0 flows` e “Nenhum flow nesta etapa”, confundindo indisponibilidade com zero real. Enviada correção ao worker por `msg_3c5c62655bf4`, para apresentar contagens indisponíveis, manter retry e incluir assertions desktop/mobile. Não aceitar o follow-up até reexecutar testes/build, revisar diff e validar manifesto/relatório.
- Os pontos verificados do E2E não validam a API real. Worker Flows `task_9db8d8d94b8f` / `ctx_c75a91844eeb` e Produtos `task_69d03832d39c` / `ctx_fc0629f692a3` seguem em execução no último `worker-read`; ausência de `worker_done` significa sem aceite. DSB/Chat conservam estado desconhecido desde última reconciliação.
- HEAD/origin-main e PRs reconciliados pela última vez às 17:09-03; Jira N/A. Sem deploy, commit, push ou uso do volume principal. Prontidão global permanece parcial.

## Planejamento do gap PRD-05 · 2026-12-09 17:31-03

- REC §8/PRD-05 está Validado para arquivos do item (fotos, vídeos, manuais técnicos e apresentações). A decisão local em `DECISIONS-DELEGATED-2026-12-08.md` autoriza arquivos sintéticos em volume persistente privado, fora da pasta pública, nomes aleatórios, tenant, leitura autenticada e `products.files.manage`, validação de extensão/MIME detectado e limite de 20 MiB; uso com dados reais/produção continua bloqueado por antimalware, retenção, backup e storage de produção.
- Migration `0032_products_services.sql` já cria `product_files` com metadados, tipos e RLS. A busca atual confirmou que ainda não existem endpoints de arquivo nem UI de gerenciamento; foto está marcada indisponível na tela. Portanto PRD-05 não pode ser aceito como implementado.
- Enviada correção ao dispatch Products `ctx_fc0629f692a3` via `msg_0e082bcb171c`: a tarefa atual deve fechar PRD-03/API/abas sem declarar o módulo completo e preparar follow-up específico de PRD-05, sem ampliar de modo a comprometer testes atuais. Follow-up local sintético deverá cobrir CRUD/upload/download autenticado, isolamento tenant, permissões, limite/MIME/extensão e evidências; não usar dados reais/serviços externos nem URL pública.

## Reconciliação Orca · 2026-12-09 17:35-03

- Flows `task_9db8d8d94b8f` / `ctx_c75a91844eeb` concluída. A revisão do código confirma limpeza de resumo/cartões/paginação quando falha o quadro ou linha do tempo; E2E de browser informa 32/32, 0 falhas e 0 skips, typecheck/build scratch aprovados. Manifesto SHA-256 validado (44/44). Capturas desktop/mobile confirmam “Contagem indisponível”, sem cards, títulos, totais zero ou empty-state anterior; retry permanece. Aceite limitado a estados de erro UI sob fixture sintética; backend, tenant real e módulo Flows completo seguem sem prova. Pacote: `artifacts/qa/flows-stale-error-followup-20261209/`.
- QA visual/browser do Chat Interno `task_83b2e108a8a3` está `completed` no Orca. Relatório `artifacts/qa/internal-chat-ui-browser-qa-20261209/REPORT-BROWSER-2026-12-09.md`; manifesto verificado (30 entradas mais referência). Evidência cobre UI sintética e API 23/23, com NOT RUN explícitos para erros visuais, paginação, notificações e alguns peers. Recebimento na segunda sessão exige recarga. Task separada de erros na UI `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` permanece `dispatched`, agente vivo mas bloqueado por prompt interativo; instrução `msg_a3baf965dd40` ficou em fila e ainda não foi entregue. Não contar como concluída.
- Produtos `task_69d03832d39c` / `ctx_fc0629f692a3` permanece ativa. Typechecks e teste puro 16/16 foram registrados no pacote parcial, mas suíte browser/build e integração permanecem pendentes de evidência final. Instrução de retomada após liberação do browser enviada em `msg_1c2b42511115`; módulo não aceito e PRD-05 ainda requer implementação local sintética.
- DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` continua pendente com liveness `unverifiable`; worker aguardava recurso PostgreSQL cuja propriedade não foi confirmada. Não acessar, reiniciar ou remover volumes por inferência.
- HEAD e `origin/main` continuam `df75e95962545d382905c2c448c2264950f9cf36`; alterações locais/untracked permanecem sem commit, PR ou deploy. Jira N/A conforme direção. Mockup preservado em SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Produção global segue parcial.
- Próxima ação: revisar e aceitar a entrega Products quando reportar; destravar/fechar QA de erro do Chat sem contornar prompt humano; reconciliar DSB sem tocar em recurso de propriedade incerta; depois abrir fatia PRD-05 aprovada com isolamento de arquivos e testes sintéticos.

## Reconciliação atual · 2026-12-09 19:01-03

- Aceites focais novos: Cross-selling PRD-06 no drawer (`task_9efc0462fca2` / `ctx_1197b63da2eb`) e QA de erros/retry do Chat CHT-01 (`task_7966cd32e5a6` / `ctx_8b44c063fb35`, manifesto follow-up `task_efc0829248b7` / `ctx_55778761896d`). Evidências, limites e hashes estão registrados em `TRACKING.md`; nenhum módulo foi declarado completo.
- Flows: follow-up `task_942f4110e525` / `ctx_11001a8ba486`, Claude Haiku 4.5, ativo com spec fechado em `artifacts/coordination/production-loop-20261209/specs/flows-ui-contract-followup3.md`; revisão coordenadora ainda pendente.
- GitHub/Git: HEAD local e `origin/main` verificados em `df75e95962545d382905c2c448c2264950f9cf36`; nenhum PR aberto; código/evidências permanecem como alterações locais não commitadas. Jira N/A por decisão. Sem commit, push, deploy, publicação, integração real ou dado real. Mockup continua intacto no SHA esperado.
- Prontidão de produção permanece parcial: integrações reais, hosting/identidade, backup/restore, retenção, gates normativos e vários módulos ainda não foram comprovados ou permanecem fora de autorização. Próxima ação é revisar o follow-up Flows e continuar as lacunas locais aprovadas sem atravessar gates.

## Coordenação Produtos/DSB · 2026-12-09 17:50-03

- Revisão independente de `task_69d03832d39c` / `ctx_fc0629f692a3` concluída; parecer focal em `artifacts/coordination/production-loop-20261209/reviews/products-focal-review-20261209.md`. Manifesto r3 validou 86 entradas, screenshots desktop/mobile do drawer corrigido, E2E browser 12/12 e validações puras 16/16 reportados. Aceite restrito; teste de rota PostgreSQL segue ausente, PRD-05 e localização de Cross-selling no drawer não estão concluídos.
- PRD-05 `task_bcc7222f3d21` / `ctx_27aed8e7deca` encerrou sem tocar código porque a revisão coordenada da dependência não estava registrada. Parecer agora fornece a liberação explícita; retry será iniciado na mesma Task. `task_9efc0462fca2` foi criada como sequência após PRD-05 para posicionar Cross-selling no drawer conforme o HTML.
- DSB: Claude atingiu quota e terminal anterior `ctx_d054fe0d3c0c` foi fechado pelo Orca. Task original mantém baseline 337/359, 15 erros; hipótese de bind offset em attendance/series enviada. Retry Codex `ctx_8420c804ab99` está ativo, com instruções para provar o fix em instância isolada e nunca usar 18382/volume principal.
- Chat `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` continua retido no prompt interativo; a mensagem de retomada permanece não entregue. QA visual anterior `task_83b2e108a8a3` concluída; o QA de erros da UI segue sem prova.
- Agenda de Serviços permanece fora de implementação: Business AGD-01–14 está “Em validação (mockup)” e Health está “a definir”. Não promover esses rótulos.
- Run `run_8c06d8510992`; tasks em execução após retry: PRD-05, DSB e Chat. Cross-selling está pendente, dependente de PRD-05. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; sem commit/push/PR/deploy; Jira N/A; hash do mockup preservado. Produção global permanece parcial.
- O follow-up de erro do Flows foi aceito focal na reconciliação de 17:35 após corrigir falso zero e validar 32/32 no browser fixture; o módulo continua parcial. Produtos tem aceite apenas focal, com rotas integradas pendentes. Prontidão global permanece parcial.

## Retry PRD-05 liberado · 2026-12-09 17:52-03

- Primeira dispatch `ctx_27aed8e7deca` encerrou sem alteração, pois pediu evidência de revisão do predecessor. A revisão focal está registrada em `artifacts/coordination/production-loop-20261209/reviews/products-focal-review-20261209.md`; retry da mesma Task `task_bcc7222f3d21` iniciou como `ctx_7c3d524e4545` (Codex), recebeu liberação `msg_36756986014f` e está ativo.
- PRD-05 recebeu autorização delimitada para volume nomeado privado exclusivo de arquivos na API, montado em `/var/lib/doctorsale/product-files`; filesystem `read_only` e volume principal do PostgreSQL ficam inalterados. Não iniciar nem recriar Compose principal; validar configuração renderizada e QA isolado.
- Em resposta à pergunta `msg_36355b894e79`, o coordenador autorizou criar essa pasta como `node:node` em `backend/Dockerfile` para permitir escrita sem enfraquecer o container. Resposta Orca `msg_83575aea139e`: manter `read_only`, `cap_drop`, demais mounts e pgdata; QA apenas em Compose descartável com ownership confirmado; parar se isso não puder ser provado.
- DSB retry Codex `task_a35eeccb2112` / `ctx_8420c804ab99` ativo; Chat `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` continua preso no prompt humano. Cross-sell Task `task_9efc0462fca2` permanece pendente e depende do aceite PRD-05.
- Catálogo YAML validado com parser Node (`yaml`); `git diff --check` passou. Nenhum commit/push/PR/deploy. Próximo aceite somente após revisão de resultados e limites de cada Task.

## PRM-R8 · revogação administrativa de sessões · 2026-12-12

- Implementada nesta branch a rota `POST /api/access/users/:id/revoke-sessions`, migration aditiva `0061_admin_session_revocation.sql` com função `SECURITY DEFINER` tenant-scoped e botão confirmado em Usuários e Acesso. O runtime não recebe `UPDATE` direto em `sessions`. A rota exige `access.manage`, protege sessões de Master de atores não Master, não permite autoalvo e registra somente a contagem na auditoria.
- Evidência local: `backend/test/access-routes.test.ts` 28/28 via Fastify inject e pool sintético; typecheck e build backend passaram com saída isolada em `/tmp/doctorsale-access-revoke-build-20261212`. Typecheck e build frontend passaram com dependências preexistentes cujo lockfile é idêntico, com saída em `/tmp/doctorsale-access-revoke-web-build-20261212`; aviso de bundle >500 kB permanece. Build backend no diretório padrão foi impedido por `EACCES` em `backend/dist` preexistente de outro proprietário; os diretórios `dist` não foram alterados.
- Verificação local: migrações `0001`–`0061` aplicadas em PostgreSQL 16 descartável/tmpfs; integração real com `doctorsale_app` aprovada 4/4 (revogação, idempotência/grants, perda de permissão na sessão aberta e isolamento tenant); testes Fastify 28/28; `db-checks` 69/69. `scripts/verify-local.sh` em namespace novo aprovou E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200, varredura de logs 0; screenshot Chrome/Playwright demonstra a ação e 401 no token revogado (`artifacts/qa/prm-r8-browser-20261212/`). Typecheck/build do backend e typecheck/build do frontend aprovados. PRM-R8 está PRONTO localmente no mapa; demais requisitos de Acesso e segurança seguem parciais. Evidências em `docs/qa/ACESSO-USUARIOS-QA.md` e `artifacts/qa/20261212T201155Z/`.
- Para o QA sintético, `backend/src/seed.ts` concede explicitamente `contact.sensitive.read` ao perfil Agente apenas em `clinica-demo`, permitindo testar jornadas positivas sem alterar a negação padrão de tenants novos. O teste antigo de Usuários e Acesso foi alinhado aos nove nomes técnicos já decididos e verifica que modelos adicionais não recebem permissões implícitas.
- **Errata 2026-12-12 17:29–17:35 BRT:** a tentativa anterior com `SIGSEGV` usava o `node` do sistema, v20.19.2, abaixo do requisito `>=22`. A regressão foi repetida com Node v22.23.4 e PostgreSQL descartável, culminando em 843/850 (7 skips declarados, 0 falhas) após aplicar `0001`–`0061`; bootstrap/recuperação em cluster limpo passou 15/15. Os focais de segurança PRM-R6/R8 com `doctorsale_app` passaram 7/7. Containers com dados tmpfs e arquivos temporários de segredos foram removidos nos traps de cleanup. Resultado resumido: `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md`.
- Código apenas na worktree `codex/prod-readiness-local`; sem commit, push, PR, merge ou deploy. Containers, volumes e segredos temporários de QA foram removidos. Nenhuma sessão real foi revogada, servidor de produção e outros serviços não foram tocados. Mockup preservado no SHA esperado.

## Reconciliação de catálogo / sistemas · 2026-12-12 19:01 BRT
- GitHub read-back via `git ls-remote`: feature branch `codex/prod-readiness-local` continua em `87c9186561e1e519e121c334cdd944566b8a8f1e`; `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Worktree permanece com alterações locais não commitadas; sem PR/merge/deploy.
- `/home/adriano/portfolio/PROJECT_CATALOG.yaml` atualizado apenas na entrada DoctorSale com estado local, evidência 0062 e próxima ação; o bloco YAML foi revisado visualmente, mas nenhum parser YAML está disponível nesta máquina. Git não foi alterado no repositório de portfólio.
- Orca read-back não foi possível: a skill `orca-cli` escolheu `orca-dev` pela variável `ORCA_DEV_REPO_ROOT`, mas `orca-dev skills get orca-cli` retornou `/bin/bash: orca-dev: command not found`. A regra da skill proíbe trocar silenciosamente para outra instalação; estado Orca permanece pendente de leitura. Jira segue N/A por decisão da direção.
- Nenhum servidor ou serviço Docker existente foi alterado.

## Code-splitting e verificação final do frontend · 2026-12-12 19:08 BRT
- Módulos de produto passaram a carregar sob demanda com `React.lazy`/`Suspense`. Build final: entry JS **255,54 kB** (79,40 kB gzip), todos os chunks JS abaixo de 100 kB; o aviso Vite de 500 kB foi removido.
- Verificação do frontend integrado após essa mudança: Compose exclusivo `doctorsale-websplit-bg`/porta 18845; DB checks 75/75, E2E 81/83 (2 skips, 0 falhas), persistência 1/1, readiness 503/200 e log scan 0. Containers, volumes, redes, cópia temporária e segredos removidos; resumo consolidado em `docs/qa/ONBOARDING-VERIFY-20261212.md`.
- Este resultado supersede as notas históricas desta file sobre bundle acima de 500 kB. A prontidão global permanece bloqueada por lacunas funcionais e gates externos já listados; não houve deploy ou alteração de servidor.
## Follow-up local · Configuração de motivos de encerramento · 2026-12-12

Adicionada migration `0065_close_reason_management.sql`, API tenant-scoped para listar/criar/renomear/inativar e tela em Configurações. Escritas exigem `access.manage`, são auditadas e não permitem exclusão física; leitura exige `access.view`. Runtime pode inserir apenas tenant/nome e atualizar apenas nome/ativo; trigger no banco impede renomear motivo usado. Typecheck backend, build frontend e Fastify inject focal passaram; `access-routes.test.ts` 30/30 em Node 22.23.4. Em Compose/PostgreSQL descartável, migration, grants por coluna, trigger e isolamento entre organizações passaram; `db-checks` 75/75, regressão E2E 81 passou/0 falhou/2 skips, persistência 1/1, readiness 503/200 e log scan 0. CONV-38 e BL-01 continuam parciais. Relatório `docs/qa/CLOSE-REASONS-SETTINGS-QA-20261212.md`, evidência `artifacts/qa/20261212T233736Z/close-reasons-followup.txt`. A orquestração do script parou após o restart; verificações restantes foram concluídas manualmente. Node 20 fora do requisito causou SIGSEGV em processos de teste, portanto checks compatíveis foram repetidos em Node 22. Sem deploy, publicação ou alteração do servidor.

## Follow-up local · Tag de conversão em CONV-38 · 2026-12-13

Migration `0066_conversation_conversion_tags.sql` e UI gravam a tag opcional escolhida no encerramento. Validação garante tag ativa de conversa no tenant; trigger impede mudança depois de fechar; detalhe, timeline e auditoria a registram. Backend typecheck e frontend build passaram; `access-routes.test.ts` 30/30. Em PostgreSQL Compose descartável, journey E2E 81 passou/0 falhou/2 skips; DB checks 75/75; persistência 1/1, readiness 503/200, log scan 0; trigger diretamente testado com rollback. Stacks/volumes/redes exclusivos removidos. Evidência `docs/qa/CONV38-CONVERSION-TAG-QA-20261212.md` e `artifacts/qa/20261213T000048Z/`. CONV-38, BL-01 e prontidão do primeiro cliente seguem abertos. Sem publicação, deploy ou toque no servidor.

## Reconciliação local · CONV-39 e smoke visual CONV-38 · 2026-12-12

CONV-39 estava marcado AUSENTE apesar do código e follow-up de 0049. Inspeção atual confirmou rota protegida por `conv.close_in_queue`, quatro motivos MK-29, validação de versão/estado/visibilidade, ator distinto sem atribuição e histórico/auditoria, sem efeitos externos. Teste API/PostgreSQL isolado 21/21 com migrations `0001`–`0066`; E2E UI sintético 7/7 desktop/mobile. Mapa agora marca CONV-39 PRONTO localmente; perfis padrão seguem sem grant implícito. Relatório `docs/qa/CONV39-CLOSE-IN-QUEUE-QA-20261212.md`; evidências `artifacts/qa/20261213-conv39-db/` e `artifacts/qa/20261213-conv39-ui/`.

Smoke Chrome headless também verificou configuração de motivos e modal de encerramento (capturas `artifacts/qa/20261213-conv38-visual/`). Errata: D-15 já registra a interpretação técnica (atributo de conversão explícito ligado a uma tag `conversation`, sem sétimo tipo global); CONV-38 permanece parcial por outros requisitos e o aceite da primeira empresa segue pendente. Sem commit, push, PR, deploy, publicação ou alteração de servidor; primeiro cliente continua bloqueado por lacunas e gates.


## Verificação integrada focal · CONV-39 · 2026-12-12

`verify-local.sh` agora executa o teste headless de CONV-39 contra o frontend recém-compilado, sem servir `dist` potencialmente antigo; a API permanece em fixtures sintéticas. Resultado isolado: builds/health, migrations/seed e `db-checks` 75/75; E2E geral 81 pass/0 falhas/2 skips; CONV-39 UI 7/7; persistência 1/1; readiness 503 com DB parado e 200 após recuperação; log scan 0. Evidência `artifacts/qa/20261213T002545Z/`; manifestos/hashes em `conversation-close-in-queue-ui/`. Containers, redes, volumes e imagens do projeto QA exclusivo conferidos ausentes após limpeza. Servidor e recursos preexistentes não foram tocados.

Este resultado fecha somente a integração do teste e o gate focal CONV-39 local. Não altera os gates globais de primeiro cliente: lacunas de produto e BL-01, privacidade/base legal, aceite da empresa, provedores/contratos e e-mail, revisão operacional e autorização de go-live seguem abertos. GitHub feature/main permanecem sem publicação; Orca read-back desta atualização segue pendente porque o executável selecionado pela skill (`orca-dev`) não está disponível. Jira N/A por decisão.


## Reconciliação da interpretação DV-15 · 2026-12-12

A releitura de `coordinator-decisions.md` encontrou D-15 já delegado e documentado, mas o mapa e o QA CONV-38 ainda diziam que a semântica não havia sido decidida. Corrigi esses registros para refletir a decisão técnica: conversão como atributo explícito da conversa encerrada, associado a uma tag `conversation`, distinto do motivo; não adicionar sétimo tipo global. Rótulos das fontes permanecem intactos. CONV-38 continua PARCIAL por pesquisa/observação, resposta pós-encerramento, escopo por canal e Flow; aceite da empresa continua gate.


## BL-01 · permissão sem ação não pode ser concedida · 2026-12-12

A auditoria do catálogo contou 63 chaves; `dsp.approve_volume` era exibida como concedível embora não existam limite nem rota/fluxo de aprovação. D-22 mantém a chave e o marcador ➕ visíveis, informa que está indisponível, bloqueia novas concessões no editor e na API, e permite preservar/remover grant antigo sem atribuir efeito à chave. Sem migração ou reescrita de grants existentes. BL-01 continua PARCIAL para o restante da matriz. Typecheck backend e testes focais 49/49 passaram. Verificação integrada final: db-checks 75/75; E2E 82 pass/0 fail/2 skips; UI CONV-39 7/7; UI BL-01 1/1 (checkbox desabilitado e grant legado preservado no payload); persistência 1/1; readiness 503/200; log scan 0. Evidência `artifacts/qa/20261213T005314Z/`, hashes conferidos. Recursos exclusivos removidos. GitHub read-back confirmou branch `codex/prod-readiness-local` em `87c9186561e1e519e121c334cdd944566b8a8f1e` e `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`; mudanças continuam apenas locais. Catálogo do portfólio atualizado e relido. Orca read-back desta atualização permanece pendente porque `orca-dev` não está instalado, conforme regra da skill; Jira N/A por decisão. BL-01 permanece parcial. Nenhuma publicação ou alteração de servidor.

## Follow-up local · lembrete interno para pendências CONV-12 · 2026-12-13

Implementei no worktree `codex/prod-readiness-local` migration `0067_conv_pending_reminders.sql`, validação de instante ISO futuro com fuso, campo opcional na tela de envio e alertas internos no sino para o agente criador. Alertas não trazem identificadores/conteúdo do contato; só o criador pode consultá-los e marcá-los como lidos; a pendência resolvida deixa de gerar alerta. Registrei a decisão técnica D-25 sem alterar o rótulo `Validado` da REC.

Verificação local final: backend typecheck e build passaram; frontend typecheck/build passaram no build Docker Node 22; parser unitário 2/2; DB checks 77/77; CONV-12 API/UI Chrome headless 12/12; verificador integrado 82 pass/0 fail/2 skips, persistência 1/1, readiness 503→200, log scan 0; `sh -n` e `git diff --check` passaram. Migration 0067 foi confirmada em DB novo; SQL de upgrade focal preservou linhas pré-existentes e grants (não é snapshot completo do migrador 0066→0067). Evidência `docs/qa/CONV12-REMINDER-QA-20261213.md` e `artifacts/qa/20261213T020917Z/`. Stack exclusiva e volumes temporários foram removidos, com ausência conferida. CONV-12 segue PARCIAL pela opção no logout ausente; envio de template real continua GATED.

Sem commit, push, PR, merge, publicação, deploy ou alterações em servidor/serviços. GitHub `main` segue `d5cd615`; branch remota `codex/prod-readiness-local` segue `87c9186` e as mudanças são locais não commitadas. Run Orca ativo `run_8c06d8510992`; Jira N/A por decisão. Primeiro cliente ainda não está pronto: lacunas de produto, gates de privacidade/jurídico, aceite da empresa, integrações/provedores autorizados, revisão operacional e autorização de go-live permanecem abertos.

## Regressão backend integral em PostgreSQL 16 · 2026-12-13

A suíte backend foi executada em oito grupos curtos, em banco descartável recém-migrado até `0067_conv_pending_reminders`: 867 testes, 860 aprovados, zero falhas e 7 skips declarados nos casos de login-throttle que exigem URLs de banco dedicadas. `db-checks` passou 77/77. Relatório e logs com SHA-256 em `docs/qa/BACKEND-REGRESSION-NODE22-0067-20261213.md` e `artifacts/qa/20261213T025935Z/backend-regression-node22/`. Stack, volumes, redes e porta 18477 removidos e conferidos ausentes. GitHub `main` (`d5cd615`) e branch remota (`87c9186`) não mudaram; alterações continuam locais e sem commit. Read-back Orca confirmado em 2026-12-13. Prontidão para primeiro cliente segue incompleta. Sem alteração no servidor de produção.


## CTT-12 · links sociais manuais · 2026-12-13

D-27 implementada localmente: migration 0068 armazena links HTTPS manuais por plataforma em escopo de organização; API e drawer aceitam criação/edição/limpeza; histórico registra apenas chaves. Aviso explícito informa que link não valida canal. Unit 2/2, E2E API 1/1, controles PostgreSQL 80/80 e E2E geral 83 pass/0 fail/2 skips. Browser focal atualizado 13/13 (social 6/6 e CONV-39 7/7). Limitação: o verificador completo mais recente teve uma falha transitória de timing em CONV-39; correção de espera foi validada focalmente, sem nova execução completa. Relatório `docs/qa/CTT12-MANUAL-SOCIAL-PROFILES-QA-20261213.md`. CTT-12 segue PARCIAL por automação e validação real gated; primeiro cliente não está pronto.

Errata de escopo: notas históricas em TRACKING que diziam para não implementar CTT-12 manual são anteriores à D-27; manter o histórico e considerar a decisão posterior vigente. Sem commit/push/PR/deploy nem alteração no servidor. GitHub `main` d5cd615 e branch remota codex/prod-readiness-local 87c9186; mudanças locais não commitadas. Orca `run_8c06d8510992`; Jira N/A por decisão.


## CTT-12 · reexecução completa aprovada · 2026-12-13 00:41 BRT

A repetição completa posterior ao ajuste de timing passou: db-checks 80/80, E2E 83/0/2 skips, CONV-39 UI 7/7, BL-01 UI 1/1, CONV-12 UI/API 1/1, CONV-01/12 logout UI/API 10/10, persistência 1/1, readiness 503→200 e scan de logs 0. Evidência `artifacts/qa/20261213T033913Z/`. Projeto QA único `doctorsale-verify-ctt12-rerun` e seus containers, volumes, redes e imagens foram removidos e conferidos ausentes; stacks existentes foram preservados. Este resultado supersede a nota anterior de verificador completo pendente. CTT-12 continua parcial por integração/validação real; prontidão global ainda incompleta.


## PERM-05 · prévia de acesso · 2026-12-13 01:02 BRT

A prévia “O que este usuário vê” está implementada localmente e classificada como PARCIAL. Evidência integrada em `artifacts/qa/20261213T035734Z/`: db-checks 80/80, E2E 84 pass/0 fail/2 skips, UI PERM-05/BL-01 2/2, CONV-39 7/7, CONV-12 UI/API 1/1, logout UI/API 10/10, persistência 1/1, readiness 503→200 e log scan 0. Perfil sintético com/sem `contact.sensitive.read`, isolamento tenant, 403/404 e ausência de conteúdo foram exercitados. Relatório: `docs/qa/PERM05-VISIBILITY-PREVIEW-QA-20261213.md`; decisão D-28. O teste EML-14 também foi endurecido contra colisões de CPF sintético e passou 2/2. Recursos da execução isolada removidos e conferidos ausentes.

A prévia não completa a matriz de permissões nem PRM-R1..R11, e não acessa caixas externas/alheias. Primeiro cliente segue bloqueado por lacunas de produto, privacidade/base legal, aceite da empresa, contratos/credenciais/provedores, e-mail, revisão operacional e autorização específica de go-live. Mudanças locais não commitadas; sem push/PR/merge/deploy/publicação e sem alteração do servidor ou outros serviços. GitHub main `d5cd615`, feature `87c9186`; Run Orca `run_8c06d8510992` ativo; Jira N/A por decisão.


## CTT-01/08 · ações nativas do card · 2026-12-13 01:16 BRT

D-29 implementada localmente: Ligar abre `tel:` e Enviar e-mail abre `mailto:` somente com clique, a partir do card completo e com dados já autorizados por `contact.read`; nada é enviado ou chamado automaticamente. A lista continua usando telefone mascarado, e-mail não é incluído na busca; iniciar conversa segue gated. Build Docker frontend passou e Chrome headless sintético passou 8/8 (1440×900 e 390×844), incluindo os destinos; sem chamada ou e-mail real. Relatório e hashes: `docs/qa/CTT01-NATIVE-CONTACT-ACTIONS-QA-20261213.md`, `artifacts/qa/20261213T041840Z/`.

A verificação Compose de `artifacts/qa/20261213T041143Z/` passou DB 80/80, E2E 84/0/2 skips, CONV-39 7/7 e PERM-05/BL-01 UI 2/2, mas foi interrompida por código 143 durante CONV-12 depois de seis mensagens PASS; portanto não é aceite integral. As duas stacks QA exclusivas, seus volumes e imagens foram removidos; nenhuma outra aplicação foi alterada. Prontidão global permanece incompleta.

## Reexecução local · integração e persistência · 2026-12-13

No Node 22.23.4, o projeto QA `artifacts/qa/20261213T042608Z/` passou migrations/seed, DB 80/80, E2E 84/0/2 skips, CONV-39 7/7, BL-01 2/2, CONV-12 1/1, logout CONV-01/12 10 cenários PASS e recusa de seed em produção. O verificador não concluiu o reinício final, então a execução não conta como full-green. Persistência/readiness foram comprovadas separadamente em `artifacts/qa/20261213-persistence-r8/`: jornada 14/14, reinício DB/API/web, persistência 1/1, readiness 503→200, scan de logs 0; projeto e recursos exclusivos removidos e conferidos ausentes. Relatório `docs/qa/LOCAL-VERIFY-PERSISTENCE-20261213.md`; manifest SHA256 válido. Sem alteração em serviços existentes ou servidor. Produto continua não pronto para primeiro cliente; lacunas e gates externos permanecem.

Reconciliação desta rodada: Orca atualizado e relido; GitHub read-only continua com `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e` e feature em `87c9186561e1e519e121c334cdd944566b8a8f1e`; HEAD local é `87c9186561e1e519e121c334cdd944566b8a8f1e`. Nenhum commit/push/deploy. Jira permanece dispensado.


## PRM-R10 · atividades e lembretes CTT-21 · 2026-12-13

D-30 adiciona controle `contact.sensitive.read` ao catálogo C-08, leitura de atividades, timeline e lembretes; usuários sem a permissão recebem listas vazias/atividades omitidas, e responsável só pode ser usuário com perfil ativo que possua a permissão. UI mantém a caixa de lembretes de conversas independente. Typecheck e compilação backend/frontend passaram; DB checks 80/80, E2E 105/107 (2 skips declarados), UI 7/7 + 2/2 + 12/12 + 10/10, persistência 1/1, readiness 503→200 e scan de logs 0. Evidências em `artifacts/qa/20261213T050008Z/` e `artifacts/qa/20261213T050400Z/`. Relato `docs/qa/ACTIVITY-SENSITIVE-ACCESS-D30-20261213.md`. PRM-R10 continua parcial para demais módulos, documentos e valores/margens; rótulos REC/PROP preservados. Nenhum serviço existente ou servidor de produção foi alterado.


## Follow-up local D-30 · timeline de empresa CTT-23 · 2026-12-13

A auditoria de privacidade identificou exposição residual de metadados da atividade na timeline de empresa CTT-23. A API agora retorna timeline vazia para perfil sem `contact.sensitive.read`, após validar a empresa. Backend typecheck/build e E2E focal sintético passaram (1/1). Evidência com manifesto: `artifacts/qa/20261213T051713Z/`. Compose isolado e seus recursos foram removidos; serviços preexistentes permaneceram intocados. A decisão D-30 e o contrato cobrem timelines de contato e empresa. PRM-R10 e prontidão global continuam parciais. Sem commit, push, deploy ou alteração no servidor.


## Integração local completa · 2026-12-13

Verificador `scripts/verify-local.sh` em Node 22.23.4 e Compose QA exclusivo: DB checks 80/80; E2E 106 pass, 0 fail, 2 skips declarados; CONV-39 UI 7/7; BL-01 UI 2/2; CONV-12 UI/API 1/1; logout UI/API 10 cenários PASS; seed recusado em `production`; persistência 1/1; readiness 503→200; scan de logs 0. Evidência e manifestos: `artifacts/qa/20261213T052410Z/`. Uma tentativa anterior parou no guard allowlist do próprio teste e foi removida; registro em `artifacts/qa/20261213T052211Z/`. Projeto, volumes, redes e imagens exatos foram removidos; `doctorsale-verify` permaneceu saudável. Isso comprova a regressão local coberta, não aceite global de produção. Nenhuma alteração no servidor ou publicação.

## D-31 · PRM-R10 custo e margem · 2026-12-13
- Migration 0069 adiciona `cost_cents` opcional para Produtos/Serviços; `products.cost.view` passa a ser concedível. API e UI exigem grants apropriados para leitura/escrita; resposta não revela custo/margem sem grant e tentativas de escrita são negadas. Sem backfill; auditoria não armazena valores financeiros.
- Verificação isolada Node 22.23.4: db-checks 80/80; E2E 106 pass, 0 fail, 2 skips declarados; teste focal PRM-R10 1/1; UI permissões 3/3; CONV-39 7/7; CONV-12 1/1; logout 10/10; persistência 1/1; readiness 503/200; log scan 0. Evidência `artifacts/qa/20261213T053816Z/`, hashes `SHA256SUMS`; recursos exclusivos removidos e read-back ausente. `doctorsale-verify` permaneceu saudável.
- D-31 supersede D-24 só para `products.cost.view`; `products.export` e `dsp.approve_volume` permanecem não concedíveis. PRM-R10 segue parcial por CTT-22 e revisão integral. Relatório `docs/qa/PRODUCT-COST-SENSITIVE-D31-20261213.md`.
- Sem commit/push/deploy; servidor e demais serviços intocados. Primeiro cliente continua não liberado por lacunas de produto e gates de privacidade/base legal, aceite da empresa, contratos/provedores, operação e go-live. Verificações locais não equivalem a aceite de produção.

## CTT-22 · validação isolada de storage/antimalware · 2026-12-13

Corrigida assinatura SigV4 identificada por teste contra Garage local. Migrations `0001`–`0070` aplicadas em PostgreSQL 16.16 descartável. PUT/GET/DELETE S3 compatível passou; ClamAV INSTREAM aceitou arquivo limpo e bloqueou EICAR de teste. Migration 0070 passou enqueue/claim/retry/backoff/reclaim/complete e a limpeza de um upload `pending` vencido, incluindo confirmação de que a chave chegou à fila durável. Evidência: `docs/qa/PRIVATE-STORAGE-ANTIMALWARE-QA-20261213.md`.

Stack, volume/rede e arquivos temporários exclusivos removidos. `doctorsale-verify` permaneceu saudável antes e depois; nenhum outro serviço ou servidor foi tocado. Isto não valida provedor comercial, contrato, TLS/proxy, criptografia do provedor, retenção/carga ou runtime EasyPanel. CTT-22 continua ausente (documentos, tipos/validade/UI/alertas/OCR); arquivos locais legados não foram migrados. Primeiro cliente não está liberado.

## Reconciliacao de BL-07 / CTT-22 · 2026-12-13
- Auditoria da fonte tecnica confirmou que T-05 ja decide armazenamento privado compativel com S3, criptografia em transito/repouso e varredura antimalware. O gap map dizia incorretamente que a arquitetura ainda nao estava aprovada; correcao registrada em `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`.
- CTT-22 permanece AUSENTE: nenhuma rota, tabela ou tela de documentos. Dependencias agora explicitadas: adapter e varredura ainda precisam de implementacao, provedor/contrato aguardam direcao, motor de OCR e processamento nao foram decididos, e configuracao de tipos/validade continua sem UI. Acesso deve ficar sob `contact.sensitive.read` (PRM-R10).
- Proximo passo tecnico: preparar compatibilidade S3 e varredura em ambiente descartavel sem selecionar provedor comercial nem tocar em producao; OCR/retencao e uso real seguem sujeitos a decisao de privacidade e autorizacao da direcao. Primeiro cliente continua nao liberado.
- Plano de execução CTT-22 agora tem critérios de aceite por fase em `docs/readiness/2026-12-12-full-production-plan/README.md`: adapter S3 fail-closed, varredura fail-closed, metadados/tipos/validade tenant-scoped, UI e alertas, OCR somente após decisão. Upload de dados reais fica vedado até contrato, retenção/base legal e ambiente controlado.

## CTT-22 · storage/antimalware · 2026-12-13
- `backend/src/private-file-services.ts` implementa S3-compatible path-style SigV4 e ClamAV INSTREAM fail-closed, sem dependência nova. `config.ts`, `server.ts`, `app.ts` e rotas de arquivos de Produtos usam os adapters quando configurados; em `production`, bytes falham fechado sem storage privado, e upload também exige scanner. Filesystem local fica apenas para `development` sintético.
- Migration `0070_private_object_deletion_queue.sql` adiciona origem `storage_backend` e fila/outbox privada com RLS; funções estreitas `SECURITY DEFINER` reivindicam, concluem e reprogramam jobs. Worker processa somente chaves opacas enfileiradas, com retry exponencial e fechamento aguardado no shutdown. Backend typecheck Node 22.23.4 e `git diff --check` passaram.
- Limites: nenhuma migração/protocolo S3/clamd foi exercitado; não há configuração EasyPanel ou provedor; arquivos locais legados não são servidos em production e exigiriam migração verificada; CTT-22 continua AUSENTE (sem tabela/rotas/UI de documentos, tipos, validade/alertas ou OCR). Não usar dados reais.
- Próxima etapa: validar migration, SigV4/INSTREAM, worker e isolamento em stack descartável; depois implementar documentos tenant-scoped e UI, sem alterar servidor.

## CTT-22 · documentos locais para contato e empresa · 2026-12-13

- Implementados migration 0071, catálogo de tipos tenant-scoped com defaults Saúde/Negócios, rotas de documentos por contato/empresa, acesso protegido por `contact.sensitive.read`, uploads PDF/PNG/JPEG/WebP com assinatura verificada e scanner fail-closed em produção, download autenticado e exclusão com outbox. UI nos cards inclui validade e aviso visual.
- Verificação local descartável: migração/seed, DB checks 92/92, E2E API 2/2 (contato/empresa, permissão e isolamento), UI drawer 10/10, builds Node 22 e smoke dos cabeçalhos web; `git diff --check`. Evidência `docs/qa/CTT22-DOCUMENTS-QA-20261213.md`. Stack parada; volumes de QA preservados.
- CTT-22 muda de AUSENTE para PARCIAL. OCR/percentual e alertas agendados não estão ativos; storage/ClamAV de produção, retenção/base legal, migração de arquivos locais de Produtos e aceite da empresa continuam gates. Sem upload real, commit/push/deploy ou alteração do servidor.

## Regressão integrada com CTT-22 · 2026-12-13

O verificador local passou em Compose QA isolado: migrations/seed; DB 92/92; E2E 108 pass/0 fail/2 skips declarados (inclui CTT-22 contato/empresa 2/2); PRM-R10/D-31 1/1; UI CONV-39 7/7; BL-01 3/3; CONV-12 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; scan de logs 0. Evidência e hashes: `docs/qa/INTEGRATED-VERIFY-CTT22-20261213.md`, `artifacts/qa/20261213T071326Z/`. Imagens foram construídas no início da rodada; a execução final as reutilizou após timeout de DNS no registry. Stack temporária parada e volumes de QA preservados; `doctorsale-verify` permaneceu healthy. A suíte focal de UI CTT-22 está em `docs/qa/CTT22-DOCUMENTS-QA-20261213.md` (10/10). Isto não fecha aceite global, gaps aprovados ou gates externos; produção e GitHub não foram alterados.

## CTT-13 · foto manual e limite do proxy · 2026-12-13

Migration 0072, rotas privadas de foto manual e UI do drawer foram implementadas localmente. Um teste com PNG sintético acima de 32 KiB revelou que a regra Nginx da foto não correspondia; a regex foi corrigida para a rota de foto, com limite dedicado de 5 MiB. A suíte API via Nginx comprovou upload/leitura/substituição/remoção da foto e upload/download de documentos acima de 32 KiB. DB checks 96/96; E2E serial 109 pass, 0 fail, 2 skips declarados antes de uma falha isolada em jornada causada por fixture duplicada após reuso do banco já modificado; UI drawer 11/11. Evidência e detalhes em `docs/qa/CTT13-PHOTO-PROXY-QA-20261213.md`, capturas em `artifacts/qa/ctt13-photo-ui-20261213/`. Stack QA ctt13 parada com volumes preservados; nova stack QA não iniciou por esgotamento do pool Docker de redes. CTT-13 passa de AUSENTE a PARCIAL; sincronização de fotos de canal, contrato/provedor, retenção e gates de privacidade continuam abertos. CTT-22 segue parcial. Sem alteração em produção, GitHub ou serviços preexistentes.

## Verificação integrada limpa · 2026-12-13

A execução acima foi seguida por uma verificação completa e limpa em Node 22.23.4, PostgreSQL 16, imagens construídas do worktree atual e projeto Compose `doctorsale-qa-firstclient-20261213` exclusivo: migrations/seed idempotentes; db-checks 96/96; E2E 109 pass/0 fail/2 skips; PRM-R10/D-31 1/1; CONV-39 7/7; BL-01 3/3; CONV-12 1/1; logout 10 cenários; seed de produção recusado; persistência 1/1; readiness 503→200; scan de logs 0. CTT-13 foto e CTT-22 documentos acima de 32 KiB foram cobertos via proxy. Evidência `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md` e `artifacts/qa/20261213T083311Z/` (SHA256SUMS validado). Projeto QA parado, redes exclusivas removidas e volumes preservados; `doctorsale-verify` permaneceu saudável. Esta rodada limpa supersede o bloqueio temporário de rede relatado acima, mas não demonstra produção/EasyPanel nem fecha gates de privacidade, cliente, provedor, requisitos restantes ou go-live. Sem commit/push/deploy ou alteração em produção.

## Verificação integrada + regressão backend 0072 · 2026-12-13

A verificação limpa `artifacts/qa/20261213T083311Z/` passou 96/96 db-checks; E2E 109/0/2 skips; PRM-R10 1/1; CONV-39 7/7; BL-01 3/3; CONV-12 1/1; logout 10 cenários; seed de produção recusado; persistência 1/1; readiness 503→200 e log scan 0. Backend typecheck em Node 22.23.4 aprovado. Regressão backend isolada aplicou migrations 0001–0072: 870 contabilizados, 863 pass/0 fail/7 skips; focais opcionais de login throttle 8/8, runtime-role 17/17 em cluster sem papéis e bootstrap Master 15/15. Guardas negativas de release 18/18. `npm audit` dos lockfiles atuais retornou 0 vulnerabilidades em 2026-12-13; nenhuma instalação/atualização. Evidências: `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`, `docs/qa/BACKEND-REGRESSION-NODE22-0072-20261213.md`, `artifacts/qa/20261213T083311Z/` e `artifacts/qa/backend-regression-20261213/`, SHA-256 verificado. Containers/network QA foram encerrados/removidos nos nomes exatos; volumes QA integrados preservados; baseline `doctorsale-verify` healthy. Erro de runner em ensaio combinado de tests opcionais foi isolado e os focais foram repetidos em bancos apropriados. Sem servidor/GitHub/deploy; CTT-13/22 e prontidão global seguem parciais, com aceite de privacidade, empresa, provedores e go-live pendentes.

## D-07 · ensaio local de carga · 2026-12-13

O critério definido no plano (10 usuários por 15 minutos, p95 < 1 s e 5xx < 0,5%) passou em stack QA isolada: 10 contas sintéticas, 9.000 buscas somente de leitura, 901 s, todas HTTP 200, zero 5xx/timeout/outros erros; p95 agregado 30,7 ms. Roteiro, NDJSON e SHA256SUMS em `artifacts/qa/20261213T085157Z/`; relatório `docs/qa/D07-LOCAL-LOAD-QA-20261213.md`. Somente contêineres/redes da stack de carga foram removidos; seus volumes foram preservados e `doctorsale-verify` permaneceu healthy. Nenhum acesso/alteração em produção. O teste local de uma rota de leitura não equivale a SLA ou aceite em EasyPanel e não libera o primeiro cliente. GitHub refs seguem sem escrita; Orca atualizado e relido; Jira N/A por decisão.

## D-04 · inventário técnico de dados para primeiro cliente · 2026-12-13

Levantamento estático do worktree local (sem servidor) registra categorias, superfícies, fluxos externos observados, controles e lacunas de retenção em `docs/privacy/TECHNICAL-DATA-INVENTORY-FIRST-CUSTOMER.md`. Identifica conteúdo livre que pode conter dados de saúde, filas de e-mail sintéticas sem purga, ausência de política geral de retenção e dependências ainda não contratadas/configuradas. Corrigi `docs/operations/private-file-storage.md` para refletir os ensaios Garage/ClamAV, o estado real de CTT-22 e os limites de produção. Nenhum teste foi executado nesta atualização documental. A base legal, finalidade, retenção, subprocessadores, incidente, configuração EasyPanel e aceite continuam decisões da empresa/direção; não é parecer jurídico nem autorização de dados reais. Servidor, GitHub e serviços preexistentes intocados.

## Auditoria estática de permissões · 2026-12-13
- [x] Auditoria estática do catálogo: 65 chaves declaradas; 63 concessíveis e 2 indisponíveis (`dsp.approve_volume`, `products.export`). As 2 chaves sem referências de rota foram confirmadas como indisponíveis; contagem de referências não substitui revisão semântica de cada autorização.
- [x] Corrigida linha desatualizada de Produtos/Serviços no gap map: D-31 tornou `products.cost.view` concessível; `products.export` continua indisponível. Relatório BL-01 de 2026-12-12 permanece fotografia histórica D-24.
- [ ] BL-01/perfis continuam parciais: não existe matriz aprovada por cliente de perfil × ação/escopo, e perfis padrão além dos grants técnicos explicitamente decididos exigem configuração deliberada no onboarding. Não inferir acesso por nome do perfil nem promover propostas.
- [ ] Sem teste ou alteração de código nesta auditoria; sem deploy, servidor ou publicação.

## Recontagem atual do mapa de lacunas · 2026-12-13
- [x] Recalculei por faixa de IDs a seção 10.3 de `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, corrigindo totais desatualizados: REC §1 = 15 PRONTO, 88 PARCIAL, 27 AUSENTE, 69 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP; configurações §9 = 12 PARCIAL, 2 AUSENTE, 2 GATED e 1 PENDENTE; PERM/PRM-R/C = 9 PRONTO, 16 PARCIAL, 4 AUSENTE e 3 GATED. Total classificado: 273 IDs; linha agregada de mockup excluída.
- [ ] A contagem é mecânica sobre classificações registradas, não revisão de aceite item a item. As 88 parciais, 27 ausentes e 69 gated em REC §1 mostram que o produto ainda está longe do alvo de todos os requisitos aprovados.

## D-33 · exportação local do catálogo · 2026-12-13
- Implementada exportação CSV filtrada de Produtos e Serviços com tenant da sessão, dupla permissão, auditoria sem valores exportados, neutralização de fórmulas e dados sensíveis condicionados a grants próprios. `products.export` volta a ser concedível; `dsp.approve_volume` continua indisponível.
- Evidência focal: backend PostgreSQL 76/76, Produtos 25/25, E2E de custo/exportação 1/1, E2E geral 109 pass/0 fail/2 skips e `db-checks` 96/96. Typecheck backend e UI CONV-39 7/7 passaram. O verificador integrado não terminou todos os passos após o ajuste do harness; relatório `docs/qa/PRODUCT-EXPORT-D33-20261213.md`.
- Três projetos Compose exclusivamente de QA foram parados por nome; volumes de QA preservados. Nenhum serviço ou dado de produção foi tocado. Sem commit/push/deploy; GitHub permanece em main `d5cd6157` e branch feature `87c9186`.
- Produto ainda não está pronto para primeiro cliente: permanecem lacunas funcionais, aceite empresarial, privacidade/base legal, integrações/provedores e gates de release/go-live. Rotação, backup e responsável operacional continuam dispensados conforme orientação do usuário.

## D-34 · importação do catálogo · 2026-12-13
- Implementados CSV create-only e permissão concedível `products.import`; migration 0073. Prévia e validação integral antes de transação; categorias/famílias ativas existentes; custo, estoque e capacidade exportados são ignorados. Limites 1 MiB/500 itens; duplicidade recusa o arquivo todo.
- Corrigida resposta antes do commit nas rotas de criação/edição de categoria e família. Typecheck backend passou; testes `PRD-Import` 2/2 e Produtos 27/27; migration 0073 aplicada em PostgreSQL descartável; `git diff --check` passou. Relatório `docs/qa/PRODUCT-IMPORT-D34-20261213.md`.
- Build TypeScript/Vite do frontend e regressão integrada limpa passaram em Node 22 com migration 0073; o fluxo específico de importação também passou em Chrome headless 1/1 (prévia, cancelar e confirmar). Evidência final `artifacts/qa/20261213T105901Z/`, hashes verificados; cenário foi incorporado a `scripts/verify-local.sh`. D-34 não fecha Produtos/Serviços nem readiness; produção, serviços existentes e GitHub permanecem intocados.

## D-35 · consistência transacional em Produtos · 2026-12-13
- AST identificou respostas Fastify emitidas dentro de callbacks `withTenant`; corrigidas em categorias/famílias, exclusão de produto, regras de pagamento, políticas de desconto, teto de perfil, aprovação e simulador. `reply.send()` agora ocorre após o commit.
- Scanner AST final sem ocorrências; backend typecheck/build Node 22; `products.test.ts` + `products-rules.test.ts` 51/51; integração limpa 96 DB checks, E2E 109/0/2 skips, import browser 1/1 e demais focais passaram. Evidência `docs/qa/PRODUCT-TRANSACTION-REPLY-D35-20261213.md`, artefatos `artifacts/qa/20261213T110509Z/` com hashes.
- Stack e redes descartáveis encerradas; volumes preservados. Nenhum serviço de produção/local preexistente, servidor, GitHub ou deploy alterado. Prontidão do primeiro cliente segue aberta.

## PERM-04 · visão de Contatos/Empresas · 2026-12-13
- Implementação local de `contact_view` (`none/mine/group/all`), migration 0076, controles de grant e filtro em APIs diretas e superfícies indiretas; descrição/evidência em `docs/qa/PERM04-CONTACT-VIEW-QA-20261213.md`.
- Frontend build externo passou; backend supplemental typecheck passou com dependências reutilizadas e stub Argon2; teste sintético de política passou 19/19. Build Docker Node 22 passou.
- A integração inicial não iniciou por esgotamento do pool IPv4; a revalidação limpa posterior aplicou migration 0076 e testou mine/group/all, empresas e isolamento tenant em PostgreSQL e E2E. DB 96/96; E2E final 111/113 pass, 0 fail, 2 skips declarados. PERM-04 permanece PARCIAL somente até aceite de perfis/cliente e gates globais, não por falta de prova local. Evidência `docs/qa/PERM04-CONTACT-VIEW-QA-20261213.md`, `artifacts/qa/20261213T134203Z/`.
- QA foi parado pelo projeto exato, volumes preservados. Servidor, EasyPanel, serviços existentes, GitHub remoto e produção intocados; sem commit/push/deploy.
## Revalidação integrada de primeiro cliente · 2026-12-13

- [x] Suíte local isolada migrations 0001–0076: DB checks 96/96; E2E 111 pass / 0 fail / 2 skips declarados; CTT-27 UI 1/1; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; importação Produtos 1/1; CONV-12 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; varredura de logs 0. Inclui PERM-04 `none/mine/group/all` em PostgreSQL e E2E.
- [x] Corrigido tratamento de erro não capturado no carregamento de timeline/histórico de atendimento; fluxo CONV-12 UI/API passou sem erros de runtime.
- [x] Evidência `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`, artefatos finais `artifacts/qa/20261213T134203Z/`; stack encerrada sem apagar volumes. Mockup de referência preservado (SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`). `git diff --check` passou.
- [ ] Não declarar pronto para o primeiro cliente: permanecem gaps classificados PARCIAL/AUSENTE/GATED, aceites de produto e privacidade, contratos/validação de provedores e canais, operação de produção, aceite do cliente e autorização específica de go-live. Não houve ação no servidor, EasyPanel, outros serviços, GitHub remoto, commit, push ou deploy.

## CTT-27 · integração de operações de contato · 2026-12-13

- [x] Teste de API/PostgreSQL CTT-27 cobre importação atômica, prévia, duplicidade, permissões, exportação sem campos sensíveis com neutralização de fórmulas, lote de gerente/tag e associação/remoção em lista com revisão persistida.
- [x] Suíte integrada posterior: DB 96/96; E2E 111/113 pass, 0 fail, 2 skips declarados; demais fluxos D-31, CONV-39, BL-01, D-34, CONV-12, logout, persistência, readiness e logs aprovados. Evidência `docs/qa/CTT27-CONTACT-OPERATIONS-QA-20261213.md`, `artifacts/qa/20261213T134203Z/`.
- [x] CTT-27 passa a PRONTO local após smoke real de navegador desktop; aceite funcional do cliente e viewport móvel não estão nesta evidência. Prontidão global do primeiro cliente segue aberta pelos gates restantes.


## CTT-19 · Flows associados à empresa · 2026-12-13
- [x] `GET /api/flows` aceita `companyId`, exige `contact.read`, aplica UUID validado e composição AND, mantendo visibilidade e tenant. Ficha da empresa lista Flows com o mesmo escopo de permissões. Contrato em `docs/contracts/LOCAL-FLOWS.md`.
- [x] Build Docker API/web; typecheck frontend; UI sintética 6/6; API/PostgreSQL incluindo filtro, UUID inválido e tenant 6/6 na suíte FLW-18/CTT-19. Revalidação limpa: DB 96/96, E2E geral 111/113, 0 falhas e 2 skips declarados, readiness 503→200, log scan 0. Relatório `docs/qa/CTT19-COMPANY-FLOWS-QA-20261213.md` e integrado `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`; artefatos `artifacts/qa/20261213T140248Z/`.
- [x] CTT-19 atualizado para PRONTO local; CTT-23 ainda parcial por OCR/alertas/storage e outros gates. Stack QA parado com volumes preservados; redes QA compartilhadas apenas reutilizadas vazias.
- [ ] Prontidão do primeiro cliente permanece aberta por gaps aprovados e gates de cliente/privacidade/operação/provedores/go-live. Nenhum servidor/EasyPanel/serviço existente ou GitHub alterado; sem commit, push ou deploy.


## PERM-04 · correção de escopo da timeline · 2026-12-13
- [x] Corrigida a rota `GET /api/contacts/:id/timeline`: a consulta aplica `contactVisibilitySql` antes de ler eventos. Retornos fora do escopo são 404, alinhados ao card do contato.
- [x] E2E confirma `mine` próprio=200, colega=404 e `none`=404. Verificador completo limpo: DB 96/96, E2E 111/113 pass/0 fail/2 skips declarados, CTT-19 6/6, readiness 503→200, log scan 0. Evidência `docs/qa/PERM04-CONTACT-VIEW-QA-20261213.md`, `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`, `artifacts/qa/20261213T142011Z/`.
- [ ] PERM-04 permanece PARCIAL até aceite da matriz e visões dos outros módulos. Sem dados reais, alterações de servidor/EasyPanel/serviços/GitHub, commit, push ou deploy.

## PERM-04 · proteção contra vínculos fora do escopo · 2026-12-13
- [x] A revisão de autorização fechou lacunas em `saveProfessional` e criação/edição de Flows: uma empresa/contato invisível ao usuário não pode ser associado; a API retorna 404 sem revelar existência.
- [x] Regressões cobrindo vínculo em cadastro, criação e edição de Flow. A integração limpa passou DB 96/96; E2E 111/113 pass, 0 fail, 2 skips declarados; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 browser 1/1; CONV-12 1/1; logout 10; persistência 1/1; readiness 503→200; log scan 0. Evidência `artifacts/qa/20261213T142847Z/`.
- [ ] PERM-04 ainda requer aceite da matriz de perfis e escopos de outros módulos; primeiro cliente segue bloqueado pelos gates globais já registrados. QA local parado, volumes preservados; sem mudanças no servidor, serviços, GitHub remoto, commit, push ou deploy.

## PERM-04 · exportação e lote sob visão `mine` · 2026-12-13
- [x] E2E agora prova que exportação de contatos inclui apenas o contato do gerente e que tentativa de ação em lote sobre contato de outro gerente retorna 404.
- [x] A colisão de CPF sintético em fixture legada foi corrigida ampliando o identificador inválido de 4 para 8 dígitos aleatórios. Validação integrada limpa: DB 96/96, E2E 111/113 (2 skips declarados), CTT-19 6/6, focais concluídos, persistência, readiness 503→200 e logs 0. Evidência `artifacts/qa/20261213T143730Z/`.
- [ ] PERM-04 ainda permanece parcial; primeira empresa e go-live seguem sem aceite. QA encerrado, volumes preservados, produção e serviços remotos intocados.
## PRM-R4 · proteção do histórico de conversa a partir de Flow · 2026-12-13
- [x] Removido o título livre do Flow do rótulo do evento; detalhe/timeline de conversa ocultam origem sem `flow.view`. Timeline de Flow só devolve `conversationId` com `conv.view` e conversa visível pelo escopo. FLW-12 API/PostgreSQL cobre falta de cada grant e fora de escopo: 26/26.
- [x] QA local reconstruído, migrations 0001–0076: DB 96/96; E2E 111 pass/0 fail/2 skips declarados; CTT-19 6/6; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; CTT-27 1/1; logout 10; persistência 1/1; readiness 503→200; log scan 0. Evidência `docs/qa/PRMR4-HISTORY-SENSITIVE-QA-20261213.md`, artefatos `artifacts/qa/20261213T150949Z/`.
- [ ] PRM-R4 segue parcial: revisão dos outros eventos/campos de histórico e aceites ainda pendentes. Stack QA será encerrado preservando volumes. Nenhuma mudança em servidor/EasyPanel/serviços/GitHub; sem commit/push/deploy.

## CONV-09 / CTT-18 · fila preferencial · 2026-12-13
- Implementado localmente com migration 0077: cadastro/edição do contato, FK tenant, catálogo de filas por canal/fila visíveis, API sem enumeração de filas fora do escopo e histórico sem valores de fila. Inbound simulado segue BL-03: gerente ativo/autorizado, preferência compatível, fila padrão; gerente offline/pausado fica aguardando na fila compatível. Preferência inválida/incompatível recebe fallback explícito e auditoria genérica.
- Build API/web Node 22, frontend typecheck/build e db-checks 96/96 passaram. E2E focal final 9/9; integração atual `artifacts/qa/20261213T153530Z/`: E2E 111 pass/0 fail/2 skips declarados, focais CTT-19/D-31/CONV-39/BL-01/D-34/CONV-12, logout, persistência, readiness e logs aprovados.
- Relatório `docs/qa/CONV09-PREFERRED-QUEUE-QA-20261213.md`; mapa mantém CONV-09/CTT-18 PARCIAIS por falta de provedores inbound reais e aceite de cliente. Sub-redes privadas de QA explicitamente configuradas devido a exaustão do pool Docker local. QA será encerrado pelo projeto exato preservando volumes. Servidor, EasyPanel, demais serviços, GitHub remoto e produção não tocados; sem commit/push/deploy.
- Recontagem incremental após CONV-09: REC §1 = 16 PRONTO, 89 PARCIAL, 25 AUSENTE, 69 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP; mapa agregado (273 IDs) = 25 PRONTO, 117 PARCIAL, 31 AUSENTE, 74 GATED, 20 PENDENTE, 5 N/A e 1 MOCKUP. Classificação mecânica; requisitos reais por canal e aceite permanecem pendentes.

## PRM-R4 · escopo dos históricos de Contatos · 2026-12-13

Quatro endpoints de histórico de Contatos não aplicavam `contact_view` além do tenant. Corrigidos com `contactVisibilitySql` e adicionadas provas E2E para visão `mine` sobre contato de outro gerente e visão `none` sobre o próprio contato. Verificação local integrada migrations 0001–0077: db-checks 96/96; E2E 111 pass, zero falhas, dois skips declarados; focais/UI, persistência e readiness passaram; scan de logs 0. Evidência: `docs/qa/PRMR4-HISTORY-SCOPE-QA-20261213.md` e `artifacts/qa/20261213T154731Z/` (manifesto e SHA256SUMS). PRM-R4 continua parcial: resta inventariar todos os outros campos/eventos de histórico em todos os módulos. QA isolado encerrado por nome exato; volumes preservados. Produção, EasyPanel, outros serviços e GitHub não alterados; sem commit, push ou deploy.

## Revalidação final PRM-R4 · 2026-12-13

Corrigidos quatro históricos que ignoravam `contact_view`; texto livre de motivo de mudança de status agora é ocultado na timeline e no histórico sem `contact.sensitive.read`. A suíte de visão confirma `mine/none`, retorno 404 fora de escopo e ausência do marcador sensível sintético no corpo. Corrigido teste de persistência para ler o contato de inbound sob Master, independente do gerente do contato.

Execução limpa completa `scripts/verify-local.sh` em QA com migrations até 0077: DB 96/96; E2E 111 pass, 0 falhas, 2 skips declarados; focais/UI aprovados; persistência 1/1; seed recusado em `NODE_ENV=production`; readiness 503→200; scan de logs 0. Evidência `docs/qa/PRMR4-HISTORY-SCOPE-QA-20261213.md` e `artifacts/qa/20261213T160645Z/` com manifesto/SHA256SUMS. Projeto parado por nome exato, volumes preservados. PRM-R4 continua PARCIAL por inventário de históricos nos demais módulos; prontidão do primeiro cliente continua aberta. Nenhuma ação em servidor/EasyPanel/serviços/GitHub/commit/push/deploy.

## PRM-R4 · busca por texto no histórico de conversas · 2026-12-13

Corrigida autorização em `/api/contacts/:id/history`: tanto listagem normal quanto busca `q` agora validam `contact_view`, impedindo que histórico ou excertos de mensagens revelem contato fora de escopo. E2E cobre mine/none para contato próprio e peer nos dois modos. Verificador completo em stack limpa passou migrations 0001–0077, db-checks 96/96, E2E 111/113 (0 falhas, 2 skips declarados), focais/UI, persistência, seed guard, readiness 503→200 e log scan 0. Evidência final `docs/qa/PRMR4-HISTORY-SCOPE-QA-20261213.md` e `artifacts/qa/20261213T161326Z/` com manifesto/SHA256SUMS. QA encerrado por projeto exato, volumes preservados. PRM-R4 ainda parcial por inventário cross-module; sem alterações em produção, servidor, EasyPanel, outros serviços, GitHub, commit/push/deploy.

## Escopo das rotas de empresa · 2026-12-13

Corrigidas `GET/PATCH/DELETE /api/companies/:id` e `GET /api/companies/:id/timeline` para validar `contact_view`, mantendo o padrão já usado em listagem, vínculos e Flows. O E2E `contact-module-view` passou 1/1 dentro da rodada (marcador 32); fora de `mine`, ficha, contatos, timeline, edição e exclusão retornam 404, e o registro permanece intacto. Acesso em `group` também passou. A suíte de atividades passou 9/9 isoladamente. Duas execuções integradas não concluíram: a primeira parou na allowlist do nome de projeto; a segunda teve um teste intermitente de lembrete de atividade (resultado 110 pass, 1 fail, 2 skips), embora os db-checks tenham passado 96/96. Evidências e limites em `docs/qa/COMPANY-VIEW-SCOPE-20261213.md`, `artifacts/qa/20261213T162739Z/` e `artifacts/qa/20261213T163230Z/`. `git diff --check` e `sh -n` passaram. `npm run typecheck` local não executou (Node local 20, `tsc` ausente); build da imagem API/web passou. QA Compose removido pelo nome exato, volumes preservados. Nenhuma alteração em servidor/EasyPanel/serviços existentes/GitHub; sem commit/push/deploy. Prontidão do primeiro cliente continua aberta.

## CTT-21 · corrida entre scheduler e leitura de lembretes · 2026-12-13

`GET /api/notifications` agora aguarda o advisory lock da varredura concorrente antes de consultar a inbox; a varredura periódica continua não bloqueante. O bug intermitente de notificação ausente passou em três execuções E2E consecutivas. Build da API/web e E2E principal executados no Compose Node 22; db-checks 96/96; teste principal 111 pass/0 fail/2 skips. O verificador integrado não chegou ao final: sessão encerrou durante a UI CONV-39 (2 de 7 casos), sem sumário completo. Unit test novo do modo bloqueante ainda não rodou por dependências backend locais incompletas. Evidência sanitizada `docs/qa/ACTIVITY-REMINDER-SCHEDULER-RACE-QA-20261213.md`, `artifacts/qa/20261213T164046Z/` e hashes dos três reruns em `reminder-reruns/SHA256SUMS`. Projeto Compose QA encerrado por nome exato e volumes preservados. Sem alterações em servidor/EasyPanel/serviços/GitHub, sem commit/push/deploy. Prontidão global permanece aberta.

Tentativa adicional de integração limpa em 2026-12-13: configuração validada e imagens Node 22 construídas, mas o daemon Docker retornou `network … not found` durante a subida, antes dos testes. Projeto recém-criado foi encerrado pelo nome exato; volumes de QA preservados. Tentativa não conta como evidência de aplicação aprovada ou reprovada; foi superada pela revalidação integrada posterior abaixo.

**Revalidação posterior concluída:** `scripts/verify-local.sh` passou em stack exclusiva Node 22, migrations atuais: DB 96/96; E2E 111 pass/0 fail/2 skips; CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10 cenários PASS; CTT-27 1/1; seed guard production; persistência 1/1; readiness 503→200; log scan 0. SHA256SUMS válido em `artifacts/qa/20261213T165127Z/`. Stack encerrada por nome exato, volumes preservados. Isto supera o bloqueio da tentativa imediata anterior para os fluxos cobertos. Prontidão de primeiro cliente continua aberta por gaps/gates globais. Relatório `docs/qa/ACTIVITY-REMINDER-SCHEDULER-RACE-QA-20261213.md`.

Unit test isolado de CTT-21 executado em container temporário Node 22, com lockfile atual e diretório de origem somente leitura: 1/1 pass. A instalação ocorreu no filesystem efêmero do container; nenhuma dependência foi adicionada ao worktree. Registro no relatório CTT-21.


## FLW-19 · responsável padrão em modelos de processo · 2026-12-13

Implementado localmente: migration 0078 associa responsável padrão ativo do mesmo tenant apenas a modelos de processo; API permite configurar/limpar, valida tenant/estado e herda na criação sem responsável explícito. Override explícito segue sujeito a `flow.assign`; mudanças não reatribuem flows existentes. Se o padrão ficar inativo, a criação falha com 409 até correção. UI mostra seleção e pré-seleciona padrão. Contrato atualizado; FLW-19 permanece PARCIAL pelos demais gaps, inclusive D-02 e configuração abrangente.

Verificador integrado limpo `scripts/verify-local.sh`: DB 96/96; E2E 112 pass/0 fail/2 skips declarados; CONV-09/10 9/9; CTT-19 6/6; FLW-19 UI 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10 PASS; CTT-27 1/1; seed guard, persistência 1/1, readiness 503→200 e scan de logs 0. Evidência `artifacts/qa/20261213T172035Z/` e `docs/qa/FLW19-DEFAULT-RESPONSIBLE-QA-20261213.md`. Stack de QA removida por nome exato, volumes preservados. Servidor/EasyPanel/serviços/GitHub remoto sem alterações; sem commit/push/deploy. Prontidão para primeiro cliente segue aberta.


## CTT-28 · tags profissionais · 2026-12-13

Implementado localmente vínculo de tags `professional` separado de tags `contact` (migration 0079, FK composta tenant/tipo, RLS e grants mínimos). API exige permissões de Contatos existentes e aplica `contact_view` em leitura/escrita; auditoria guarda só contagem. UI mostra tags roxas no bloco Profissional do card e cabeçalho de Conversas. Teste E2E cobre tipo, tenant, acesso, inativação e visão `mine`; Chrome cobre card 12/12 e cabeçalho dentro da suíte de Conversas.

Verificação integrada limpa: DB 98/98; E2E 113 pass/0 fail/2 skips; focais CONV-09/10 9/9, CTT-19 6/6, FLW-19 1/1, D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CTT-27 1/1, CTT-28 UI 12/12, logout 10 cenários; persistência, seed guard, readiness 503→200 e scan de logs 0. Evidência `docs/qa/CTT28-PROFESSIONAL-TAGS-QA-20261213.md` e `artifacts/qa/20261213T175107Z/` (SHA256SUMS verificado). Compose QA encerrado por nome exato; volumes sintéticos preservados.

CTT-28 continua PARCIAL enquanto matriz de permissões por tipo (BL-01) não for resolvida e aceita. Sem alteração de servidor/EasyPanel/serviços/GitHub remoto, sem commit/push/deploy. Prontidão do primeiro cliente segue aberta.

## 2026-12-13 · CONV-40 local parcialmente implementado

Arquivos alterados: `backend/src/permissions.ts`, `backend/src/app.ts`, `backend/migrations/0081_conversation_bulk_close.sql`, `frontend/src/Atendimento.tsx`, contrato HTTP e mapa de lacunas. A operação exige `conv.close.bulk`, recebe 1–100 IDs com versões, exige mesma fila, valida escopo, estado e versão antes de mutar, fecha em uma transação e registra evento/auditoria por conversa. UI filtra por fila e confirma quantidade. Texto de fechamento não vazio é recusado com `provider_unavailable`; nenhum envio real/simulado. Não foi executado teste/build nesta fatia por restrição de trabalho vigente; migração/código aguardam validação automatizada e revisão. CONV-40 fica PARCIAL; pronto para primeiro cliente segue aberto. Nenhum deploy/alteração em EasyPanel/servidor/serviços/GitHub.


## CONV-40 e verificação local de primeiro cliente · 2026-12-13

CONV-40 passou validação API 2/2 e UI 2/2; teste CONV-01 de logout corrigido passou 10/10 e CTT-28 Chrome 12/12. Na stack fresca, db-checks 100/100, E2E 113 pass/0 fail/2 skips declarados, focais adicionais, persistência 1/1, seed guard production, readiness 503→200 e scan de logs 0. O script integrado excedeu o limite externo durante CTT-28 (exit 143); o restante foi concluído separadamente contra a mesma imagem, então não se afirma conclusão numa única execução. Relatório `docs/qa/CONV40-BULK-CLOSE-QA-20261213.md`. Compose QA exato parado e volumes sintéticos preservados.

Primeiro cliente permanece **não liberado**: gaps funcionais e gates de privacidade/jurídico, provedores/contratos, aceite do cliente, revisão operacional e autorização de go-live continuam abertos. Rotação de credenciais, backup externo e responsável permanecem fora do escopo conforme decisão do usuário. Sem servidor/EasyPanel/serviços existentes/produção/GitHub remoto alterados; sem commit, push ou deploy. Orca read-back desta atualização não foi possível: runtime/CLI não disponível nesta sessão. Jira N/A por decisão.
## PRM-R4 · subrecursos e importação por visão · 2026-12-14

Fotos, documentos, atividades, cartão e mutações de contatos/empresas verificam `contact_view`. Importação CSV exige `contact_view=all`; endpoint comum de opções omite `used`, mantendo o agregado em Configurações sob `access.view`. E2E mine cobre esses caminhos. Execução final em `artifacts/qa/20261214T034700Z/`: DB 102/102, E2E 114/116 (2 skips declarados), focais, persistência 1/1, readiness 503→200, scanner sensível 0 e SHA256SUMS válido. Relatório `docs/qa/PRM-R4-CONTACT-SUBRESOURCES-SCOPE-QA-20261214.md`. PRM-R4/PERM-04 e CTT-13/21/22 continuam parciais; `semantic_authorization_reviewed:false`. Sem deploy/alteração de produção/GitHub.

## Verificação externa somente leitura · 2026-12-14

Consultas HTTPS sem autenticação a `doctorsale.com.br` retornaram HTTP 200 para `/`, `/healthz`, `/api/health/live` e `/api/health/ready`; `/api/me` sem sessão retornou 401, como esperado. A página servida tem título `DoctorSale · MVP local (dados fictícios)` e meta `noindex`. As rotas de saúde indicam disponibilidade do processo e readiness básica do banco naquele instante, não prontidão funcional/operacional para clientes nem autorização para dados reais. Nenhuma alteração foi feita no servidor/EasyPanel.

## PRM-R4 · interleaving de escopo na finalização de documento · 2026-12-14

`contact-module-view.test.mjs` usa trigger temporário somente no PostgreSQL do projeto QA explícito para mudar o gerente do contato após o `INSERT` do documento. A resposta final foi 404, o documento não persistiu e a alteração sintética de gerente foi revertida; a função/trigger são removidos em `finally`. Integração completa `artifacts/qa/20261214T040037Z/`: DB 102/102, E2E 114/116 (2 skips declarados), focais/UI, seed recusado em produção, persistência 1/1, readiness 503→200, scan de logs 0; SHA256SUMS gerado e validado. Containers/redes `doctorsale-verify-authrace-20261214` removidos por nome exato; volumes sintéticos preservados. Limite: interleaving determinística na transação, não concorrência real durante gravação em storage externo. Checker continua `semantic_authorization_reviewed:false`; prontidão global não muda. Sem alteração em produção, servidor, EasyPanel, GitHub remoto, commit/push/deploy.

## Inventário de autorização por rota · 2026-12-14

Leitura AST sem dependência nova encontrou 247 registros em 45 fontes. Oito handlers não têm gate nominal explícito; cada caso foi classificado preliminarmente como health/login/redeem público, `/api/me` e catálogo de motivos autenticados ou notificação de checklist limitada ao destinatário. Helpers de email, dados sensíveis, Dashboards e permissões dinâmicas exigem inspeção além das chaves literais. Relatório `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`. Isto não conclui revisão semântica: checker continua false e deve haver reconciliação completa rota→requisito→perfil→escopo→teste negativo/positivo.

## Revisão de permissões em Dashboards e Flows · 2026-12-14

`flow.view_global` está marcado como indisponível em `backend/src/permissions.ts` e é ignorado pelos gates de `flows.ts` e `dashboards.ts`. Corrigi fixtures de Dashboard que ainda esperavam escopo global: agregação sintética agora usa `flow.view_group` com todos os agentes relevantes na equipe de teste. Adicionei casos negativos para Vendas, série e funil: usuário com grant global legado, sem equipe, recebe apenas agregados vazios de escopo próprio. Em `flows.test.ts`, consultas globais com permissão legada devem ser negadas; a sumarização usa escopo de grupo. Sintaxe TypeScript e `git diff --check` passaram. A suíte Node do backend não foi executada nesta rodada porque as dependências locais estão ausentes e a instrução do projeto proíbe instalá-las sem ordem específica. CI precisa confirmar esses testes antes de qualquer release. Nenhuma alteração na semântica de permissões em produção. Primeiro cliente permanece NÃO LIBERADO.

## PRM-R6 · proteção de grupos Equipe · 2026-12-14

Revisão focal confirmou que a administração de grupos Equipe pode ampliar a visibilidade de contatos para perfis `contact_view=group`. Restrição local: somente Master ou ator com `contact_view=all` pode salvar grupos com `isEquipe=true`; a remoção da condição Equipe permanece permitida como redução de acesso. Testes Fastify de rota 42/42 e typecheck executados com Node 22 descartável passaram. A integração PostgreSQL correspondente está reconciliada na subseção abaixo. PRM-R6 e revisão semântica global permanecem parciais; o primeiro cliente continua NÃO LIBERADO. Nenhum serviço existente ou ambiente de produção foi tocado.

### Verificação PostgreSQL da regra Equipe · 2026-12-14 BRT

Integração local com PostgreSQL 16 e `doctorsale_app` passou 12/12 após incluir prova de criação negada para gestor mine, criação permitida para Master e negação de expansão de membros sem escrita. A primeira repetição identificou que o hook de cleanup precisava apagar `access_groups`; corrigi a ordem, removi os dois tenants sintéticos órfãos identificados e confirmei zero restantes. Repetição final sem falhas de hook; evidência e hashes em `artifacts/qa/20261215-prm-r6-team-postgres-case/README.md`. A API/DB QA permaneceu saudável; runner transitório removido. Isso fecha a lacuna de teste específica, mas não PRM-R6, revisão semântica global ou prontidão de primeiro cliente.

## Verificação integrada de prontidão local · 2026-12-14

`scripts/verify-local.sh` completou em stack Compose exclusiva, Node 22 e PostgreSQL 16: imagens API/web, migrations 0001–0085, DB checks 102/102, E2E 114/116 (dois skips declarados, zero falhas), focais de UI/API, seed recusado em `production`, persistência 1/1, readiness 503→200 e scan de logs 0. Manifesto de 89 arquivos validado em `artifacts/qa/20261214T085429Z/SHA256SUMS`; resumo em `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-FINAL-20261214.md`. Apenas os containers dessa stack foram parados; volumes sintéticos preservados e comparação de containers locais não mostrou mudanças fora do projeto QA.

O check de referências continua `semantic_authorization_reviewed:false`. O mapa registra 90 itens REC §1 PARCIAL, 21 AUSENTE e 71 GATED; gaps e gates externos (privacidade/base legal/retensão, provedores e e-mail, aceite do cliente, homologação operacional e autorização de go-live) impedem liberar o primeiro cliente. A execução pública mais recente do GitHub Actions foi CI #16 bem-sucedida em `a29683f` (12/12); o branch remoto está em `87c9186` (`[skip ci]`) e o worktree corrente contém alterações locais sem execução oficial. Sem alteração de produção, servidor, EasyPanel, DNS, banco, credenciais, outros serviços ou GitHub remoto; sem commit/push/deploy. As dispensas de rotação de credenciais, backup externo e designação de responsável permanecem conforme decisão do usuário.

### Reexecução após correções focais · 2026-12-14

O resultado acima foi sucedido por `artifacts/qa/20261214T091757Z/`, validado por SHA256SUMS: Compose isolado, DB checks 102/102, E2E 114 pass/0 fail/2 skips, CTT-28 12/12, focais do script aprovados, seed guard, persistência 1/1, readiness 503→200 e log scan 0. A stack `doctorsale-firstclient-release2-20261214` foi parada por nome exato; volumes sintéticos preservados e snapshot dos demais containers não mudou. Correção focal de auto-bloqueio em perfil, typecheck/build e access-routes 43/43 estão em `docs/qa/ACCESS-ADMIN-SELF-LOCKOUT-QA-20261214.md`. Revisão semântica global continua false; o primeiro cliente segue NÃO LIBERADO por CI oficial, gaps funcionais e gates externos. Sem escrita em produção, servidor, EasyPanel, DNS, banco, credenciais, GitHub remoto, commit, push, merge ou deploy.

### Rechecagem de advisories dos lockfiles · 2026-12-14

Em Node 22 descartável, `npm audit` e `npm audit --omit=dev --audit-level=high` passaram em backend e frontend, todos com zero vulnerabilidades conhecidas pelo registry. JSON/lockfiles só leitura; nenhuma dependência alterada. Logs e SHA256SUMS em `artifacts/qa/20261214T093500Z-npm-audit/`, relatório em `docs/qa/DEPENDENCY-AUDIT-20261213.md`. Isto não substitui SBOM, scanner de imagens, CI GitHub ou teste de segurança externo; primeiro cliente segue não liberado.

### Reconfirmação do deploy público e do Compose · 2026-12-14

GETs públicos sem sessão: `/`, `/healthz`, `/api/health/live`, `/api/health/ready` 200 e `/api/me` 401; a página permanece `noindex` e identificada como MVP local/dados fictícios; schema público continua `0058_dsp_campaign_permanent_gate`. `sh deploy/easypanel/validate-compose.sh` passou 33 verificações estáticas no worktree, sem build/deploy. O serviço ainda não corresponde às migrations locais 0001–0085. Nenhuma alteração no servidor/EasyPanel.

### Cobertura do gate GET de canais · 2026-12-14

`GET /api/settings/channels` agora tem regressão PostgreSQL para negação sem grants e acesso isolado com cada grant OR; 20/20 na suíte `backend/test/channels.test.ts`, incluindo verificação de não vazamento em 403. TAP e manifesto em `artifacts/qa/20261214T095000Z-channels-get/`. Runner e DB sintético parados; volume preservado, nenhum outro container alterado. A revisão semântica completa permanece aberta.

### Escopo de leitura das configurações de canais · 2026-12-14

Revisão da rota encontrou leitura de todos os canais/filas do tenant apesar de mutações respeitarem `channelIds`/`queueIds`. A API agora limita ambas as listas ao escopo e fornece cabeçalho mínimo para fila acessível cujo canal não está no escopo; frontend oculta os controles do canal. PostgreSQL focal 20/20; typecheck/build backend e build frontend passaram em Node 22. Relatório e hashes: `docs/qa/CHANNELS-QUEUES-SCOPE-READ-QA-20261214.md`. Listas de usuários/grupos e settings organizacionais de distribuição seguem como revisão separada; `semantic_authorization_reviewed:false` permanece.

Recheck adicional mascara `default_queue_id` fora do escopo e permite salvar outros campos sem remover a associação; PATCH também mascara o ID de resposta. Repetição PostgreSQL/schema 0085: 20/20; typecheck/build backend e frontend repetidos em Node 22. Evidência atualizada no relatório de QA.

### Escopo de usuários e distribuição em canais · 2026-12-14

Revisão complementar filtrou nomes de usuários/grupos fora do escopo e retirou configurações globais de distribuição para perfil que só tem `channels.manage`. Alteração de grupo de distribuição agora exige escopo integral; atualização de capacidades rejeita usuários ocultos e preserva overrides fora do escopo. PostgreSQL 16/schema 0085: 22/22; typecheck/build backend e frontend passaram. Relatório `docs/qa/CHANNELS-QUEUES-SCOPE-READ-QA-20261214.md`, evidência final `artifacts/qa/20261214T101800Z-settings-owner-scope-final/` e builds `artifacts/qa/20261214T101900Z-owner-scope-build/`. Revisão global, CI oficial e gates externos seguem abertos; primeiro cliente não liberado.

### Recheck de outliers na autorização por rota · 2026-12-14

AST atual reconfirmou 247 rotas em 45 fontes. Quatro sem `requireAuth` são health/login/redeem esperadas. Sete handlers autenticados sem `need()` literal foram revistos: `/api/me` próprio; settings/channels com gate manual channels.manage OR queues.manage; checklist Flow só pelo destinatário da atribuição atual; notificações por tenant/destinatário; flow-tasks limitado a `flow.view`, responsável/criador e escopo. Implementação e testes negativos/positivos focais não mostraram falha nova. Registro `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`. Isso não conclui rota→requisito integral; checker semântico global continua false.

### C-10 · precedência configurada de horários · 2026-12-14

Extraí `resolveEffectiveHours` para tornar explícita no payload da API a precedência canal > fila > geral, com herança quando os níveis superiores são nulos. Teste direcionado em Node 22 passou 1/1 e typecheck passou; evidência/hash em `artifacts/qa/20261214T102200Z-hours-precedence/`. A decisão final da PROP §5 C-10 confirma essa ordem e substitui a sugestão original de fila primeiro. C-10 fica PRONTO localmente; enforcement de horário/mensagens por provedores reais pertence a CONV-03 e continua gated.

### C-09 · capacidades da distribuição · 2026-12-14

Teste PostgreSQL 16/schema 0085 passou 1/1: capacidade global, exceção individual que prevalece, fila quando todos atingem seus tetos e distribuição contínua sem teto global/individual. Typecheck Node 22 aprovado; evidência/hash `artifacts/qa/20261214T103000Z-c09-capacity/`. C-09 foi reclassificado como PRONTO local na matriz. A regra foi exercitada no distribuidor local; não valida integração de canal externo nem prontidão geral do cliente.

### C-16 · aviso de integração não oficial · 2026-12-14

A linha Z-API mostra selo acessível “Não oficial” e alerta informativo, sem ação para ativar/conectar. Chrome headless com API sintética passou 1/1 e build frontend Node 22 passou. C-16 fica PRONTO localmente; integração e homologação real permanecem GATED por BL-08. Evidência `docs/qa/ZAPI-NONOFFICIAL-BADGE-QA-20261214.md`, artefatos e hashes em `artifacts/qa/20261214T104500Z-c16-zapi-ui/`. Sem alteração em servidor/EasyPanel/GitHub remoto.

### Grants indisponíveis · revisão estática de callsites · 2026-12-14

Conferi os 15 grants marcados indisponíveis: rotas via `need()` aplicam `assertPermissionAvailable`; os helpers específicos de Flows/Dashboards também ignoram grants indisponíveis; `dsp.approve_volume` não tem ação executável. Não apareceu bypass por grant legado nos callsites examinados. Registro `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`. Isto não conclui autorização rota→requisito→campo→escopo dos 247 handlers; checker global continua `semantic_authorization_reviewed:false` e nenhum item de proposta foi promovido.

### PRM-R1/R2 · metadados de recursos na administração · 2026-12-14

`GET /api/access/resources` agora limita nomes/IDs de canais e filas ao escopo efetivo do ator; `channels.view_all` e `queues.view_all` ampliam apenas seu próprio conjunto. A suíte sintética `access-routes.test.ts` passou 44/44 e typecheck Node 22 passou; evidência `docs/qa/PRM-R1-R2-ACCESS-RESOURCE-SCOPE-QA-20261214.md`, hashes em `artifacts/qa/20261214T111000Z-access-resource-scope/`. PRM-R1/R2 seguem PRONTO apenas no critério local verificado; revisão global e primeiro cliente seguem abertos.

### CTT-18 / CONV-10 · permissão própria para gerente de contas · 2026-12-14

Implementei localmente a decisão delegada `contact.manager.edit`: grants padrões somente para Master/Administrador, listas de usuários e atribuições limitadas por tenant/visão, endpoints próprios de alteração sem `contact.write`, auditoria/histórico e controles de UI. Revalidação integrada no QA isolado: PostgreSQL 102/102; E2E 115 aprovados/0 falhas/2 skips; persistência 1/1; readiness 503/200; scan sensível 0. Suíte backend Node 22 em grupos: 903 aprovados/0 falhas/7 skips; os casos específicos de throttle foram executados à parte e passaram 8/8. Typecheck backend, build frontend e checker estático passaram. A rodada inicial revelou três falhas de fixture/integração, corrigidas localmente; migração 0087 amplia o histórico de contato. Registro e evidências em `docs/qa/CTT18-MANAGER-PERMISSION-QA-20261214.md` e `artifacts/qa/20261214T112453Z/`. CTT-18/CONV-10 e prontidão do primeiro cliente continuam abertos; auditoria semântica global e gates externos/aceite permanecem. Nenhuma migração foi aplicada a servidor; sem deploy, push ou alteração de serviços externos.


### Regressão de escopo em mutações de Contatos · 2026-12-14

Corrigidos os endpoints de consentimento de marketing e remoção do marcador de primeiro contato: ambos agora aplicam `contact_view` na linha bloqueada antes de ler ou alterar estado. Teste PERM-04 verifica sucesso no contato próprio e 404 sem efeitos em contato fora do escopo. A verificação integrada isolada passou: DB 102/102, E2E 115/0/2 skips, persistência 1/1, readiness 503/200 e scan sensível 0; evidência `artifacts/qa/20261214T114805Z/` e relatório `docs/qa/CONTACT-MUTATION-SCOPE-QA-20261214.md`. Contêineres exclusivos parados e volumes sintéticos retidos. Correção local não fecha a revisão semântica de 247 rotas nem autoriza cliente; sem alterações remotas ou no servidor.


### Rotas de mensagem/entrega · revisão focal · 2026-12-14

Revisadas as rotas de saída, entrada simulada, status de entrega e retry. A evidência Node 22 da rodada completa (`artifacts/qa/20261214T112453Z/backend-node22-batch-6.tap`) confirma autorização, tenant/visibilidade, estado/atribuição, citações da mesma conversa e recusa de produção sem efeitos. Nenhum bypass encontrado nesta amostra. Saída real segue indisponível por ausência de provedor homologado; o primeiro cliente que depende de mensagens reais permanece bloqueado. Relatório `docs/qa/CONVERSATION-OUTBOUND-SECURITY-QA-20261214.md`.


### CI oficial · primeira publicação da branch local · 2026-12-14

Commit `cb7f78b6f63d5ed11e2974f11a27b133ea040581` foi enviado à branch `codex/prod-readiness-local` para execução oficial do pipeline; `main` não foi alterada. CI run 17 (GitHub) passou secret scan, imagens OCI/SBOM e Compose guards; frontend build passou, mas teste de wiring tinha expectativa textual desatualizada; o job backend apontou o teste runtime-config-hardening ao banco principal em vez do PostgreSQL descartável. Ajustei a asserção para o texto real de leitura e o URL de teste para o serviço descartável em `127.0.0.1:5433/postgres`. Frontend wiring local passou 14/14; a execução atualizada do CI ainda precisa validar os dois ajustes. Sem merge, deploy ou alteração no servidor/EasyPanel/outros serviços.


### Resultado do CI oficial atualizado · 2026-12-14

A correção do teste frontend e o isolamento do teste de papel de banco passaram no GitHub Actions, run 18, commit `e6c1c0e940a87b6489135a36b88e599e0076231a`: Backend Node 22/PostgreSQL 16 941/941; Frontend 14/14; npm audit backend/frontend 0 vulnerabilidades; secret scan, build OCI com SBOM e guardas Compose EasyPanel passaram. Esta evidência é da branch `codex/prod-readiness-local`; ainda não há merge para `main` nem deploy. A prontidão do primeiro cliente permanece aberta por gaps aprovados, mensagens/provedores reais, auditoria semântica global e gates de privacidade/aceite/operação/go-live.


### CI do HEAD documental confirmado · 2026-12-14

Run 19 passou no commit `f1dd85914b421a44869efaaa370a1a850fd6e0f3`; todos os jobs do workflow CI concluíram com sucesso. Como o commit só registra o resultado do run 18, isto confirma que a reconciliação documental também está verde. O branch segue sem merge; nenhum deploy ou servidor foi alterado.


### CI oficial · HEAD d61a7bb · run 20 · 2026-12-14

Run 20 passou integralmente no commit `d61a7bb8b73785036685189f450be9cb3ecc0931`: Backend Node 22/PostgreSQL 16, Frontend, secret scanning, builds OCI/SBOM e guardas estáticos EasyPanel concluídos com sucesso. Este HEAD só reconcilia os registros do run 19; não houve mudança de produto nesta etapa. Branch `codex/prod-readiness-local` segue sem integração em `main`, sem deploy e sem alteração em servidor/EasyPanel/outros serviços. Primeiro cliente continua NÃO LIBERADO pelos gaps já listados acima.


## ClamAV · resposta INSTREAM limitada · 2026-12-14

Encontrei resposta TCP do daemon acumulada sem limite. O adapter agora encerra conexão acima de 1 KiB; teste Node 22 aceita `OK`, rejeita `FOUND` e recusa resposta sintética de 2 KiB sem NUL (3/3); typecheck e `git diff --check` passaram. Relatório `docs/qa/CLAMAV-RESPONSE-BOUND-QA-20261214.md`. Build/test em container Node 22 efêmero, código montado somente leitura e rede isolada. Isso não valida ClamAV/storage comercial nem fecha CTT-22: fornecedor, operação, retenção/base legal, migração de arquivos e privacidade seguem abertos. Sem produção/EasyPanel/deploy.

### CI oficial · hardening ClamAV · run 22

Commit `3f59159a9cd4771b0f692d77c1739f1c37587097` passou todos os jobs: backend Node 22/PostgreSQL 16 (944/944), frontend, secret scan, OCI/SBOM e EasyPanel Compose guards. Isto valida o hardening local do parser; não homologa provedor ou runtime e não fecha CTT-22/PRD-05 nem o gate global do primeiro cliente.
## CTT-22 · concorrência no upload de documentos privados · 2026-12-14

- O upload mantém o lock do contato/empresa durante a finalização e confirma que o tipo documental segue ativo. Se falhar em S3, agenda a remoção do objeto e descarta a metadata pendente; sweeper segue como recuperação de crash.
- Teste Fastify com fake S3/DB 2/2 cobriu falha parcial de `put` e tipo desativado durante finalização; nos dois casos verifica fila da chave e remoção apenas da metadata `pending`. Typecheck passou; o teste unitário usa doubles.
- Integração CI com PostgreSQL real e S3 falso passou 2/2, inclusive processamento da fila pelo worker e limpeza do tenant sintético. CI run 49301528248 passou cinco jobs no commit `903f0df1810a2c1f0f826a49b4f02aacf54ef7c5`: backend 948/948, frontend 14/14, secret scan, OCI/SBOM e Compose guards. O provider S3 real continua sem validação.
- `scripts/verify-local.sh`: DB 102/102; E2E 115 pass, 0 fail, 2 skips declarados; caso concorrente real via duas conexões PostgreSQL confirmou HTTP 201 antes da troca concorrente de gerente. Readiness 503→200 e scan de logs sensíveis 0. Relatório `docs/qa/CONTACT-DOCUMENT-OWNER-LOCK-QA-20261214.md`; artefatos `artifacts/qa/20261214T131639Z/`.
- CI GitHub run 49296533641 passou os cinco jobs no commit `3bb9c1466fa473b9de845093d483fc86bce48378`: backend 944/944, frontend 14/14, secret scan, OCI/SBOM e Compose guards.
- CI GitHub run 49298357399 passou os cinco jobs no commit `f5d6da0a07d08676574b4e62a55b3a257831b1c8`, incluindo os novos testes de compensação S3: backend 946/946, frontend 14/14, secret scan, OCI/SBOM e Compose guards.
- Limite: caminho de objeto S3 sem teste de integração nesta rodada; interleaving único, não stress. CTT-22 permanece PARCIAL; primeiro cliente NÃO LIBERADO. Sem servidor/EasyPanel/produção/outros serviços.

## Errata do mapa CTT-22 · 2026-12-14

- Corrigida a frase inicial de `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` que dizia que S3 não tinha integração nesta rodada. A evidência atual é PostgreSQL real + S3 compatível falso (CI 49301528248); fornecedor comercial real continua sem validação. CTT-22 permanece PARCIAL.

## Revisão semântica focal · leitura de conversas · PRM-R1/R2/R4 · 2026-12-14

A inspeção estática de lista, detalhe e timeline confirmou o gate comum `conv.view` + `visibility()` (tenant, canal, fila, visão e ocultação) antes da leitura de eventos/mensagens. Os E2E registrados cobrem fila, canal e tenant; última regressão integrada documentada passou 114/116, com 2 skips declarados. Sem falha encontrada nesta família. Busca, exportação, contadores, mutações e demais handlers permanecem fora desta revisão; auditoria global continua `false`. Evidência atualizada em `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`.

## Revisão focal de mutações de Conversas · PRM-R1/R2 · 2026-12-14

Inspeção estática de aceitar, responder/simular entrada, entrega/reenvio simulado, prévia/encerramento individual, encerramento em lote e encerramento na fila: os handlers aplicam `visibility()` em leitura/mutação bloqueada e exigem grants específicos; fechamento em lote valida todo o conjunto visível antes de mutar. Não encontrei bypass nesta família. Envio externo permanece fail-closed sem provedor. Não cobre requisição/transferência/pendências/tags/Flow nem encerra a revisão global. Inventário semântico atualizado; `semantic_authorization_reviewed:false` permanece.

## Revisão focal · transferência e Pendentes · 2026-12-14

Transferência exige grant, conversa visível/atribuída e destino com perfil, visão, `conv.view` e acesso ao canal/fila (ou fila ativa no mesmo canal). A transação preserva visibilidade do destino e oculta o protocolo do remetente. E2E cobre destino, 404 ao remetente, histórico sem protocolo e destino inválido. Pendentes aplica o filtro `visibility()` e serializa retomada; integração cobre permissões, owner, canal/fila/tenant e corrida 200/409. Não foi identificado bypass nas rotas revisadas. Busca/exportações, notificações ao destino, cross-channel e concorrência de alteração de grants não foram certificados; CONV-11 parcial e revisão global false. Inventário semântico atualizado.

## Minimização de consulta no card de Contato · PRM-R10 · 2026-12-14

Corrigido `GET /api/contacts/:id`: sem `contact.sensitive.read`, o SQL deixa de selecionar nascimento/CPF/dados clínicos/observações e não junta as tabelas sensíveis; a API continua devolvendo campos nulos como antes. Com grant, a leitura segue habilitada. Suíte focal Node 22 21/21 e backend typecheck passaram. Detalhes e limites em `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`; restante da auditoria global continua aberto.

## Minimização em exportação de Contatos · PRM-R10 · 2026-12-14

Corrigido `POST /api/contacts/export.csv`: uma exportação sem filtro de convênio não junta mais `contact_sensitive`; o JOIN/predicado sensível só é incluído com filtro, e esse filtro exige `contact.sensitive.read` antes da consulta. Suíte focal de Contatos passou 24/24 em Node 22 e backend typecheck passou. Payload CSV inalterado. Inventário semântico atualizado; revisão global permanece incompleta.

## Revisão focal CTT-23 · isolamento de contatos vinculados · 2026-12-14

A leitura estática de cartão, lista paginada e timeline de empresa confirmou filtros de `contact_view` tanto nos contatos/atividades quanto na âncora do cursor; sem `contact.sensitive.read`, a timeline não consulta atividades. A cobertura existente não tinha cenário de empresa visível com contato vinculado fora do escopo. Acrescentei esse caso ao E2E PERM-04 para verificar omissão no cartão e endpoint paginado; **pendente executar no QA explícito**, portanto sem alegação de aprovação. Não encontrei bypass nesta leitura. Auditoria semântica global permanece `false`; sem alteração de produção.

A execução focal do caso novo foi tentada no stack identificado `doctorsale-firstclient-authz2-20261214`; login Master sintético recebeu 403 antes do cenário, pois o seed de credencial do stack difere do checkout. Não repeti login nem troquei senha. O caso permanece não validado; erro pode contar no throttle sintético. Nenhum registro de negócio foi criado por essa tentativa.

### CI do caso de regressão CTT-23 · 2026-12-14

GitHub Actions run `49311036103` passou nos cinco jobs no commit `0361ed0e976b7e3c3522f383b3b97ee35e444224` (backend Node 22/PostgreSQL 16, frontend, secret scan, OCI/SBOM e guards EasyPanel). O workflow não executa `tests/e2e/contact-module-view.test.mjs`; o caso novo continua pendente devido ao login 403 no stack QA preexistente. `origin/main` continua `d5cd61570f767356c6ba91e914e8f789c7cc897e`; sem PR/merge/deploy e sem mudança de servidor.

## PRM-R10 · consulta de similaridade sem leitura de CPF · 2026-12-14

`findSimilarContacts` fazia JOIN a `contact_sensitive` sem que CPF fosse necessário. Agora o SQL só inclui JOIN/coluna/filtro/ordenação de CPF com `contact.sensitive.read` e CPF enviado. Focal `backend/test/contact-search.test.ts` 26/26 e typecheck Node 22 passaram em container sem rede e bind mount somente leitura; host Node 20 abortou com SIGSEGV, sem resultados, por isso não foi usado como evidência. Evidência atual é a suíte focal e o commit subsequente; PRM-R10 e auditoria semântica global continuam parciais. CTT-23 novo E2E de empresa visível/contato oculto segue pendente por conflito de seed no stack QA preexistente.

### PRM-R10 · consulta de conflito em criação · 2026-12-14

A revisão do `catch` de violação de unicidade em `POST /api/contacts` encontrou outro LEFT JOIN incondicional a `contact_sensitive`. Agora JOIN/CPF só aparecem quando CPF foi enviado após passar o gate `contact.sensitive.read`; placeholders da busca de e-mail continuam consistentes sem CPF. Testes Fastify com DB fake cobrem conflito sem CPF e a preservação do caso com CPF autorizado. A suíte `contact-search.test.ts` passou 28/28 em Node 22 e typecheck passou. CI do commit base `4d8b448` passou no run 49312539286; a alteração de conflito está em commit posterior e aguarda seu CI. PRM-R10 global e auditoria semântica continuam incompletos.

### PRM-R10 · busca paginada de contatos · 2026-12-14

`contactSearchPage` juntava `contact_sensitive` para qualquer busca, mesmo sem permissão. Agora o FROM inclui a tabela somente para convênio/ordenação autorizada ou busca direta por CPF com grant. Busca comum sem grant não menciona `contact_sensitive` nem `cpf_digits`; CPF em busca textual usa EXISTS condicional quando autorizado. Suíte focal `contact-search.test.ts` passou 30/30; backend typecheck passou em Node 22, container sem rede e bind mount read-only. PRM-R10 global continua parcial; auditoria semântica dos 247 handlers segue aberta.

### PRM-R10 · regressão final de busca de Contatos · 2026-12-14

Corrigidos dois defeitos de SQL introduzidos pela minimização de dados: o ramo autorizado a pesquisar CPF mantém o bind booleano tipado e o ramo sem grant não referencia alias de tabela sensível ausente. Teste focal 31/31 Node 22 e typecheck aprovados. `scripts/verify-local.sh` completo passou em projeto QA exclusivo: DB 102/102; E2E principal 115/0/2 skips declarados; E2E adicional 1/1 e todos os demais grupos; seed produção recusado; persistência; readiness 503→200; scan de logs sensíveis 0. Cinco arquivos focais E2E 6/6. Evidência `docs/qa/CONTACT-SEARCH-MINIMIZATION-QA-20261214.md`, artefatos `artifacts/qa/20261214T145949Z/`. Commit `6e878c0f52aa299592ee0a8408510fc5d324fae7` enviado à branch local; CI run 49316694325 pendente neste registro. PRM-R10 global, revisão semântica e gates externos/clientes permanecem abertos; primeiro cliente NÃO LIBERADO. Sem deploy/alteração de servidor.

### Errata CI · verificação da correção PRM-R10 · 2026-12-14

O run 49316694325 do commit de código `6e878c0f52aa299592ee0a8408510fc5d324fae7` foi cancelado porque o GitHub iniciou o run do commit documental posterior. O run 49316920314 passou os cinco jobs no HEAD `06d6945be2006f46afb7816cbc88b2c0b2b20821`, incluindo o mesmo código: backend Node 22/PostgreSQL 16, frontend, secret scan, builds OCI/SBOM e guards Compose. Portanto CI está verde para código e documentação registrados. Main continua d5cd615; sem PR/merge/deploy. Primeiro cliente continua NÃO LIBERADO pelos gates funcionais, semânticos, legais/privacidade, provedores, aceite e go-live abertos.

### CI final · HEAD de prontidão · 2026-12-14

GitHub Actions run 49317956361 concluiu success no HEAD `b7a388daa4ad3c8872e59632e33f10e3c37fcb44`; os cinco jobs passaram: backend Node 22/PostgreSQL 16 (960/960), frontend, secret scan, imagens OCI/SBOM e Compose guards. `origin/main` continua d5cd615; a branch segue sem PR/merge/deploy. Resultado confirma qualidade do commit e evidências QA, não liberação do primeiro cliente. Gates de produto, semântica global, privacidade, fornecedores, aceite e go-live permanecem abertos; produção/EasyPanel/serviços intocados.

### CI completo da reconciliação final · 2026-12-14

Run 49317956361 passou no commit `b7a388daa4ad3c8872e59632e33f10e3c37fcb44`: backend Node22/PostgreSQL16 960/960 e frontend, secret scan, OCI/SBOM e Compose guards verdes. Esta é a última ponta de CI pendente desta rodada. Nenhuma integração a `main`, PR, deploy ou alteração no servidor. Cliente inicial segue bloqueado pelos gates explicitados no gap map.

### PR de revisão · branch completa e recuperação Master · 2026-12-14

PR draft #1 foi aberto da branch `codex/prod-readiness-local` para `main`: https://github.com/adriano2bx/doctorsale/pull/1. A diferença agrega 56 commits/285 arquivos; por isso está em rascunho para revisão, sem merge. CI da HEAD 576ce470 passou integralmente (run 49318615809, backend 960/960 e quatro jobs adicionais); CI de PR 49320137263 iniciou ao abrir o PR. O procedimento `reset-master-password` do branch é uma operação one-shot de recuperação, não está implantado e não foi executado. A conta de produção não pode ser recuperada sem o limite existente de não alterar o servidor. CTT-23 passou na rodada isolada 115/0/2 skips; relatório/inventário corrigidos. Main segue d5cd615; cliente não liberado por gaps de produto, revisão semântica, privacidade, provedores, aceite e go-live.

### Revisão focal de tarefas de Flow · 2026-12-14

Revisados GET/listagem, POST/criação, complete e reopen em `backend/src/flows.ts`, helper `taskVisibleSql`/`lockTask` e testes existentes. Não foi identificado bypass no recorte: grants `flow.task.manage` e, para atribuir a terceiro, `flow.task.assign`; vínculo de criador/atribuído, visibilidade atual do Flow e tenant são verificados. Relatório `docs/qa/FLOW-TASK-AUTHORIZATION-REVIEW-20261214.md`; inventário atualizado. Sem mudança funcional ou teste novo. Auditoria semântica global continua incompleta; primeiro cliente NÃO LIBERADO. PR #1 continua draft; sem merge/deploy e servidor intocado.

### Revisão focal do Chat Interno · 2026-12-14

Revisados handlers de participantes/leitura/envio, contrato e testes existentes. Não foi encontrado bypass de autorização no recorte; ambos os participantes precisam de `conv.chat`, e consultas ficam limitadas a tenant e par. Alinhado comentário do cursor ao contrato: checksum público, não MAC nem controle de acesso. Sem mudança de comportamento e sem execução de testes. Relatório `docs/qa/INTERNAL-CHAT-AUTHORIZATION-REVIEW-20261214.md`; auditoria global continua incompleta e primeiro cliente NÃO LIBERADO. PR #1 draft; servidor intacto.

### CI das revisões focais Flow/Chat · 2026-12-14

HEAD `c0bfc2fd9acdb2db83d8bf553e40a0e965032fd7` passou ambos os workflows: runs 49322284045 e 49322305564, backend Node22/PostgreSQL16, frontend, secret scan, OCI/SBOM e EasyPanel Compose guards verdes. A mudança funcional foi somente comentário de precisão no checksum de cursor; sem alteração no runtime. PR #1 segue draft, nenhum merge/deploy. Gates globais de primeiro cliente permanecem abertos.

### Revisão focal das rotas de Empresas · 2026-12-14

Leitura estática de listagem/detalhe, contatos e timeline, filtros/cursor e mutações. Não foi encontrado bypass no recorte: gates por operação, tenant/`contact_view` na empresa e em cada contato, atividades sensíveis sob `contact.sensitive.read`, gerente limitado a tenant/visão. E2E CTT-23 cobre vínculo com contato fora do escopo. Relatório `docs/qa/COMPANY-AUTHORIZATION-REVIEW-20261214.md` e inventário atualizados. Não foram criados/executados testes. Revisão semântica global continua incompleta; primeiro cliente não liberado.

### Correção PRM-R10 · leitura da Requisição · 2026-12-14

A revisão encontrou que o GET de Requisição selecionava convênio/plano do banco mesmo ao mascará-los na resposta sem `contact.sensitive.read`. A query agora substitui ambos por `NULL::text` e mantém sem consulta os itens TUSS nesse caminho. Regressão sintética em Node 22 2/2; typecheck backend passou em container sem rede/read-only. Evidência `docs/qa/REQUISITION-SENSITIVE-READ-QA-20261214.md`. CONV-35 permanece PARCIAL em funcionalidades não relacionadas. Revisão global e gates de primeiro cliente seguem abertos; sem operação no servidor.

### CI da minimização de Requisição · 2026-12-14

O HEAD `786f55a3136634327ea6a068f989ff9ed171c796` passou ambos os workflows: runs 49324904456 e 49324925376; backend Node 22/PostgreSQL 16, frontend, secret scan, OCI/SBOM e Compose guards verdes. A regressão focal 2/2 e backend typecheck também passaram. PR #1 segue draft, sem merge/deploy. Dado real e primeiro cliente continuam bloqueados por decisões reservadas de privacidade/negócio, demais requisitos aprovados, integração e aceite.

### Correção PRM-R6 · escopo de contatos via Equipe · 2026-12-14

Encontrado bypass no `PUT /api/access/users/:id`: gestor com `contact_view=group` podia atribuir usuário a Equipe fora da visão do gestor, ampliando os contatos visíveis ao destinatário. Corrigido com validação da visão efetiva, grupos atuais e status; regressão PostgreSQL sintética nega associação externa sem efeito e permite associação à própria Equipe. Backend typecheck Node 22 passou; integração espera CI. Evidência `docs/qa/ACCESS-TEAM-CONTACT-SCOPE-QA-20261214.md`. PRM-R6/global authorization e gates do primeiro cliente seguem abertos; nenhum servidor tocado.

### Revisão focal de Dashboards e errata de sessão · 2026-12-14

Leitura estática das oito rotas atuais de Dashboard não encontrou bypass: gates de página/domínio, escopos tenant/agente/equipe, visibilidade de contatos e proteção de valores monetários correspondem ao código e testes registrados em `docs/qa/DASHBOARD-AUTHORIZATION-REVIEW-20261214.md`. A errata de `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md` reconcilia defeitos históricos já corrigidos com os gates de autenticação ainda abertos. Sem testes adicionais, mudanças funcionais, acesso a servidor ou deploy. Auditoria semântica global e liberação do primeiro cliente permanecem abertas.

### Fechamento CI · revisão Dashboards/sessão e sincronização CTT-22 · 2026-12-14

A documentação focal de Dashboards/sessão (`237c39b`) teve backend 963/964 em um workflow por corrida do teste CTT-22: o mock registrava `delete()` antes da remoção PostgreSQL da fila. O teste foi ajustado para esperar ambos os estados; evidência `docs/qa/CTT22-QUEUE-COMPLETION-CI-QA-20261214.md`. Commit `7cd3f359f95db01155b763822129d6e80620105b` passou os workflows push 49335105181 e PR 49335119293, cinco jobs cada; backend 964/964, zero falhas/skips. Frontend, secret scan, OCI/SBOM e EasyPanel guards verdes. Revisão semântica global e release gates permanecem abertos; sem merge/deploy/alteração do servidor.

### Autenticação · cookies de sessão duplicados · 2026-12-14

Corrigido DEF-11: se a requisição apresentar mais de um `ds_session`, `requireAuth` responde 401, limpa o cookie e não consulta `session_resolve`, em vez de escolher a primeira ocorrência. Regressão sintética em `backend/test/auth-hardening.test.ts`; CI push 49336640854 e PR 49336669677 passaram (backend 965/965, zero falhas/skips). Evidência `docs/qa/AUTH-DUPLICATE-COOKIE-QA-20261214.md`. Prefixo `__Host-` e HTTPS/proxy permanecem no gate do hosting real.

### Reconciliação do handoff · GitHub, Orca e catálogo · 2026-12-14

Reconciliado o estado que o relatório integrado ainda descrevia como sem GitHub remoto: PR #1 está OPEN/draft para `main` d5cd615; branch `codex/prod-readiness-local` no HEAD `e75c43c8e1554a3cb49f85e9e1d813b5c3b6dee8`. CI do commit CTT-22 `7cd3f35` (49335105181/49335119293) passou 964/964; do cookie duplicado `520465b` (49336640854/49336669677) passou 965/965; HEAD documental e75c43c passou 49337425493/49337446384, cinco jobs cada. Relatório integrado recebe errata. Orca e catálogo reconciliados ao mesmo HEAD. Sem merge, deploy ou acesso/alteração no servidor; primeiro cliente segue NÃO LIBERADO pelos gates funcionais, semânticos, privacidade, hosting/provedores, aceite e go-live.

### Revisão focal · catálogo de tipos de atividade · 2026-12-14

Leitura estática de `backend/src/activity-types.ts` e migrations `0024`/`0031`: GET usa `access.view`; mutations usam `access.manage`; tenant boundary por `withTenant`/RLS; exclusão protege tipos usados tanto por `ever_used` quanto pela FK composta. Nenhum bypass identificado neste recorte. A permissão específica para Configurações › Atividades continua sem decisão, conforme `docs/qa/ACTIVITY-TYPES-QA.md`; a revisão não promove a convenção atual a decisão aprovada. Sem testes nesta leitura. Inventário atualizado; `semantic_authorization_reviewed:false` preservado. HEAD 6558610 passou CI push 49338474207 e PR 49338494623 (cinco jobs). PR #1 segue OPEN/draft; sem merge, deploy ou acesso ao servidor. Primeiro cliente NÃO LIBERADO.

### CONV-11 · observação e notificação de transferência · 2026-12-14

Implementação local adiciona observação opcional (limite 500), histórico e aviso interno ao agente de destino direto, com RLS, escopo de destinatário/visibilidade e leitura auditada. Migration 0088; contrato e mapa de lacunas atualizados. Regressão PostgreSQL adicionada, pendente de CI. Backend/frontend typecheck e wiring UI 2/2 passaram; builds locais falharam apenas ao escrever em `backend/dist` e `frontend/node_modules/.vite-temp` (EACCES), sem alterar permissões. Evidência `docs/qa/CONV11-TRANSFER-OBSERVATION-NOTIFICATION-QA-20261214.md`. CONV-11 segue PARCIAL por lacunas restantes; primeiro cliente NÃO LIBERADO. Sem merge/deploy/acesso ao servidor.

### CI · primeira execução da regressão CONV-11 · 2026-12-14

Run PR 49341862139: migration 0088/build aprovados, frontend, Compose guards, secret scan e container/SBOM passaram; regressão backend 966/967. A única falha foi 415 em POST de leitura de notificação, causado pelo helper de teste enviar sem corpo JSON (o `api()` da aplicação envia `{}`). Ajustei o teste para usar `{}`; nova execução ainda pendente. Não tratar a falha como produto aprovado até re-run. Servidor não tocado.

### CI verde · CONV-11 observação/aviso · 2026-12-14

A correção do helper de teste está em `60f76b6`. PR workflow 49342592203 passou cinco jobs; backend Node 22/PostgreSQL 16 967/967, zero falhas/skips; frontend build+wiring, Compose guards, secret scan e imagens OCI/SBOM passaram. Push workflow 49342572709 ainda estava em execução nesta leitura. Implementação local aprovada por CI; CONV-11 segue PARCIAL pelas lacunas restantes no mapa. PR #1 continua draft; sem merge/deploy/servidor; primeiro cliente NÃO LIBERADO.

### Revisão focal · respostas rápidas · 2026-12-14

Leitura estática das rotas pessoais/compartilhadas, migrations e testes existentes: owner/tenant para respostas pessoais; fila + visibilidade da conversa + `conv.message` para respostas compartilhadas; `access.manage`/escopo de fila para administração. Nenhum bypass aparente neste recorte. Relatório `docs/qa/QUICK-REPLIES-AUTHORIZATION-REVIEW-20261214.md`; inventário atualizado; sem testes adicionais. Inserção em mensagem/envio por provedor e revisão semântica global continuam abertas; primeiro cliente NÃO LIBERADO.

### Revisão focal · catálogo e aplicação de tags · 2026-12-14

Leitura estática do catálogo e aplicação por conversa/contato/e-mail/Flow encontrou isolamento por tenant e validação de tipo/estado nos handlers lidos, sem bypass cross-tenant aparente. A permissão por tipo prevista em REC §9/PROP §6 está incompleta; contato/profissional usa `contact.sensitive.read`, e o fluxo de tags IA não está demonstrado. Mantida como decisão pendente; sem inventar permissões ou alterar produto. Relatório `docs/qa/TAGS-AUTHORIZATION-REVIEW-20261214.md`; inventário atualizado; nenhum teste novo. Revisão semântica global permanece `false`; primeiro cliente NÃO LIBERADO.

### CI verde · revisão focal de Tags · 2026-12-14

Commit `4b16ac3` registra a revisão do catálogo/aplicação de Tags e a lacuna da permissão por tipo. CI push `49344076132` e PR `49344094923` passaram cinco jobs cada; backend Node 22/PostgreSQL 16, frontend/build, secret scan, OCI/SBOM e guardas Compose verdes. O verificador de referências reportou 71 grants, sem referências inesperadamente ausentes, mas permanece heurístico (`semantic_authorization_reviewed:false`). PR #1 segue OPEN/draft; primeiro cliente NÃO LIBERADO. Sem merge/deploy/servidor.

### Revisão focal · autorização da fila Meus E-mails · 2026-12-14

Leitura estática de rotas/migration 0043 encontrou gates de sessão, `conv.view`/visão para leitura, `conv.close` para fechamento, escopo owner + tenant e grants mínimos por coluna; nenhum bypass aparente neste recorte. E-mail permanece caixa local de fixture: provedores, contas coletivas, envio, anexos/protocolo e retenção/purga não foram homologados/decididos. Relatório `docs/qa/EMAIL-QUEUE-AUTHORIZATION-REVIEW-20261214.md`; nenhum teste novo. Revisão semântica global e primeiro cliente permanecem NÃO LIBERADOS.

### CI verde · revisão focal da fila de e-mail · 2026-12-14

Commit `c7ad6a3` documenta revisão estática de owner/tenant, permissões e limites de retenção/provedor. CI push `49345000251` e PR `49344982401` passaram cinco jobs cada; backend Node 22/PostgreSQL 16, frontend, secret scan, OCI/SBOM e Compose guards verdes. PR #1 permanece OPEN/draft; primeiro cliente NÃO LIBERADO por gates ainda abertos. Sem merge/deploy/servidor.

### Revisão focal · autorização de conversas Pendentes · 2026-12-14

Leitura estática de `conv-pending.ts`, `visibility()` e migration 0054 encontrou gates `conv.view`/`conv.transfer`, escopo tenant/canal/fila/visão, privacidade por remetente, resolução transacional e lembretes owner-only. Testes já existentes cobrem ownership, duas ordens de concorrência, tenant/visão/janela e minimização; nenhum teste novo executado nesta revisão. Não identifiquei bypass no recorte. Relatório `docs/qa/PENDING-CONVERSATIONS-AUTHORIZATION-REVIEW-20261214.md`. Revisão semântica global permanece `false`; primeiro cliente NÃO LIBERADO.

### PERM-04 · TOCTOU na conclusão de atividade · 2026-12-14

Revisão encontrou que a conclusão de atividade verificava `contact_view`, mas não bloqueava a linha do contato nem repetia o filtro ao montar a resposta. Uma troca concorrente de gerente poderia autorizar com visão antiga e concluir após perda de acesso. Corrigido com lock conjunto de contato/atividade e `contactVisibilitySql` na leitura final. Regressão PostgreSQL 16 concorrente passou 1/1; backend typecheck passou. Evidência em `docs/qa/CONTACT-ACTIVITY-COMPLETION-SCOPE-QA-20261214.md`, TAP `artifacts/qa/20261214T172932Z/contact-activity-completion-scope.tap`. Commit combinado subsequente `fcd98da` passou os dois workflows com cinco jobs cada (push `49350786358`, PR `49350805045`). Revisão global continua `false`; primeiro cliente NÃO LIBERADO.

### PERM-04 · escopo concorrente ao concluir atividade e ler lembrete · 2026-12-14

A auditoria encontrou dois TOCTOU: conclusão de atividade e marcar notificação de lembrete como lida verificavam `contact_view` sem serializar ambas as ações com troca concorrente de gerente. Corrigido com lock de contato/atividade na conclusão, rechecagem de escopo na resposta e lock de contato/notificação antes do mark-read. Regressão PostgreSQL 16 sintética passou 1/1: ambos retornam 404 após perda de escopo, sem concluir atividade nem marcar lido; gerente concorrente é confirmado. Backend typecheck passou. Evidências nos relatórios `docs/qa/CONTACT-ACTIVITY-COMPLETION-SCOPE-QA-20261214.md` e `docs/qa/CONTACT-ACTIVITY-REMINDER-SCOPE-QA-20261214.md`, TAP `artifacts/qa/20261214T173505Z/contact-scope-races.tap`. Commit `fcd98da` passou os dois workflows GitHub com cinco jobs cada (push `49350786358`, PR `49350805045`). Auditoria global `false`; primeiro cliente NÃO LIBERADO.

### Verificação integrada local · 2026-12-14

`sh scripts/verify-local.sh` passou no Compose QA isolado: E2E principal 115/115, focais de API/UI sem falhas, seed guard recusou produção, persistência após reinício passou, readiness 503 com DB parado e 200 após retorno, varredura sensível dos logs = 0; api/db/web ficaram healthy. Evidência local `artifacts/qa/20261214T173619Z/`; projeto QA dedicado parado ao final e volumes sintéticos preservados. Backend typecheck, sintaxe E2E e `git diff --check` passaram. Commit `fcd98da` também passou CI GitHub push `49350786358` e PR `49350805045`, cinco jobs cada. Isso não equivale à revisão semântica integral ou aceite/go-live. Primeiro cliente NÃO LIBERADO.

### Convites e sessões · revisão focal · 2026-12-14

Leitura estática de rotas e migrations `0061`/`0062`: convites usam `access.manage`, limites de criação e redenção, token armazenado apenas como hash, uso único e transação tenant-scoped; revogação de sessões revalida o tenant, limita a sessões ativas e protege Master. Testes de integração existentes cobrem os caminhos principais e negações; não foram executados nesta revisão. Sem bypass aparente no recorte. Relatório `docs/qa/INVITATIONS-SESSIONS-AUTHORIZATION-REVIEW-20261214.md`. Auditoria global segue `semantic_authorization_reviewed:false`; primeiro cliente NÃO LIBERADO.

### PRM-R9 · inativação e sessões antigas · 2026-12-14

Corrigido retorno de cookies antigos após uma conta inativada ser reativada: a inativação agora revoga as sessões ativas na transação de redistribuição e registra a contagem no evento auditado. A criação de sessão já serializa no lock da linha do usuário. A allowlist de auditoria inclui somente a nova chave de contagem `revokedSessions`, preservando descarte de campos arbitrários. Access routes 44/44, security + acesso 56/56, typecheck e diff check passaram. CI do commit `9ad7283` passou push `49360723789` e PR `49360734760`, cinco jobs verdes cada; a integração PostgreSQL confirma 401 também após reativação e registro da contagem. Evidência `docs/qa/USER-INACTIVATION-SESSION-REVOCATION-QA-20261214.md`. Revisão semântica global e primeiro cliente permanecem abertos.

### Organização e provisionamento inicial · revisão focal · 2026-12-14

Leitura estática das rotas `company.ts`, migrations e bootstrap não encontrou bypass em `org.view`/`org.manage`; catálogos são tenant/RLS scoped, sem DELETE pelo runtime, e `org_type` é imutável. O bootstrap one-shot suporta `evaluation` e `customer`: o segundo modo cria tenant somente com slug, nome e tipo explícitos/validados, exige banco vazio e confirmação, e tem teste de integração em PostgreSQL descartável. Portanto existe mecanismo genérico de provisionamento; nenhum tenant real foi criado porque os dados do cliente não foram fornecidos nem aprovados. Convites só funcionam dentro de uma organização existente. Não presumir identidade/tipo nem converter propostas. Relatório `docs/qa/ORG-CONFIG-BOOTSTRAP-AUTH-REVIEW-20261214.md`; cliente segue NÃO LIBERADO.
## PRD-05 · autorização antes do parse de upload de produto · 2026-12-14

- `POST /api/products/:productId/files` agora verifica sessão, grant `products.files.manage` e existência do produto no tenant no hook Fastify `preParsing`, antes de materializar até 20 MiB. O handler reautentica e repete a checagem após o parse, antes do scanner; as verificações de persistência permanecem.
- Teste focal Node 22 4/4; junto à validação de arquivos existente, 9/9; `npm run typecheck` passou. CI push `49369977562` e PR `49369992760` passaram os cinco jobs, incluindo regressão completa com PostgreSQL 16, frontend, secret scan, Compose guards e OCI/SBOM. Evidência e limites em `docs/qa/PRODUCT-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`.
- Correção focal, não equivale a PRD-05 pronto: homologação do scanner/storage e gates globais seguem pendentes. Sem alteração em produção, EasyPanel ou outros serviços.
## CTT-13 · autorização antes do parse de foto de contato · 2026-12-14

- `PUT /api/contacts/:contactId/photo` agora valida sessão, `contact.write` e visibilidade tenant/contact_view no `preParsing`, antes de parsear a imagem. Reautentica e revalida após o parse e antes do scanner; checks de persistência/finalização permanecem.
- Regressão sintética Node 22 passou 4/4: sessão/grant/contato fora do escopo sem parse/scanner/storage e remoção do escopo antes do scanner. Typecheck passou. CI push `49371687766` e PR `49371700021` concluíram os cinco jobs verdes, incluindo regressão completa Node22/PostgreSQL16; pushes/PRs `49372341860`/`49372357515`, `49372954830`/`49372971797` e `49373615639`/`49373627888` também passaram cinco jobs. Busca em backend encontrou três uploads binários e todos passaram a validar antes do parse. Evidência `docs/qa/CONTACT-PHOTO-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`.
- CTT-13 permanece parcial por gates de hospedagem, scanner/storage comercial e revisão global. Nenhuma alteração em produção, EasyPanel ou outros serviços.
## T-06 · cookie de sessão com prefixo `__Host-` · 2026-12-14

- Quando `cookieSecure=true`, cookie de sessão agora se chama `__Host-ds_session`; emissão, leitura, logout e expiração usam o mesmo nome e não definem `Domain`. HTTP local continua com `ds_session`. Configuração segura recusa o nome legado para autenticação.
- `backend/test/auth-hardening.test.ts` focal passou 17/17 em Node 22; cobre flags do cookie seguro, leitura/expiração do prefixo e recusa de cookie não prefixado. Typecheck passou. Relatório `docs/qa/HOST-COOKIE-T06-QA-20261214.md`.
- Impacto de migração: cookies `ds_session` existentes não autenticarão sob a nova configuração segura; no lançamento haverá novo login. T-06 segue parcial: TLS/HSTS/headers do proxy, exposição de portas e verificação externa dependem de servidor/proxy, que permanecem intocados.
- Fixtures de bootstrap e Flow alinhadas ao nome do cookie seguro; CI completo do commit `85372df` passou nos runs push `49376981963` e PR `49376997403` (cinco jobs cada). T-06 permanece parcial até validação de TLS/proxy no domínio; nenhum servidor foi alterado.
## CPB-27 / ORC-01–02 · configuração local · 2026-12-14

- Migration 0089, API e tela locais permitem configurar categorias de requisição, funis de oportunidade e designs de orçamento por organização de Negócios; backend exige `flow.config.manage`, RLS/constraints mantêm o escopo da organização, e auditoria não grava texto de apresentação.
- Typechecks backend e frontend passaram. Suíte backend PostgreSQL 985/985, incluindo o cenário CPB-27/ORC-02; CI push `49384269563` e PR `49384281676` passaram cinco jobs cada. Não foram usados bancos/containers de outras aplicações.
- O mapa foi reclassificado mecanicamente: 31 PRONTO, 121 PARCIAL, 21 AUSENTE e 75 GATED em 273 linhas. CPB-27/ORC-01/02 e Config §9 item 10 seguem PARCIAL. Geração/envio de orçamento, PDF, landpage, Copilot, notificação e integração comercial seguem ausentes/gated.
- Primeiro cliente continua NÃO LIBERADO pelos gates globais de produto, privacidade/aceite, homologação e go-live. Nenhuma mudança em servidor/EasyPanel/produção/outros serviços. Evidência: `docs/qa/REQUISITION-QUOTE-CATEGORIES-QA-20261214.md`.

## Reconciliação FLW-17 · 2026-12-14

- Corrigido texto obsoleto em `docs/contracts/LOCAL-FLOWS.md` e no mapa de lacunas: itens de checklist são expostos em Minhas Tarefas e concluem/reabrem pelo endpoint do checklist, atualizando estado e timeline; relatório D-02 documenta destinatário e cobertura.
- FLW-17 permanece PARCIAL; a correção não representa aceite de cliente nem prontidão geral.

## Reconciliação de autenticação e proxy · 2026-12-14

- Relatório histórico `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md` recebeu reconciliação com o runtime atual: throttle por conta compartilhado no PostgreSQL (migration 0041) e `Cache-Control: no-store` no proxy `/api/` já existem; os adendos e testes existentes cobrem esses comportamentos. CI do código `6acb497`, run `49400895097`, passou backend 985/985 e 5/5 jobs.
- Permanecem gates diferentes: rate limit por origem depende de endereço cliente confiável no proxy externo; HSTS/cookie Secure precisam homologação de HTTPS/hosting; MFA/recuperação/credencial inicial seguem sem definição aprovada. Revisão semântica global continua `false`; primeiro cliente não liberado. Sem alteração no servidor/EasyPanel.

## CTT-10 / escopo de conversa · casos antes ignorados na regressão · 2026-12-14

- Os 2 skips de `scripts/verify-local.sh` (segregação Saúde/Negócios e perda de fila/canal) foram executados em uma stack de teste separada, com PostgreSQL `tmpfs` e guardas de container. Resultado 3/3 sem falhas/skips; repetição de `scope-loss` passou 1/1 após o teste ganhar nome único e cleanup da conversa em `finally`.
- Evidência redigida e hashes em `docs/qa/SCOPE-ISOLATION-SKIPPED-E2E-QA-20261214.md` e `artifacts/qa/20261214T220852Z/`. A regressão integrada histórica continua sendo reportada como 115/117 com 2 skips, agora cobertos focalmente em execução separada. Revisão semântica global permanece aberta; sem produção/EasyPanel.
- CI oficial do commit `61a1a9a6a668feeb4ca845b99d65e6c0973c09e7`, run `49405594240`, passou 5/5 jobs: backend Node 22/PostgreSQL 16 985/985 sem falhas/skips, frontend, secret scan, Compose guards e builds OCI/SBOM verdes.

## Auditoria focal · autorização LST/DSP · 2026-12-14

- Revisão estática de `backend/src/dsp-lst.ts`, catálogo e contrato: rotas exigem sessão/permissão, consultas são tenant-scoped, e rotas que leem listas exigem `lst.view`. Prévia/candidatos respeitam `contact_view`; destinatários exigem grants e retornam campos mínimos com telefone mascarado. Nenhum bypass identificado nesta fatia.
- Permissões ➕ continuam bloqueadas; `lst.publish` e `dsp.launch` não autorizam envio externo. A fatia é local, sem provider/token público; sem teste novo. Relatório `docs/qa/DSP-LST-AUTHORIZATION-REVIEW-20261214.md`.
- Revisão semântica global permanece `false`. LST/DSP e o primeiro cliente seguem não homologados; nenhum runtime, deploy ou serviço externo foi alterado.
- CI oficial da revisão documental no commit `7eac6d1fe823294a616956b3bdee72d1a2bca9d0`: push `49420097202` e PR `49420106302` passaram 5/5 jobs cada, incluindo backend Node 22/PostgreSQL 16, frontend, secret scan, Compose guards e OCI/SBOM. Isso não amplia o escopo do parecer nem libera primeiro cliente.

## Auditoria focal · recuperação break-glass do Master · 2026-12-14

- Revisão estática do `reset-master-password.ts`, Compose e guia: job não é endpoint e só entra com perfil `account-recovery`; confirmation-before-secret-read, lock, alvo Master ativo único, atualização transacional, revogação de sessões e auditoria estão presentes.
- O job usa `doctorsale_migrator` e depende de permissões reais do EasyPanel não verificadas. `DOCTORSALE_MASTER_RESET_OPERATOR` é referência declarada, não autenticação. Recuperação por UI/2FA permanece proposta. Não executamos job/teste nem acessamos servidor. Parecer `docs/qa/MASTER-PASSWORD-RESET-AUTHORIZATION-REVIEW-20261214.md`.
- Primeiro cliente segue não homologado e a auditoria semântica global permanece `false`.

## Auditoria focal · worker de exclusão de objetos privados · 2026-12-14

- Leitura estática do worker, callsite, adapter e migrations: fila tenant-scoped, runtime só insere, funções estreitas fazem claim/retry/complete/sweep; sem bypass identificado. QA anterior com PostgreSQL/Garage sintéticos cobre o consumo do worker, sem reexecução nesta revisão.
- Worker roda dentro da API; métricas/alertas, operação multi-instância e serviço comercial/restore seguem sem prova. PRD-05 permanece parcial. Parecer `docs/qa/PRIVATE-OBJECT-DELETION-WORKER-REVIEW-20261214.md`; sem teste ou mudança de runtime.
- CI oficial do commit `725181a45e6210ccf3d91afcf34f6cebd5709d2e`, incluindo a revisão focal do worker: push `49421766767` e PR `49421773017` passaram 5/5 jobs cada (backend Node 22/PostgreSQL 16, frontend, secret scan, guardas Compose e OCI/SBOM). Nenhum teste isolado novo foi executado para esta revisão estática.

## LST-09 · link público mínimo de oferta · 2026-12-14

- Implementada localmente a página responsiva `/oferta` para leitura de snapshot publicado, com emissão deliberada sob `lst.publish`, bearer aleatório de 256 bits no fragmento, remoção do fragmento antes da requisição, hash SHA-256 persistido, reemissão revogando o anterior, consulta pública sem sessão/cookie e validação de validade/encerramento. Migração `0091`; contrato, ADR e mapa de lacunas atualizados.
- Verificações: backend integral Node 22/PostgreSQL 16 989/989; testes frontend 18/18; E2E Chrome da oferta 2/2; build Docker frontend Node 22; migração aplicada em PostgreSQL descartável; permission-reference checker sem referência inesperadamente ausente. Evidência e limites registrados em `docs/qa/LST-09-PUBLIC-OFFER-QA-20261214.md`.
- LST-09 permanece PARCIAL. Não há PDF, identidade visual/contato aprovado, pedido do cliente, chat, métricas ou envio/provedor. Primeiro cliente NÃO LIBERADO; revisão semântica global segue `false`; hosting/TLS/aceite não homologados. Nenhuma alteração em servidor/EasyPanel/produção/outros serviços.
- Estado de reconciliação em 2026-12-14: commit de código `efff84625d55e0fac4234f0365cd8fa2193c50fa` enviado e lido de volta na branch e no PR #1. CI de push (`49428907395`) e PR (`49428915872`) passou 5/5 jobs; backend 989/989 e frontend 18/18. PR permanece draft aberto; sem merge ou deploy. Orca IDE não reconciliado nesta sessão porque `orca-dev` está ausente do binário Orca configurado; não foi usado fallback. O catálogo foi posteriormente lido de volta com o HEAD `bb12c2a`; Orca segue registrado como UNRECONCILED.

## Reconciliacao do guia EasyPanel · 2026-12-14

- Corrigida a fonte do guia: repositório público, `main` atual distinto do candidato de prontidão, sem branch/tag liberada para primeiro cliente. O texto não recomenda deploy do PR draft.
- Registradas as mensagens observadas no painel: `PUBLIC_ORIGIN` fora do processo de interpolação, secret environment ausente, chave HMAC inválida, bootstrap pulado por usuário existente e diferença entre `/healthz` interno e HTTP 502 externo. Nenhum valor sensível foi copiado. A tentativa não confirmou login ou acesso público; nenhum serviço remoto foi alterado nesta revisão.
- Atualização documental commitada como `b57aca290463554c8fe49b63e8d0d02deebd3c48`, enviada e lida de volta na branch e no PR #1. Não houve workflow novo para esse commit documental; o código-base `efff846` segue validado pelos dois workflows verdes registrados no relatório LST-09. Primeiro cliente segue NÃO LIBERADO; Orca IDE continua UNRECONCILED nesta sessão.

## Autorização semântica · atualização incremental · 2026-12-14

- Nova contagem TypeScript AST no commit de código `efff846`: 260 registros de rotas em 47 arquivos de `backend/src` (254 strings e 6 templates; 4 interpolados). O inventário e o mapa de lacunas foram corrigidos; a contagem antiga de 247 é mantida como retrato histórico.
- Revisão estática focal dos helpers `contact-search-input.ts`, `login-limiter.ts`, `pending-reminder-time.ts`, `migrations.ts` e callsites: sem achado de bypass neste recorte. Suítes Node 22 passaram 43/43. Relatório `docs/qa/SEMANTIC-AUTH-HELPER-REVIEW-20261214.md`.
- `semantic_authorization_reviewed:false` permanece obrigatório: os 260 registros ainda não foram reconciliados individualmente com requisitos aprovados, campos, escopo, estado e testes por perfil. Primeiro cliente continua NÃO LIBERADO. Sem alteração funcional, servidor ou EasyPanel nesta revisão.

## Rota pública LST na auditoria semântica · 2026-12-14

- Ao reconciliar o inventário atual, corrigi uma omissão: o novo `GET /api/public/lst/offer` não usa sessão por desenho; é protegido pelo bearer aleatório no cabeçalho, hash-only no banco, retorno mínimo e 404 genérico. O inventário agora lista essa rota junto das quatro rotas públicas já esperadas. Evidência: testes `dsp-lst.test.ts` e relatório `docs/qa/LST-09-PUBLIC-OFFER-QA-20261214.md`.
- A auditoria continua incompleta nos 260 registros; não promover `semantic_authorization_reviewed`. LST-09 permanece parcial e o primeiro cliente não liberado.


## Verificação externa somente leitura · 2026-12-14

- Requisições públicas GET/HEAD em 22:50–22:51 BRT (15 Dec 2026 01:50 UTC): `https://doctorsale.com.br/` e `/api/health/ready` retornaram HTTP 200 via Cloudflare, TLS válido, sem envio de credenciais ou dados. A página enviou CSP, nosniff, DENY e no-referrer; readiness enviou `Cache-Control: no-store`.
- Readiness informou `schema=0058_dsp_campaign_permanent_gate`, coerente com a última migration de `origin/main` (`d5cd615`). A branch candidata (`ba975cf`) contém migrations até 0092. Isto confirma somente a disponibilidade e o schema do serviço principal naquele instante; não revela SHA/imagem, valida login nem autoriza dados de cliente. O PR #1 continua draft e não foi implantado.
- Nenhum servidor, EasyPanel, DNS, banco, volume, configuração ou serviço foi modificado. O primeiro cliente permanece NÃO LIBERADO por gaps de produto, auditoria semântica global, privacidade/base legal, provedores, aceite e go-live. Dispensados por decisão do usuário: rotação de credenciais, backup externo e designação de responsável humano. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261214.md`.

## HSTS no candidato local · 2026-12-15

A checagem pública encontrou TLS válido, mas HSTS ausente. `frontend/nginx.conf` agora emite `Strict-Transport-Security: max-age=31536000` em todas as respostas, com regressão em `tests/e2e/proxy-security-headers.test.mjs`. Mudança local; smoke da imagem web 3/3; CI push `49445049364` e PR `49445053797` passaram 5/5 jobs cada no commit `495278e`. Sem teste contra domínio após a alteração, sem iniciar containers locais e sem tocar no servidor. GATE-04 continua aberto até homologação pública após publicação autorizada. Parecer `docs/qa/HSTS-HEADER-QA-20261215.md`.


## Reconciliacao do gate de hash de senha · 2026-12-15
- Argon2id para novas credenciais e migração de scrypt no login foram decididos e implementados no candidato: `security.ts` + migration `0059_master_password_reset.sql`, com teste de segurança/bootstrap. CI push/PR do código `495278e` (49445049364/49445053797) passou cinco jobs cada.
- A readiness pública observou schema `0058`, anterior a 0059; production segue sem essa evidência porque não foi implantada. GATE-02 em produção e primeiro cliente continuam abertos. Nenhum servidor/EasyPanel foi alterado. Detalhes: `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`.

## Auditoria focal de presença e notificações · 2026-12-15
- Revisão estática de quatro rotas: presença limitada ao ator/tenant; notificações limitadas a destinatário e conversa ainda visível, com RLS/FKs compostas. Sem bypass identificado neste recorte; conteúdo livre de observação pode carregar dado pessoal e não deve conter dado clínico.
- Não executou testes. Auditoria global de autorização permanece `false`, primeiro cliente NÃO LIBERADO. Evidência `docs/qa/PRESENCE-TRANSFER-NOTIFICATIONS-AUTH-REVIEW-20261215.md`.

## Rechecagem pública e workflow CI · 2026-12-14

- Às 23:39 BRT, GETs sem sessão a `/` e `/api/health/ready` deram 200 via Cloudflare, TLS válido. A página servida intitula-se “DoctorSale · MVP local (dados fictícios)” e inclui `noindex`; isso não é controle de acesso. HSTS está ausente e readiness informa schema `0058_dsp_campaign_permanent_gate`, anterior à migration `0092` do candidato.
- CI fixa as Actions e limita o token do GitHub a `contents: read`; executa `npm audit` e gera SBOM/proveniência OCI, mas não varre as imagens por CVEs. Evidência e limites em `docs/qa/PUBLIC-ORIGIN-RECHECK-20261214.md`.
- Primeiro cliente NÃO LIBERADO. Não acessei sessão nem alterei servidor/EasyPanel, DNS, banco ou serviços. Instrução expressa de manter o servidor intocado continua vigente; não implantar nem substituir a página pública. Rotação de credenciais, backup externo e responsável humano permanecem dispensados pelo usuário.

## Modo de interface cliente vs. avaliação · 2026-12-14

A interface tinha avisos fixos de “Ambiente de avaliação · dados fictícios”, inclusive no build voltado a cliente. Adicionei seleção explícita no build: `evaluation` por padrão e `customer` somente mediante `DOCTORSALE_WEB_MODE`; valor inválido é recusado pelo Dockerfile. Mantive os avisos e limites de simulação próprios de `Dispatches`, e o `noindex`. Título da aba passou a `DoctorSale`.

Evidências: Compose estático passou com modo padrão/explicitamente customer; TypeScript passou; Vite evaluation e customer + teste dos textos 1/1 cada; frontend wiring 18/18. CI do commit `06014ad`: push `49450587239` e PR `49450593146`, 5/5 jobs cada, backend PostgreSQL 16 991/991, OCI web customer e guardas Compose passaram. Relatório `docs/qa/FRONTEND-CUSTOMER-MODE-QA-20261214.md`. A opção é apenas de apresentação e não representa autorização ou prontidão. Nenhuma alteração em produção/EasyPanel/domínio/outros serviços. Primeiro cliente permanece NÃO LIBERADO.

## CTT-16 · atividades realizadas no cálculo de inatividade · 2026-12-15

O sweep agora considera atividade registrada como realizada (`occurred_at`) e atividade antes programada que foi concluída (`completed_at`), preservando atividades futuras não concluídas como ausência de interação. Acrescentei teste PostgreSQL sintético para as quatro condições. CI final `042226c`: push `49453544586` e PR `49453545669`, 5/5 jobs; backend Node 22/PostgreSQL 16 992/992. As duas primeiras execuções encontraram problemas no fixture que foram corrigidos. Parecer `docs/qa/CTT16-REAL-ACTIVITY-RESET-QA-20261215.md`. Sem acesso a produção/EasyPanel; primeiro cliente permanece NÃO LIBERADO.

## Reprodutibilidade de imagens · 2026-12-15

Dockerfiles de frontend/backend fixam BuildKit syntax, Node 22 Alpine e Nginx Alpine por digest; Compose fixa Postgres 16.16 Alpine pelo digest usado nos builds verdes. O guard Compose foi corrigido para conferir cada instrução `FROM` e o digest específico do Postgres. Validador sintático e `git diff --check` passaram localmente. CI push `49454611958` e PR `49454620302` no commit `a7eab9b` passaram 5/5 jobs cada. Isso não substitui scan CVE ou atualização das bases. Primeiro cliente segue NÃO LIBERADO; sem alterações no servidor. Evidência `docs/qa/BASE-IMAGE-DIGEST-PINNING-QA-20261215.md`.

## Scan de vulnerabilidades OCI · 2026-12-15

CI agora está configurada para escanear os artefatos OCI de API e web, incluindo vulnerabilidades OS/biblioteca HIGH e CRITICAL, sem ignorar as não corrigidas. Action Trivy e binary foram fixados em versões indicadas como seguras pelo aviso oficial após incidente de supply chain de março/2026. A primeira CI `49456058791` revelou incompatibilidade do scanner com OCI tar; export foi alterado para layout em diretório. A execução `49456516678` encontrou 35 CVEs HIGH/CRITICAL na API (34 HIGH, 1 CRITICAL), todos na instalação global de npm; Alpine e dependências runtime do app sem achados HIGH/CRITICAL. npm/npx foram removidos somente da imagem API runtime; o scan da API passou na execução `49457106918`. O scan da imagem web identificou 3 HIGH em BusyBox 1.37.0-r31; a imagem agora solicita `busybox`, `busybox-binsh` e `ssl_client` r32 exatos. CI final `179b125` (push `49457840069`, PR `49457847190`) passou 5/5 jobs cada: ambos os scans sem HIGH/CRITICAL, backend 992/992, smoke de segurança do proxy e OCI layout passaram. O scanner foi atualizado após para Trivy v0.77.0, release imutável de 2026-12-01. CI push `49458872241` e PR `49458879594` passaram 5/5 jobs cada; scans permaneceram sem HIGH/CRITICAL. Primeiro cliente continua NÃO LIBERADO; nenhuma imagem foi publicada/implantada e produção continua intocada. Relatório `docs/qa/OCI-VULNERABILITY-SCAN-QA-20261215.md`.
## Plano de corte isolado · 2026-12-15

- Parametrizei o alias overlay do `web` (`DOCTORSALE_EASYPANEL_WEB_ALIAS`), preservando `hermes_doctorsale_web` como padrão e permitindo alias único num projeto EasyPanel paralelo. Validador estático passou com alias padrão e `doctorsale_candidate_web`; `git diff --check` passou. Nenhum container, rede, volume, painel ou servidor foi acessado/modificado.
- Preparei `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md`: projeto/volumes/segredos isolados, domínio de validação separado, bootstrap controlado, critérios de homologação e reversão só da rota DoctorSale.
- Commit `451ced1` enviado à branch existente; GitHub read-back confirma PR #1 OPEN/DRAFT no SHA completo. CI push `49671097683` e PR `49671108394` passaram 5/5 jobs (backend/PostgreSQL, frontend, secret scan, guardas Compose e imagens OCI/SBOM/Trivy).
- Primeiro cliente continua NÃO LIBERADO. Permanecem em vigor a proibição explícita de alterar o servidor e os gates de cliente/legal/fornecedor/aceite/revisão global.

## Rechecagem pública read-only · 2026-12-15

- GET/HEAD às 20:19 BRT: `https://doctorsale.com.br/` e `/api/health/ready` responderam HTTP 200 via Cloudflare; TLS validado, sem HSTS. Título público segue “DoctorSale · MVP local (dados fictícios)” com `noindex`; readiness continua em schema `0058`, candidato em `0092`. Não abriu sessão nem identificou o SHA/digest ativo. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261215.md`.
- Nenhum servidor/EasyPanel/DNS/banco/volume/serviço foi alterado. Primeiro cliente NÃO LIBERADO.

## Checklist atribuído sem flow.view · 2026-12-15

Reforcei a cobertura de autorização de D-02/FLW-08/FLW-15: teste de integração comprova que usuário sem `flow.view` vê o item de checklist explicitamente atribuído em Minhas Tarefas, recebe título do Flow mascarado e continua sem acesso ao detalhe. Runtime não precisou de mudança. Commit `1312593`; CI push `49681638033` e PR `49681647375`, ambos 5/5 jobs verdes, incluindo regressão backend PostgreSQL, builds OCI, SBOM e scans. Parecer `docs/qa/FLOW-TASK-ASSIGNED-CHECKLIST-AUTH-REVIEW-20261215.md`. PR #1 permanece OPEN/DRAFT; revisão global e gates externos seguem abertos. Primeiro cliente NÃO LIBERADO. Nenhuma ação em servidor/EasyPanel ou produção.

### Ação de checklist na interface · 2026-12-15

Corrigi a divergência entre UI e API: checklist atribuído pode ser concluído/reaberto pela tela sem `flow.view`/`flow.move`, com ownership/etapa validados sob lock na API; tarefas manuais continuam exigindo `flow.task.manage`. Teste backend e frontend, TypeScript e CI green (commit `689ea4e`, push `49683454377`, PR `49683461107`, ambos 5/5). CI da revisão documental `9d1e071`: push `49684004740` e PR `49684015390`, também 5/5. Relatório `docs/qa/FLOW-CHECKLIST-COMPLETION-UI-AUTH-QA-20261215.md`. FLW-08 e prontidão do primeiro cliente permanecem parciais; sem acesso ou alteração de produção.

## Rechecagem pública · 2026-12-16

Consultas públicas somente de leitura às 00:34 UTC: HTTP/2 200/TLS válido; título de avaliação, `noindex`, CSP/nosniff/DENY/no-referrer, sem HSTS; readiness `0058` contra migrations locais até `0092`. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md`; plano de corte reconciliado para HEAD e CI atuais. Não houve sessão nem acesso/escrita no servidor/EasyPanel. Primeiro cliente NÃO LIBERADO; GATE-04 aberto.

## CTT-22 · cache de documento privado · 2026-12-16

O endpoint de bytes privados não definia política de cache. Corrigido para enviar `Cache-Control: no-store`; integração PostgreSQL+S3 sintético verifica status, bytes e cabeçalho. Typecheck passou; CI do código `97f0c99`: push `49685783156` e PR `49685792116`, ambos 5/5 jobs, com teste nomeado aprovado. Contrato `docs/contracts/LOCAL-CTT22-DOCUMENTS.md` atualizado; parecer `docs/qa/CTT22-PRIVATE-DOCUMENT-CACHE-REVIEW-20261216.md`. CTT-22 segue PARCIAL por provider/privacidade/retention/OCR e gates externos; sem dados reais ou alterações remotas.


## Leitura de autorização: consultas de conversas · 2026-12-15

Revisados estaticamente `GET /api/conversations`, `GET /api/conversations/:id` e consultas de mensagens/tags/citações/origem/pendência. Os dois handlers exigem sessão e `conv.view`; lista/detalhe usam `visibility()` com filtros de canal, fila, nível e ocultação, e o detalhe confirma tenant/visibilidade antes de ler mensagens. Não apareceu bypass evidente neste recorte. A exposição semântica do corpo de mensagens ao papel do cliente ainda exige validação contextual; a auditoria global de 260 rotas continua incompleta e `semantic_authorization_reviewed:false`. Relatório `docs/qa/CONVERSATION-READ-AUTH-REVIEW-20261215.md`. CI do commit `d33ed70` passou nos cinco jobs para push `49673883872` e PR `49673891287`, incluindo backend Node 22/PostgreSQL 16 e scans OCI sem HIGH/CRITICAL. Sem alteração funcional ou execução local de testes nesta revisão. Primeiro cliente NÃO LIBERADO; servidor intocado.

## Reconciliação de worktree QA · 2026-12-15

A instrução desta sessão identifica `/home/adriano/orca/workspaces/Doctorsale/doctorsale-mvp-qa`. Read-back local confirma branch `adrianooliveira-telefonia/doctorsale-mvp-qa`, HEAD `df75e95962545d382905c2c448c2264950f9cf36`, separado do worktree do PR. Há alterações preexistentes em `PROJECT_STATE.md` e `TRACKING.md` e diretórios QA não rastreados `docs/qa/` e `tests/`; não foram editados, limpos, copiados ou integrados nesta sessão. O trabalho de prontidão segue no worktree independente `/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local` ligado ao PR #1. Produção/servidor intocados.

## CONV-32 · autorização de etapa/responsável no Flow automático · 2026-12-15

- Corrigido bypass nas rotas de encerramento: prévia não lista etapas/usuários; etapa e responsável são determinados pela regra e alteração arbitrária recebe 403 `flow_assignment_unavailable`. A interface agora os mostra somente para leitura. Nenhuma permissão sugerida foi concedida.
- Contrato atualizado antes do código. Validação sintética em banco Docker recém-criado: API 2/2; Chrome 3/3; typecheck backend e build de frontend no Docker passaram. CI do commit `33a357b`: push `49678295535` e PR `49678301917`, 5/5 jobs cada (backend/PostgreSQL, frontend, Compose, secret scan e OCI/SBOM/Trivy). Relatório `docs/qa/CONV32-FLOW-ASSIGNMENT-AUTH-REVIEW-20261215.md`.
- Tentativa inicial usou banco não comprovadamente vazio (migrations sem alterações; seed `already_present`, que pode atualizar a visibilidade de fixtures sintéticas) e Origin incompatível; interrompida sem restauração. A validação aprovada usou volume cuja ausência foi conferida diretamente antes da criação e seed `applied`. Nenhuma produção foi acessada.
- Não houve deploy/merge nem alteração no servidor. CONV-32 e a revisão global seguem parciais; primeiro cliente NÃO LIBERADO.

## D-02 · autorização de notificações da checklist · 2026-12-15

- Revisado GET/mark-read: listagem por tenant e destinatário, título do Flow mascarado quando fora da visão; marcação de lido restringe tenant/ID/destinatário e falha 404 sem mutação cruzada.
- Reforçada suíte E2E com minimização do payload e branch mascarado. E2E Flows 7/7 em PostgreSQL 16/Chrome sintético. Relatório `docs/qa/FLOW-CHECKLIST-NOTIFICATION-AUTH-REVIEW-20261215.md`.
- Nenhum handler alterado; sem bypass neste recorte. Revisão global permanece incompleta e primeiro cliente NÃO LIBERADO.

## Resgate de convites · revisão de evidência · 2026-12-15

- Revistos token de uso único/hash, expiração, reserva limitada, transação de resgate e sessão no tenant. CI do commit `65decaadc` passou backend Node 22/PostgreSQL 16 com a integração de convites; push `49680026936` e PR `49680038071`, 5/5 jobs cada.
- Runner local Node 20 terminou com SIGSEGV antes de completar a suíte focal; esse resultado não conta como aprovação. Relatório atualizado `docs/qa/INVITATIONS-SESSIONS-AUTHORIZATION-REVIEW-20261214.md`.
- Nenhuma mudança de implementação. `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO permanecem.

## CTT-22 · concorrência no download privado · 2026-12-16

Revisão estática identificou que `GET /api/documents/:id/content` consultava a visibilidade do contato/empresa antes de obter os bytes e mantinha intervalo entre autorização e leitura do objeto. Candidato local passa a bloquear a linha do proprietário com a regra de visibilidade até concluir e validar a leitura, liberando antes do envio HTTP. Parecer `docs/qa/CTT22-DOCUMENT-DOWNLOAD-VISIBILITY-RACE-REVIEW-20261216.md`; CI push `49698684358` e PR `49698692265` passou 5/5 jobs cada, incluindo typecheck/build, suíte backend PostgreSQL, Compose, secret scan, builds/scans OCI e proxy smoke. Nenhum teste local executado. Não houve alteração em servidor/EasyPanel. Primeiro cliente segue NÃO LIBERADO.

## CTT-13 · concorrência no download da foto privada · 2026-12-16

Revisão estática encontrou intervalo entre validação `contact_view` e leitura da foto privada. `GET /api/contacts/:contactId/photo` agora mantém bloqueio da linha do contato durante a leitura e validação do objeto, liberando antes do envio HTTP. Parecer `docs/qa/CTT13-CONTACT-PHOTO-VISIBILITY-RACE-REVIEW-20261216.md`; CI push `49699370537` e PR `49699379353` passaram 5/5 jobs cada, com typecheck/build, suíte PostgreSQL, Compose, secret scan, OCI/SBOM e proxy smoke. Sem testes locais. Sem dados reais ou alterações de infraestrutura; primeiro cliente NÃO LIBERADO.

## Rechecagem pública somente leitura · 2026-12-16 02:16 UTC

GETs sem autenticação à raiz e readiness: HTTP/2 200/TLS; título de avaliação, `noindex`, CSP/nosniff/DENY/no-referrer, HSTS ausente; readiness `0058_dsp_campaign_permanent_gate` vs candidato local `0092`. Ray IDs `a6aa33f799298933-GRU` e `a6aa33fb7d341927-GRU`. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md`; plano de corte atualizado. Nenhum login/SSH/EasyPanel/DNS/banco/escrita. Primeiro cliente NÃO LIBERADO.

## Recontagem AST de handlers e revisão de autenticação inline · 2026-12-16

Passagem AST sem instalação de dependências em 47 arquivos `backend/src`: 260 chamadas com método literal (`app.get/post/put/patch/delete`) e um `app.route` genérico com GET/POST, total de 261 chamadas de registro e 262 handlers HTTP. A busca textual por `requireAuth` inline sinalizou 11; inspeção manual confirma cinco rotas públicas intencionais (health, login, resgate por token e oferta LST), um endpoint de conversa que autentica e responde 403 fail-closed e cinco rotas que usam helper `authorize` com sessão/permissão/escopo. Nenhum bypass foi identificado nesse recorte. Parecer atualizado em `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`; não conclui a auditoria semântica global (`semantic_authorization_reviewed:false`).

## Revisão focal da política central de acesso · 2026-12-16

Revisão estática de `access-policy.ts`, `access-scope.ts`, `need()`/`loadPrincipal()` e callsites de perfis/convites/grupos: grants indisponíveis seguem fail-closed, grants/visões comuns limitados pelo ator e novas atribuições de escopo fora da visão são recusadas. Não identifiquei bypass nesta fatia. Parecer `docs/qa/ACCESS-POLICY-CENTRAL-AUTH-REVIEW-20261216.md`; sem testes locais ou alteração de runtime. Revisão das 262 rotas continua incompleta; `semantic_authorization_reviewed:false`; primeiro cliente NÃO LIBERADO.

## GATE-03 · saturação do limitador de login · 2026-12-16

Revisão estática da rota e migration 0041 encontrou bloqueador de disponibilidade: max_keys=10.000, chaves por slug/e-mail criadas antes do lookup da conta; saturação produz 503 fail-closed a todos até o sweep. Quatro slots por processo limitam verificação de senha, não criação de chaves. Não há limiter confiável por origem no Nginx observado, e cabeçalhos não confiáveis não podem definir IP do ator. Parecer `docs/qa/LOGIN-THROTTLE-CAPACITY-REVIEW-20261216.md`; nenhum teste de carga foi executado. GATE-03 permanece aberto até rate limit no edge/proxy homologado, proteção contra bypass ao origin e monitoramento; servidor intocado.

## Runner local de QA · colisão de projeto/recursos · 2026-12-15

O Docker local já possuía containers ativos e volume para o projeto padrão `doctorsale-verify`. `scripts/verify-local.sh` poderia reutilizá-los no próximo `up`. O runner agora consulta o daemon em modo somente leitura e recusa projeto, volume ou redes Compose existentes antes de criar evidências/segredos ou executar Compose. Testes negativos do guard: 21/21; preflight real recusou o projeto padrão com código 2. CI do commit `7c7c2fb`: push `49703827421` e PR `49703835490`, 5/5 jobs cada (backend Node 22/PostgreSQL, frontend, Compose guards, secret scan, OCI/SBOM/Trivy). Nenhum container, volume, rede ou serviço local foi alterado. Evidência `docs/qa/QA-RUNNER-ISOLATION-GUARD-20261215.md`. Primeiro cliente segue NÃO LIBERADO pelos gates funcionais, semânticos, hosting, privacidade e aceite.
# Encerramento, tags e regras de Flow · revisão semântica focal · 2026-12-16

- Revisão estática focal de rotas em `backend/src/app.ts` e migrations `0082`–`0084`: não foi identificado bypass óbvio de permissão/tenant neste recorte. Escopo inclui tagging manual, configuração de motivos/regras, prévia e encerramento na fila.
- Parecer `docs/qa/CLOSE-TAG-FLOW-SEMANTIC-REVIEW-20261216.md`. Nenhum teste foi executado nesta revisão; os resultados dos QAs prévios permanecem evidências históricas.
- REC/PROP preservam estados diferentes e escopos não implementados (associação de motivo por canal, resposta rápida e pesquisa). Não tratar este parecer como aceite da matriz nem como conclusão da auditoria global de 262 handlers.
- Nenhum runtime ou infraestrutura alterado. Primeiro cliente NÃO LIBERADO; bloqueios semânticos, produto, host, privacidade e aceite permanecem.
- CI do commit `80cc4d6a771303ca5b87e53706057a26becbc3ad`: push `49715814185` e PR `49715822161`, ambos 5/5 jobs; PR #1 permaneceu OPEN/DRAFT após read-back. Worktree, Orca e catálogo foram reconciliados; Jira N/A por decisão da direção.

## GATE-04 · origem pública · rechecagem somente leitura · 2026-12-16 04:16 UTC

- GETs anônimos via HTTPS em `/` e `/api/health/ready`: ambos HTTP 200; raiz ainda é página MVP local/dados fictícios com `noindex`; readiness `0058_dsp_campaign_permanent_gate`; HSTS ausente; CSP/nosniff/DENY/no-referrer presentes. Ray IDs e limites em `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0416UTC.md`.
- Imagem/digest publicada continua não identificada. GATE-04 e primeiro cliente seguem NÃO LIBERADOS. Apenas leitura; nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes.

## Guia EasyPanel · validade do SHA de release · 2026-12-16

- Removida do guia a referência a um SHA histórico de branch candidata que podia ser confundido com instrução atual. O texto agora afirma que não há SHA/tag de release aprovada e aponta para o read-back atual do PR/GitHub.
- Explicado que `DOCTORSALE_WEB_MODE=customer` retira apenas os avisos gerais; não habilita integração, completa módulos nem autoriza dados reais/go-live. `git diff --check` e CI confirmaram a edição documental.
- Commit `afd6c06c83e713b0634123320a65ba40d8bdb0f6`: push `49717942698` e PR `49717952315`, ambos 5/5 jobs. PR #1 OPEN/DRAFT; nenhum merge/deploy/servidor alterado.

## Mapa de lacunas · correção de referência da Central de Disparos · 2026-12-16

- A linha DSP/LST do mapa citava `App.tsx:330` como tela em construção. Read-back atual confirma `App.tsx:330` como botão Sair e `App.tsx:291` como render da `CentralDisparos`; corrigida a referência, sem mudar comportamento ou classificação PARCIAL.
- Envio real continua GATED por provedores/autorização; a correção elimina somente uma afirmação factual desatualizada.

## GATE-04 · origem pública · rechecagem somente leitura · 2026-12-16 04:36 UTC

- GET HTTPS anônimo confirmou HTTP 200 para raiz e readiness; a raiz continua `MVP local (dados fictícios)`/`noindex`, readiness `0058_dsp_campaign_permanent_gate`, HSTS ausente e demais headers observados CSP/nosniff/DENY/no-referrer. Evidência e Ray IDs em `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0436UTC.md`.
- Digest publicado continua desconhecido. GATE-04 e primeiro cliente NÃO LIBERADOS; nenhuma alteração em host, EasyPanel, DNS, banco ou volumes.

## Privacidade · checklist por operação · 2026-12-16

- Criado `docs/privacy/LEGAL-READINESS-CHECKLIST-FIRST-CUSTOMER-20261216.md`, com fontes oficiais vigentes consultadas para LGPD, direitos/transparência, agentes, retenção e incidentes. Mantém L-01–L-11 abertos e não escolhe base legal ou papel sem fatos do cliente.
- O inventário técnico aponta para o checklist. Sem parecer jurídico, dados reais, alteração de requisito/proposta ou autorização de produção; gate de privacidade continua aberto.

## GATE-04 · comparação pública de headers · 2026-12-16 04:51 UTC

- GETs anônimos: raiz e readiness HTTP 200; readiness ainda schema `0058`; HSTS ausente e CSP pública não corresponde à candidata. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0451UTC.md`.
- A candidata já emite HSTS e a CI `e190728` executou smoke cobrindo raiz, erros da API e locais de upload; isso não prova que a build esteja em execução no domínio. Digest publicado desconhecido. GATE-04 segue aberto; nenhum host/EasyPanel/DNS/banco/volume foi alterado.

## GATE-03 · acesso direto ao origin · 2026-12-16 04:57 UTC

- GET HTTPS anônimo diretamente a `2.25.146.62` com Host/SNI `doctorsale.com.br` retornou readiness `0058`; porta 80 redirecionou para HTTPS. Evidência `docs/qa/ORIGIN-DIRECT-READONLY-CHECK-20261216-0457UTC.md`.
- O origin é alcançável fora da Cloudflare, então limiter somente no edge seria contornável. É necessária proteção no origin e homologação do limiter/alerta. Nenhuma ACL, firewall, Nginx, painel ou outro serviço foi alterado; GATE-03 segue aberto.

## Reconciliação do plano de corte · 2026-12-16

- `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md` agora aponta para o HEAD `693e8e5ee4903cb32be97873dc77bb56e0525f05` e CI 5/5 em push `49724018703` e PR `49724023431`; main permanece `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- O plano incorpora a evidência de acesso direto ao origin e explicita os gates externos ainda necessários. `git diff --check` passou. PR segue OPEN/DRAFT; nenhum servidor, EasyPanel, DNS, banco ou volume foi alterado; sem merge/deploy. Primeiro cliente NÃO LIBERADO.

## CI da reconciliação do plano de corte · 2026-12-16

- Commit `ff0f4a392473470519ada6dd6b3f178cb0929724` atualizou o plano de corte ao read-back presente. GitHub PR #1 segue OPEN/DRAFT, base `d5cd61570f767356c6ba91e914e8f789c7cc897e`; workflows push `49723509081` e pull request `49723516228` passaram 5/5 jobs cada (backend/PostgreSQL, frontend, Compose guards, secret scan, OCI/SBOM e proxy smoke).
- Reconciliados plano, PR e Orca neste checkpoint. Primeiro cliente segue NÃO LIBERADO; nenhum servidor, EasyPanel, DNS, banco, volume, merge ou deploy foi alterado.


## Alinhamento do corte ao HEAD documental atual · 2026-12-16

- Plano distingue agora HEAD documental `af760491eec3e48a0aa935e8c5b28d49987c9a52` e candidato de código `693e8e5ee4903cb32be97873dc77bb56e0525f05`. CI do `af76049`: push `49724603610` e PR `49724614350`, ambos 5/5 (backend/PostgreSQL, frontend, Compose, secret scan, OCI/SBOM/proxy).
- PR #1 segue OPEN/DRAFT e `main` em `d5cd61570f767356c6ba91e914e8f789c7cc897e`; nenhum merge/deploy/servidor alterado. Primeiro cliente NÃO LIBERADO pelos gates externos e semânticos já registrados.

## CTT-21 · revalidação de autorização e responsável · 2026-12-16

- Revisão focal encontrou TOCTOU nas gravações de atividade: grants e `contactView` vinham do principal pré-transação, sem serialização com alterações administrativas; a criação também aceitava responsável cujo acesso efetivo/visão não alcançava o contato.
- `contact-activities.ts` agora compartilha o advisory lock de autorização, relê o acesso do ator e responsável, mantém `contact.write`/`contact.sensitive.read` e verifica a visão do responsável até o commit. Sem grant novo ou ampliado. Parecer `docs/qa/CONTACT-ACTIVITIES-AUTHORIZATION-RACE-REVIEW-20261216.md`; CTT-21/C-08 continuam PARCIAIS pela automação de canal gated, permissão de catálogo sem decisão e revisão global incompleta.
- CI do commit `f7a64e5ecbc208feec123b378c9ce26a405acd6a` passou 5/5 em push `49726474701` e PR `49726480253` (backend/PostgreSQL, frontend, Compose, secret scan, OCI/SBOM e proxy smoke). `git diff --check` passou; testes não foram executados localmente. Nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes.


## CI · correção focal CTT-21 · 2026-12-16

- Commit `f7a64e5ecbc208feec123b378c9ce26a405acd6a` passou 5/5 jobs no push `49726474701` e PR `49726480253`, incluindo backend Node 22/PostgreSQL 16. O CI cobre a suíte backend existente; nenhum teste de corrida novo foi adicionado ou executado localmente.
- PR permanece OPEN/DRAFT e primeiro cliente NÃO LIBERADO.

## C-08 · revisão semântica focal do catálogo · 2026-12-16

- Revisadas as quatro rotas do catálogo contra C-08/MK-127 e migrations 0024/0031. Sessão, `access.view`/`access.manage`, tenant/RLS, colisões sem sobrescrita e regra `ever_used` observados; nenhum bypass identificado no escopo focal.
- Parecer `docs/qa/ACTIVITY-TYPES-AUTHORIZATION-REVIEW-20261216.md`. Nenhuma permissão ou comportamento alterado; permissão própria continua sem decisão, automação externa gated e revisão global incompleta. Nenhum teste local executado.
## Corrida de autorização · gravações do histórico do contato · 2026-12-16

- `PUT /api/contacts/:id/marketing-consent` e `POST /api/contacts/:id/first-contact/remove` agora serializam a mutação contra alterações concorrentes de usuário/perfil/grupo: lock compartilhado, releitura de usuário/perfil/grant e `contact_view`, depois lock da linha do contato. Nenhuma permissão foi alterada.
- Relatório focal: `docs/qa/CONTACT-HISTORY-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`; inventário semântico e gap map atualizados. Nenhum teste adicionado ou executado localmente. CI do código `d524c18` passou 5/5 nos workflows push `49728907359` e PR `49728913004`.
- Read-back: PR #1 OPEN/DRAFT, HEAD `d524c18e577f17356b29c8e1a07d1756c5a714b3`, base `main` `d5cd61570f767356c6ba91e914e8f789c7cc897e`. PR body reconciliado. Estado permanece `semantic_authorization_reviewed:false`, CTT-14/15 PARCIAIS e primeiro cliente NÃO LIBERADO; sem merge/deploy e servidor/EasyPanel/DNS/banco/volumes intocados.

## Corrida de autorização · gravações CRM de Contatos e Empresas · 2026-12-16

- Sete handlers de criação/edição/exclusão adquirem o lock compartilhado de acesso no início da transação e revalidam grants/visão efetivos; o endpoint separado de gerente de empresa confere o grant efetivo no `UPDATE`, preservando `contact.manager.edit` sem exigir `contact.write`. Alterações de visão concorrentes falham fechado.
- Parecer `docs/qa/CONTACT-COMPANY-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`; inventário semântico e linhas CTT-18/CTT-23 atualizados sem promover os estados.
- Nenhum teste adicionado ou executado localmente; `git diff --check` passou. CI código `c6efc83` passou 5/5 no push `49731410125` e PR `49731416034`. Commits intermediários registram o erro de tipagem e o teste de contrato que orientou a correção final.
- PR #1 read-back reconciliado: OPEN/DRAFT, HEAD `8af41a4`, base `d5cd615`; corpo atualizado. Orca e catálogo do portfólio apontam ao mesmo HEAD; CI documental push `49732111007` passou 5/5. Revisão semântica global e primeiro cliente seguem NÃO LIBERADOS; sem alteração em servidor/EasyPanel/DNS/banco/volumes.

## CTT-21 · escrita de leitura de lembrete e revogação concorrente · 2026-12-16

- Revisão focal encontrou que `POST /api/notifications/:id/read` usava grants/`contact_view` capturados antes da transação. Agora a mutação toma o lock compartilhado de acesso, recarrega usuário/perfil/grants/visão e aplica a visão atual na leitura `FOR UPDATE` antes de mudar `read_at`.
- Parecer `docs/qa/CONTACT-ACTIVITY-REMINDER-READ-AUTHORIZATION-RACE-REVIEW-20261216.md`; inventário semântico e CTT-21 no gap map atualizados. Revisão estática; nenhum teste adicionado/executado, e CI existente não prova especificamente essa corrida. `git diff --check` passou.
- Primeiro cliente segue NÃO LIBERADO; sem merge/deploy ou alteração no servidor/EasyPanel/DNS/banco/volumes.

## Canais e filas · corrida entre gravação e revogação de acesso · 2026-12-16

- Seis mutações em `channels.ts` passam a tomar lock compartilhado e recarregar usuário/perfil/grants/escopo efetivos antes de alterar configuração; filtros de canal/fila e preservação de relações ocultas passam a usar o acesso corrente.
- Parecer `docs/qa/CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md`, inventário semântico e gap map atualizados. `git diff --check` passou; nenhum teste adicionado/executado localmente. CI do código `9fd9d0c` passou 5/5 no push `49734720501` e PR `49734724131`; a suíte existente não é teste específico da corrida.
- Sem mudança de grants ou requisitos. Primeiro cliente segue NÃO LIBERADO; sem alteração em produção/servidor/EasyPanel/DNS/banco/volumes.

## Rechecagem GATE-03/04 · origem direta e versão servida · 2026-12-16 06:30 UTC

- GET de readiness pelo domínio via Cloudflare e pelo IP de origem `2.25.146.62` responderam 200 e `schema=0058_dsp_campaign_permanent_gate`. Resposta direta veio de `nginx`, confirmando contorno da edge; HSTS ausente nas duas respostas.
- Relatório `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261216-0630UTC.md`. Read-only, sem sessão ou escrita. GATE-03 e GATE-04 permanecem abertos; nenhum acesso de escrita ao servidor.

## CTT-22/CTT-13 · revalidação de acesso a documentos e fotos privadas · 2026-12-16

- Documentos privados e fotos de contatos revalidam usuário/perfil/grants sob lock compartilhado nas rotas de leitura, gravação, exclusão e nas etapas relevantes dos uploads. Fixtures existentes receberam apenas dados sintéticos para modelar usuário/perfil/grants efetivos; não foram adicionados nem executados testes localmente.
- Pareceres `docs/qa/CTT22-DOCUMENT-ACCESS-REVOCATION-RACE-REVIEW-20261216.md` e `docs/qa/CTT13-CONTACT-PHOTO-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; inventário e gap map atualizados sem alterar estados de produto.
- CI do código `3c2cc6a` passou 5/5 no push `49742199710` e PR `49742206532`. Suíte existente passa; não demonstra a interleaving específica. `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO permanecem. Sem merge/deploy e servidor/EasyPanel/DNS/banco/volumes intocados.

## PRD-05 · revalidação de acesso a arquivos privados de produtos · 2026-12-16

- Listagem, upload, conteúdo e exclusão de arquivos de produto revalidam `products.files.manage` sob lock compartilhado; upload revalida nas fases pré-parse, pré-scanner, reserva/finalização e leitura mantém lock ao obter bytes.
- Parecer `docs/qa/PRD05-PRODUCT-FILES-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; fixture existente usa grants sintéticos. Não foram adicionados nem executados testes localmente.
- CI do código `4348618` passou 5/5 no push `49743625291` e PR `49743633961`; a suíte não prova a interleaving. PRD-05, revisão semântica global e primeiro cliente permanecem não liberados. Sem alteração em servidor/EasyPanel/DNS/banco/volumes.

## CTT-16 · autorização e serialização do scheduler de status · 2026-12-16

- GET/PUT da configuração revalidam grants atuais sob lock compartilhado. Atualização do prazo serializa com o sweep por tenant.
- Parecer `docs/qa/CTT16-CONTACT-STATUS-AUTOMATION-AUTHORIZATION-RACE-REVIEW-20261216.md`; CTT-16 continua PRONTO conforme gap map, sem alterar o rótulo.
- CI `d436203` passou 5/5 no push `49744913246` e PR `49744921516`; testes locais não foram executados/adicionados e CI não prova interleaving. Auditoria global e gates do primeiro cliente continuam abertos; servidor/EasyPanel/DNS/banco/volumes intocados.

## LST/DSP · escopo atual em audiência e simulação · 2026-12-16

- Prévia agregada LST, recipientes DSP e simulação/lançamento local revalidam grants atuais e `contact_view` sob lock compartilhado antes de consultar ou persistir o snapshot de candidatos. Nenhum envio real foi habilitado.
- Parecer `docs/qa/DSP-AUDIENCE-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; CI do código `357cd23` passou 5/5 nos runs push `49746083555` e PR `49746091424`.
- Revisão focal, sem teste local adicionado/executado; CI existente não prova a corrida e a família LST/DSP não foi inteiramente revista. Estados dos requisitos mantidos; auditoria semântica global e primeiro cliente seguem NÃO LIBERADOS. Nenhuma alteração de infraestrutura.

## CTT-20/21 · leituras privadas de timeline e atividades · 2026-12-16

- Timeline, catálogo de tipos e leituras de atividades revalidam permissões, `contact_view` e escopo de conversas sob lock antes de buscar eventos/descrições.
- Parecer `docs/qa/CTT20-21-PRIVATE-TIMELINE-ACTIVITY-READ-REVALIDATION-20261216.md`; gap map e inventário semântico reconciliados mantendo CTT-20/21 PARCIAIS.
- CI do código `01ecf65` passou 5/5 no push `49747825943` e PR `49747834241`; nenhum teste local adicionado/executado e suíte não prova a corrida. Auditoria global e primeiro cliente continuam NÃO LIBERADOS; servidor/EasyPanel/DNS/banco/volumes intocados.
## CONV-12 / EML · revogação concorrente durante gravação · 2026-12-16

- Cinco operações em Pendentes e Meus E-mails agora adquirem lock compartilhado de autorização, recarregam estado/grants/visão e só então executam a escrita; escopo/ownership/tenant permanecem validados. Parecer `docs/qa/CONV12-EMAIL-AUTHORIZATION-RACE-REVIEW-20261216.md` e revisões específicas atualizados.
- Revisão estática, `git diff --check` passou; testes locais não foram adicionados/executados. CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49737008353` e PR `49737013462`; não provam especificamente a interleaving.
- CONV-12 permanece PARCIAL e EML GATED; `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO. Nenhum acesso de escrita ao servidor/EasyPanel/DNS/banco/volumes, sem merge/deploy.
## CTT-17 / CTT-28 · revogação concorrente em gravações de tags · 2026-12-16

- As rotas que atualizam tags de contato e tags profissionais agora recarregam grants efetivos e `contact_view` sob o lock compartilhado de autorização, antes de bloquear/escrever o contato. Parecer `docs/qa/CONTACT-TAGS-AUTHORIZATION-RACE-REVIEW-20261216.md`; rótulos, grants e classificação do gap map não mudaram.
- Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado/executado localmente; CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49738081624` e PR `49738087981`, sem demonstrar a interleaving específica.
- CTT-17 permanece PRONTO e CTT-28 PARCIAL conforme o mapa; `semantic_authorization_reviewed:false`, primeiro cliente NÃO LIBERADO. Sem acesso de escrita ao servidor/EasyPanel/DNS/banco/volumes ou deploy.
## CONV-25 · revogação concorrente em respostas pessoais · 2026-12-16

- POST/PUT/DELETE de respostas rápidas pessoais agora recarregam usuário/perfil/grant sob lock compartilhado dentro da transação. Ownership pessoal e tenant permanecem na condição SQL; nenhum grant foi alterado.
- Parecer estático `docs/qa/CONV25-PERSONAL-QUICK-REPLIES-AUTHORIZATION-RACE-REVIEW-20261216.md`; `git diff --check` passou. Nenhum teste local adicionado/executado; CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49740433094` e PR `49740436236`; não provam especificamente a interleaving.
- CONV-25 mantém o status do gap map; auditoria global continua incompleta e primeiro cliente NÃO LIBERADO. Servidor/EasyPanel/DNS/banco/volumes intocados.
## CHT-01 · revalidação no chat interno legado · 2026-12-16

- Rotas autenticadas de participantes, leitura e envio agora recarregam usuário/perfil/grant sob lock transacional antes da operação. Parecer `docs/qa/CHT01-PERSONAL-CHAT-AUTHORIZATION-RACE-REVIEW-20261216.md`; `conv.chat` segue indisponível e CHT-01 GATED.
- Alteração não habilita a função nem resolve proposta/retencão/tempo real; revisão estática, sem teste local dedicado. CI `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`, sem prova específica da interleaving.
- Primeiro cliente NÃO LIBERADO e auditoria global incompleta; servidor/EasyPanel/DNS/banco/volumes intocados.
## CTT-09 · revogação concorrente nas listas de qualificação · 2026-12-16

- POST/PUT/DELETE de opções agora recarregam acesso e revalidam `access.manage` sob lock compartilhado antes da gravação. Regras de opções e atualização transacional dos contatos foram preservadas.
- Parecer `docs/qa/CTT09-QUALIFICATION-OPTIONS-AUTHORIZATION-RACE-REVIEW-20261216.md`; revisão estática e `git diff --check`; testes locais não adicionados/executados. CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49740433094` e PR `49740436236`; não provam especificamente a interleaving.
- CTT-09 mantém classificação PRONTO local; auditoria global incompleta, primeiro cliente NÃO LIBERADO. Sem mudança remota.
## Catálogo de tags · revogação concorrente de `access.manage` · 2026-12-16

- POST/PUT de `/api/settings/tags` agora recarregam acesso e revalidam `access.manage` sob lock compartilhado dentro da transação. Regras de tipo/owner permanecem.
- Parecer estático `docs/qa/TAG-CATALOG-AUTHORIZATION-RACE-REVIEW-20261216.md`; nenhum teste local dedicado; CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49740433094` e PR `49740436236`; não provam especificamente a interleaving.
- Auditoria global e primeiro cliente seguem não liberados; sem alteração em produção.
## CTT-27 · revogação concorrente em operações de contatos · 2026-12-16

- Importação CSV, exportação e ações em lote agora recarregam usuário/perfil/grants/`contact_view` sob lock compartilhado; exportação de convênio revalida `contact.sensitive.read`, e cada ação bulk revalida seus grants específicos.
- Parecer estático `docs/qa/CTT27-CONTACT-OPERATIONS-AUTHORIZATION-RACE-REVIEW-20261216.md`; `git diff --check` passou; nenhum teste local adicionado/executado. CI de `a809e20` falhou no typecheck porque `contact_view=all` tornava impossível verificar `mine/group`; o corretivo mantém gerente nulo na importação. CI do commit `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`; não prova a interleaving.
- CTT-27 mantém classificação PRONTO local; gates do cliente e revisão semântica global continuam abertos. Sem alteração remota.
## CONV-24 · revogação concorrente em respostas compartilhadas · 2026-12-16

- Listagem, leitura por conversa, criação e edição agora recarregam grants e escopos efetivos de filas sob lock transacional antes da operação; estado `queues.view_all` e `visibility()` também atuais.
- Parecer estático `docs/qa/CONV24-COMPANY-QUICK-REPLIES-AUTHORIZATION-RACE-REVIEW-20261216.md`; nenhum teste local dedicado; CI deste diff pendente e sem prova específica da corrida.
- Rótulo PARCIAL e decisão de produto sobre `{protocolo}` preservados. Auditoria global e primeiro cliente seguem não liberados; produção intocada.
## CTT-22 · revogação concorrente em documentos privados · 2026-12-16

- Tipos, listagens, metadados, bytes, exclusão e etapas de upload agora revalidam usuário/perfil/grants/`contact_view` sob lock; preParsing, preflight, pendência S3 e finalização após scanner/storage cobertos. Compensação de arquivo/objeto existente preservada.
- Parecer estático `docs/qa/CTT22-DOCUMENT-ACCESS-REVOCATION-RACE-REVIEW-20261216.md`; `git diff --check` passou; testes locais não adicionados/executados. CI do diff pendente e sem prova específica da corrida.
- CTT-22 continua PARCIAL pelos gates de S3/antimalware/OCR/retenção/privacidade. Auditoria global e primeiro cliente continuam NÃO LIBERADOS. Sem mudança remota.

## Leituras principais e histórico de Contatos · 2026-12-16

- `GET /api/contacts/:id`, busca e históricos recarregam grants/`contact_view` sob lock. Histórico de conversas também exige `conv.view` efetivo e usa escopo atual; dados sensíveis usam grants atuais.
- Parecer `docs/qa/CONTACT-READ-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática, `git diff --check` limpo. Nenhum teste local adicionado/executado. CI do commit `07b2ca3` passou 5/5 no PR `49750518167` e `3342960` passou 5/5 no push/PR `49751244622`/`49751252438`, sem prova específica da interleaving.
- CTT-23 permanece PARCIAL; `semantic_authorization_reviewed:false`, GATE-03/04 e primeiro cliente NÃO LIBERADO. PR #1 OPEN/DRAFT; sem merge/deploy ou alteração no servidor/EasyPanel/DNS/banco/volumes.

## Autorização CRM de Flows · 2026-12-16

- Todas as rotas GET de Flows/configuração/automações/notificações/tarefas recarregam o grant requerido e escopos atuais sob lock; `flow.value.view` e `conv.view` são verificados com acesso atual e títulos são mascarados sem `flow.view`.
- Atualização `2b0810c`: mutações de Flow, checklist, configuração, automações e tarefas revalidam grants e usuário ativo dentro da transação; campos de contato/conversa/valor são revalidados conforme o payload. Criação `f45cb4a` passou 5/5 nos runs `49756671417`/`49756683852`; `2b0810c` passou 5/5 nos runs `49757017905`/`49757027339`.
- Parecer focal `docs/qa/FLOW-CRM-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; nenhum teste local foi adicionado/executado e a suíte não prova a interleaving.
- Reconciliação atual: PR #1 OPEN/DRAFT, base `d5cd615`; CI do código `2b0810c`, do parecer `339b85a`, do TRACKING `b256b24` e do estado deste registro passou 5/5 em push/PR. Orca e catálogo do portfólio são reconciliados ao final desta rodada; sem merge/deploy/alterações remotas.
- CTT-19 mantém o status existente; `semantic_authorization_reviewed:false`, auditoria dos 262 handlers e gates GATE-03/04/cliente continuam abertos. Sem merge/deploy ou alterações em produção.

## Dashboards · revalidação durante revogação concorrente · 2026-12-16

- As oito leituras de dashboard recarregam acesso efetivo sob lock compartilhado dentro da transação e revalidam grants de página/domínio antes das consultas. Visão de conversas/contatos e acesso a valores monetários vêm do estado atual.
- Parecer focal atualizado em `docs/qa/DASHBOARD-AUTHORIZATION-REVIEW-20261214.md`; inventário semântico reconciliado. Revisão estática e `git diff --check`; nenhum teste local adicionado/executado e a suíte existente não prova a interleaving.
- `semantic_authorization_reviewed:false`, gates GATE-03/04 e aceites do primeiro cliente continuam abertos. Sem merge/deploy ou alteração no servidor/EasyPanel/DNS/banco/volumes.

## Tags e encerramento · revalidação durante revogação concorrente · 2026-12-16

- Rotas de catálogos de tags/motivos, configuração de regras Flow, mutação de tags, prévia e encerramento individual/em lote/Entrada agora recarregam grants e escopos sob lock dentro da transação; as consultas usam `visibility()` atual.
- Parecer `docs/qa/CLOSE-TAG-FLOW-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática e `git diff --check`, sem teste local dedicado. CI de `48e3e07` passou 5/5 nos runs push/PR `49762870633`/`49762879403`; não prova isoladamente o interleaving.
- REC/PROP e disponibilidade de grants foram preservados. Auditoria dos 262 handlers, GATE-03/04 e aceites do primeiro cliente permanecem abertos; sem merge/deploy ou alterações em produção.

## Conversas, mensagens e requisição · revalidação durante revogação concorrente · 2026-12-16

- Listagem/detalhe/timeline, aceite, mensagem simulada/resposta/entrega/retry e leitura/escrita de requisição agora revalidam grants/escopos sob lock transacional. Dados de saúde só são selecionados após revalidar `contact.sensitive.read`.
- Parecer `docs/qa/CONVERSATION-READ-MESSAGE-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática e `git diff --check`, sem teste local dedicado. CI de `53f0e62` passou 5/5 nos runs push/PR `49764806494`/`49764818301`; não prova a interleaving específica.
- Envio segue simulado; auditoria dos 262 handlers, GATE-03/04 e aceites externos permanecem abertos. Sem alteração em produção, merge ou deploy.

## Transferências e notificações · revalidação contra revogação concorrente · 2026-12-16

- Transferência, destinos elegíveis e leitura/marcação de notificações de transferência agora revalidam `conv.transfer`/`conv.view`, perfil ativo e escopos atuais sob lock compartilhado antes da consulta/mutação.
- Parecer focal `docs/qa/CONVERSATION-TRANSFER-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`; revisão estática e `git diff --check`, sem teste local dedicado. CI de `db8897e` passou 5/5 nos runs push/PR `49766364334`/`49766377958`; não prova a interleaving específica.
- Auditoria dos 262 handlers e gates do primeiro cliente permanecem abertos; sem merge/deploy ou alterações em produção.

## Administração de acesso · revalidação sob revogação concorrente · 2026-12-16

- Mutações de perfis, grupos, usuários, convites e revogação de sessões agora adquirem o lock administrativo exclusivo, recarregam o acesso do ator e revalidam `access.manage`/autoridade antes de gravar. As validações de grants e escopos usam o estado atual.
- Leituras de perfis, convites, grupos, usuários, prévia de visibilidade e recursos também usam `access.view` e escopos atuais sob lock compartilhado; CI deste follow-up ainda pendente.
- Parecer focal `docs/qa/ACCESS-ADMINISTRATION-AUTHORIZATION-RACE-REVIEW-20261216.md`; revisão estática. CI de `30c6197` passou 5/5 nos runs push/PR `49768209667`/`49768218840`; nenhuma prova específica de interleaving foi adicionada.
- `semantic_authorization_reviewed:false`, auditoria semântica dos 262 handlers, GATE-03/04 e aceites do primeiro cliente continuam abertos. PR #1 OPEN/DRAFT; sem merge/deploy ou alteração no servidor/EasyPanel/DNS/banco/volumes.

## Contatos e catálogos de organização · principal efetivo sob lock · 2026-12-16

- Criação/edição de contatos, gerente de contas, fila preferencial, contatos semelhantes, duplicidade e cartão após gravação agora usam grants/visão/escope atual. Duplicidade só revela nome/ID no `contact_view` atual, e consulta CPF somente com grant sensível atual. O pre-handler de IDs também usa a visão atual.
- Organização, unidades/departamentos e catálogo de tipos de atividade revalidam seus grants atuais sob lock dentro da transação.
- Pareceres `docs/qa/CONTACT-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md` e `docs/qa/ORG-ACTIVITY-CATALOG-AUTHORIZATION-RACE-REVIEW-20261216.md`; revisão estática, sem testes locais. CI de `8e1f7a9` passou 5/5 em push/PR; o commit integrado `5aa77e0` passou CI push/PR 5/5 (`49771634118`/`49771647948`), sem provar especificamente interleavings.
- Auditoria dos 262 handlers, GATE-03/04 e aceites do primeiro cliente continuam abertos; servidor/EasyPanel/DNS/banco/volumes intocados.

## Aproximação visual ao mockup autenticado · 2026-12-16

- A auditoria comparativa autenticada foi registrada em `docs/qa/MOCKUP-VISUAL-ALIGNMENT-20261216.md`. Conta de avaliação sem canais/filas no escopo; não foram criados dados nem selecionados contatos automaticamente. O mockup permanece preservado.
- O menu lateral começa compacto em viewports abaixo de 1600 px, aproximando o shell ao trilho de ícones da referência; expansão manual permanece disponível. Responsividade móvel existente foi preservada.
- Typecheck e build Vite em `/tmp/doctorsale-visual-build` passaram; build padrão bloqueado por diretórios locais `node_modules`/`dist` pertencentes a root. Sem testes locais, merge, deploy ou alterações de produção. CI `49914597342`/`49914615645`: web build falha por pin de pacote Alpine `r32` indisponível (índice atual oferece `r34`); jobs frontend, backend, Compose e secret scan passaram. Pin de container não alterado nesta tarefa visual.
- GATE-03/04, auditoria semântica dos 262 handlers e gates do primeiro cliente continuam abertos.

## Correções pós-CI · modo customer e imagem web · 2026-12-16

- O CI de `b31441a` identificou duas falhas: teste de startup sem a migration 0093, e pins Alpine `r32` indisponíveis no build web (índice atual `r34`).
- A verificação do tenant reservado agora roda apenas em modo `customer`; teste de runtime declara explicitamente modo `evaluation`, compatível com seu fixture sem a migration 0093. Atualizados pins do frontend para `r34`.
- Correção no commit `a198505`; CI push/PR `49930342809`/`49930351779` passou 5/5 jobs cada (backend/PostgreSQL, frontend, Compose, containers/SBOM e secret scan).
- Reconciliação atual `bbfc0cf`: CI push/PR `49930881854`/`49930889365` também passou 5/5 jobs cada.
- `git diff --check` limpo. Testes/build locais não executados; validação foi feita pelo CI GitHub.
- PR #1 permanece OPEN/DRAFT; nenhum deploy, merge ou alteração no servidor.

- Reconciliar commit documental `4bee154`: CI push/PR `50055379969`/`50055391939` passou 5/5 jobs cada.

## Ajustes de avisos visíveis no build customer · 2026-12-16

- Removido o rótulo “dados sintéticos” do cadastro real de contato; o aviso do chat interno agora diferencia avaliação de customer e recomenda minimização de dados pessoais/de saúde.
- O aviso do módulo de disparos diferencia avaliação de customer e continua informando com clareza que não há provedor conectado nem envio/publicação externa.
- Canal simulado continua indisponível em produção: a API exige `SIMULATED_CHANNEL=0`, e a configuração rejeita explicitamente sua ativação com `NODE_ENV=production`.
- `git diff --check` limpo; CI de push/PR `49932441583`/`49932448125` passou 5/5 jobs cada. Sem deploy/merge/alteração no servidor.

## Bloqueio do seed em modo customer · 2026-12-17

- Leitura do caminho `seed.ts` encontrou que ele bloqueava `NODE_ENV=production`, mas não `DOCTORSALE_DEPLOYMENT_MODE=customer` com runtime development.
- O seed agora falha antes de ler segredos/conectar ao DB nesse modo, evitando povoar um banco customer com tenants sintéticos em execução manual equivocada.
- Parecer `docs/qa/SEED-CUSTOMER-MODE-GUARD-20261217.md`; revisão estática e `git diff --check`; sem teste local. CI push/PR `50054856382`/`50054862993` passou 5/5 jobs cada.
- Não prova DB limpo nem substitui volume isolado. Sem deploy/alterações no servidor.

## Rechecagem pública de GATE-03/04 · 2026-12-17

- Dois GETs read-only de readiness via Cloudflare e origem direta `2.25.146.62`: ambos HTTP 200/schema `0058_dsp_campaign_permanent_gate`; HSTS ausente; origem contornável permanece.
- Candidato local vai até migration 0093. Digest ativo não identificado. Relatório `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261217-1244UTC.md`.
- GATE-03/04 seguem abertos e dependem do deploy/configuração de rede e confirmação do ambiente, sob responsabilidade do usuário; servidor não alterado.

## Caixa de e-mail · autorização das leituras · 2026-12-17

- `GET /api/email/close-reasons`, `/api/email/tags`, `/api/email/queue` e `/api/email/items/:id` revalidam `conv.view` e perfil atual sob lock transacional antes da consulta; busca e visibilidade de contatos usam permissões atuais.
- Commit `aca49dc`; CI push/PR `50118250188`/`50118261394` passou 5/5 jobs cada. Parecer `docs/readiness/2026-12-17-email-queue-read-auth/`. O pool mockado não prova interleaving PostgreSQL real.

## Caixa Pendentes · autorização de leitura · 2026-12-17

- `GET /api/conversations/pendentes` revalida `conv.view`, perfil e escopos atuais sob lock dentro da transação antes de consultar fila e contatos. `GET /api/conversations/pending-reminders` também revalida antes da consulta de metadados.
- Código em `85978cc` e `df8b733`; CI integrado do HEAD `df8b733` push/PR `50122505306`/`50122519549` passou 5/5 jobs cada. Pareceres `docs/readiness/2026-12-17-pending-inbox-auth/` e `docs/readiness/2026-12-17-pending-reminders-auth/`.
- Testes sintéticos usam pool mockado e não provam interleaving PostgreSQL real. Sem deploy/alterações em produção.

## Configuração de requisição e orçamento · autorização vigente · 2026-12-17

- As cinco rotas de leitura/escrita em `requisition-settings.ts` revalidam usuário, perfil e `flow.config.manage` sob lock compartilhado dentro da transação antes do lock de configuração e da operação.
- Commit `5624c76`; CI push/PR `50121807547`/`50121823819` passou 5/5 jobs cada. Parecer `docs/readiness/2026-12-17-requisition-settings-auth/`. A regressão mockada não prova interleaving PostgreSQL real.
- Não alterei o status da permissão proposta `flow.config.manage` para Requisição e Orçamento nem os rótulos REC/PROP.

## Registro de CI · permissão proposta `dsp.report` · 2026-12-17

- A tentativa `6b7a4d8` incluiu uma regressão que esperava alcançar o lock com `dsp.report`; CI push/PR `50120467819`/`50120477479` falhou no backend porque a permissão continua `grantable: false` e a API a rejeita antes da transação.
- Removida a tentativa em `5624c76`; nenhuma permissão, decisão REC/PROP ou comportamento disponível foi alterado. Não habilitar `dsp.report` sem aprovação do requisito e da matriz.

## Read-back do HEAD · 2026-12-17

- Branch `codex/prod-readiness-local`, HEAD `514e7e8a88a98616747fa35deb7d117e5c0caa46`; PR #1 continua OPEN/DRAFT contra `main` em `d5cd615`. Código de autorização `df8b733` passou CI push/PR `50122505306`/`50122519549`; reconciliação documental `514e7e8` passou CI push/PR `50124115988`/`50124132436`, 5/5 jobs cada.
- PR body, Orca e catálogo foram reconciliados para o HEAD `514e7e8`; a atualização deste registro está sendo publicada agora. Suite local não foi executada. `git diff --check` passou antes dos commits.
- Auditoria semântica dos 262 handlers, PRD-09–12, GATE-03/04, privacidade/retenção, integrações e aceite do primeiro cliente permanecem abertos. Sem merge, deploy ou alteração no servidor.

## CONV-01 · revalidação de grant no logout · 2026-12-17

- `POST /api/auth/logout` agora revalida `conv.transfer` sob lock compartilhado dentro da transação antes de enviar conversas para Pendentes. A regressão PostgreSQL sintética confirma 403 sem logout nem alteração de conversa se o grant for revogado após autenticação.
- Código `2cc2da4`; CI push/PR `50126721220`/`50126736696` passou 5/5 jobs cada. O log backend/PostgreSQL registra o teste focal como `ok 11`. Parecer `docs/readiness/2026-12-17-logout-pending-auth/` e inventário semântico atualizados nesta reconciliação.
- PR #1 OPEN/DRAFT; nenhum merge/deploy/alteração de produção. `semantic_authorization_reviewed:false`, auditoria dos 262 handlers e os gates restantes de produção continuam abertos.

## Catálogo de permissões · revogação concorrente · 2026-12-17

- Corrigi `GET /api/access/catalog`: agora revalida `access.view` sob o lock compartilhado dentro da transação antes de devolver o catálogo. Payload, grants e REC/PROP permanecem inalterados.
- Teste sintético em `backend/test/access-routes.test.ts` modela a retirada do grant após autenticação e espera 403. O primeiro CI da reconciliação `f1a3385` falhou porque a asserção comparou o objeto `error` com uma string; o log confirmou status 403 e código `forbidden`. `1517a19` corrigiu a asserção para `error.code`; CI push/PR `50130346339`/`50130357691` passou 5/5 jobs cada. Backend/PostgreSQL: 1012/1012, teste focal `ok 53`. O pool mockado não demonstra disputa PostgreSQL real.
- Parecer `docs/readiness/2026-12-17-access-catalog-auth/`; revisão semântica dos 262 handlers e gates do primeiro cliente continuam abertos. Sem mudança em produção, servidor ou deploy.

## Read-back documental · catálogo de acesso · 2026-12-17

- Commit documental `82e3dee` passou CI push `50131065537` e PR `50131078133`, ambos 5/5 jobs; backend/PostgreSQL, frontend, Compose, secret scan, builds/scans OCI/SBOM e smoke do proxy concluídos.
- Código focal `f8d55a2` e regressão corrigida `1517a19` passaram anteriormente CI push/PR `50130346339`/`50130357691`, 5/5 cada; backend 1012/1012.
- PR #1 permanece OPEN/DRAFT. Auditoria global de 262 handlers, gates GATE-03/04, privacidade/retenção, integração e aceite do primeiro cliente seguem abertos. Nenhuma alteração no servidor ou deploy.

## Read-only: modo público Customer · 2026-12-17

- Em `https://doctorsale.com.br/`, sem login e sem enviar formulários, o navegador retornou título `DoctorSale · MVP local (dados fictícios)` e a tela exibia `AMBIENTE DE AVALIAÇÃO · DADOS FICTÍCIOS` / `Use somente dados fictícios nesta avaliação.`
- O candidato HEAD `2336ffd` define `customer` como padrão do EasyPanel API/bootstrap/frontend; a observação pública indica bundle configurado como evaluation ou artefato antigo/diferente. Sem digest/commit/runtime identificável, não é possível distinguir causa nem inferir conteúdo do banco.
- Evidência `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`. Read-only; servidor/EasyPanel/DNS/banco/volumes intocados. Após deploy pelo operador, confirmar variável customer, rebuild no commit escolhido, ausência do aviso de avaliação, digest e schema. GATE-03/04 e liberação do primeiro cliente permanecem abertos.

## Comparação de bundle público · 2026-12-17

- O HTML público ainda tem título `DoctorSale · MVP local (dados fictícios)` e referencia JS `index-C_yuRTFh.js` com banner/instruções Evaluation. SHA-256 remoto `4f534d806583a2d192295697f873142256c2ec081a68cc5ad7b2ac2489e7bf16`.
- Builds locais do candidato `d8f7d98` (deps instaladas; nenhum teste ou instalação): Customer não contém o banner (hash `f84cb476d43fab5e61af6ce8b57df65266eeb53667deb1c9cf1b4393f710daa2`), Evaluation contém (hash `e7b8a9df8228a27cd2d0573443e6e26df4dfbbb20c9fd30348744e6fe730aa9e`). Bundle público é Evaluation/antigo/diferente; não corresponde aos builds atuais.
- A resposta pública não incluiu `Strict-Transport-Security`. Detalhes e ação de rebuild Customer em `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`. Só o operador pode corrigir via deploy; nenhum servidor foi alterado.

## Guarda Customer no Compose EasyPanel · 2026-12-17

- Ajustei `deploy/easypanel/compose.yaml` para definir `customer` na API, bootstrap e build web sem interpolar `DOCTORSALE_DEPLOYMENT_MODE`; tags das imagens locais agora dizem `:customer`. Isso protege contra a variável Environment isolada, mas um override Compose explícito do EasyPanel pode sobrescrever a configuração e deve ser lido de volta antes do deploy.
- Retirei `DOCTORSALE_DEPLOYMENT_MODE` do `.env.example` EasyPanel e atualizei o guia de instalação. Fluxo de Evaluation da raiz/CI permanece separado; não alterei stack de QA.
- O validador verifica que uma variável Environment Evaluation não altera modo nem imagens no Compose base; ele não valida overrides gerados pelo EasyPanel. A mudança ainda não está implantada; precisa integrar/deployar branch e conferir bundle servindo Customer. GATE-03/04 e outros gates continuam abertos.

- O título público `DoctorSale · MVP local (dados fictícios)` coincide exatamente com `frontend/index.html` do `main` base `d5cd615`; o candidato Customer muda o título para `DoctorSale`. Indício forte de que o domínio serve `main`/artefato anterior, mas não prova o commit publicado.
- CI do commit de comparação `f33454e` passou push `50134997690` e PR `50135006750`, 5/5 jobs cada; nenhum deploy foi realizado.

## Read-back Customer-only EasyPanel · 2026-12-17

- Commit `7dd9ec6` fixa API, bootstrap e build web Customer no Compose base, com tags `:customer`; `.env.example`/guia atualizados. O Compose base ignora uma variável Environment de modo, mas override Compose explícito do EasyPanel ainda requer inspeção da configuração mesclada.
- A primeira validação revelou uma checagem incompleta porque `bootstrap-admin` e `reset-master-password` são serviços por perfil. Commit `94748a3` ativa ambos os perfis no caso de verificação; CI push `50138483234` e PR `50138494128` passou 5/5 jobs cada.
- PR #1 continua OPEN/DRAFT, branch limpa e sem merge/deploy. A origem pública segue servindo bundle Evaluation/antigo; nenhum servidor, banco, volume ou serviço foi alterado. Primeiro cliente NÃO LIBERADO.
- Permanecem abertos GATE-03/04, digest/commit e schema publicados, HSTS/proxy/origem direta, revisão semântica dos 262 handlers, privacidade/base legal/retenção, storage/antimalware, provedores/integrações e aceite de produto.

## Rechecagem pública anônima · 2026-12-17 19:37 UTC

- GET `/`, `/healthz` e `/api/health/ready`: 200; schema público `0058_dsp_campaign_permanent_gate`. A página ainda identifica avaliação/dados fictícios; bundle público `/assets/index-C_yuRTFh.js` tem o hash já registrado e inclui strings de avaliação.
- HSTS ausente no edge e na requisição HTTPS direta ao origin; o origin responde publicamente, contornando Cloudflare. Isso revalida GATE-03/04 como abertos.
- Leitura anônima não prova conteúdos de banco/volume nem commit/digest implantado. Nenhum login ou mudança no servidor foi feito. Evidência `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`; CI push/PR do commit de read-back `dab8d71` (`50140461013`/`50140469909`) passou 5/5 jobs cada.

## Pré-condição de auditoria visual autenticada · 2026-12-17

- Read-back do Orca: somente a tela pública anônima de Evaluation e o mockup local estão abertos; não há sessão autenticada disponível. A captura de pixels falhou porque as páginas não desenharam frame.
- Não enviei credenciais de produção para a tela Evaluation que pede dados fictícios. Auditoria visual autenticada permanece pendente até o candidato Customer ser servido e haver sessão autenticada no navegador. Mockup e servidor inalterados; detalhes em `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`.


## CI da auditoria visual · 2026-12-17

- HEAD `ff46f56b129f1c0a1a90e025a7e52463cd02c250`: CI push `50143513938` e PR `50143522846` concluíram com sucesso, 5/5 jobs cada (backend/PostgreSQL, frontend, guards EasyPanel, secret scan e builds OCI/SBOM).
- O resultado valida o commit e o pacote do repositório; não demonstra Customer publicado nem fecha os gates externos e funcionais listados acima. PR #1 continua OPEN/DRAFT; sem merge, deploy ou alteração no servidor.


## Revisão estática do modo Customer · conteúdo sintético · 2026-12-17

- Relatório `docs/qa/CUSTOMER-SYNTHETIC-DATA-STATIC-REVIEW-20261217.md`: o candidato fixa Customer no Compose EasyPanel, condiciona os avisos Evaluation ao build Evaluation, recusa seed sintético em production/customer e a API recusa iniciar quando a organização reservada de avaliação existe.
- A revisão é estática e limitada: não prova o conteúdo remoto ou a configuração implantada. A leitura pública ainda encontrou bundle Evaluation/antigo; é necessário deploy pelo operador e read-back do Compose mesclado, HTML/bundle, commit/digest/schema. Mockup preservado e não publicado; sem alteração no servidor.


## Releitura pública edge/origin · HSTS e CSP · 2026-12-17 20:08 UTC

- GET anônimo pelo Cloudflare e HTTPS direto à origem `2.25.146.62` responderam 200 e ainda serviram a página Evaluation; HSTS ausente em ambos e origem acessível diretamente.
- O `frontend/nginx.conf` no candidato `5cc6346` define HSTS e CSP com `blob:`, enquanto ambos os caminhos públicos serviram CSP sem `blob:` e sem HSTS. Confirma divergência entre configuração candidata e resposta pública; não identifica commit/digest nem qual camada removeu/alterou cabeçalhos.
- Evidência atualizada em `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`; só GET e leitura local, sem alteração no servidor. O override EasyPanel e o caminho efetivo precisam de read-back após deploy Customer.


## Auditoria focal CTT-13 · autorização de fotos · 2026-12-17

- Revisão estática de leitura/upload/remoção, escopo de contato, validação de imagem, scanner, RLS e fila de limpeza não encontrou bypass óbvio neste recorte. Parecer `docs/qa/CONTACT-PHOTO-AUTHORIZATION-REVIEW-20261217.md`; inventário semântico atualizado.
- Sem testes novos, sem S3/ClamAV real. CTT-13 segue PARCIAL por aceite, consentimento/retenção e provedor; revisão global de autorização permanece incompleta. Nenhuma alteração no servidor ou em grants/REC/PROP.


## Read-back público e sessão Orca · 2026-12-17 20:19–20:20 UTC

- Root público segue HTTP 200 com título Evaluation, CSP sem `blob:` e HSTS ausente; readiness via Cloudflare e IP direto `2.25.146.62` retorna schema `0058_dsp_campaign_permanent_gate`, abaixo das migrations do candidato.
- Aba pública do Orca continua em login Evaluation, campos vazios, sem sessão. Nenhuma credencial submetida. Evidência `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`; sem alteração remota.


## Guard CSP do proxy web · 2026-12-17

- Reforcei o smoke runtime de `tests/e2e/nginx-proxy-header-smoke.test.mjs`: agora verifica todas as diretivas CSP configuradas, incluindo `blob:` usado por previews/downloads, em root, API e rotas especiais. Evidência motivadora: resposta pública antiga ainda serve CSP diferente da candidata.
- Nenhum teste foi executado localmente; CI disparada após push verifica a alteração. Isso não prova cabeçalhos do deploy remoto. Nenhuma mudança de servidor.


## Read-back do smoke CSP · 2026-12-17

- O commit `f1fb04c` reforçou asserções de CSP do Nginx; CI push `50150225669` e PR `50150240153` passaram 5/5 jobs cada, incluindo backend/PostgreSQL, frontend, Compose, secret scan e imagens/SBOM.
- O smoke valida o container candidato. Produção ainda serve Evaluation e CSP antiga; exige novo read-back edge/origin após o deploy. Sem execução de testes local ou alteração remota.

## Conversão in-place Evaluation → Customer · 2026-12-18

- Direção confirmou que não haverá instalação, banco ou volumes separados. Foi implementada no serviço `migrate` uma conversão única e explicitamente confirmada da organização reservada, preservando o banco, o tipo organizacional, o hash de senha e os catálogos padrão; sessões antigas são revogadas.
- A conversão recusa atomicamente múltiplas organizações/usuários, conflito de identidade ou qualquer registro operacional fora do bootstrap e catálogos de sistema. Não apaga registros automaticamente; a recusa lista somente tabelas e contagens para revisão.
- Typecheck backend, 4 testes unitários focais, integração PostgreSQL e guardas Compose passaram. CI PR #3 `50335949752` passou 5/5 jobs, incluindo scan de imagens/SBOM. Merge `d9c0de7b0d4bcb352597ff09d560ebad859537eb` confirmado em `origin/main`.
- A promoção ainda não foi executada no EasyPanel; o deploy e read-back permanecem com o usuário. Nenhuma alteração no servidor, banco, projeto ou volumes.

## Merge da candidata de prontidão na main · 2026-12-18

- PR #1 foi integrada à `main` por merge commit `93581024b218bd85fa3071cb85d5d001094e132b`; read-back confirma o commit como HEAD de `origin/main`. CI de push `50150891659` e PR `50150912444` passou 5/5 jobs cada.
- Este merge atualiza o código-fonte e a documentação da candidata; não executa deploy nem altera servidor, EasyPanel, DNS, banco, volumes ou serviços existentes. A última leitura pública disponível (2026-12-17) ainda mostrava Evaluation/schema `0058`; estado de produção após este merge não foi verificado e não se presume atualizado.
- Primeiro cliente continua NÃO LIBERADO até deploy pelo responsável, read-back de artefato/schema/cabeçalhos, GATE-03/04, auditoria semântica global, privacidade/retenção, integrações e aceite. Credenciais, backup externo e owner humano permanecem dispensados por decisão da direção.
## Promoção in-place · estado transitório de presença · 2026-12-18

- A tentativa EasyPanel falhou de forma fechada porque a guarda de dados encontrou uma linha `agent_presence:1`. Essa tabela contém disponibilidade operacional criada no login; não representa registro comercial do tenant.
- Ajustei `promoteEvaluationTenant` para permitir esse estado de runtime e, dentro da mesma transação, revogar sessões e colocar os registros de presença offline, limpando pausa ativa. Nenhum registro de negócio é apagado nem a guarda de dados operacionais é removida.
- Guia EasyPanel atualizado. PR #5 (`b9b8f12`) passou CI `50338995846` em 5/5 jobs e foi integrada à `main` no merge `29874bd75b93d7a9777ad743182bd933e7e7df91`. Testes locais não foram executados nesta rodada; backend/PostgreSQL, Compose, frontend, secret scan e build/scan OCI passaram no CI. Nenhuma alteração no servidor, banco, volumes ou deploy.

## Ciclo de refinamento visual · PR #8 · 2026-12-18

- Correções de QA commitadas como `aee6f3c670374673c9a319028a713e3a55da0000` e lidas de volta na branch `adriano2bx/doctorsale-visual-refinement` e no PR #8 (OPEN, base `main`, mergeable). CI `50362427291` passou 5/5 jobs: frontend Node 22, backend Node 22/PostgreSQL 16, secret scan, guardas Compose e build/scan OCI/SBOM.
- Teste de estado de Configurações atualizado para refletir `in-progress` da Central já disponível, mantendo explícito que configurações de disparo estão pendentes; frontend local 19/19. Teste de shell corrigido para expandir o menu antes de verificar o rótulo em 1440 px: 9/9. Fixture E2E adicionou respostas vazias sintéticas para as rotas laterais de Atendimento/notificações; S1 1/1 e roteiro de Flows 7/7 usando `orca-ide` e build frontend local. Nenhuma guarda de autorização ou código do produto foi alterado nesta rodada.
- Tasks Orca `task_1619d0c9418f`, `task_50db64f7a77e`, auditoria `task_17aedfb60ca5` e correção `task_9a5e875f9ffc` concluídas. A reauditoria no Chrome 156 com fixtures sintéticas encontrou 4 P2 (tooltip após rolagem, item ativo cortado em 320 px, ícone desalinhado do h1 em ≤760 px, status de Configurações cortados em zoom de texto simulado 200%); as quatro correções estão em `frontend/src/shell.tsx`, `frontend/src/styles.css` e `frontend/src/flows.css`. Novo E2E `tests/e2e/shell-layout-refinement-ui.test.mjs` passou 14/14; suíte de permissões 9/9; Flows 7/7; `tsc --noEmit`, Vite e `git diff --check` passaram. O build temporário usado nos testes foi comparado byte a byte com os fontes do worktree. Relatório e capturas sintéticas: `/tmp/claude-1000/s/590695023709/scratchpad/PR8-p2-layout-fixes-report.md` e `shots-after/`. A faixa ativa fica dentro dos limites em 320/390/760 px; abaixo de 420 px permanece o logo “D” e o texto doctorsale é ocultado. O zoom textual foi simulado no Chrome. Tarefas continuam usando UTC coerente; fuso organizacional e 6 abas de Produtos seguem decisões, não requisitos.
- Gates restantes: anúncios live do EmptyState sem teste assistivo; Empresas/Safari+VoiceOver; painel de e-mail/Safari/Firefox; zoom de texto real em Firefox/Safari; toque real na faixa de navegação. CI anterior `50360234804` falhava por expectativa desatualizada de progresso, corrigida em `aee6f3c`.
- Nenhuma alteração em servidor, EasyPanel, banco, volumes, produção ou mockup. PR #8 permanece aberto e sem merge; o próximo ciclo visual independente e os gates Safari/VoiceOver, e-mail em Safari/Firefox, zoom real e toque continuam pendentes.
