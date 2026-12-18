## Auditoria estática Customer · dados sintéticos · 2026-12-17
- [x] Inventariar busca por registros fictícios, fixtures, fallback de amostra, simulação, bootstrap, migrations e configuração Compose nos arquivos runtime versionados.
- [x] Não encontrados registros comerciais sintéticos embutidos na UI Customer ou seed no caminho Compose customer. Fixtures identificáveis permanecem em `backend/src/seed.ts`, com NODE_ENV production/customer guard e opt-in; bootstrap evaluation é separado e Customer requer informações explícitas.
- [x] Registrar escopo e limites no pacote `docs/readiness/2026-12-17-customer-synthetic-data/` conforme padrão de diretórios; migrations de perfis/catálogos são configuração padrão, não cadastros ou transações fictícias.
- [x] CI push/PR `50095362767`/`50095375896` passou 5/5 jobs cada: frontend Customer/Evaluation, backend/PostgreSQL, Compose, secret scan e imagens/SBOM.
- [ ] Auditoria dinâmica de banco/volume e verificação do artefato publicado dependem do destino de deploy sob controle do usuário; GATE-04 e primeiro cliente permanecem abertos. Nenhum servidor foi tocado.

## Cópia Customer + correção do teste CSV · 2026-12-17
- [x] Clarificar disponibilidade em Flows/campanhas: commit `95125bf`; push CI `50092371425` passou, PR `50092394472` revelou colisão não determinística no teste CSV (999/1000 testes).
- [x] Restringir a asserção ao campo CSV completo `"4321"`; commit `8e39c0f`, CI push/PR `50093174992`/`50093191741` passou 5/5 jobs cada.
- [x] CI dos ajustes de cópia `793d077` e reconciliação `7d864dc` passou 5/5 push/PR (`50090936774`/`50090945780`; `50091609423`/`50091622549`). Evidência no relatório `docs/qa/CUSTOMER-PRODUCTION-COPY-20261217.md`.
- [ ] Auditoria integral de dados sintéticos e gates de primeiro cliente continuam abertos. Sem servidor/deploy; PR #1 OPEN/DRAFT.

## Auditoria estática de conteúdo Customer · aditivo · 2026-12-17
- [x] Revisar strings de Configurações, Atividades, módulos em construção, Contatos e Listas Inteligentes; remover rótulos de ambiente local/MVP das telas customer sem esconder limitações reais.
- [x] Corrigir contradição: publicar oferta congela revisão; emissão de link separada dá acesso à rota pública `/oferta`; não há envio de mensagens por esse fluxo.
- [x] Registrar a evidência e os limites da busca em `docs/qa/CUSTOMER-PRODUCTION-COPY-20261217.md`; seed sintético permanece guardado por NODE_ENV/modo customer/opt-in. CI do código `793d077` push/PR `50090936774`/`50090945780` passou 5/5 jobs cada.
- [ ] CI da reconciliação documental pendente.
- [ ] Auditoria integral de dados sintéticos e GATE-03/04 continuam abertos; primeiro cliente NÃO LIBERADO. Sem alteração no servidor ou mockup.

## Customer · textos de interface válidos em produção · 2026-12-17
- [x] Atualizar dica acessível de Canais e textos de indisponibilidade em Estoque/Flows para contexto válido em produção.
- [x] Registrar parecer `docs/qa/CUSTOMER-PRODUCTION-COPY-20261217.md`; não omitir as limitações reais das integrações.
- [x] Revisão estática; CI push/PR `50088551993`/`50088565677` passou 5/5 jobs cada. Sem teste/build local e sem alteração no servidor.

## Customer · guarda de simulação na interface de Atendimento · 2026-12-17
- [x] Fortalecer renderização de entrada, resposta e status simulados: requerem build `evaluation`, permissão e feature flag do servidor. CI de `beed993`: push/PR `50085593515`/`50085609451`, 5/5 jobs cada.
- [x] Avaliação agora é explícita em bundle de produção; Vite dev conserva avaliação local por padrão. CI de `e70d841`: push/PR `50086496163`/`50086506820`, 5/5 jobs cada. Relatório `docs/qa/CUSTOMER-ATTENDANCE-SIMULATION-UI-GUARD-20261217.md`; nenhuma conta ou dado existente alterado.
- [ ] Primeiro cliente continua NÃO LIBERADO e nenhuma alteração no servidor foi feita.

## Customer · guarda de startup para canal simulado · 2026-12-17
- [x] Configuração customer rejeita `SIMULATED_CHANNEL=1` também em NODE_ENV development; evaluation permanece liberada em development.
- [x] Node 22.23.4 config suite 27/27; typecheck e diff-check passaram. Node 20 exploratório SIGSEGV é ignorado por runtime não suportado.
- [x] CI push `50078217890` e PR `50078229412`: 5/5 jobs cada; backend/PostgreSQL, frontend, Compose, secret scan e imagens/SBOM mais smoke de headers passaram. A leitura do deploy continua pendente; relatório `docs/qa/CUSTOMER-SIMULATION-STARTUP-GUARD-20261217.md`. Sem alteração de servidor.

## Customer · build Docker direto assume modo customer · 2026-12-17
- [x] Corrigido default `DOCTORSALE_WEB_MODE` do Dockerfile de `evaluation` para `customer`. Compose já enviava customer; agora builds diretos também escolhem avaliação somente explicitamente.
- [x] CI push `50079548030` e PR `50079558961`: 5/5 jobs cada, incluindo builds de evaluation/customer, Compose, regressão backend/PostgreSQL, secret scan e imagens/SBOM com smoke do proxy. Aditivo em `docs/qa/FRONTEND-CUSTOMER-MODE-QA-20261214.md`; sem alteração no servidor.

## Customer · fixtures de e-mail recusadas por modo · 2026-12-17
- [x] Helper e script agora recusam customer mesmo em development, evitando executar fixture contra banco de cliente por erro de ambiente. Sem conexão externa ou gravação.
- [x] CI push `50081161276` e PR `50081173590`: 5/5 jobs cada. Parecer `docs/qa/CUSTOMER-EMAIL-FIXTURE-GUARD-20261217.md`; auditoria global permanece aberta.

## Customer · nome real na criação da conta inicial · 2026-12-17
- [x] Bootstrap customer exige `DOCTORSALE_BOOTSTRAP_ADMIN_NAME` real e recusa nomes genéricos; evaluation preserva o nome sintético em isolamento. Rerun com usuário presente não lê o campo.
- [x] CI push `50083456644` e PR `50083479379` passaram 5/5 jobs cada: backend/PostgreSQL, frontend, Compose, secret scan e builds/scans OCI com smoke do proxy. Guia EasyPanel, Compose, `.env.example` e testes de bootstrap atualizados; nenhuma conta existente ou servidor foi alterado. Parecer `docs/qa/CUSTOMER-BOOTSTRAP-REAL-ADMIN-NAME-20261217.md`.

## GATE-03 · procedimento Cloudflare/EasyPanel preparado · 2026-12-17

- Confirmei `trustProxy:false`, login `POST /api/auth/login`/401, limitador interno por organização/e-mail, topologia `web`→`api` e origem diretamente alcançável; Fastify não pode inferir IP real atrás desse proxy sem configuração confiável.
- Criei `docs/operations/GATE-03-CLOUDFLARE-EASYPANEL-RUNBOOK.md` com expressão por hostname/rota, limites de campos por plano, contagem de 401 quando suportada, resposta API 429, mitigação de bypass por Tunnel/AOP/allowlist com cautelas do host compartilhado, e critérios de aceite/alerta. Fonte técnica Cloudflare citada no documento.
- Não configurei rate limit, Cloudflare, EasyPanel, firewall, servidor, DNS ou tráfego de teste. GATE-03 segue aberto até homologação externa; PR/CI valida somente os documentos/candidato.

## Revisão focal CTT-12 · autorização de links sociais · 2026-12-17

- Revi criação/edição, leitura do cartão, escopo tenant/`contact_view`, persistência e histórico; nenhum bypass identificado. Links hoje são dados do cartão protegidos por `contact.read`, não por grant próprio; alinhar classificação/acesso no inventário final sem inferir nova permissão. Testes E2E e RLS existentes cobrem validação, isolamento entre organizações e minimização do histórico; sem prova de corrida específica. Parecer `docs/qa/CTT12-SOCIAL-PROFILES-AUTHORIZATION-REVIEW-20261217.md`. Commit `d6af0ed`; CI push `50074541313` e PR `50074543377` passaram 5/5 jobs cada. Auditoria global e primeiro cliente seguem NÃO LIBERADOS.

## GATE-03 · saturação por identidades inexistentes · 2026-12-17 14:15 UTC
- [x] Migration 0094 permite substituir chave não confirmada/sem lease no teto e protege chaves de contas conhecidas; revisão e teste PostgreSQL focal 8/8 no PostgreSQL 16.16 descartável.
- [x] Typecheck, auth-hardening 17/17 e `git diff --check` passaram; commit `3407855` CI push/PR `50072559786`/`50072574581` passou 5/5 jobs, backend 997/997.
- [ ] GATE-03 permanece aberto para limiter confiável no origin, anti-bypass e alertas/monitoramento. Sem deploy/alteração no servidor.

## Canais customer sem rótulo de simulação · 2026-12-17 13:56 UTC
- [x] Ocultar na resposta da API o descritor de canal simulado em customer; manter apenas em evaluation com simulação habilitada. UI informa ausência de provedor em customer.
- [x] Regressão PostgreSQL sintética e typechecks locais; `git diff --check` limpo. CI commit `d9f8780` passou 5/5 nos runs push `50068511711` e PR `50068518877`; backend 997/997.
- [ ] PR #1 permanece OPEN/DRAFT. Nenhum deploy/servidor. GATE-03/04, revisão de autorização de todos os handlers e gates de cliente seguem abertos.

## DSP customer sem dados de simulação · 2026-12-17 13:40 UTC
- [x] Bloquear escrita de campanha/evento/candidato por simulação em `customer`; ocultar campanhas simuladas e indicadores relacionados. `evaluation` preserva simulação.
- [x] Remover mensagens e controles de simulação/customer nas telas LST/DSP; atualizar contrato e adicionar regressão PostgreSQL sintética.
- [x] `git diff --check`; typecheck backend/frontend passaram. Build frontend bloqueado por permissão preexistente em `node_modules/.vite-temp` (`root:root`); teste PostgreSQL local não executado por ausência de `DATABASE_URL` e `DATABASE_APP_URL`.
- [x] Commit `ecaaa821da261dbba046c75704bcbffeb482219a` enviado à branch `codex/prod-readiness-local`; CI push `50065692156` e PR `50065702139` passaram 5/5 jobs cada. Backend Node 22/PostgreSQL 16: 997/997, 0 falhas/cancelamentos/skips; builds evaluation/customer, wiring, Compose, secret scan, OCI/SBOM e proxy smoke verdes.
- [ ] Revisão focal não cobre todo o produto; primeiro cliente não liberado. PR permanece draft; nenhum deploy/merge/acesso ou alteração no servidor.

## Rechecagem GATE-03/04 somente leitura · 2026-12-17 13:10 UTC

- GET anônimo de `/api/health/ready` via Cloudflare e com TLS/Host fixados na origem `2.25.146.62`: ambos HTTP 200 e schema `0058_dsp_campaign_permanent_gate`; a resposta direta veio de nginx. Origem diretamente alcançável e `Strict-Transport-Security` ausente. CSP e `Cache-Control: no-store` observados.
- Candidata local segue em migration `0093`; não identifica o digest nem prova o código ativo. GATE-03/04 permanecem abertos.
- Apenas GETs sem sessão/autenticação; nenhum login, escrita ou mudança no servidor/EasyPanel/DNS/banco/volume.

## Conteúdo fictício no modelo CSV de Produtos · 2026-12-17
- [x] Remover linha demonstrativa do CSV customer; agora baixa somente o cabeçalho com colunas do importador. Relatório `docs/qa/CUSTOMER-UI-FICTITIOUS-SAMPLE-DATA-REVIEW-20261217.md`.
- [x] CI push `50059199264` e PR `50059210519` passaram 5/5 jobs cada. Revisão estática; sem teste/browser local dedicado. Deploy fora do escopo e versão pública não comprovada.

## Readiness público e direto · 2026-12-17 12:55 UTC
- [x] Repetir GET anônimo via edge e origin `2.25.146.62`: HTTP 200/schema `0058` em ambos, origin continua acessível e HSTS ausente; Ray ID edge `a6b6153a98011cf9-GRU`.
- [ ] GATE-03/04 e cliente permanecem abertos; nenhum login ou escrita remota. Evidência em `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261217-1244UTC.md`.

## CI HEAD 273d0c5 · 2026-12-17 12:50 UTC
- [x] Push `50055894974` e PR `50055903688` concluídos com sucesso, 5/5 jobs em cada (backend/PostgreSQL, frontend, secret scan, Compose guards e imagens/SBOM).
- [ ] PR #1 permanece OPEN/DRAFT; `main` inalterada. GATE-03/04, auditoria semântica dos 262 handlers e gates de cliente seguem abertos. Readiness público `0058` vs candidata `0093`, HSTS ausente e origin diretamente acessível; relatório `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261217-1244UTC.md`. Nenhuma alteração no servidor.

## CTT-18 / CONV-09 · corrida de autorização da fila preferencial · 2026-12-16
- [x] Revisar opções, criação e edição; o uso de grants carregados antes da transação permitia TOCTOU em revogação direta ou por grupo. Parecer focal `docs/qa/CONTACT-PREFERRED-QUEUE-AUTHORIZATION-RACE-REVIEW-20261216.md`.
- [x] `validatePreferredQueue` toma lock advisory compartilhado `doctorsale:access-users:<org>` e relê o acesso efetivo; mutações de usuário/perfil/grupo tomam lock exclusivo até commit.
- [x] Regressões PostgreSQL direta/por grupo passaram dentro do E2E 11/11; locks e retorno 404 observados, sem contato criado. Unitário 1/1, typecheck e E2E base 115/115 passaram. Stack QA e volumes próprios removidos; nenhum outro projeto afetado. Primeiro ensaio de row-lock foi substituído por advisory lock por falta de privilégio no runtime.
- [ ] CI Node 22/PostgreSQL do commit `71fd15d` passou 5/5 jobs (`49707833041`). Suíte local `contact-search` Node 20 sofreu SIGSEGV de Argon2 e não foi aceita como evidência funcional. CTT-18/CONV-09 e primeiro cliente seguem parciais/não liberados pelos demais gates; servidor/EasyPanel intocados.

## Hosting público · read-back 2026-12-16 01:57 UTC
- [x] Consultas sem sessão: `/` HTTP/2 200, página de avaliação com noindex; `/api/health/ready` HTTP/2 200, schema `0058_dsp_campaign_permanent_gate`, HSTS ausente, Cloudflare cf-ray registrados no parecer público.
- [x] Candidate local HEAD documental `d3e8eed`, código `7ffa7e3`/schema `0092` não está comprovada como versão servida. Nenhum acesso autenticado ou alteração remota; servidor/EasyPanel permanecem intocados.
- [ ] GATE-04/primeiro cliente pendentes: validar candidato em destino isolado autorizado, TLS/HSTS/cookies/proxy/readiness, cliente/tenant/aceite e demais gates.

## CPB-27 / ORC-02 · corrida de inativação/associação · 2026-12-16
- [x] Unificar o advisory transaction lock nas mutações de categorias de requisição e de designs de orçamento; o bloqueio conserva validações de tenant/estado e fecha a janela TOCTOU.
- [x] Adicionar regressão de concorrência PostgreSQL sintética que pausa a transação no trigger e observa o pedido concorrente no lock organizacional; typecheck local passou em Node 20.19.2.
- [x] CI do commit `7ffa7e3` passou 5/5 jobs no push `49696645736` e PR `49696652846`; log do backend Node 22/PostgreSQL 16 confirma 995/995, 0 falhas e subteste CPB-27/ORC-02 executado.
- [ ] CPB-27/ORC-02 seguem PARCIAIS; fluxo de criação/consumo de orçamento e matriz de perfis cliente ausentes.

## PRD-05 · cache de anexos privados de produto · 2026-12-16
- [x] Tornar explícito `Cache-Control: no-store` no handler de listagem de arquivos e download privado; Nginx continua com sua própria política. Atualizar contrato e teste E2E via proxy.
- [x] Teste direto Fastify de metadados/bytes 1/1 passou; typecheck local passou em Node 20.19.2. CI Node 22/PostgreSQL 16 do commit `c515c3d` passou 5/5 jobs em push `49695115861` e PR `49695123334`, incluindo backend completo, frontend, secret scan, Compose guards e OCI/SBOM.
- [x] `git diff --check` passou. Sem storage real, dados reais, servidor ou EasyPanel.
- [x] CI suportada confirmou o candidato; commit `c515c3d` publicado na branch `codex/prod-readiness-local`, PR #1 OPEN/DRAFT.
- [ ] PRD-05 e primeiro cliente continuam NÃO LIBERADOS por storage/antimalware comercial, privacidade/retenção e demais gates.

## Inventário técnico de dados · reconciliação da candidata · 2026-12-16
- [x] Atualizar `docs/privacy/TECHNICAL-DATA-INVENTORY-FIRST-CUSTOMER.md` do HEAD histórico `87c9186` para a candidata `4383e87`/migrations `0092`; registrar convites e revogação de sessão, observações/notificações, links públicos por bearer hash, fluxos CSV, orçamento e fila de exclusão privada.
- [x] Preservar o limite: leitura estática não decide base legal, finalidade, retenção, divulgação, subprocessadores nem uso de dados reais; servidor e EasyPanel permaneceram intocados.
- [x] Read-back público 2026-12-16 01:28 UTC: root/readiness 200, schema `0058`, HSTS ausente; branches remotas lidas: `main=d5cd615`, candidata `4383e87`. Sem login ou escrita.
- [ ] Revisão semântica das 260 rotas e gates de primeiro cliente continuam abertos; não declarar prontidão.

## CTT-22 · leitura de tipos e cache · 2026-12-16
- [x] `GET /api/document-types` retorna `Cache-Control: no-store`; regressão sintética expandida cobre tipos, lista, detalhe e download. Contrato e QA report atualizados; typecheck e `git diff --check` passaram.
- [x] Commit `666abb4` publicado em `codex/prod-readiness-local`; PR #1 OPEN/DRAFT. CI push `49687851737` e PR `49687856249` concluídos 5/5 cada (backend/PostgreSQL, frontend, secret scan, Compose guards, OCI/SBOM).
- [x] CI confirmado; seguir revisão global de autorização e demais gates de primeiro cliente. Sem merge/deploy/alteração no servidor.

## Auditoria focal · canais, filas e distribuição · 2026-12-16
- [x] Leitura dos sete handlers de `channels.ts` contra permissões aprovadas, escopo de canal/fila e C-09/C-10; nenhum bypass de tenant/escopo identificado. A-01 confirmado no CI PR run `49687856249` (backend 994/994, sem falhas/skips). Relatório `docs/qa/CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md` e inventário semântico atualizados.
- [x] UUIDs de vínculos invisíveis removidos das respostas; o backend preserva relações atuais no servidor sem o cliente reapresentar IDs. Regressões A-01 de canal e fila passaram no CI `49690843899`.
- [ ] Revisão das demais rotas e gates segue aberta; `semantic_authorization_reviewed:false`, primeiro cliente não liberado. Sem mudança de permissões ou produção.

## CTT-22 · cache de documentos privados · 2026-12-16
- [x] Conteúdo, detalhe e listas autenticadas de documentos CTT-22 retornam `Cache-Control: no-store`; contrato e relatório local reconciliados. Teste sintético PostgreSQL+S3 cobre três leituras. Typecheck local passou.
- [x] Commit `ed57f4984c19e0e308fbfc381089944088ce4925` publicado em `codex/prod-readiness-local`; PR #1 permanece OPEN/DRAFT. CI push `49687111147` e PR `49687118744` concluídos 5/5 cada (backend/PostgreSQL, frontend, secret scan, Compose guards e OCI/SBOM).
- [x] CI aprovado; reconciliar fontes de estado e continuar revisão dos gates de primeiro cliente. Nenhum merge/deploy/servidor.

## Busca de e-mail e escopo `contact_view` · 2026-12-14
- [x] Busca por nome na caixa própria de e-mail agora aplica `contactVisibilitySql` à correspondência por contato e às contagens, além do grant `contact.read` já exigido.
- [x] Teste focal ampliado cobre perfil `mine`, ocultação do item/contagem e visibilidade após troca de gerente. Typecheck, compilação temporária e 3 asserções SQL puras passaram.
- [x] Teste integrado passou na CI oficial Node 22/PostgreSQL 16: PR run `49437726902`, backend 991/991, 0 falhas e 0 skips; cinco jobs verdes. O runner local Node 20 havia abortado antes dos subtestes com `SIGSEGV`.
- [x] Corrigido o gap map stale de EML-01/06/07/08/15: implementação local registrada, sem alterar gate BL-10; EML-08 passou de AUSENTE a GATED. Contagem reconciliada: AUSENTE 22, GATED 76, total 273. CI documental (`70919db`, `bf5308b`) passou push/PR 49438716783/49438726712 e 49439586263/49439594149, 5/5 cada.
- [ ] Revisão semântica global continua incompleta; primeiro cliente não liberado. Caixa local continua sem provedor real (BL-10).
- Evidência: `docs/qa/EMAIL-QUEUE-CONTACT-VIEW-AUTH-REVIEW-20261214.md`.

## RLS e escopo central de acesso · 2026-12-14
- [x] Leitura focal de migrations 0002/0004/0006, contexto `withTenant`, papel runtime, `loadUserAccess` e rotas administrativas de perfil/grupo/usuário/convite; corrigi ACL `PUBLIC EXECUTE` desnecessária da função trigger de dashboard com migration 0092.
- [x] Registrar resultado e limites em `docs/qa/TENANT-ACCESS-RLS-REVIEW-20261214.md`.
- [x] Migration 0092, aplicação desde banco vazio PostgreSQL 16 e teste de ACL/tentativa de anexo de trigger passaram localmente (1/1); typecheck/build Node 22 passaram.
- [x] CI GitHub PR run 49434887436 passou os cinco jobs no commit e6b3dea46d06927510651ce8eafc0fa82fcdbd0f: backend Node22/PostgreSQL16, frontend, secret scan, Compose guards e OCI/SBOM.
- [ ] Revisão semântica de todos os handlers e configuração no ambiente final seguem abertas; primeiro cliente não liberado.
- Sem acesso a banco persistente, servidor ou EasyPanel.

## CTT-22 · autorização antes da varredura de documentos · 2026-12-14
- [x] `preParsing` valida sessão, grants, owner/tenant/contact_view e tipo antes de Fastify parsear até 20 MiB. Handler reautentica após o parse e revalida antes de scanner/storage e persistência.
- [x] Teste focal Node22 5/5 e typecheck. CI push 49368027161 e PR 49368044434 passaram os cinco jobs, incluindo backend Node22/PostgreSQL16. Relatório `docs/qa/DOCUMENT-UPLOAD-AUTH-BEFORE-SCAN-QA-20261214.md`.
- [ ] CTT-22 global e primeiro cliente continuam NÃO LIBERADOS.

## Bootstrap configurável para primeiro tenant · 2026-12-14
- [x] CLI e Compose têm modos explícitos `evaluation`/`customer`; customer valida slug/nome/tipo, mantém SQL parametrizado e não registra identificador no log. Guia EasyPanel documenta provisionamento one-shot e limpeza da configuração.
- [x] Node 22 validação de configuração 3/3, typecheck, build para diretório temporário e Compose guard. CI push 49364852151 e PR 49364866319 passaram backend Node22/PostgreSQL16 (inclui criação customer), frontend, secret scan, Compose guards e OCI/SBOM.
- [x] Execução local da suíte completa sem PostgreSQL foi interrompida por pré-condições de ambiente; CI integrou o teste em PostgreSQL descartável e concluiu sem falhas.
- [ ] Tenant real não provisionado nem dados presumidos. Primeiro cliente continua NÃO LIBERADO pelos gates globais e aceite; nenhuma escrita no servidor/EasyPanel/serviços existentes.

## PERM-04 · corrida de escopo ao criar atividade · 2026-12-14
- [x] Criação bloqueia o contato visível e revalida `contact_view` antes de devolver atividade; negação reverte a transação. E2E sintético verifica 404, rollback da atividade e da mudança do gerente.
- [x] `scripts/verify-local.sh` passou em duas execuções isoladas: DB 102/102; E2E 115/117 (2 skips declarados); focais, persistência, seed guard, readiness 503→200 e scan de logs sensíveis 0. Segunda execução inclui concorrência real em conexão PostgreSQL separada, com lock, resposta 404 após troca concorrente de gerente e sem atividade persistida. Evidência em `docs/qa/CONTACT-ACTIVITY-SCOPE-RACE-QA-20261214.md` e `artifacts/qa/20261214T125839Z/`; containers/redes removidos, volumes sintéticos preservados.
- [x] CI GitHub run 24 passou no commit `3876bc09e210921e672c30334f0aa94458f6683c`: backend 944/944, frontend 14/14, secret scan, OCI/SBOM e Compose guards. Branch publicada; `main` não mudou.
- [x] CI GitHub run 26 passou no commit `030798177ddbe010193ab8d36cae6b817927146b` com o E2E concorrente: backend 944/944, frontend 14/14 e demais jobs verdes. Run 25 do HEAD documental também passou.
- [ ] PERM-04 segue PARCIAL: falta revisão global e stress de múltiplos interleavings. Gaps/gates de primeiro cliente continuam. Produção/servidor/EasyPanel intocados.

## CTT-09 · classificação de relacionamento por origem · 2026-12-14
- [x] Contato manual preserva default `Paciente`; contato novo pela entrada simulada passa a `Paciente potencial` em Saúde (`Cliente potencial` em Negócios via código de opção estável). Inbound para contato existente mantém classificação. Opção indisponível falha fechada.
- [x] E2E/API e regressão integrada passaram: DB 102/102; E2E 114/116, 0 falhas, 2 skips declarados; focais, persistência 1/1, readiness 503→200 e scan de logs 0. `docs/qa/CTT09-INBOUND-RELATIONSHIP-QA-20261214.md`; artefatos `artifacts/qa/20261214T024148Z/`, hashes validados.
- [ ] Negócios não teve cenário runtime; agendamento real e inbound por provedor não existem neste fluxo e continuam sem prova/integração. Nenhuma publicação/deploy ou alteração no servidor.

## CTT-06/CTT-07 · precisão do mapa de evidências · 2026-12-13
- [x] Código confirma validação de nome/telefone e defaults dinâmicos por organização; teste de qualificação confirma defaults da API de configuração e criação. A matriz agora distingue isso de asserts diretos da resposta de criação.
- [x] Teste E2E existente corrompe dígito verificador do CNPJ e espera 400; removida ressalva incorreta de que a validação não estava verificada.
- [ ] Não reexecutei testes nesta atualização. Cobertura E2E dos defaults e campos obrigatórios passou em `scripts/verify-local.sh`: DB 102/102; E2E 114/116, 0 falhas, 2 skips declarados; persistência 1/1, readiness 503→200, log scan 0. Relatório `docs/qa/CTT06-CTT07-CONTACT-REQUIRED-DEFAULTS-QA-20261214.md`; hashes em `artifacts/qa/20261214T023221Z/`. Stack/redes exclusivas removidas; volumes preservados. Sem fechar readiness global.

# Tracking — DoctorSale

## GitHub e CI da candidata · 2026-12-16

- [x] Commit `487135b12215067a4d103a3ac6382a570362f472` enviado à branch `codex/prod-readiness-local`; PR #1 read-back OPEN/DRAFT, sem merge. Corpo reconciliado com o HEAD e gates atuais.
- [x] CI push `49714061532` e PR `49714068997`: ambos 5/5 jobs, incluindo backend/PostgreSQL, frontend, guardas Compose, secret scan, scans OCI e proxy smoke.
- [ ] A candidata segue NÃO LIBERADA ao primeiro cliente; checker semântico `false`, GATE-03/04 e gates de produto/privacidade/fornecedor/aceite continuam abertos. Não houve escrita no servidor.

## Recontagem do catálogo de permissões · 2026-12-16

- [x] Checker atual: 71 chaves, 55 geralmente concedíveis, 15 indisponíveis, uma Master-only; zero referências inesperadas ausentes. Evidência e hashes em `docs/qa/PERMISSION-REFERENCE-CHECK-20261216.md`.
- [x] Corrigida a fotografia corrente que ainda dizia 70/54; contagens históricas preservadas. Nenhum grant ou rótulo alterado.
- [ ] `semantic_authorization_reviewed:false` permanece. Checker de presença não prova semântica das 262 rotas; BL-01 e primeiro cliente continuam abertos.

## Auditoria de advisories de dependências · 2026-12-16

- [x] `npm audit --json`: backend 0/106 e frontend 0/119 advisories reportados. Lockfile hashes e método em `docs/qa/DEPENDENCY-AUDIT-20261216.md`.
- [x] Somente consulta dos lockfiles ao registro npm; nenhuma instalação/atualização, teste/build, ou alteração de infraestrutura.
- [ ] A auditoria não cobre a imagem/versão pública nem risco desconhecido; primeiro cliente continua NÃO LIBERADO. GATE-03 exige IP de cliente confiável no edge/proxy, enquanto o app mantém `trustProxy: false`; não inferir cabeçalhos nem alterar o servidor sem plano de homologação autorizado.

## Read-back público somente leitura · 2026-12-16 03:27 UTC
- [x] `GET /` e `/api/health/ready`: HTTP/2 200; Ray IDs `a6aa98511e0e8fcb-GRU` e `a6aa9854cc51566f-GRU`. O 502 anterior não foi reproduzido.
- [x] O host serve ainda a UI de avaliação com `noindex`; readiness `0058_dsp_campaign_permanent_gate`; HSTS ausente e CSP divergente da configuração candidata. Evidência em `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0327Z.md`.
- [ ] Não há identificação da imagem/SHA em execução; GATE-04 continua aberto. Sem SSH, credenciais ou escrita em servidor/EasyPanel/DNS/DB/volumes.

## Reconciliação do PR #1 e Orca · 2026-12-16
- [x] GitHub read-back: PR #1 `OPEN/DRAFT`, branch `codex/prod-readiness-local`, HEAD `72a7ad7754491a5de3e5e5da9c340c8877edeba1`; workflow PR `49708413906` sucesso e PR metadata informa 10/10 checks verdes. `main` permanece `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- [x] Orca read-back do worktree correspondente: `in-progress`, PR #1 vinculado, nenhum agente/terminal ativo. Catálogo do portfólio atualizado para o mesmo HEAD e workflow.
- [ ] Primeiro cliente segue NÃO LIBERADO: autorização semântica dos 262 handlers incompleta, GATE-03 depende do edge/proxy confiável, GATE-04 depende de homologação/versionamento do host, e permanecem gates funcionais, privacidade/base legal/retenção, fornecedor e aceite.
- [ ] Servidor/EasyPanel/DNS/banco/volumes seguem explicitamente fora do escopo de escrita; não houve merge ou deploy. Jira: N/A, dispensado por decisão da direção. Próxima ação permanece auditoria e preparação local; não há como certificar a primeira instalação sem os gates externos autorizados.

## CTT-23 · minimização de telefone no card da empresa · 2026-12-14
- [x] `GET /api/companies/:id` passou a retornar `phoneMasked` nos contatos vinculados; UI e contrato alinhados. Teste focal backend Node 22: 8/8; frontend typecheck código 0; `git diff --check` limpo.
- [x] CI oficial push `49414710669` e PR `49414700839`: 5/5 jobs verdes; backend Node 22/PostgreSQL 16 987/987, frontend build/wiring, secret scan, Compose guards e OCI/SBOM passaram.
- [x] E2E CTT-23 em Compose QA exclusivo: 3 pass/0 fail/1 skip declarado (conta sem `contact.read` não provisionada); TAP + hash em `artifacts/qa/ctt23-phone-mask-20261214/`. Contrato esclarece que cursor omitido retorna primeira página. Stack/redes/volumes descartáveis removidos.
- [x] CI depois do ajuste do contrato/teste, HEAD `42e7b31`: runs push `49417247796` e PR `49417255520`, 5/5 jobs; backend 987/987. CI não inclui o E2E de CTT-23, aprovado no QA focal acima.
- [ ] A verificação integrada ampla foi interrompida com código 143 após caso 44; não foi aprovada nem contabilizada como regressão completa. CTT-23 e prontidão global permanecem PARCIAIS/NÃO LIBERADOS; nenhum acesso ou alteração de produção/EasyPanel.
- [ ] Relatório `docs/qa/COMPANY-CONTACT-PHONE-MINIMIZATION-REVIEW-20261214.md`.

## Revisão focal de prévia de similaridade de contatos · 2026-12-14
- [x] Perfil write-only recebia razões/quantidade mesmo sem `contact.read`; rota agora exige ambos os grants antes da consulta. Contrato atualizado e teste negativo prova 403 sem query/eco.
- [x] Node 22 isolado: `contact-search.test.ts` 32/32 e typecheck passaram. Node 20 do host deu SIGSEGV no runner; CI oficial do novo commit ainda pendente.
- [ ] PRM-R5 segue sugestão `➕` e permanece parcial em outras superfícies; auditoria semântica global e primeiro cliente seguem não liberados. Relatório `docs/qa/CONTACT-SIMILARITY-AUTHORIZATION-REVIEW-20261214.md`.

## Auditoria focal de distribuição/inbound · 2026-12-14
- [x] Revisão estática confirmou `conv.simulate`, fila/tenant e critérios de distribuição; configuração de production rejeita simulação e EasyPanel fixa `SIMULATED_CHANNEL=0`. Sem bypass cross-tenant/fila observado. Relatório `docs/qa/CONVERSATION-DISTRIBUTION-AUTHORIZATION-REVIEW-20261214.md`.
- [ ] Simulação ainda pode vincular contato fora de `contact_view` no ambiente não produtivo; inbound real e aceite de CONV-08/BL-03 não estão prontos. Nenhum teste novo; global `semantic_authorization_reviewed:false`.

## Auditoria focal da timeline/foto de Contatos · 2026-12-14
- [x] Leitura estática confirmou `contact_view`, permissões sensíveis para descrições/razões e visibilidade de conversa na timeline; foto exige gates de contato, valida bytes/dimensões e usa fila durável de exclusão privada. Sem bypass aparente. Relatório `docs/qa/CONTACT-TIMELINE-PHOTO-AUTHORIZATION-REVIEW-20261214.md`.
- [ ] E2E mine/peer já existe; nenhum teste novo ou validação de S3/scanner comercial/interleaving nesta revisão. Storage/hosting e auditoria global permanecem abertos.

## Auditoria focal de qualificação/status de Contatos · 2026-12-14
- [x] Leitura estática de CTT-09/12/16: tenant/RLS, `access.manage`, `contact_view`, validação HTTPS/host social e históricos conferidos; sem bypass aparente. Relatório `docs/qa/CONTACT-QUALIFICATION-STATUS-AUTHORIZATION-REVIEW-20261214.md`.
- [ ] Atividades agendadas não entram no sweep de inatividade; scheduler API e tolerância/monitoramento dependem do gate de arquitetura/hosting. Nenhum teste novo; checker global continua `false`.

## Auditoria focal de operações CSV/lote de Contatos · 2026-12-14
- [x] Leitura estática de `contact-operations.ts`: visão global obrigatória antes da verificação tenant-wide de duplicidades; exportação limitada ao escopo e campos comuns; mutações em lote exigem gates próprios e validam tenant/estado. Nenhum bypass aparente neste recorte. Relatório `docs/qa/CONTACT-OPERATIONS-AUTHORIZATION-REVIEW-20261214.md`.
- [ ] Grants específicos por tipo de tag e permissão de lista continuam pendentes; não promover propostas. Não foram executados testes nesta revisão; checker semântico global continua `false`. Primeiro cliente não liberado.

## CONV-11 · recusa de transferência para fila inativa · 2026-12-14
- [x] `/transfer-targets` omite filas inativas e `/transfer` as rejeita, exigindo mesmo canal e `active`; `FOR SHARE` serializa com alterações da fila. Teste PostgreSQL original 13/13, typecheck e regressão Chrome logout 10/10; evidência/hash em `docs/qa/CONV11-INACTIVE-QUEUE-TRANSFER-QA-20261214.md`.
- [ ] CONV-11 continua PARCIAL: anotação visível na transferência, mudança de canal e alerta ainda não estão entregues; desativação posterior de fila com conversa aberta segue fora desta correção.
- [x] Compose QA próprio parado, imagens/redes/containers exclusivos removidos, volumes sintéticos preservados. O verificador integrado maior parou antes do fim por allowlist de nome QA; correção e focal passaram, mas não houve nova execução integral.

## C-07 / PRD-08 · ciclo de vida de Produtos · 2026-12-14
- [x] `products-lifecycle.test.ts` atual passou 13/13 em PostgreSQL 16; evidência/hash e limites em `docs/qa/C07-PRODUCT-LIFECYCLE-QA-20261214.md`.
- [ ] C-07 continua PARCIAL por falta de ciclo uniforme em Flows e inventário dos demais catálogos.
- [x] Reconciliado Orca/catalog: worktree exato segue `in-progress`, comment atualizado e lido de volta; Orca retornou zero agents e `linkedItems` vazio. CLI atual não expõe leitura de Run/Task; referências históricas foram mantidas abertas/não alteradas. Jira N/A por decisão; GitHub refs somente leitura.

## C-06 · transições Perdido/Cancelado · 2026-12-14
- [x] Teste original Fastify/PostgreSQL com build atual e migrations 0001–0085 passou 27/27; TAP/hash e limite da fixture em `docs/qa/C06-FLOW-TERMINAL-REASONS-QA-20261214.md`.
- [ ] C-06 segue PARCIAL: matriz de acesso `flow.move`/`flow.close` permanece gated. Registro reconciliado na seção 10.3 do gap map (28 PRONTO, 119 PARCIAL, 24 AUSENTE, 76 GATED).

## Regressão PostgreSQL do limitador de login · 2026-12-14
- [x] Teste original em Node 22/PostgreSQL 16: 8/8, sem falhas/skips; TAP e hash em `docs/qa/LOGIN-THROTTLE-POSTGRES-QA-20261214.md`. Container DB QA parado após o teste; volumes sintéticos preservados.
- [ ] Não substitui CI GitHub ou aceite de produção; prontidão do primeiro cliente segue bloqueada. Nenhuma alteração no servidor/EasyPanel ou serviços existentes.

## Inventário preliminar de autorização por rota · 2026-12-14
- [x] AST TypeScript local inventariou 247 registros em 45 arquivos, sem instalar dependências. Oito handlers não têm gate explícito de permissão: health/login/redeem são endpoints públicos esperados; `/api/me` e `close-reasons` exigem sessão; notificações de checklist limitam ao destinatário. Outros casos usam helpers/dados dinâmicos e foram anotados em `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`.
- [ ] Inventário não prova correspondência semântica com requisitos, cobertura de cada caminho nem minimização completa. `semantic_authorization_reviewed` continua false; revisar cada módulo e matriz aprovada antes de chamar auditoria concluída.

## Revisão estática de autorização de Flows · 2026-12-14
- [x] Leitura de handlers/helpers confirmou gates de tenant, escopo, ownership de tarefas/notificações, contato/empresa e ocultação condicional de valor/IDs relacionados; sem bypass evidente nesta fatia. Limites detalhados em `docs/qa/FLOW-AUTHORIZATION-REVIEW-20261214.md`.
- [ ] Flows continua PARCIAL: REC FLW-13 é Validado, mas PROP marca `flow.edit` como sugestão e o código bloqueia a chave; `flow.move`/`flow.close` também indisponíveis, e a cobertura do conteúdo de FLW-15 e da matriz real do cliente não foi demonstrada. Nenhum rótulo foi alterado; checker semântico global segue `false`.

## Checagem de disponibilidade pública · 2026-12-14
- [x] Probes HTTPS somente leitura: `/`, `/healthz`, `/api/health/live` e `/api/health/ready` responderam HTTP 200; `/api/me` sem sessão respondeu 401. HTML identifica o produto como “MVP local (dados fictícios)” e `noindex`.
- [ ] Health/readiness básicos não confirmam prontidão funcional/operacional nem liberação para clientes/dados reais. Não alterar o servidor por restrição explícita; sem deploy.

## PRM-R4 · escopo de subrecursos de Contatos/Empresas · 2026-12-14
- [x] Fotos: `contact_view` protege leitura, upload, finalização e exclusão; E2E mine/peer passa em leitura/escrita/exclusão.
- [x] Atividades: leitura/criação e rota de conclusão aplicam `contact_view`; E2E mine/peer confirma 404 na conclusão cross-scope e preservação da atividade programada.
- [x] Documentos: contato e empresa verificam visibilidade em listas, metadados, bytes, exclusão e finalização; E2E mine/peer cobre lista/leitura/download/exclusão. Além da trigger de rollback, E2E com duas conexões PostgreSQL segura a atualização concorrente do gerente enquanto a finalização mantém o lock do proprietário; upload 201 confirma primeiro, a mudança de gerente em seguida. Não é stress exaustivo nem teste com S3 comercial.
- [x] `scripts/verify-local.sh` terminou código 0 no Compose QA exclusivo `doctorsale-verify-authrace-20261214`: DB 102/102; E2E 114/116, zero falhas/2 skips declarados; focais/UI; persistência 1/1; seed recusado em produção; readiness 503→200; log scan 0. Evidência `artifacts/qa/20261214T040037Z/`; manifesto SHA256 gerado e verificado. Containers/redes removidos por projeto exato; volumes sintéticos preservados.
- [x] A E2E mine também confirma que `/api/contact-qualification-options` omite `used`, agregado tenant-wide mantido somente em Configurações (`access.view`). Regressão integrada final `artifacts/qa/20261214T034700Z/`: DB 102/102, E2E 114/116, focais, persistência, readiness, log scan 0 e checksums válidos.
- [x] `contactCard` e `PATCH /api/contacts/:id` agora aplicam `contact_view`; `PATCH /api/companies/:id` revalida o escopo na resposta e recusa payload sem campos reconhecidos. E2E mine passa nas operações ocultas. Verificação integral final em `artifacts/qa/20261214T034700Z/`: DB 102/102; E2E 114/116; focais, persistência, readiness e log scan 0; SHA256SUMS válido. Uma tentativa intermediária teve só uma expectativa HTTP incorreta, registrada e corrigida no relatório.
- [x] Stack, volumes e porta QA foram únicos. Após `docker compose -p doctorsale-ctt-scope-fix-20261214 down`, read-back confirmou containers/redes ausentes e volumes sintéticos preservados. Servidor, EasyPanel, demais serviços e GitHub remoto não foram alterados.
- [ ] PRM-R4/PERM-04/CTT-13/21/22 continuam parciais por lacunas mais amplas; checker conserva `semantic_authorization_reviewed: false`. Interleavings focais de autorização na finalização têm cobertura E2E com trigger e duas conexões; revisão semântica integral, integração comercial e gates do cliente seguem pendentes. Primeiro cliente segue não liberado. Jira N/A por decisão.

## CONV-04 · composer protegido por aceite explícito · 2026-12-13
- [x] Código existente confirmado: resposta só é apresentada em conversa atribuída e em atendimento, com `conv.message`.
- [x] Chrome UI sintético confirmou ausência de campo/botão antes do aceite, presença após clique explícito e zero mensagem enviada pelo aceite; build TS/Vite e foco 1/1. Evidência `docs/qa/CONV04-REPLY-GATE-UI-20261213.md`, artefatos `artifacts/qa/conv04-reply-gate-ui-20261213/`.
- [x] Mapa de gaps atualizado; API mockada neste smoke e regressões backend/PostgreSQL separadas. Prontidão global não alterada.

## PERM-02 / BL-01 · ações com permissão proposta bloqueadas · 2026-12-13
- [x] `npm audit --json` consultou os lockfiles do backend e frontend em 2026-12-13: 0 advisories em 106 e 119 dependências, respectivamente. Nenhuma dependência mudou; evidência/limites em `docs/qa/DEPENDENCY-AUDIT-20261213.md`.
- [x] Workflow CI agora executa `node scripts/check-permission-references.mjs` depois da validação Compose. Mudança local sem execução CI remota; checker heurístico não prova autorização semântica.
- [x] `sh deploy/easypanel/validate-compose.sh` passou (exit 0), cobrindo configuração renderizada/topologia estática, sem build ou containers; relatório `docs/qa/EASYPANEL-COMPOSE-STATIC-20261213.md`.
- [x] D-42 bloqueou `products.discount.approve`: a antiga rota permitia autoaprovação direta sem pedido vinculado ou segundo aprovador. Nova concessão e execução são recusadas centralmente; gestão das políticas e simulador preservados.
- [x] D-43 torna `products.delete` exclusivo do Master, porque a exclusão aprovada de item nunca usado não foi proposta para delegação. Novo grant comum recusado; `/api/me` filtra grant legado e runtime nega exclusão; UI explica e conserva grant legado sem efetivá-lo.
- [x] Inventário corrigido: 54/70 permissões concedíveis a perfis comuns, 1/70 restrita ao Master (`products.delete`) e 15/70 indisponíveis. O verificador heurístico relata 14 chaves indisponíveis com código legado e `dsp.approve_volume` sem referência de backend. BL-01 semântico continua aberto.
- [x] Migration 0085 e gate central originalmente deixaram indisponíveis 14/70 chaves; D-42 ampliou a lista para 15/70 incluindo `products.discount.approve`. Grants legados preservados, filtrados de `/api/me` e recusados na autorização; `lst.manage` permanece para criar rascunhos.
- [x] Regressão integrada em `artifacts/qa/20261214T014522Z/`: DB 102/102, E2E 114/0/2 skips, focais aprovados, persistência 1/1, readiness 503→200 e log scan 0; `SHA256SUMS` verificado. Stack QA exata parada, volumes sintéticos preservados.
- [x] Regressão integrada D-43 em `artifacts/qa/20261214T015902Z/`: DB 102/102, E2E 114/0/2 skips, BL-01 UI 6/6, restantes focais, persistência, readiness, logs 0 e follow-up de grant legado 1/1; hashes conferidos; stack parada e volumes QA preservados.
- [x] `scripts/verify-local.sh` terminou código 0: DB 102/102, E2E 114/116 (0 falhas, 2 skips), todos os focais, persistência 1/1, readiness 503→200, seed de produção recusado e log scan 0. Evidência `artifacts/qa/20261214T012403Z/` com SHA256SUMS; relatório `docs/qa/PERM-02-BL-01-SUGGESTED-PERMISSIONS-QA-20261214.md`.
- [x] Stack QA parado por projeto exato e volumes preservados. GitHub read-only confirma main d5cd615 e feature 87c9186; nada foi enviado. Sem alterações de produção/EasyPanel/serviços existentes, commit ou deploy.
- [ ] BL-01 permanece parcial: falta revisão semântica da matriz completa. Consequência confirmada: movimentação manual de Flow e visão Global permanecem bloqueadas; a automação de oportunidade ganha não pode ser iniciada por essa movimentação enquanto `flow.move` seguir em proposta. O caminho autorizado por encerramento/tag (`conv.close`, D-40) permanece separado. Primeiro cliente continua bloqueado também por gaps de produto e gates de privacidade, fornecedor e aceite.

## CONV-32 · criação e movimentação de Flow no encerramento · atualização 2026-12-13
- [x] Migrations 0083/0084 e APIs versionadas: regra de criação por motivo e regra de movimentação por tag explícita `conversation`; validações tenant, revisão, versão, etapa compatível e checklist; fechamento atômico e timeline automatizada.
- [x] UI de configuração em Motivos de encerramento; modal envia a tag à prévia, explica zero/um/múltiplos candidatos e bloqueia duplicidade. Prévia não expõe ID/título de Flow.
- [x] Testes API/PostgreSQL 2/2: criação por motivo, movimento único com timeline, tag sem Flow e 409 sem encerrar em duplicidade. Backend Node 22 e frontend typecheck passaram.
- [x] Verificador integrado completo em QA limpo: DB 102/102; E2E base 113/0/2 skips; CONV-32 API 2/2, configuração Chrome 1/1, prévia visual 3/3; focais, logout 10/10, persistência 1/1, readiness 503→200, scan sensível 0. Relatório `docs/qa/CONV32-CLOSE-FLOW-QA-20261213.md`; evidência `artifacts/qa/20261214T001540Z/` com SHA256SUMS. Uma corrida foi corrigida no teste Chrome antes da execução final. Stack QA parada; volumes preservados.
- [ ] CONV-32 segue PARCIAL até revisão independente e aceite/integração operacional; smoke visual da prévia passou 3/3. Primeiro cliente continua não liberado globalmente; sem produção/EasyPanel, commit/push, deploy ou dados reais.

## DSP-02 · indicadores por canal · 2026-12-13
- [x] API local tenant-scoped e gate `dsp.report`; inclui WhatsApp, Telegram e e-mail mesmo sem campanhas, com contagem de campanhas, simulações/eventos e público simulado explicitamente não enviado.
- [x] Interface mostra os três cartões e deixa nulas/indisponíveis métricas que exigem eventos reais de provedor; contrato e gap map atualizados sem tratar simulações como envio.
- [x] Verificador integrado isolado: DB 100/100, E2E 113/0/2 skips, focais, persistência, readiness 503→200, scan 0; smoke HTTP 200 e UI sintética 2/2. Evidência `docs/qa/DSP02-CHANNEL-METRICS-QA-20261213.md` e `artifacts/qa/20261213T210424Z/`.
- [x] Read-back adicional em dois tenants sintéticos: A viu sua campanha fixture; B viu zero; agente sem `dsp.report` recebeu 403. Fixture removida e QA Compose exato parado; volumes preservados.
- [ ] O teste focado `backend/test/dsp-lst.test.ts` foi adicionado mas não executado porque `backend/node_modules/tsx` está ausente. DSP-02 segue PARCIAL porque métricas reais dependem do provedor aprovado; sem envio real, deploy, commit/push ou alteração no servidor.

## C-11 / PRD-09 · Regras de pagamento em Configurações · 2026-12-13
- [x] Navegação **Configurações › Cadastros › Regras de pagamento** e gestão sob `products.payment.manage`; campos de categoria/todas, método, faixa, parcelamento, juros/taxa, desconto por forma e status persistem em criação/edição.
- [x] API valida categoria no tenant e lista categorias ativas apenas ao perfil com a permissão de gestão. Smoke Chrome/API 1/1 criou/alterou regra categorizada; teste encontrou e corrigiu PUT sem `active`.
- [x] `scripts/verify-local.sh` completo no projeto QA exclusivo: db-checks 100/100, E2E 113/0/2 skips, C-11 1/1, focais, persistência 1/1, readiness 503→200, logs 0. Relatório `docs/qa/C11-PAYMENT-RULES-SETTINGS-QA-20261213.md`; artefatos `artifacts/qa/20261213T204906Z/`.
- [ ] C-11 pronto localmente; PRD-09 parcial por falta de pedidos/orçamentos persistidos e aceite funcional. Nenhuma alteração em produção, demais serviços, GitHub ou EasyPanel; sem commit/push/deploy.

## FLW-08/15 · D-02 checklist automático · 2026-12-13
- [x] Migration 0080 materializa itens do checklist para responsável do flow, usuários e membros ativos dos grupos atribuídos; mudança de etapa, responsável, checklist, grupos e usuários reconcilia destinatários. Backfill de flows abertos.
- [x] Minhas Tarefas e lembretes internos mostram tarefas sem prazo individual; acesso por atribuição permite concluir só o item atribuído sem expor o flow ao perfil que não tem `flow.view`.
- [x] E2E Flows 7/7; teste confirmou usuário adicional via atualização de etapa após flow aberto e perfil sem `flow.view`. Verificação completa isolada: DB 100/100, E2E 113/0/2 skips, CTT-28 UI 12/12, persistence 1/1, readiness 503→200, logs 0. Relatório `docs/qa/FLW-D02-CHECKLIST-ASSIGNMENT-QA-20261213.md`; artefatos `artifacts/qa/20261213T201816Z/`.
- [ ] FLW-08/15 seguem parciais por requisitos adjacentes, aceite do cliente e gates globais. Código local sem publicação; nenhum servidor/serviço preexistente foi alterado.

## PRD-05 · quatro categorias e preview CSP · 2026-12-12
- [x] API e interface cobrem fotos PNG/JPEG/WebP, vídeos MP4/WebM, manuais PDF e apresentação PPTX; contagens só com `products.files.manage`; preview baseado em Blob.
- [x] Stack QA dedicada: migrations/seed idempotentes; `db-checks` 75/75; PRD-05 API E2E 1/1; Chrome desktop/mobile 1/1; backend puro 5/5; regressão E2E 81/83 (2 skips). Repetição da regressão passou após ampliar entropia no telefone sintético do teste; journey isolado 14/14. Typecheck/build web aprovados.
- [x] Encontrada e corrigida CSP que bloqueava `blob:`; Nginx atualizado apenas no contêiner QA descartável e screenshot confirmou preview. Containers, redes e volumes próprios removidos; nenhuma outra stack ou servidor foi tocado.
- [x] Relatório e capturas: `docs/qa/PRD05-FOUR-CATEGORIES-QA-20261212.md`, `artifacts/qa/products-files-browser-20261212-round2/`; stack geral em `artifacts/qa/20261212T230804Z/`.
- [ ] PRD-05 continua PARCIAL: faltam antimalware, análise integral de arquivos e integração com Conversas/landpages, além de storage/retention de produção. Backup está dispensado como gate. Primeiro cliente continua sem liberação global por gaps e gates legais/comerciais/integração/go-live. Código local sem publicação; reconciliar Orca/catalog e preservar a proibição de deploy.
- [x] Orca: comentário do worktree local atualizado e lido de volta pelo `orca-ide`; path, repo e head base conferidos. Nenhum agente ativo apareceu associado pelo filtro; Run/Task não foi criado nem alterado. Jira N/A por decisão.
- [x] GitHub read-back manteve branch remota `87c9186561e1e519e121c334cdd944566b8a8f1e` e `main` `d5cd61570f767356c6ba91e914e8f789c7cc897e`; alterações locais sem publicação. Catálogo atualizado e revisão visual feita; `git diff --check` limpo. Parser YAML não disponível (Python YAML, Ruby e pacote Node não instalados), sem afirmar validação sintática.

## Continuação obrigatória · onboarding · 2026-12-12
- [x] PRM-R9 handoff local: inativação retorna conversas abertas/pendentes à fila e transfere Flows/tarefas para destino ativo autorizado, com trilha e auditoria; alteração de perfil que retiraria acesso operacional é bloqueada enquanto houver trabalho aberto. Esta evidência supersede o texto histórico abaixo que o marcava indefinido.
- [x] Convites individuais: migration `0062`, lista/criação/revogação e aceitação no app; token aleatório de uso único, só hash persistido, expiração 24h, perfil Master vedado, senha 16–200, limites de emissão e sessão pós-aceite. Sistema não envia e-mail: administrador deve enviar o link exclusivamente ao endereço informado por canal corporativo aprovado e verificar identidade segundo o processo da organização.
- [x] Migration `0001`–`0062` e integração PostgreSQL 16 descartável com runtime `doctorsale_app`: 10/10; backend/frontend typecheck e `git diff --check` aprovados. A primeira execução encontrou lacuna do teste (POST sem JSON); teste corrigido e repetido. Nenhum serviço preexistente ou servidor foi alterado.
- [x] Stack completo em cópia temporária e Compose isolado: db-checks 75/75, E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200 e varredura de logs 0; evidência sanitizada em `docs/qa/ONBOARDING-VERIFY-20261212.md`. Recursos exclusivos removidos por nome exato.
- [x] Regressão backend integral repetida sobre 0062: 853 casos contabilizados, 846 aprovados, 0 falhas, 7 skips; Node 22.23.4, PostgreSQL 16 descartável. Evidência agregada em `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md`.
- [ ] Ainda não pronto para o primeiro cliente. Continuar PERM-02/BL-01 e demais lacunas aprovadas; levantar e resolver integração/contratos/credenciais, privacidade/base legal, aceite de produto/empresa, operação/observabilidade e revisão de release. Dados reais e deploy seguem bloqueados até essas decisões e autorização específica.
- [ ] Alterações desta continuação são locais, sem commit/push/deploy. Reconciliação final de GitHub, Orca e catálogo fica para o marco de release; Jira dispensado. Manter o projeto ativo e seguir para o próximo bloqueio técnico independentemente dos gates externos.

## Fechamento da rodada local · interface e reconciliação · 2026-12-12
- [x] Smoke autenticado no Chrome headless, com usuário e tenant sintéticos: Configurações → Usuários e Acesso → Usuários; formulário de convite renderizado, chunk sob demanda carregado, zero exceções JS. Evidência agregada em `docs/qa/ONBOARDING-VERIFY-20261212.md`.
- [x] Stack de verificação e perfil Chrome temporários removidos; nenhum container, volume ou rede EasyPanel/outro projeto alterado. `git diff --check` limpo.
- [x] GitHub consultado em modo leitura: `origin/codex/prod-readiness-local` permanece em `87c9186561e1e519e121c334cdd944566b8a8f1e`; `origin/main` permanece em `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Alterações locais ainda sem commit/push/merge/deploy.
- [x] Catálogo do portfólio atualizado com a evidência do smoke visual e o estado das alterações locais.
- [ ] Orca continua sem read-back: a skill `orca-cli` exige `orca-dev` quando `ORCA_DEV_REPO_ROOT` está definido; `orca-dev skills get orca-cli` falhou com `/bin/bash: orca-dev: command not found`, e a skill proíbe fallback silencioso para outra instalação. Jira N/A.
- [ ] Não pronto para primeiro cliente. Prosseguir com requisitos aprovados locais; gates de privacidade/base legal, aceite da empresa, integração/contratos/credenciais e verificação operacional/release permanecem abertos. Não alterar o servidor, conforme instrução explícita.

## Continuação F1 · CONV-25 e interface com permissão restrita · 2026-12-12
- [x] Requisito aprovado em PROP §3.5 implementado com chave própria `conv.personal_quick_replies.manage`, independente de `conv.message`. Master recebe a chave para concedê-la deliberadamente; perfis não-Master não recebem grant implícito. Atualizados API, catálogo GAP, UI e contrato HTTP.
- [x] Smoke Chrome headless com perfil sem `contact.read`/`conv.message`: a gestão própria aparece, modal abre, inserção fica oculta; resposta 403 ao resumo de contato gera estado neutro, sem exceções JS.
- [x] Verificação Compose temporária após migrations `0001`–`0063`: E2E 81 aprovados/0 falhas/2 skips, db-checks 75/75, persistência 1/1, readiness 503→200, log scan 0, builds API/web aprovados. Containers, volumes, redes, imagens, segredo e cópia temporária removidos por nome exato.
- [x] Evidência em `docs/qa/CONV25-PERSONAL-QUICK-REPLY-PERMISSION-20261212.md`; `git diff --check` pendente de read-back final.
- [ ] Próxima execução continua a matriz BL-01/PERM-02 somente sobre itens aprovados. O novo grant não é publicado; perfis não-Master existentes precisam de atribuição explícita e o código segue sem commit/push/merge/deploy.

## Regressão backend local e PRM-R6 · 2026-12-12 17:41 BRT

- [x] Reexecutada a suíte completa após incluir os novos cenários PRM-R6, com Node 22.23.4 e PostgreSQL 16 descartável após aplicar migrations `0001`–`0061`: 843/850 aprovados, 0 falhas, 7 skips declarados; exit 0.
- [x] Bootstrap/recuperação Master executado separadamente em cluster PostgreSQL limpo, loopback, tmpfs: 15/15 aprovados; exit 0. Containers e arquivos temporários de segredos foram removidos pelo cleanup; nenhum volume nomeado foi usado.
- [x] Integração PRM-R6/R8 rodou como `doctorsale_app`: 7/7. Confirmou que perfil não-Master não cria/edita perfil com permissão ou visão superior, não atribui perfil escalado e não altera o usuário Master; integrações R8 anteriores continuam incluídas.
- [x] Typecheck estrito do arquivo de teste de integração executado separadamente, pois o `tsconfig` de produção inclui apenas `src/**/*.ts` e não cobre `backend/test`.
- [x] Diagnóstico da tentativa com `SIGSEGV`: ela usou Node 20.19.2, abaixo de `engines.node >=22`. A repetição compatível com CI concluiu sem `SIGSEGV`; não atribuir causalidade exclusiva sem reprodução controlada. Registro em `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md`.
- [ ] PRM-R8 segue apenas local, sem commit/publicação/deploy. O produto continua fora de prontidão para a primeira empresa: requisitos parciais/ausentes/gated e gates de privacidade, aceite, provedores, observabilidade e release permanecem.

## Reconciliação de produção · 2026-12-12 16:14 BRT
- [x] CI run `49014285024` passou nos cinco jobs para `a29683fc8258947af8bb0254a2983acf0866511f`; backend 846/853 (sete skips), nenhum teste falhou.
- [x] Branch de trabalho atualizada e confirmada remotamente; `main` permanece em `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Catálogo do portfólio validado.
- [ ] Próxima fatia local: completar PERM-02/BL-01 somente para capacidades já implementadas, com matriz de autorização baseada em requisitos aprovados e regressão em banco descartável. Não iniciar uso de dados reais nem deploy.
- [ ] Produto ainda não está pronto para primeira empresa: aprovação de privacidade/base legal/finalidade, aceite de onboarding da empresa, contratos/custos/credenciais dos provedores e verificação de observabilidade permanecem gates. Servidor continua intocado por instrução explícita.

## Decisões delegadas pela direção · 2026-12-12 15:38 BRT

- [x] Registradas em `docs/readiness/2026-12-12-full-production-plan/coordinator-decisions.md`: TOTP (ainda não implementado), perfis REC §11.2 e negação por padrão, interpretação conservadora das divergências DV-01–19, critérios internos de ensaio e escolhas técnicas de provedores.
- [x] Preservados os rótulos `Proposta`, `Sugestão`, `Pendente` e divergências normativas. Fontes atuais de Meta e Zernio foram consultadas para capacidades, preço e tratamento de conteúdo; nenhum serviço foi conectado ou contratado.
- [ ] Continuam gates para dados reais: aprovação de privacidade/base legal/finalidade/retencão, aceite da primeira empresa, contratos/custos/credenciais, implementação e verificação de autorização/observabilidade e autorização específica de go-live. Rotação/backup e owner humano seguem dispensados com risco aceito. Ordem explícita de não alterar o servidor mantida.
- [ ] Próximo trabalho local deve seguir F0→F1 no mapa, limitado a requisitos aprovados. Recontagem mecânica registrada: REC §1 tem 14 PRONTO, 85 PARCIAL, 31 AUSENTE e 69 GATED; não representa revalidação requisito a requisito. Revisão PRM-R11/C-12 confirma implementação de transferência opção A e cobertura Node 22; gap map registra PRONTO local. PRM-R9 continua parcial, pois destino de conversas e flows ao inativar um usuário não está definido.
- [x] Reconciliação registrada: Orca `run_8c06d8510992`, sem task ativa no projeto; Jira N/A; `origin/main` `d5cd61570f767356c6ba91e914e8f789c7cc897e`; branch `a29683fc8258947af8bb0254a2983acf0866511f` confirmada por `git ls-remote`; CI verde no run `49014285024`. Sem merge/deploy.

## F1 · Perfis padrão · 2026-12-12 15:52 BRT

- [x] Migration `0060_default_access_profiles.sql` cria os nove nomes da REC §11.2 para organizações atuais e futuras. Os perfis sem matriz explícita ficam em `conversation_view=none` e sem grants; sem permissões inferidas pelo nome.
- [x] Apenas perfil `supervision` estável pode ser renomeado a `Supervisor`; colisões e perfis ambíguos são preservados. Seed sintético ajustado para o novo rótulo.
- [x] Novas organizações não concedem `contact.sensitive.read` ao perfil Agente. Grants existentes não são revogados automaticamente; a revisão por empresa continua obrigatória antes de dados reais.
- [x] Typecheck backend; testes focais sem DB 23/23; 60 migrations aplicadas em PostgreSQL 16 temporário; testes de integração focais com PostgreSQL 12/12 passaram, incluindo colisão de nome e preservação do perfil customizado. Recursos temporários removidos. CI completo passou no run `49014285024`: backend 846/853 (7 skips), todos os cinco jobs verdes.
- [x] Compilação TypeScript para `/tmp` aprovada; build padrão falha ao gravar `backend/dist` por EACCES em arquivos locais pré-existentes, sem alterações de permissões. Hash do mockup verificado e inalterado; `git diff --check` sem erros.
- [ ] PERM-02/BL-01 seguem parciais: decisão não atribui matriz pronta a Admin/Gerente/Profissional de agenda/Analista/Financeiro; Master precisa configurar permissões no onboarding aprovado. Sem deploy/servidor; `main` permanece inalterado.
- [x] Commit `a29683fc8258947af8bb0254a2983acf0866511f` publicado e confirmado por `git ls-remote` em `codex/prod-readiness-local`; `main` continua `d5cd61570f767356c6ba91e914e8f789c7cc897e`. CI deste commit aprovado no run `49014285024`. Orca `run_8c06d8510992` verificado sem task ativa; não houve delegação. Servidor intocado.

## PRM-R9 · handoff em inativação · 2026-12-12
- [x] Implementação local transfere conversas abertas/pendentes à fila e Flows/tarefas abertas a destino ativo com `flow.view`; sessão do usuário perde acesso na próxima requisição. Perfil com trabalho aberto não pode ter acesso operacional removido até os usuários serem tratados individualmente.
- [x] Verificações desta rodada: backend typecheck; acesso Fastify 28/28; integração PostgreSQL 16 descartável 9/9 com Node 22.23.4 e migrations 0001–0061; frontend typecheck/build em scratchpad. Vite avisou chunk JS 687 kB. `git diff --check` limpo.
- [x] Atualizados mapa de lacunas, contrato HTTP e QA de Acesso. Contêiner e segredos descartáveis removidos; nenhum serviço existente ou servidor tocado.
- [ ] Trabalho permanece não commitado/não publicado. R9 é `PRONTO` localmente; catálogo Orca/GitHub e histórico remoto não mudaram nesta rodada. Não confundir esse item com prontidão global: restam 21 PARCIAL, 38 AUSENTE, 74 GATED na contagem atual, além de privacidade/base legal, aceite empresarial, contratos/provedores, operação/observabilidade e release. Rotação, backup e responsável humano seguem dispensados conforme instrução anterior.
- [ ] Próxima fatia: PERM-02/BL-01, reavaliando somente permissões e capacidades aprovadas; manter dados sintéticos e sem deploy.

## Regressão completa · 2026-12-12
- [x] Suíte backend em PostgreSQL 16 descartável e Node 22.23.4: 845/852, 7 skips, zero falhas. Relatório anterior 843/850 atualizado por adendo em `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md`.
- [x] A tentativa sem DB foi descartada: suítes com `DATABASE_URL` requerido falharam em hooks. Não atribuir esses erros à implementação.
- [ ] Sem E2E navegador, `db-checks`, carga ou revisão independente nesta rodada. Projeto continua sem aceite de produção.

## Verificador Compose isolado · 2026-12-12
- [x] `scripts/verify-local.sh` em projeto/porta/volumes/imagens exclusivos: serviços saudáveis, migrations/seed idempotentes, db-checks 69/69, E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200 e scan de logs 0.
- [x] `scripts/test-release-guards.sh`: 18/18. Evidência: `artifacts/qa/20261212T212313Z/`.
- [x] Removidos somente os quatro containers, duas redes, dois volumes e cinco segredos sintéticos próprios do projeto exclusivo. Nenhuma pilha preexistente reiniciada/removida; servidor de produção intocado.
- [ ] Isso comprova verificação de MVP local, não todos os itens aprovados, integração externa, aceite ou lançamento. Continuar lacunas do roadmap antes de qualquer go-live.


## Regressão total e diagnóstico seguro · 2026-12-12 14:03 BRT

- [x] CI GitHub run `49001269507` passou nos cinco jobs no commit `4711abfd961cfc19b689d4b812659690f924c676`: backend 845/845 aprovados, 0 falhas, 7 skips declarados (852 total); frontend 14/14; secret scan, audit/build, Compose e imagens OCI/SBOM aprovados.
- [x] A regressão LST/DSP isolada passou 131/131. Duas regressões de CI anteriores expuseram erro SQLSTATE `23503` ao inserir família no fixture e o helper não conferia a resposta da rota de família. Agora verifica cada etapa; logs de erro interno podem carregar somente SQLSTATE e nome de constraint sob formato restrito, sem mensagem, SQL, stack ou valores.
- [x] Estabilidade parcial confirmada: runs totais `49000941288` e `49001269507` passaram consecutivamente após duas falhas intermitentes em fixtures DSP; manter observabilidade do teste nas próximas execuções. Run dispatch `48999870603` falhou somente no secret scan completo por quatro falsos positivos históricos (dois IDs Orca e duas chaves sintéticas); `5c90f8e` substituiu literais de teste por valores construídos e adicionou allowlist estrita para IDs prefixados; execução por push passou.
- [x] Git read-back: feature branch remota em `4711abfd961cfc19b689d4b812659690f924c676`; `origin/main` continua `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Nenhuma alteração no servidor, deploy ou acesso aos outros serviços.
- [ ] Produto ainda não pronto para empresa cliente: a recontagem mecânica do mapa registra 85 PARCIAL, 31 AUSENTE e 69 GATED (REC §1); não substitui reavaliação funcional requisito a requisito. Gates de privacidade/dados reais, provedores/contratos, aceite funcional, operação/observabilidade e release continuam abertos. Rotação e backup/restore continuam riscos aceitos e não mitigados por dispensa da direção.

## Hardening local de credenciais · 2026-12-12

- [x] Worktree isolado `codex/prod-readiness-local` criado a partir de `origin/main` `d5cd61570f767356c6ba91e914e8f789c7cc897e`; nenhuma alteração no servidor.
- [x] Argon2id adotado para hashes novos/reset; validação legada scrypt mantida e migração automática no login bem-sucedido, sem revogar a sessão.
- [x] Migration 0059 protege a criação da sessão com versão e lock do usuário; reset concorrente revoga sessões e bloqueia login verificado antes da troca.
- [x] Job opcional de recuperação Master requer confirmação, operador declarado, alvo ativo único e senha secreta; audita motivo/contagem, revoga sessões e não grava senha/e-mail.
- [x] Validação local Node 22: focais 44/44; integração de migrations/bootstrap/reset/scrypt 15/15 em PostgreSQL temporário loopback/tmpfs; TypeScript build; `validate-compose.sh`; `git diff --check`.
- [x] CI local criado com action pinning, secret scanning, npm audit, testes focais, TypeScript builds, Compose e build OCI com SBOM; `npm audit` e builds OCI backend/frontend foram validados localmente.
- [x] Revisão inicial concluída; branch `codex/prod-readiness-local` publicada no commit `3de0ba33606d9ce35fbaf394fc90aa4c3e502409`. CI GitHub run `48996276752` passou em secret scan, backend/PostgreSQL, frontend, Compose e builds OCI/SBOM. Nenhum deploy foi acionado.
- [x] Suíte backend completa executada em Node 22.23.4/PostgreSQL 16 descartável em tmpfs após aplicar 0001–0059: 837 testes, 830 pass, 0 fail, 7 skips declarados. A rodada identificou e corrigiu expectativa de migration mais recente desatualizada; as URLs `postgres://` agora são aceitas pelo helper de teste.

## Produção completa · 2026-12-12

- [x] Direção confirmou alvo de produto completo; requisitos aprovados de Saúde e Negócios, sem promover propostas/pendências por inferência.
- [x] Direção transferiu as decisões técnicas ao Codex e nomeou o agente como coordenador técnico desta execução; a designação de responsável operacional humano foi dispensada como gate do primeiro lançamento.
- [x] Plano, gates, matriz de decisões e manifesto de leitura registrados localmente em `docs/readiness/2026-12-12-full-production-plan/`.
- [x] A direção dispensou rotação de credenciais e backups/restore como gates do primeiro lançamento; os riscos foram registrados como aceitos, sem afirmar que essas medidas foram executadas.
- [x] Commit `65893cddcf032e8bccfba3c57bc6862ad0b87696` publicado em `origin/main`; Git read-back e GitHub API confirmaram o SHA. Branch permanece limpa após a publicação.
- [x] Commit `6256133f4ddefde6540baad992613108bd70cc97` sincronizado no host e implantado somente em `hermes_doctorsale`; Compose validado com `.env` existente antes do up.
- [x] Pós-deploy: `db`, `api`, `web` saudáveis; alias do `web` conectado à rede `easypanel`; domínio e readiness HTTP 200. O job bootstrap iniciou uma vez, registrou `skipped_users_present`, exit 0 e não alterou usuário; contêiner one-shot removido pelo nome exato.
- [x] Ambiente do projeto corrigido: `.env` modo 0600; perfil e variáveis one-shot de bootstrap removidos; Compose normal lista apenas db/migrate/api/web. Sem `docker system prune`, `down -v` ou operação nos outros projetos.
- [x] Backup local restrito feito: dump PostgreSQL custom e tar de arquivos em `/root/doctorsale-backups/2026-12-12/`, ambos modo 0600. Dump restaurado em contêiner PostgreSQL temporário com `--network none` e tmpfs; verificados 1 usuário, 1 organização, 58 migrações, owner `doctorsale_migrator`, papel runtime com CONNECT e sem SELECT na coluna de hash; tar de produto legível (volume sem arquivos). Contêiner temporário e credenciais descartáveis removidos; `db/api/web` do projeto permaneceram healthy.
- [x] Interface de avaliação corrigida e publicada no commit `65893cddcf032e8bccfba3c57bc6862ad0b87696`: aviso não afirma mais que o domínio público é ambiente local e código de organização inicia vazio. Build passou em 2026-12-12; aviso de bundle JS acima de 500 kB permanece.
- [x] Read-back atualizado: `origin/main` e GitHub API em `65893cddcf032e8bccfba3c57bc6862ad0b87696`; GitHub `PUBLIC`; domínio e readiness em 200; aba Orca autenticada como Master sintético.
- [x] Dispensa explícita da direção: rotação de credenciais, backup/restore e owner operacional humano não bloqueiam o primeiro lançamento. Riscos permanecem conhecidos e aceitos, não mitigados.
- [x] Publicar e implantar a conexão declarativa do `web` com a rede do proxy. A recriação pós-deploy preservou a rede e o roteamento respondeu HTTP 200.
- [ ] Resolver decisões de negócio/terceiros reservadas à direção e concluir ADRs de arquitetura, identidade, privacidade e critérios de go-live (D-02 a D-07). Operação humana contínua não foi incluída pela direção como gate nesta etapa.
- [ ] Executar etapas 2–5 do plano e aceitar cada requisito aprovado com evidência funcional e operacional. Dados reais e integração externa permanecem bloqueados até os gates próprios.
- [x] Identificação vigente em `PROJECT_STATE.md` e catálogo reconciliada como repositório público e avaliação implantada; registros históricos preservados com suas datas.

## Read-back CI remoto · 2026-12-12

- [x] Branch de trabalho publicada: `codex/prod-readiness-local`, commit `3de0ba33606d9ce35fbaf394fc90aa4c3e502409`.
- [x] Workflow `CI`, run `48996276752`: todos os cinco jobs passaram — secret scanning, backend com PostgreSQL 16, frontend, Compose guards e imagens OCI com SBOM/proveniência.
- [x] Regressão backend completa local: 837 testes, 830 pass, 0 fail, 7 skips declarados. Workflow aplica as migrations e roda a suíte total no PostgreSQL isolado; read-back remoto consta logo abaixo.
- [x] CI remoto final `48997729050`, commit `5bda244173f736a03c705ff019fbe19be9497181`: cinco jobs aprovados. Backend executou a suíte total com duas instâncias PostgreSQL isoladas e terminou sem falhas/cancelamentos.
- [x] A primeira tentativa do workflow total (`48997455703`) falhou porque o teste de bootstrap recusou usar o mesmo cluster que já continha os papéis `doctorsale_*`; serviço PostgreSQL separado adicionado. `main` permaneceu em `d5cd61570f767356c6ba91e914e8f789c7cc897e` e servidor permaneceu intocado.
- [ ] Programa de produto completo continua bloqueado por 84 requisitos `PARCIAL`, 32 `AUSENTE`, 69 `GATED`, 19 `PENDENTE` e decisões/autorizações da direção. Contagem histórica, não reexecutada nesta rodada.
- Sem merge para `main`, sem deploy e sem acesso ao servidor, preservando a instrução explícita de não o alterar. O CI verde não constitui aceite de produção nem autorização para receber dados de cliente.

Jira N/A por decisão da direção. Houve publicação do código/documentação e deploy restrito ao projeto DoctorSale. Credenciais ainda não foram rotacionadas.

## CTT-27 local · 2026-12-13

- [x] Decidido contrato seguro de backend para importação create-only, exportação básica e ações em lote (gerente/tag), com permissões independentes, validação tenant-scoped, limites, preview e auditoria sem PII.
- [x] UI local cobre seleção em lista/cards, importação com confirmação/modelo CSV, exportação filtrada e associação/remoção de contatos em rascunhos; frontend typecheck/build aprovados em diretório temporário.
- [x] Associação em tabela privada própria, revisão incrementada, bloqueio de mudança após publicar; simulação preserva consentimento/status/cooldown.
- [x] Esbuild transpôs `backend/src/*.ts` e `backend/test/*.ts` para `/tmp/doctorsale-backend-syntax-audit` (sintaxe/imports locais; não typecheck nem execução). Frontend typecheck/build e YAML do catálogo passaram.
- [x] PostgreSQL 16 descartável aplicou 75/75 migrations; read-back da 0075 confirmou RLS, trigger, 4 FKs tenant-scoped e ausência de UPDATE para `doctorsale_app`. Evidência `docs/qa/CTT27-MIGRATION-PREFLIGHT-20261213.md`; container sem rede/volume persistente removido. Typecheck suplementar passou com deps reaproveitadas e stub `argon2` temporário; não é o build oficial.
- [x] Nota histórica superada pela seção `CTT-27 API/runtime` abaixo: API/PostgreSQL e UI desktop foram validados e CTT-27 é PRONTO local. Nenhum pacote foi instalado; sem publicação/deploy/alteração no servidor.

## Validação GitHub → Docker → Compose · 2026-12-11 10:57 BRT

- Clone limpo do `main` (`5f05a84fc9ee71346d3ba4f529ca8cc705aed3a5`): validador do Compose 28/28; Docker build dos dois Dockerfiles passou; `npm ci` reportou zero vulnerabilidades nas dependências instaladas.
- Smoke do Compose EasyPanel com segredos fictícios e override temporário limitado a loopback: banco healthy, migrate e bootstrap saíram 0, API e web healthy, `/healthz`, readiness e login 200. Perfil foi desligado e `up` normal permaneceu saudável.
- O container `bootstrap-admin` não some automaticamente quando profile é desligado; fica parado com exit 0. A limpeza no Docker local exigiu remover somente esse container one-shot. O guia agora pede remover somente esse container pelo painel, sem tocar nos volumes.
- Evidência: `docs/readiness/2026-12-11-easypanel-github-validation.md`. Build web gerou bundle JS 685,4 kB (182,65 kB gzip), com aviso de chunk acima de 500 kB. Projeto/volumes/rede/override do teste foram removidos.
- EasyPanel real e passagem de variáveis à interpolação continuam dependentes da configuração da sua instância. Pacote adequado para avaliação sintética controlada, não para produção ou dados reais.

## Publicação da validação · 2026-12-11 10:59 BRT

- Guia corrigido e relatório `docs/readiness/2026-12-11-easypanel-github-validation.md` publicados em `dc57efc8e8213bd3ab9f33fd6f3b0499137ecf11`; `git ls-remote` e GitHub Contents API confirmaram o read-back.
- O repositório local está limpo. Produção continua não aprovada; EasyPanel real, TLS, variáveis do painel, backups/restores, LGPD e integrações permanecem gates.

## Organização do GitHub · 2026-12-11 10:44 BRT

- README agora funciona como landing page com estado não-produção, caminhos de entrada, estrutura, QA e aviso para dados. `CONTRIBUTING.md` e `SECURITY.md` registram as regras locais.
- Adicionados modelos de issue de defeito e proposta com proteção de dados, config para exigir modelos, e template de pull request com campos de escopo, validação e gates.
- Repositório privado tem descrição/tópicos revisados e label `needs-triage`; issues habilitadas e wiki desabilitada foram mantidas. Não mexi em acesso, branch protection ou workflows pagos.
- Validação local: três YAML dos modelos parseiam; links relativos do README existem; hash do mockup segue `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.

## Read-back da organização GitHub · 2026-12-11 10:45 BRT

- Commit `409446f` publicado em `origin/main`; README e os arquivos `.github/` versionados. Metadados remotos confirmados: repositório privado, branch `main`, descrição/tópicos configurados; label `needs-triage` criada.
- Nenhuma issue ou PR aberta foi alterada; nenhuma permissão, regra de branch ou automação paga foi criada.

## GitHub read-back · 2026-12-11 10:35 BRT

- Bundle de avaliação autorizado publicado em `origin/main`: commit `900603715dc4c60ef616b5fb7d0dd17c1b93acd4`; `git ls-remote origin refs/heads/main` confirmou o mesmo SHA. Nenhum deploy foi feito.
- Produção segue **não pronta**: EasyPanel real, TLS/domínio, integração de segredos, npm audit, backup/restore, LGPD, storage/antimalware e provedores reais não validados; os módulos com status parcial/ausente/gated permanecem descritos no mapa. Esta publicação não é aceite operacional.

## Fechamento do empacotamento local · 2026-12-11 10:32 BRT

- Reexecução de `scripts/verify-local.sh` em stack QA isolada após ajustes: serviços saudáveis; db-checks 68/68; E2E 81 pass, 0 fail, 2 skips; persistência 1/1; readiness 503→200; seed negado em production; logs sem ocorrências sensíveis. Evidência `artifacts/qa/20261211T132836Z/`, resumo em `docs/qa/VERIFY-LOCAL-QA.md`.
- Removido do login o texto que apontava para `secrets/seed_password.txt`. A verificação do bundle não foi repetida depois dessa mudança isolada; permanece tarefa de fechamento antes de publicação.
- Decisão B1: relatórios completos `artifacts/qa/` permanecem evidência local não versionada; resumos sanitizados seguem em `docs/qa/` e `docs/readiness/`. Decisão registrada em `docs/qa/EVIDENCIAS-LOCAIS.md`.
- Scripts órfãos de QA, recibos/flakiness e `docker-compose.conv12-test.yml` foram explicitamente excluídos da allowlist por `.gitignore` e preservados localmente. O harness conv12 não foi corrigido nem validado como execução funcional.
- Auditoria de allowlist Orca `task_01a9ad4f462b` / `ctx_2fe1c643c477` concluiu read-only; relatório integral fora do repositório em `/tmp/claude-1000/s/795491386597/scratchpad/auditoria-allowlist-doctorsale-task_01a9ad4f462b.md`. Não há mensagem nova no check desta sessão. Ainda sem commit, push, PR ou deploy.

## Revalidação integrada e estado Orca · 2026-12-11 10:19-03

- `scripts/verify-local.sh` passou após alinhar dois testes E2E às decisões já vigentes: perfis Agente legados mantêm `conv.transfer` fail-closed até concessão explícita; a suíte de qualificação verifica códigos canônicos sem supor banco vazio. Execução repetida das duas jornadas: 19/19. Full local QA: db-checks 68/68, E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503→200 e varredura sem segredo; evidência `artifacts/qa/20261211T124349Z/`, resumo em `docs/qa/VERIFY-LOCAL-QA.md`. Nenhum dado foi apagado ou migrado fora do QA.
- Limites desta validação: stack Compose isolado; EasyPanel real, publicação, TLS, integração de provedores, backups/restores e ambiente com credenciais de produção não verificados. Prontidão global permanece parcial.
- Round3 de CONV-12 reaberta e concluída em `task_b6278f236c3f` / `ctx_442f78af52ce`: backend 861/861 em banco fresh e upgrade, 0 fail/cancel/skip, 112 suites; arquivos SQL reais 0055/0056, colisão, idempotência, grants legacy fail-closed e B2; manifesto 23/23 e fontes 10/10 conferidos. Relatório `artifacts/qa/conv12-fix-round4-20261211/REPORT.md`. Causa do Master NULL da tentativa anterior não reproduzida; sem mudança em migrations ou runtime, somente testes e erratas.
- Round4 `task_49f2bc3a73b8` / Claude Haiku `ctx_3cbca99e4bee` concluiu: migrations fresh/upgrade, backend 861/861, focais 23/23, db-checks 68/68 em ambos; typechecks/builds backend e frontend; E2E Chrome headless: pendentes 11/11, acesso 18/18, transferência 12/12. Manifesto e hashes conferidos; screenshot do modal revisada, sem campo "Lembrar em". Relatório `artifacts/qa/conv12-final-validation-round4-20261211/REPORT.md`; errata round3 separada preserva o histórico.
- Classificação coordenadora: CONV-12 continua com rótulo de origem REC `Validado`, mas é PARCIAL no mapa de prontidão, pois "Lembrar em", alerta do sino e pendência no logout estão ausentes; envio de template/canal com janela real é GATED. `LOCAL-CONV-PENDING.md` corrigido: concessão auditável via `PUT /api/access/profiles/:id`. Gap map atualizado, sem mudar REC/PROP.
- Estado Orca: round3 e round4 concluídas; check recebeu `worker_done` da round4. Auditoria independente read-only da allowlist GitHub/EasyPanel está ativa (`task_01a9ad4f462b` / Claude Haiku `ctx_2fe1c643c477`); worker deve listar candidatos/exclusões e riscos sem ler/imprimir valores de segredos. HEAD local/origin/main continuam `df75e95962545d382905c2c448c2264950f9cf36`; código segue sem commit/push/PR. Mockup preservado; nenhum deploy. Após o aceite da auditoria, versionar pacote já autorizado sem declarar produção pronta.

## Ciclo local de prontidão · 2026-12-10 13:41-03

- **CONV-01 / CONV-10:** revisão `task_118539d20845` / `ctx_464c702a7b64` ACCEPT WITH GAPS; backend global 719/719, zero `not ok`, numa execução, e CONV-10 focal 14/14. O purge backend se restringe por TAG aleatório + `organization_id`, não por RLS (migrator é dono das tabelas e não há FORCE RLS); cobre fixtures atuais, não tabelas com triggers de imutabilidade. 50 organizações de outras suítes persistem somente no banco descartável. O E2E foi corrigido para limpeza por tenant, sem `session_replication_role`; 7/7 em PostgreSQL descartável e sem resíduo próprio. Usa superuser só para fixtures/cleanup no contêiner descartável; API roda como `doctorsale_app`. Evidência e manifesto 65/65 em `artifacts/qa/conv10-test-cleanup-followup-20261210/`. CONV-01 segue parcial: focais 13/13 fresh+upgrade, regressões 47/47, browser logout 9/9 e timeline visual desktop/mobile com 403 sem conv.view; G5 sem baseline Git, corrida logout/transferência sem ordem forçada, ERR_ABORTED sem causa e leitor de tela/contraste não verificados. ActorName continua decisão local, REC/PROP preservados.
- **CONV-12:** próximo fluxo local aprovado escolhido pelo relatório `artifacts/coordination/production-loop-20261210/reviews/next-approved-production-slice-20261210.md`; implementação reportada concluída: migration 0054; 11/11 fresh/upgrade; suíte backend 730/730 sem skips; db-checks 68/68; E2E 11/11; typecheck/build ok. Revisão independente `task_d578d98ec746` / `ctx_4f891cc333a7` e ajuste dos grants padrão `task_d3b2d029dcf5` / `ctx_205068c77c79` em andamento. O escopo exclui lembrete/sino, pendência no logout e envio de template/serviço externo; `DSB-01` mantém seu contador atual de status `fila`.
- **Mapa LST/DSP:** reconciliação das 27 linhas concluída em `artifacts/coordination/production-loop-20261210/reviews/lst-dsp-gap-map-reconciliation-20261210.md`: 15 PARCIAL, 5 AUSENTE, 7 GATED; nenhuma PRONTO sem aceite funcional independente. As contagens de REC §1 foram recalculadas para 84 PARCIAL, 32 AUSENTE, 69 GATED, 14 PRONTO, 19 PENDENTE, 5 N/A e 1 MOCKUP. Contrato e seções cruzadas 7/8/3.10/11 e 4.1/5.3 já reconciliados; `frontend/src/App.tsx:330` (etiqueta Em construção) segue como inconsistência visual a avaliar.
- **Outras fatias revisadas:** CONV-10 roteamento a gerente de conta tem aceite focal local com 14/14 focais e QA em `docs/qa/CONV-10-ACCOUNT-MANAGER-ROUTING-QA.md`; contingência offline/pausa segue BL-03. PRD-03 foto opcional no cadastro passou 2/2 no navegador integrado e 14 execuções de estabilidade sem duplicação; dependências de storage/antimalware/backup/retention permanecem. DSB-07/08 passaram API 29/29 e UI 6/6 após correção de faixas; fórmula local continua Proposta e sem promoção de status. Evidências e limites estão em `artifacts/qa/` e no mapa de prontidão.
- **Reconciliado:** Orca run_8c06d8510992; revisão independente final da suíte `task_118539d20845` / `ctx_464c702a7b64` concluída ACCEPT WITH GAPS; revisão CONV-12 e configuração dos grants padrão ativos; HEAD/origin/main df75e95962545d382905c2c448c2264950f9cf36, sem PR; Jira N/A; sem commit/push/deploy. Prontidão global parcial.

## Revisão independente C-14 round 2 · 2026-12-10 10:54-03

- **Round 2 executada:** `task_f55a37534248` / `ctx_a15f6c9165d2` repetiu HTTP autenticado sem alterações de código/teste. Evidência em `artifacts/qa/flows-c14-scope-20261210/round-2/REPORT.md`; manifesto raiz conferido. Transcript fresh mostra 52/52 migrations; TAP 27/27, zero fail/skip; Docker inspect sanitizado, container/porta limpos; hash mockup inalterado. Hashes de `flows.ts` e `flows.test.ts` iguais antes/depois desta repetição, mas não suprem baseline histórico round1 porque os arquivos estão untracked. Revisão independente `task_c64b6bc98517` / `ctx_d447c98cd426` ativa. C-14 segue aceite focal com ressalva de proveniência histórica; Flows parcial.

## C-14 round 2 — evidência bruta de execução · 2026-12-10 10:51-03

- **Follow-up concluído:** `task_f55a37534248` / `ctx_a15f6c9165d2` repetiu a regressão C-14 em DB tmpfs, sem edição de fonte/teste. Round 2 inclui transcript das 52 migrations, Docker inspect sanitizado, TAP/exit, hash antes/depois e cleanup. Os hashes só provam estabilidade durante a repetição e não autoria histórica; round1 segue ACCEPT WITH GAPS. Parecer da revisão round2 está pendente.

## Revisão C-14 — Flows visibilidade por Equipe · 2026-12-10 10:46-03

- **Implementação/QA:** `task_a16a6244b29d` / `ctx_1842b7434fcd` concluiu sem defeito de produto reproduzido. O harness `backend/test/flows.test.ts` executa HTTP autenticado via listener Fastify loopback; C-14 cobre Equipe ativo vs. grupo comum/inativo, group/global, tenant, 403/404 uniforme e `flow.assign` independente. Relatório `artifacts/qa/flows-c14-scope-20261210/REPORT.md`; manifesto conferido; TAP 27/27; migrations 52/52, typecheck/build exit 0 e cleanup reportados. Parecer independente `task_92bef985f760` / `ctx_22ba79cec5da` ACCEPT WITH GAPS: gaps de baseline untracked e ausência do transcript bruto de migração/Docker na rodada 1. Follow-up round 2 ativo para evidência mais forte sem mudar fonte/teste. Flows permanece parcial.

## C-14 visibilidade de Flows por grupo Equipe · 2026-12-10 10:41-03

- **Task:** `task_a16a6244b29d` / `ctx_1842b7434fcd` iniciou auditoria HTTP real da decisão aprovada C-14 em PostgreSQL descartável, sem permissões persistentes ou dados reais. Resultado e evidência estão reconciliados acima.

## Revisão independente — Flows continuação 8 · 2026-12-10 10:39-03

- **Parecer c8:** `task_dd2c68d590cf` / `ctx_40ebc6c7d2f9` ACCEPT WITH GAPS para segurança visual focal, em `artifacts/qa/flows-ui-local-20261209/continuation3/continuation8/INDEPENDENT-REVIEW.md`. Manifest e quatro capturas conferidos; flow sintético aparece sem valor ao perfil limitado e com R$ 987,65 no controle autorizado, desktop/mobile. Causa do quadro vazio c7 permanece indeterminada; captura mobile c8 é focal e não comprova todas as colunas ou acessibilidade assistiva. Flows parcial. Próxima verificação C-14 ativa, preservando FLW-20 em validação e demais gates.

## Quadro visual preenchido — Flows continuação 8 · 2026-12-10 10:37-03

- **Continuação 8:** `task_113b122869a2` / `ctx_1176a95f396a` concluiu e atualizou `REPORT-followup.md`. Em runtime isolado, perfil limitado sem `flow.value.view` e controle autorizado consultaram o mesmo flow sintético; API e UI responderam em desktop/mobile; as capturas mostram card sem valor no perfil limitado e R$ 987,65 no controle. Manifest c8 conferido pelo coordenador, c7 preservado e manifesto conferido; revisão independente `task_dd2c68d590cf` / `ctx_40ebc6c7d2f9` aceitou com gaps. A evidência focal não fecha o módulo; não foi identificado retrospectivamente o filtro exato da tela vazia c7. Flows parcial, FLW-20 em validação.

## Follow-up quadro visual Flows · 2026-12-10 10:08-03

- **Continuação 8:** iniciada `task_113b122869a2` / `ctx_1176a95f396a` para distinguir fixture inadequada de possível falha do quadro e obter prova visual limitada vs. controle, em API/UI/DB descartáveis. Scope permitiu apenas pacote de evidência c8 e atualização de `REPORT-followup.md`; sem código. Resultado descrito na seção seguinte; a causa exata do estado vazio c7 não pode ser recuperada. Flows parcial, FLW-20 em validação.

## Revisão independente da continuação 7 — Flows · 2026-12-10 10:06-03

- **Parecer:** `task_0fec6d74658c` / `ctx_9a11ec2d98aa` ACCEPT WITH GAPS, em `artifacts/qa/flows-ui-local-20261209/continuation3/continuation7/INDEPENDENT-REVIEW.md`. C7 fecha o mismatch visual da c6 e sustenta os claims delimitados para menu/tarefas, navegação por clique e Tab/Enter nos dois viewports, seletores e API financeira. O relatório esclarece janela mobile 390×843 vs. viewport CSS 390×844, sem overflow. O quadro/resumo visual permanece NOT DEMONSTRATED porque não carregou flow. Follow-up c8 ativo para investigar a superfície com fixture sintética. Flows continua parcial; isto não é aceite do módulo nem readiness de produção.

## Continuação 7 — QA Flows menu/permissão · 2026-12-10 10:04-03

- **Continuação 7:** `task_e03da40ece26` / `ctx_70d98d0f5552` concluiu follow-up. Pacote novo em `artifacts/qa/flows-ui-local-20261209/continuation3/continuation7/`; manifest c7 conferido, assim como o manifest c6 preservado. Inspecionei capturas representativas em desktop/mobile. Relatório separa clique, teclado global e seletores de modo; API HTTP limitada e controle positivo estão registrados. A revisão independente `task_0fec6d74658c` / `ctx_9a11ec2d98aa` resultou ACCEPT WITH GAPS. A UI do quadro/resumo financeiro permanece NOT DEMONSTRATED: zero flows carregados. Janela mobile 390×843 vs. viewport CSS 390×844; sem overflow. Flows continua parcial e FLW-20 em validação.

## QA Flows menu/permissão e aceites focais · 2026-12-10 09:37-03

- **Flows menu/permissão:** implementação/QA `task_4ebf41ca72ac` / `ctx_05fd5edb3580` concluídos; revisão independente `task_e8339ccaaf04` / `ctx_4fcfa65d8e04` classificou ACCEPT WITH GAPS. API/UI da separação financeira recebeu aceite focal; capturas do menu/tarefas não correspondem a alguns estados alegados e teclado global mobile não foi demonstrado. Follow-up `task_e03da40ece26` / `ctx_70d98d0f5552` ativo para novo pacote visual e correção precisa do relatório, sem sobrescrever continuação 6. O relatório deve separar clique, teclado global e teclado nos modos, e rebaixar evidência não demonstrada. Flows permanece parcial, FLW-20 em validação, C-14 e checklist fora da rodada.
- **Sistemas:** run `run_8c06d8510992`; HEAD/origin/main e GitHub `df75e95962545d382905c2c448c2264950f9cf36`; Jira N/A. Sem commit, push, deploy, integração real ou dados reais; produção global continua não certificada.

## Aceites focais CTT-24, PRD-07 e FLW-12 · 2026-12-10 08:47-03

- **CTT-24:** correção integrada `task_f1f79f8a4f1c` / `ctx_aefb6088ed3b`; parecer independente `task_5b27148f2e4f` / `ctx_341831215d29` aceitou a jornada local focal. Browser com API/PostgreSQL descartáveis 5/5 (desktop/mobile), API 2/2 e regressão UI 21/21 reportados; hashes do pacote conferem. Limites: capturas de retorno transitórias, concorrência apenas dentro da UI atual e build descartável removido. Parecer `artifacts/qa/ctt24-inline-navigation-20261210/INDEPENDENT-REVIEW.md`. CTT-24 permanece PARCIAL.
- **PRD-07:** rodada 4 `task_0677a0a0ef11` / `ctx_94f6d19f23db` corrigiu F-12 (ajuste sem leitura não expõe saldo) e campo de alerta vazio distinto de zero explícito. Parecer independente `task_097178cef236` / `ctx_6848d0a3d174` ACEITAR focal; hashes 38/38 local e 14/14 raiz conferidos. Evidência reportada: 37/37 API fresh e upgrade, 270/270 regressões focais, E2E 23/23, migrations 18/18, typechecks/builds. Baixa automática e ERP/estoque seguem pendentes; suíte backend global não executada nesta rodada. Relatório e parecer em `artifacts/qa/products-stock-settings-prd07-20261210/round-4/`.
- **FLW-12:** rodada 3 `task_9436e6647461` / `ctx_160249dd7986` removeu a ação e promessa enganosa do card enquanto GET/POST continuam fail-closed. Parecer independente `task_ae470f000467` / `ctx_7648f7faf7d1` ACEITAR focal; hashes dos manifestos conferidos. Evidência reportada: E2E 6/6 para perfis completo, parcial e Master em desktop/mobile, backend 26/26, typecheck/build e migrations 10/10. Matriz de permissões, tecnologia assistiva, integrações/canal/template e produção permanecem fora do aceite; a ação segue gated.
- **Contagem e estados:** PRD-07 e CTT-24 continuam PARCIAIS; FLW-12 continua GATED. Nenhuma linha de requisito foi promovida. As contagens 10.3 permanecem 14 PRONTO / 67 PARCIAL / 48 AUSENTE / 70 GATED / 19 PENDENTE / 5 N/A / 1 MOCKUP entre os 224 IDs de REC §1.
- **Sistemas:** Run `run_8c06d8510992`; Git HEAD e `origin/main` local/remoto `df75e95962545d382905c2c448c2264950f9cf36`; GitHub `adriano2bx/doctorsale`, branch `main`, nenhuma PR aberta. Jira N/A por decisão. Sem commit, push, deploy, publicação, integração real ou dados reais. Catálogo de portfólio reconciliado separadamente; produção global segue parcial.
- **Suíte backend global:** `task_070758ef8b20` / `ctx_dd11d3bbc383` concluiu em PostgreSQL 16.16 descartável/tmpfs com migrations fresh 0001–0052 e opt-ins habilitados. TAP completo 663/663, zero falhas e zero skips; conferi manifesto, logs, exits, cleanup e redaction check. Evidência `artifacts/qa/backend-global-regression-20261210/REPORT.md`. O relato antigo “647 pass, 1 falha, 7 skips” diverge do resumo anterior disponível (640 pass/0 falhas/7 skips); o log primário da falha alegada não existe e sua causa fica sem atribuição retrospectiva.
- **Flows menu/permissão:** task previamente bloqueada `task_4ebf41ca72ac` retomada no dispatch `ctx_05fd5edb3580`. Código do menu global e teste `backend/test/flows.test.ts` 14/14 via app.inject já existem; continuam sem prova HTTP autenticada/browser no próprio runtime descartável, nem captura de foco/navegação nos dois viewports. Instrução explícita: não usar API local preexistente, não mudar seed/permissões/migrations; testar perfil sintético `flow.view` sem `flow.value.view` e controle financeiro autorizado. Manter FLW parcial e FLW-20 em validação.

## Reconciliação CTT-24, PRD-07 e FLW-12 · 2026-12-09 23:58-03

- **CTT-24:** auditoria independente `task_5f8e74b3cb44` / `ctx_4a00810914f8`, relatório `artifacts/coordination/production-loop-20261209/reviews/ctt24-navigation-independent-audit.md`, reclassificou o item para PARCIAL. Falhas: busca de empresa considera só os primeiros 100 resultados, condição de corrida entre criação inline e salvar o contato, retry de detalhe ausente e ação de retorno ambígua sem origem. Follow-up integrado `task_f1f79f8a4f1c` / `ctx_aefb6088ed3b` ativo para corrigir e provar desktop/mobile contra API real em ambiente descartável.
- **PRD-07:** correção rodada 3 `task_46c282c68bb2` / `ctx_8dd46e8b9673` concluída pelo worker. Relatório `artifacts/qa/products-stock-settings-prd07-20261210/round-3/REPORT.md` registra F-10/F-11 e mobile; focais 264/264, API 31/31 fresh e upgrade, E2E 21/21 e migrations 18/18. Revisão independente `task_d8002d0f3e85` / `ctx_0a7c622f55d6` ativa. Não aceitar até parecer. Suíte completa teve 647 pass, 1 falha FLW-12 e 7 skips de login throttle; o caso FLW-12 também falhou isolado. Baixa automática e ERP seguem abertos.
- **FLW-12:** correção round 2 `task_e9d12a36996f` / `ctx_eba065bf061e` concluída pelo worker. GET/POST bloqueados antes de ler dados de negócio por matriz ainda não aprovada; canal simulado exige provider local/flag/ambiente correto; copy de erro informa resultado incerto. Focais 26/26 API, 8/8 navegador e migrations 10/10; relatório `artifacts/qa/flw12-start-conversation-20261210/round-2/REPORT.md`. Revisão independente `task_3e90c6802b6e` / `ctx_5e4f5e438c3f` ativa. Botão em `Flows.tsx` permanece acionável e não foi incluído na rodada 2; requer follow-up antes do aceite. Sem permissão aprovada ou envio real.
- **DSB-03 Attendance:** relatório `artifacts/qa/dsb-attendance-timezone-verification-20261210/REPORT.md` confirma 78/78 com sessão PostgreSQL `UTC` e 78/78 com `America/Sao_Paulo`; evidência focal reconciliada em `docs/contracts/LOCAL-DASHBOARDS.md` e `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`. Não decide fuso da organização nem aceita todo o módulo.
- **Gap map e integridade:** CTT-24 reclassificado de PRONTO para PARCIAL; contagem mecânica dos 224 IDs de REC §1 passou a 14 PRONTO, 67 PARCIAL, 48 AUSENTE, 70 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP. SHA-256 do mockup segue `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
- **Sistemas:** Orca Run `run_8c06d8510992`; HEAD e `origin/main` local/remoto em `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list` retornou vazio. Jira N/A por decisão. Alterações locais ainda sem commit/push; nenhum deploy, publicação, integração real ou dado real. Prontidão global continua parcial.

## FLW-18 grants 0048 · aceite focal e retomada · 2026-12-09 22:30-03

- **Aceite focal:** `task_ff259eeace41` / `ctx_0bec3bbeba5c`. Coordenador revisou migration 0048, teste `backend/test/flow-automation-grants.test.ts`, chamadas reais em `backend/src/flows.ts`, contrato e logs. Grants por coluna correspondem às colunas que a API escreve; sem UPDATE/DELETE/TRUNCATE de execuções. Manifests local e raiz passaram; fresh 0001–0048, upgrade 0047→0048 e focais 38/38 nos dois bancos; typechecks/builds e cleanup reportados OK. Não houve E2E; Flows e FLW-18 permanecem parciais. Parecer `artifacts/coordination/production-loop-20261209/reviews/flw18-runtime-grants-coordinator-review-20261210.md`.
- **Suíte completa não verde:** 576/578 devido a duas falhas DSB-03 no teste `backend/test/dashboards-opportunity-series.test.ts` (validação >2000 buckets e comparação de mês). O worker DSB informou que corrigiu ambos e passou o focal 21/21; revisão final da task e execução completa ainda pendentes. Instrução `msg_48fb435e8c90` preserva a separação: nenhum arquivo FLW alterado pelo DSB.
- **Continuidade:** iniciado CONV-39 follow-up `task_707c8beb2459` / `ctx_6e9f3b22d764` (dependência 0048 liberada), Claude Haiku 5.5. DSB-03 `task_8644c8f6b318` / `ctx_4be55ff694bd` segue ativo para concluir correção e QA. PRD-08, PRD-07 e FLW-12 continuam sequenciais. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; sem PR aberta, commit, push ou deploy; mockup preservado; produção global parcial. Jira N/A por decisão.

## Revisão EML e hardening de grants · 2026-12-09 21:56-03

- **EML-15 / MK-83** `task_a34e8522922d` / `ctx_8bb635678f40`: aceite focal de busca nos seis campos, sem encerrar Meus E-mails. Revisão independente em `artifacts/coordination/production-loop-20261209/reviews/eml15-mk83-coordinator-review-20261210.md`. Manifestos final local e raiz passaram, migration 0047 fresh/upgrade reportadas, Postgres focal 31/31, suite backend 525/525, E2E 14/14, layout/foco 12/12 e imagens desktop/mobile inspecionadas. Hash do mockup preservado.
- Incidente histórico: o harness sobrescreveu 7 arquivos de `artifacts/qa/email-queue-search-20261210/run-1/`; 5 restaurados byte a byte, 2 PNGs apenas visualmente. Manifesto histórico tem 2 falhas, foi preservado e não serve como evidência íntegra. Artefatos finais em pacote separado íntegros. Limites: respostas sem população até EML-09, busca sem índice/performance não medida, retenção não definida; sem provedores/dados reais.
- Decisão técnica de contato: com `contact.read`, só mesma organização e mesma caixa própria, e endereço ambíguo não casa nome. Busca atual aplica tenant sem filtro adicional por fila/responsável, igual ao card/detalhe existente; se a política mudar, busca deve herdar.
- FLW-18 grants migration 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` ativa com Claude Haiku 5.5. DSB-05/06 `task_eaf129a289ed` / `ctx_0c2f4d312fe8` também ativa sem conflito de arquivos. CONV follow-up e PRD-08 permanecem pendentes em sequência.
- Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma na checagem das 21:44; mockup SHA esperado; sem commit/push/deploy; prontidão global parcial.

## Continuidade e próximo módulo · 2026-12-09 21:48-03

- EML MK-83 `task_a34e8522922d` / `ctx_8bb635678f40` confirmado `live` (`activity=working`). A trilha seguinte permanece FLW grants 0048 `task_ff259eeace41` e CONV follow-up 0049 `task_707c8beb2459`.
- PRD-08 (`Validado`) tem apenas inativação/reativação; o DELETE não existe. Task `task_2ee16e5c1167` criada pendente após a cadeia CONV/FLW, com especificação `artifacts/coordination/production-loop-20261209/specs/prd08-product-lifecycle-20261210.md`: verificar `ever_used` e referências de uso, menor privilégio, exclusão só de item nunca usado e proteção de arquivos/histórico.
- DSB-05 a 09 continuam incompletos; trecho de regras de cálculo na REC está explicitamente sob “proposta”, portanto não usar essas fórmulas como requisito aprovado. Base e worker state foram lidos, sem editar esses módulos nesta etapa.
- Run `run_8c06d8510992`; HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list --state open` vazio; mockup SHA esperado; sem commit/push/deploy; prontidão global parcial.

## Retomada de execução · 2026-12-09 21:42-03

- Orca check retornou `worker_done` de CONV-39 `task_79266428007c` / `ctx_9e687188112f`. Revisados relatório e hashes do manifesto. A entrega reporta migration 0046, endpoint/UI, backend 513/513 e E2E de UI 7/7 em duas execuções; não aceita CONV-39 como completo: a lista própria de MK-29 foi substituída pelos motivos CONV-38, histórico da UI não foi exercitado e o encerramento não aparece em Encerrados para visões `scope`/`mine`. A implementação deve receber follow-up antes de considerar o requisito cumprido.
- Auditoria CTT-13 `task_711119d77d35` / `ctx_2f9766cfba9d` encerrada como relatório read-only em `artifacts/coordination/production-loop-20261209/reviews/ctt13-contact-photo-readonly-20261210.md`; nenhuma alteração/teste. Upload manual ainda tem gates de storage/backup, antimalware, retenção, privacidade Saúde/LGPD e limpeza de órfãos; foto automática WhatsApp/Instagram depende de integração real e permanece fora de autorização.
- EML MK-83 `task_a34e8522922d` iniciado com Claude Haiku 5.5 (`ctx_8bb635678f40`) após CONV-39 terminar no Orca. FLW hardening `task_ff259eeace41` continua dependente. Follow-up de CONV-39 criado como `task_707c8beb2459`, dependente do FLW 0048: MK-29 exige motivos próprios (`Spam`, `Contato por engano`, `Mensagem duplicada`, `Resolvido em outro canal`); precisa provar histórico e Encerrados por visão, mantendo o item sem atribuição. Especificação: `artifacts/coordination/production-loop-20261209/specs/conv39-closeout-gaps-20261210.md`. HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PR aberta nenhuma; mockup SHA intacto; sem commit/push/deploy; prontidão de produção parcial.

## Próxima lacuna e workers ativos · 2026-12-09 21:35-03

- CONV-39 `task_79266428007c` / `ctx_9e687188112f` segue ativa e viva, escrevendo API/testes com dados sintéticos e migration 0046.
- Auditoria read-only CTT-13 `task_711119d77d35` / `ctx_2f9766cfba9d` iniciada com Claude Haiku 5.5. Analisa upload manual de foto, associação e armazenamento seguro local, permissionamento, limites/EXIF e riscos de privacidade; separa a foto automática WhatsApp/Instagram, que depende de integração externa. Não altera código, permissões ou fontes de produto.
- HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma; Run `run_8c06d8510992`; mockup íntegro; produção parcial, sem deploy/commit/push.

## Revisão de entregas e ciclo encadeado · 2026-12-09 21:29-03

- **FLW-18 (`task_e74fe0d72714`) — aceite focal com follow-up de segurança.** Migration 0045 fresh/upgrade, focal 27/27 nos dois bancos, backend 496/496, E2E 5/5, typechecks/builds e manifestos local/raiz conferidos; capturas desktop/mobile inspecionadas. A API faz execução idempotente na mesma transação do ganho, com prévia e sem efeitos externos. Revisão achou grants de tabela inteira em `flow_automation_rules` (INSERT/UPDATE) e `flow_automation_executions` (INSERT), acima das colunas usadas pela API. Task append-only 0048 `task_ff259eeace41` criada para privilégio por coluna, com prova direta no papel runtime; até corrigir e validar, não considerar FLW-18 pronto para produção.
- **EML-15 (`task_5bd2ae3c02b8`) — aceite focal limitado.** API 19/19 em PostgreSQL descartável, E2E 12/12 em três rodadas, regressão layout/foco 12/12, typechecks/build, 33 hashes locais e 41 hashes raiz conferidos; screenshot mobile 390×844 inspecionada. Implementa assunto, endereço e corpo. MK-83 aprovado inclui também respostas, tags e contato; por isso EML-15 permanece incompleto. Relatório da task usa referência incorreta REC §1.8 (EML-15 é §1.7) e trata gap como decisão pendente; adendo do coordenador registra o erro sem alterar fontes normativas. Contrato `LOCAL-EMAIL-QUEUE.md` atualizado para distinguir gaps técnicos. Follow-up `task_a34e8522922d` aguarda CONV-39.
- **CONV-39** `task_79266428007c` despachada a Claude Haiku 5.5 (`ctx_9e687188112f`), migration 0046; dependências FLW-18 e busca inicial EML-15 encerradas. **EML MK-83** `task_a34e8522922d` fica pendente da CONV-39 (0047 se necessária). **FLW grants** `task_ff259eeace41` fica pendente do EML MK-83 (0048). Revisão consolidada: `artifacts/coordination/production-loop-20261209/reviews/coordinator-review-eml15-flw18-20261210.md`.
- Run `run_8c06d8510992`, HEAD esperado `df75e95962545d382905c2c448c2264950f9cf36`, PR aberta nenhuma; mockup intacto; sem deploy/commit/push. Produção global parcial.

## Continuidade · 2026-12-09 21:21-03

- CONV-39 “Encerrar conversa na fila de entrada” (`Validado`) foi preparada na especificação `artifacts/coordination/production-loop-20261209/specs/conv39-close-conversation-from-entry-queue-20261210.md` e registrada no Orca como `task_79266428007c` em estado `pending`, dependente de FLW-18 `task_e74fe0d72714` e EML-15 `task_5bd2ae3c02b8`. Não inicia até liberar dependências; usa migration 0046, preserva `conv.close`, concede a chave nova somente a Master por padrão e cobre escopo/fila/evento/auditoria/UI sem efeito externo. CONV-40 permanece fora porque sua permissão está proposta (`➕`).
- Workers FLW-18 `ctx_4759d96adae5` e EML-15 `ctx_8c48e792c889` foram revalidados vivos; `orchestration check` não retornou mensagem. Não duplicar tarefas nem reexecutar o check automaticamente.
- Run `run_8c06d8510992`; HEAD/origin/main esperado `df75e95962545d382905c2c448c2264950f9cf36`; prontidão global parcial; sem deploy, commit, push ou PR.

## Cobertura e novas fatias · 2026-12-09 21:13-03

- **EML layout/foco — aceite focal:** tasks `task_646a5b3f5bcc` / `ctx_f5828f808e5e` e follow-up `task_639998cd6e9c` / `ctx_9d02b32648bc` revisados. CSS escopado dá 14px de gutter mobile; modal tem foco inicial, Tab/Shift+Tab contidos, Escape/Cancelar sem envio e retorno de foco. E2E 12/12 em 2 execuções, typecheck/build e manifestos local/raiz validados; captura mobile do popup inspecionada. Não prova persistência/backend e EML segue parcial.
- **LST-05 — aceite focal:** `task_e5a737121dab` + follow-up de evidência `task_8915da4d498d` revisados; migration 0044 fresh/upgrade 0043, backend 464/464 sem skips, focais 131/131 × 2, E2E 7/7 + paginação 2/2, typechecks/build, 37 hashes de raiz e manifesto local validados. Só filtros de empresa por relacionamento/porte/gerente combinados a status; filtros de contato e restante de LST/DSP ainda ausentes. Limite QA: variável migradora de throttle usou papel superuser `postgres`.
- Auditoria de cobertura geral `task_e4bae5fb393f` / `ctx_2fca26e3b3ad` concluída, read-only: nenhum módulo completo; Agenda, Copilot, Orçamento, voz e landpage ausentes; requisitos Validado sem runtime e prioridades em `artifacts/coordination/production-loop-20261209/reports/production-runtime-module-coverage-20261210.md`. Resultados de QA citados no relatório são reportados, não reexecutados.
- Revisão AGD `task_69df002d3290` / `ctx_87383bdf2bf8` concluiu parecer em `artifacts/coordination/production-loop-20261209/reviews/agd-business-contract-independent-review-20261210.md`: A1 encaixe conflita com exclusão; A2 reuso de contato pode ser oráculo; A3 0045 reservado a FLW-18; A4 visão `agenda.view_all` duplica a camada aprovada. B3/B8/B9/B11 também exigem decisão. Como AGD permanece “Em validação (mockup)”, não iniciar código; não alterar rótulos.
- Ativos no Run `run_8c06d8510992`: FLW-18 `task_e74fe0d72714` / `ctx_4759d96adae5` (migration 0045) e EML-15 busca textual `task_5bd2ae3c02b8` / `ctx_8c48e792c889`. No EML, prompt Bash para script Python que regravaria `email-queue.ts` foi negado pelo coordenador; worker está vivo e foi direcionado a usar patch revisável. Próxima ação: revisar ambas as entregas antes de aceite, depois priorizar novas fatias `Validado` da matriz.
- Run `run_8c06d8510992`; HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma; mockup SHA esperado; Jira N/A; sem commit/push/deploy. Produção global parcial.

## Revisão de entregas locais · 2026-12-09 21:04-03

- **LST-05 filtros de empresa — aceite focal:** `task_e5a737121dab` / `ctx_53f4a63ddc24` e follow-up do manifesto `task_8915da4d498d` / `ctx_3087c853da32` revisados. Fresh 0001–0044 e upgrade 0043→0044; focais 131/131 fresh e upgrade; backend 464/464 sem skips; typechecks/build; browser E2E 7/7 + paginação 2/2. Teste 390×844 sem overflow e lista de gerentes rolável; manifesto local e raiz validados, mockup íntegro. Relatório `artifacts/qa/lst05-company-audience-20261210/REPORT.md`. Aceite limitado a relacionamento/porte/gerente combinados com status; faltam filtros de contato e demais capacidades LST/DSP, módulo permanece parcial. Um risco de QA identificado: variável do papel migrador para throttle foi substituída por superuser PostgreSQL, não endurecida.
- **EML layout mobile — aceite pendente:** task original `task_646a5b3f5bcc` reportou gutter mobile corrigido para 14px, desktop inalterado, typecheck/build e E2E repetido 2×. Os 3 `todo` de foco no popup descumprem o critério de cobertura; follow-up ativo `task_639998cd6e9c` / `ctx_9d02b32648bc` para foco inicial, armadilha Tab/Shift+Tab, Escape e retorno ao acionador, sem mudar a regra de encerramento. Persistência/API real não foi testada.
- **AGD Business:** auditoria read-only `task_03d2b79deae1` / `ctx_311004384f38` entregou proposta em `artifacts/coordination/production-loop-20261209/reviews/agd-business-technical-contract-audit-20261210.md`; proposta não aceita nem requisitos promovidos. Revisão técnica independente `task_69df002d3290` / `ctx_87383bdf2bf8` ativa antes de qualquer migration/código.
- Auditoria de cobertura runtime `task_e4bae5fb393f` / `ctx_2fca26e3b3ad` segue ativa; FLW-18 `task_e74fe0d72714` continua pendente após sequência migration 0044→0045. Run `run_8c06d8510992`; HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas nenhuma; mockup SHA esperado; Jira N/A; sem commit/push/deploy. Produção global parcial.

## Cobertura runtime e continuidade · 2026-12-09 20:59-03

- Iniciada auditoria read-only de cobertura por módulo `task_e4bae5fb393f` / `ctx_2fca26e3b3ad`, Claude Haiku 5.5, no Run `run_8c06d8510992`. A matriz deve confrontar estados da documentação vigente com runtime, contratos e testes, separar proposta/pendência de requisito aprovado e priorizar fatias com evidência. Relatório previsto: `artifacts/coordination/production-loop-20261209/reports/production-runtime-module-coverage-20261210.md`; nenhuma alteração de produto autorizada nesta tarefa.
- Workers revalidados vivos: LST-05 `task_e5a737121dab` / `ctx_53f4a63ddc24`; auditoria AGD Business `task_03d2b79deae1` / `ctx_311004384f38`; QA mobile EML `task_646a5b3f5bcc` / `ctx_f5828f808e5e`. FLW-18 `task_e74fe0d72714` continua pending da LST-05.
- Run `run_8c06d8510992`; HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`; GitHub aberto: nenhuma PR; mockup SHA esperado; Jira N/A; sem commit/push/deploy. Produção global parcial.

## QA mobile EML · 2026-12-09 20:55-03

- LST-05 `task_e5a737121dab` e auditoria AGD Business `task_03d2b79deae1` foram revalidadas como workers vivos; sem restart/duplicata. FLW-18 continua pending da LST-05.
- Para resolver a observação de possível corte no relatório `email-queue-browser-post-acl-20261210`, tarefa independente `task_646a5b3f5bcc` / `ctx_f5828f808e5e` ativa com Claude Haiku 5.5. Mede overflow DOM em 390×844 e ajusta apenas se reproduzido; browser fixtures sintéticas, sem backend. Spec `artifacts/coordination/production-loop-20261209/specs/email-queue-mobile-layout-20261210.md` define arquivos, aceite e proibições.
- Run `run_8c06d8510992`: ativos LST-05, auditoria AGD e QA EML mobile; FLW-18 pendente. HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma, Jira N/A, mockup preservado, sem commit/push/deploy. Produção global parcial.

## Agenda Business e continuidade LST · 2026-12-09 20:51-03

- Revalidado no Orca: LST-05 `task_e5a737121dab` / `ctx_53f4a63ddc24` segue `live`, sem repetir trabalho. A nova especificação AGD-01–14 usa a decisão delegada D-08; AGD-04 IA segue removido e Saúde permanece futuro separado. Agenda não possui runtime nem schema. Task read-only `task_03d2b79deae1` / `ctx_311004384f38` enviada a Claude Haiku 5.5 para matriz funcional/permissão, dados, concorrência multiagenda, privacidade, fatias e gates. Nenhum código ou decisão normativa será alterado nessa análise.
- FLW-18 `task_e74fe0d72714` permanece pendente de LST-05, exigindo migration 0045 depois da 0044. Orca Run `run_8c06d8510992`: workers ativos LST-05 e análise AGD; FLW-18 pendente. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma, Jira N/A, mockup preservado, sem commit/push/deploy; prontidão global parcial.

## Continuação de módulos · 2026-12-09 20:48-03

- **DSB-04 filas de entrada — aceite focal:** follow-up `task_ae477aab77ad` / `ctx_4ad3fab17f37` revisado. `q.kind='entrada'` aplicado às consultas top-10 e paginada; testes sintéticos incluem filas restritas com mais volume, verificam ambas as rotas, mesmo prefixo/ordem e filtro por IDs. Backend focal 73/73, typecheck, migration fresh 0001–0043 em PostgreSQL efêmero, manifesto SHA256 54/54 e mockup intacto. Contrato fixa métrica local como conversas encerradas no período. Suite backend completa, db-checks e E2E não executados; DSB continua parcial nos outros itens.
- **LST-05 empresas** `task_e5a737121dab` / `ctx_53f4a63ddc24` continua vivo/em execução; não duplicar. **FLW-18** automação oportunidade ganha→processo foi especificada em `artifacts/coordination/production-loop-20261209/specs/flw18-opportunity-won-start-process-20261210.md`; Task `task_e74fe0d72714` está pendente com dependência explícita de LST-05 para preservar ordem de migrations (0044 antes de 0045). Escopo: fluxo local, desativado por padrão, prévia obrigatória, idempotente e sem efeitos externos.
- Orca run `run_8c06d8510992`; estado terminal ativo atual somente LST-05, FLW-18 pendente por dependência. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma, Jira N/A, SHA do mockup preservado, sem commit/push/deploy. Produção global parcial.

## Continuação de módulos · 2026-12-09 20:44-03

- DSB follow-up `task_ae477aab77ad` / `ctx_4ad3fab17f37` despachado a Claude Haiku 5.5. Corrige requisito DSB-04 verificado: top-10 e “Ver todos” devem limitar a `queues.kind='entrada'`; inclui teste de fila restrita. Escopo: backend, teste, contrato, evidência isolada; aguarda resultado/revisão.
- LST-05 foi identificado como lacuna aprovada: o público local só armazena status de contato, enquanto a referência oferece filtros de empresa. Task vertical `task_e5a737121dab` / `ctx_53f4a63ddc24` despachada a Claude Haiku 5.5: relacionamento, gerente e porte, aplicados a contatos vinculados, com contagem agregada e simulação; inclui migration append-only, ACL, API, UI e QA. Não cria destinatário de empresa nem envia mensagem. Aguarda resultado/revisão.
- Os dois workers acima estão vivos após início no Orca. CTT Empresas e DSB Ver todos já tiveram aceite focal; nenhuma dessas tarefas declara módulo inteiro concluído. HEAD/origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma, Jira N/A, mockup preservado, sem commit/push/deploy; produção global continua parcial.

## Revisão paralela CTT/DSB · 2026-12-09 20:41-03

- **CTT-01 Empresas — aceite focal:** Task `task_1eee4f8d492d` / Dispatch `ctx_23071ba554cb` revisada. Criar Flow na tabela e nos cards envia `companyId` da linha, exige as permissões já existentes e preserva Ver card completo; focal 5/5, regressão Contatos 31/31, typecheck/build e manifesto SHA256 17/17; screenshots desktop/mobile inspecionadas. Ações empilhadas na estreita coluna desktop permanecem legíveis; sem ajuste porque a tabela já requer scroll horizontal. Evidência `artifacts/qa/company-list-create-flow-20261210/REPORT.md`. Não fecha CTT ou Flows.
- **DSB-04 “Ver todos” — aceite focal com correção normativa em andamento:** Task `task_b7c7938caa4d` / Dispatch `ctx_9557c25f7b75` revisada. API paginada e popup aceitos nesse recorte: backend 67/67, E2E 8/8, typechecks/build e manifesto 12/12 validados; screenshots desktop/mobile inspecionadas. A revisão confirmou que o requisito Validado e contrato exigem filas `kind='entrada'`, mas as consultas top-10 e paginada incluem também `restrita`. Follow-up `task_ae477aab77ad` / `ctx_4ad3fab17f37` ativo para alinhar ambos e cobrir com teste. O botão “Ver todos” aparece quando o top-10 contém 10 linhas; sem contagem separada, exatamente 10 também mostra o botão. Tags de conversão continuam indisponíveis.
- Estado Orca ao fechar: CTT Empresas concluída; DSB correção de filas ativa. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, PRs abertas nenhuma, Jira N/A, HTML preservado, sem commit/push/deploy. Prontidão global parcial.

## Continuação local · 2026-12-09 20:35-03

- EML browser pós-ACL `task_957761712d1a` / `ctx_c9b064cc9e6b` revisado e encerrado: jornada Orca com dados sintéticos em desktop e 390×844, 14/14 API e 48/48 checks DB; catálogo confirmou UPDATE só em `read_at, state, close_reason_id, closed_at, closed_by_user_id, version`; `MANIFEST.sha256` passou 28/28; hash do HTML permaneceu `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Aceite focal local, não do módulo EML. Upgrade 0042→0043 não foi repetido nesta rodada, overflow mobile não foi medido e EML-08 tag em item aberto continua pendente de permissão aprovada; retenção e integração real seguem gates.
- DSB-04 `task_b7c7938caa4d` / `ctx_9557c25f7b75` e CTT-01 Criar Flow na lista de Empresas `task_1eee4f8d492d` / `ctx_23071ba554cb` foram confirmados vivos, estado `ready`, atividade `working`; a task DSB ainda não reportou progresso verificável. Não abrir duplicatas. O último check explícito do usuário no run/terminal retornou “No messages”; Jira N/A por decisão. Git HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, sem PR aberta; mockup intacto; sem commit/push/deploy. Produção global parcial.

## Continuação local · 2026-12-09 20:29-03

- CTT-01 lista Criar Flow: follow-up mobile `task_a31004d116a3` / `ctx_b51601324e2b` revisado e aceite focal. Chrome headless com fixtures sintéticas em 390×844; 2/2 em duas execuções, sem overflow, foco Escape e POST para o ID correto; manifesto 10/10. Alvo medido 24×24 px fica registrado como observação ergonômica. Relatório `artifacts/qa/contact-list-create-flow-mobile-20261210/RELATORIO.md`.
- DSB-04: requisito Validado inclui três rankings de atendimento, top 10 + popup “Ver todos”. A implementação atual limita API e UI a top 10; o contrato local pede lista paginada. Task `task_b7c7938caa4d` / `ctx_9557c25f7b75` ativa para contrato local antes do endpoint, autorização/escopo/filtros existentes e interface/testes. `postman status` abriu o aplicativo desktop e não forneceu status CLI; busca no Context Graph/workspace não foi alegada, nem binding/integrations foram alterados.
- Ativo: browser EML pós-ACL `task_957761712d1a` / `ctx_c9b064cc9e6b`; DSB-04 `task_b7c7938caa4d` / `ctx_9557c25f7b75`. HEAD = origin/main, PRs abertas nenhuma; hash do mockup intacto; sem commit/push/PR/deploy. Produção global parcial.

## Revisão EML pós-ACL e CTT-01 · 2026-12-09 20:24-03

- Suíte backend `task_7e7a63d3e6b0` / `ctx_c1eeb8e56434`: relatório `artifacts/qa/backend-suite-post-eml-acl-20261210/REPORT.md` revisado; Node 22.23.5, PostgreSQL 16 descartável, migrations 0001–0043, `npm test` serial 406/406 PASS, 0 falhas/cancelados/skips; grants 0043 por coluna verificados e cleanup dos recursos próprios provado. Manifest SHA-256 passou 24/24. Aceite somente como regressão backend geral; não testa EML, upgrade, frontend/E2E raiz nem estabilidade repetida.
- CTT-01 Criar Flow na lista aceito focal após revisão de diff/testes/evidências. Parecer `artifacts/coordination/production-loop-20261209/reviews/contact-list-create-flow-review-20261210.md`. A validação visual entregue é somente desktop; follow-up mobile `task_a31004d116a3` / `ctx_b51601324e2b` ativo.
- Jornada UI EML pós-ACL `task_957761712d1a` / `ctx_c9b064cc9e6b` ativa; depende de browser e stack descartável próprios. A checagem Orca do usuário no terminal `term_9d7951e4-b2d1-4d51-8164-4569d1c68599` trouxe a conclusão de backend.
- Run `run_8c06d8510992`; sem commit, push, PR ou deploy; Jira dispensado. HTML referência intacto. Produção global permanece parcial.

## Continuação de produção local · 2026-12-09 20:19-03

- FLW-01 `task_5a873d2e5fdc` / `ctx_1d9305211ef3` revisado e aceito somente no recorte das abas e navegação. O pacote `artifacts/qa/flows-ui-flw01-fix-20261209/REPORT.md` relata 35/35 browser em desktop/mobile, API isolada 6/6, testes focais 9/9, typecheck/build e cleanup. Coordenador validou SHA-256 do manifesto e do HTML, e revisou capturas. Não fecha FLW-02..27 nem Flows completo.
- Ativos no Run `run_8c06d8510992`: `task_96aa36e0e612` / `ctx_1344f33c61b0` (CTT-01 Criar Flow diretamente na lista, UI local) e `task_7e7a63d3e6b0` / `ctx_c1eeb8e56434` (suíte backend Node 22 após ACL EML, PostgreSQL descartável). Ambos têm escopo/aceite/proibições escritos em `artifacts/coordination/production-loop-20261209/specs/`.
- Reconciliados nesta rodada: Git HEAD = `origin/main` `df75e95962545d382905c2c448c2264950f9cf36`; PRs abertas: nenhuma; Orca Run acima. Mockup permaneceu no SHA-256 esperado. Jira N/A. Sem commit/push/PR/deploy, sem integração ou dados reais; produção global parcial.

## Reconciliação de produção local · 2026-12-09 20:05-03

- Orca Run `run_8c06d8510992`: auditoria read-only `task_eadc02486106` / `ctx_77ce3d387a4b` concluída; relatório `artifacts/coordination/production-loop-20261209/reviews/approved-modules-gap-audit-next-20261210.md` revisado. O rascunho modular anterior (`approved-module-gap-audit.md`) não deve ser usado para porcentagens nem despacho: contém caminhos/status falsos e contagem sem cálculo. A auditoria recente é delta baseado em leituras; não reexecutou testes.
- UI Flows: matriz completa `task_69bbd8b3ffce` / `ctx_a7b3bb632a9b` revisada e aceita somente S1–S7: 7/7, 46/46 asserts, runner exit 0, autoteste da fixture 6/6, manifest válido. Coordenador inspecionou visualmente S1, S2a, S3a, S6a e S7a; evidência canônica em `artifacts/qa/flows-ui-full-matrix-20261210/`. A execução dirigida S1 `task_03b0d3a6bc27` / `ctx_ca773c3bbdb8` também passou 11/11. A captura S1 histórica foi insuficiente; a atual prova sidebar bloqueada, seção Conversas ativa, nenhum conteúdo/API Flows. Autorização real de backend, flow.view_global e requisitos FLW fora da matriz continuam NOT RUN; anotações sobre descarte de rascunho e scroll mobile não foram convertidas em decisão/defeito.
- DSB runtime `task_ae04aca2df34` / `ctx_fab0266dba65` concluiu focal 47/47; o offset 3 em cópia reproduz 500 em attendance/séries, mas não há prova do diff histórico exato. O scaffold falso de Flows (`describe is not defined`) foi removido por `task_a2aae2031134` / `ctx_d596752f87aa`. Estabilização `task_8fef40e1bdf9` / `ctx_3cff2d9321d8` mudou `backend/package.json` para serializar arquivos; três `npm test` padrão passaram 404/404, zero fail/cancel/skip, typecheck/build exit 0; a causa exata da flakiness anterior permanece hipótese. Evidência `artifacts/qa/backend-suite-deterministic-20261210/`, manifest válido.
- Estado externo: `git ls-remote origin refs/heads/main` = `df75e95962545d382905c2c448c2264950f9cf36`, igual ao HEAD local; `gh pr list --state open` vazio. Workspace tem alterações locais/untracked; sem commit, push, PR ou deploy. Jira N/A por decisão da direção. Catálogo atualizado e lido de volta nesta transição.
- Segurança de dependências: `npm audit --omit=dev --json` e `npm audit --json` no backend e frontend (Node20.19.2/npm9.2.0) retornaram exit 0 e zero advisories conhecidos tanto na árvore inteira quanto nas dependências de produção. Evidência `artifacts/qa/dependency-audit-prod-20261209/`; manifesto válido. Não avalia código próprio, configuração/runtime ou imagens; não é liberação de segurança.
- Empacotamento/release: Dockerfiles constroem em Node22 e executam frontend com Nginx não-root; `compose.yaml` identifica-se como configuração local de desenvolvimento, sem TLS/hosting/ambiente de produção. Nginx mantém CSP com `unsafe-inline`; recomenda-se nonce/hash antes de produção. Relatório atualizado em `artifacts/coordination/production-loop-20261209/reviews/production-packaging-readiness-current.md`; gates globais continuam abertos.
- Orca check solicitado no terminal `term_9d7951e4-b2d1-4d51-8164-4569d1c68599` retornou `No messages`; worker EML continua aguardando aviso nativo, sem reinício ou duplicação.
- Iniciada em paralelo a Task DSP-03 `task_9dfe3a18aea0` / `ctx_834af21c3a09` (Claude Haiku, pronta): investigar falha histórica da suíte, corrigir somente defeitos reproduzidos e revalidar a listagem de campanhas. Spec `artifacts/coordination/production-loop-20261209/specs/dsp03-closeout-followup-20261210.md`; arquivos separados dos permitidos à Task EML. Worker EML `task_a73b1d28a02b` / `ctx_7b7bce4fe68c` permanece em execução conforme a última observação confirmada.
- EML original concluiu e reportou: migração 0043, API, UI e testes focalizados; relatório `artifacts/qa/email-queue-local-20261210/report.md`; manifest 20/20 e cleanup registrados. **Sem aceite do coordenador:** revisão identificou `GRANT UPDATE ON public.email_items` sem limitação por coluna, amplo demais para menor privilégio. Follow-up `task_f3f06fc77a71` / `ctx_ba10f8058b64` iniciado para corrigir migration e provar por ACL no papel runtime que conteúdo, tenant e proprietário não podem ser alterados, além de fresh/upgrade/API EML/DB checks. Spec `artifacts/coordination/production-loop-20261209/specs/email-queue-column-grants-followup-20261210.md`. EML-08 aplicar tag a item aberto permanece pendente por falta de permissão aprovada; integração e retenção continuam gates.
- Próxima fatia ativa: EML-01/06/07/08 em provider-neutral local, task `task_a73b1d28a02b` / `ctx_7b7bce4fe68c`, com migration/API/UI/testes e sem envio/recebimento real; especificação `artifacts/coordination/production-loop-20261209/specs/email-queue-approved-slice.md`. Decisão de parar se escopo exigir promover permissões ➕ ou assumir arquitetura incompatível permanece explícita. Flows permanece parcial após aceite local S1–S7; DSB é focal; backend suite padrão está verde em três execuções mas não aceita release global. Arquitetura de produção, identidade, integração real, dados reais, retenção/backup e deploy são gates. GitHub `main` = HEAD `df75e95962545d382905c2c448c2264950f9cf36`; PR aberto nenhum; sem commit/push/deploy; Jira N/A.

## Aceite focal UI Dashboards Business · 2026-12-09 18:48-03

- Task `task_d573fcd2e4bb` / Dispatch `ctx_3a4c07a3bc4c` recebeu `worker_done` succeeded e foi revisada pelo coordenador. Aceite cobre apenas UI local Business DSB-01/02/03/04; não aceita o módulo DSB inteiro nem produção.
- Evidência revisada: `artifacts/qa/dashboards-ui-local-20261209/REPORT.md`; `sha256sum -c MANIFEST.sha256` 17/17; Node 22.23.5/Chrome real contra API + PostgreSQL sintéticos isolados; typecheck/build aprovados; capturas desktop/mobile; hash HTML esperado; cleanup dos recursos exclusivos. Browser comprovou ausência de menu/chamadas sem `dashboard.view`, Saúde oculto mesmo com a permissão, controle de `/api/access/users` por `access.view`, filtros compostos, períodos/buckets UTC, retry após erro, rankings e estados `Indisponível`; navegação 390px exibe 11/11 módulos sem corte.
- Limites: DSB-05..09 e indicadores dependentes de F8/AGD/LST ou fontes ausentes permanecem indisponíveis. Vite reportou chunk minificado de 605,25 kB (>500 kB). O restante do shell compartilhado não foi redesenhado. Produção global permanece parcial.
- Orca agora mantém Cross-selling `task_9efc0462fca2` / `ctx_1197b63da2eb` e Chat `task_7966cd32e5a6` / retry Codex `ctx_8b44c063fb35` ativos. O dispatch Claude anterior `ctx_c8ff0e9cb20b` foi confirmado stopped (`processAction=closed_agent_terminal`); a Task foi reaberta e retomada com o mesmo brief, sem duplicação.
- GitHub: HEAD local e `origin/main` continuam `df75e95962545d382905c2c448c2264950f9cf36`; alterações de código permanecem uncommitted/untracked no workspace, sem PR, push ou deploy. Jira N/A por decisão da direção. Catálogo do portfólio atualizado para os dois Dispatches ativos e o aceite focal.

## Aceite focal PRD-05 e revalidação de Dashboards/Flows · 2026-12-09 18:35-03

- PRD-05: aceito na fatia local por `task_bcc7222f3d21` / `ctx_7c3d524e4545`, após revisar `REPORT.md`, manifest 32/32, build/unit/API/storage/proxy/browser/regressão, capturas, secret scan, cleanup e hash do mockup. Upload 40 KiB e 20 MiB passa, 20 MiB+1 falha; endpoint comum de 40 KiB permanece 413. Produtos continua parcial; antimalware, retenção, backup e storage real são gates. Cross-selling foi liberado e iniciado em `task_9efc0462fca2` / `ctx_1197b63da2eb`.
- UI Dashboards: a fonte atual consulta `/api/access/users` apenas com `access.view` e envia `agentId` aos endpoints; a opção permanece indisponível com mensagem para perfis sem a permissão. Surgiram logs iniciais de build/migrations e seed em `artifacts/qa/dashboards-ui-local-20261209/`, mas a preparação de um perfil falhou ao não encontrar a organização esperada; navegador/API integrados e relatório/manifesto final ainda não foram demonstrados. Mensagem `msg_c061b8ba4381` enviada ao worker `ctx_3a4c07a3bc4c`. Sem aceite.
- Atualização de setup: `artifacts/qa/dashboards-ui-local-20261209/logs/backend-build.log` e `migrations.log` mostram build e migrations 0001–0042; `seed.log` reporta seed sintético, mas `seed-access-view.log` falha ao buscar a organização esperada `dsb-ui-20261209`. Isso não prova configuração válida para os perfis. `msg_c061b8ba4381` pede correção dentro do QA isolado e execução browser/API sem expor credenciais. Ainda não há report/manifest/aceite.
- Flows permission QA: Task `task_68dcab1d789a` aparece `completed`, mas o relatório/log final não comprovam sucesso do GET Master: Flow ID null, valueCents null e `final-permission-test.log` contém FAIL; `manifest.txt` apenas lista diretório. A revisão reabriu como Task follow-up `task_21bba2b40f63`. Claude bateu quota, terminal parado; retry Codex ativo `ctx_4ef84bf0c020`. Sem aceite.
- Flows API follow-up `task_ceff20702e4e` / `ctx_868c05f3487b`: teste backend existente `flows.test.ts` passou 14/14 em Node22.23.4/PostgreSQL tmpfs, cobrindo omissão/inclusão de valor por perfil e 403 em POST/PATCH; manifest continuation5 confere e DB QA removido. Aceita apenas essa prova de autorização em `app.inject`; HTTP/browser seguem NOT RUN, então a UI/módulo não foi aceito como completo.
- Dashboards browser: execução falhou no login, não em asserts de UI; Node v20.19.2, runtime abaixo do mínimo da aplicação. Script usa slug `dsb-ui-ui-20261209`, enquanto o setup inicial buscava `dsb-ui-20261209`. `msg_b6e8a6810b50` orienta confirmar slug/resposta de login e repetir no Node 22 sem marcar PASS por timeout.
- Cross-selling iniciado: Task `task_9efc0462fca2` / Dispatch `ctx_1197b63da2eb`, Codex, depois do aceite focal PRD-05.
- Auditoria dos módulos: Task `task_93ee476d9fb2` / `ctx_11ae8fb33dd4` está `completed`; relatório/priorização corrigidos pelo worker, mas permanecem DRAFT até revisão por amostra e evidência dos hashes.
- Auditoria dos módulos: Task `task_93ee476d9fb2` / `ctx_11ae8fb33dd4` está `completed`; relatório e priorização corrigem classificações factualmente, mas permanecem DRAFT até revisão por amostra e verificação dos hashes.

## Aceite focal DSB backend · 2026-12-09 18:13-03

- Aceito apenas o follow-up `task_ce5a3984b686` / `ctx_828e44926849`: Node 22.23.5; focal DSB 40/40; fresh migrations 0001–0042; typecheck/build; testes de conversa oculta, filtros simultâneos e buckets UTC parciais day/month. Manifest 19/19, scan sem URLs/senhas não redigidas, hash do mockup e cleanup dos recursos próprios revisados. Parecer em `artifacts/coordination/production-loop-20261209/reviews/dashboard-runtime-followup-review-20261209.md`.
- Limites não aceitos: full suite Node 22, db-checks Node 22 e upgrade 0041→0042 Node 22 NOT RUN. DSB permanece parcial, em especial sem UI funcional; não promover para completo.

## Dispatch UI Dashboards Business · 2026-12-09 18:08-03

- Identificada tela Dashboards ainda placeholder (`frontend/src/shell.tsx`, `implemented: false`) enquanto API focal DSB existe. Spec auto-contida para DSB-01/02/03/04 em `artifacts/coordination/production-loop-20261209/specs/dashboard-business-ui-local.md`; somente UI e testes/evidências da jornada local Business, alinhados ao HTML e ao contrato, sem inventar métricas nem dependências.
- Claude Haiku `ctx_2c6088a91214` parou antes de executar por limite de uso (reset 19:00 America/Sao_Paulo); terminal encerrado pelo Orca. Retry da mesma Task `task_d573fcd2e4bb` como Codex `ctx_3a4c07a3bc4c` está ready/ativo. Sem alteração de código/aceite desta Task.

## DSB follow-up · 2026-12-09 18:04-03

- QA DSB `task_a35eeccb2112` / `ctx_8420c804ab99` concluiu parcialmente. O coordenador revisou o parecer e as fontes de migration, rota e testes; evidência em `docs/qa/DASHBOARDS-BUSINESS-BACKEND-QA.md` e `artifacts/qa/dashboards-attendance-local-20261209/`. A versão Node 20 ficou abaixo do engine >=22; faltam caso `conversation_hidden`, composição de todos os filtros e day/month não alinhado.
- Follow-up criado na mesma Task via mensagem a dispatch concluído: `task_ce5a3984b686` / `ctx_828e44926849`, pronto, agente Codex. Escopo e aceite em `artifacts/coordination/production-loop-20261209/specs/dashboard-runtime-followup-node22.md`. Não foi aceito o módulo DSB; produção global permanece parcial.

## Autorização delimitada PRD-05 · 2026-12-09 17:59-03

- O check Orca solicitado retornou a pergunta `msg_36355b894e79`: o volume privado de Product Files bloqueia escrita porque a API roda como `node`. O coordenador autorizou criar `/var/lib/doctorsale/product-files` como `node:node` somente em `backend/Dockerfile`, resposta `msg_83575aea139e`.
- Condições: preservar `read_only`, `cap_drop`, demais mounts e o volume PostgreSQL; não iniciar/recriar o Compose principal; só testar em projeto Compose descartável e volume próprio com ownership confirmado; abortar antes de montar/escrever se ownership for incerto. Nenhum resultado da implementação foi aceito nesta etapa.

## Reconciliação Orca atual · 2026-12-09 17:57-03

- O check solicitado no terminal `term_9d7951e4-b2d1-4d51-8164-4569d1c68599` retornou `No messages`. A listagem atual do Orca confirma PRD-05 `task_bcc7222f3d21` / `ctx_7c3d524e4545`, DSB `task_a35eeccb2112` / `ctx_8420c804ab99` e Chat `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` como dispatches ativos; Chat segue parado no prompt interativo. Cross-selling `task_9efc0462fca2` continua pendente e dependente de PRD-05.
- Nenhum resultado novo foi aceito nesta transição. A produção global permanece parcial; módulos em validação ou propostas continuam sem implementação presumida. Não houve alteração de produto, commit, push, PR ou deploy. Jira N/A por decisão da direção.

## Provisionamento e reconciliação

- [x] Criar estrutura inicial conforme padrão do portfólio.
- [x] Importar mockup v2.6.1 e documentação funcional/configuração fornecidos, preservando hashes.
- [x] Criar repositório privado `adriano2bx/doctorsale` e enviar baseline/documentação (HEAD de entrega `dd945eba96b2763d036958f73ebe19c91943cea3`).
- [x] Registrar a pasta no Orca (`6e58f124-6b7f-4d3d-8e1d-987796a676c4`).
- [x] Registrar Jira como N/A por decisão da direção.
- [x] Atualizar catálogo do portfólio e registrar `Doctorbot Omnichannel` como predecessor preservado, sem mover os arquivos.
- [ ] Confirmar empresa e owner técnico de negócio.
- [ ] Revisar limites do MVP, contratos de dados/integração e critérios de aceite.
- [x] Receber e revisar plano local: Task `task_e494b9349029`, Dispatch `ctx_6526a5e0e97a`.
- [x] Despachar implementação: Run `run_cd36afb96117`, Task `task_9d81dc231bd6`, Dispatch `ctx_a2da55e453e6`.
- [x] Receber roteiro independente de QA com 21 verificações: Task `task_4d8a31ea2d16`, Dispatch `ctx_f15ff372d27e`. Para a execução local, o coordenador aprovou stack e recorte, incluiu uma segunda organização exclusivamente sintética para isolamento e autorizou operações reversíveis apenas no Compose do DoctorSale. Alvo, credenciais sintéticas e execução do roteiro dependem da entrega da implementação.
- [x] Receber o verificador independente para o contrato HTTP local: Task `task_79bbb55fc79d`, Dispatch `ctx_1a71a132c443`. O worker registrou 21 autoverificações sem rede. A execução contra o MVP permanece pendente.
- [x] Revisar a entrega, executar QA independente e validar os containers locais.
- [x] Verificar primeira subida em `http://127.0.0.1:18080`: banco, API e web saudáveis, migração com código 0 e readiness no esquema `0002_security`.
- [x] Iniciar QA independente na versão local: Task `task_b8961db55578`, Dispatch `ctx_2d362a24a7c3`. Esta rodada usa navegador e HTTP, sem reiniciar serviços durante o trabalho de implementação.
- [x] Conferir evidência da rodada do worker de implementação: 23 testes HTTP passaram, mais 1 de persistência após reinício. A prontidão retornou 503 durante a parada do banco e 200 após voltar. Evidência na worktree de implementação em `artifacts/qa/20261204T132412Z/`.
- [x] Receber entrega M1–M4: dispatch `ctx_a2da55e453e6` concluído. Última rodada com 28 testes de integração, 15 verificações de banco, 8 testes unitários, persistência e prontidão. Evidência na worktree de implementação em `artifacts/qa/20261204T132623Z/`.
- [x] Despachar consolidação de código na raiz canônica: Task `task_435b97315c30`, Dispatch `ctx_deca6f93db95`. O runtime de origem continua disponível ao QA.
- [x] Receber consolidação de 50 arquivos na raiz local, com hashes de código equivalentes à worktree de origem, Compose válido e referências preservadas. Runtime ainda vinculado à worktree de origem.
- [x] Despachar preparação da raiz para usar o volume sintético existente: Task `task_73acb2de77ba`, Dispatch `ctx_9417b11ebdcb`. QA segue usando o runtime atual.
- [x] Confirmar preparação da raiz: quatro arquivos locais ignorados pelo Git, permissões verificadas, configuração válida e volume existente `doctorsale-mvp-pgdata`. O runtime segue na worktree de origem até concluir a rodada atual de QA.
- [x] Receber QA independente no alvo `0003_supervisao_role`: 78 PASS, 0 FAIL, 0 SKIP nas fases executadas e jornada principal aprovada no navegador. Evidência na worktree de QA em `artifacts/qa/2026-12-04/`.
- [x] Despachar transferência de gestão do Compose para a raiz, com volume preservado: Task `task_9ccae998df20`, Dispatch `ctx_a6becdbc641a`.
- [x] Confirmar Compose gerenciado da raiz, com volume preservado, prontidão `0003_supervisao_role` e verificação repetida com sucesso em `artifacts/qa/20261204T133509Z/`.
- [x] Despachar complemento de QA no navegador para criação e edição no módulo Contatos: Task `task_1cb21226e201`, Dispatch `ctx_d8bc202fc220`.
- [x] Receber QA de Contatos: cadastro, edição, buscas e restrição de dados confirmados no navegador; Compose só publica loopback. Consulta via a ação de criar e recebia recusa do servidor. Relatório consolidado em `docs/qa/MVP-LOCAL-ACCEPTANCE.md`.
- [x] Despachar correção da visibilidade da ação de criar Contatos: Task `task_bd7802e9d696`, Dispatch `ctx_3c061c914e51`.
- [x] Confirmar aceite funcional parcial do recorte local de Saúde: no navegador, Agente vê Novo contato e Consulta não; ambos mantêm a busca. Isso registra o fluxo observado, não fecha o aceite formal do MVP.
- [ ] Fechar o aceite formal do MVP local conforme `docs/qa/MVP-LOCAL-ACCEPTANCE.md` §9 e §13. Permanecem QA-15/16/19 não executados, QA-14/18/20/21 parciais e aceite visual do usuário pendente; divergência reconciliada em 2026-12-08 com a seção canônica.
- [x] Conferir os dois processos Claude Code do projeto: `--model haiku` e `--dangerously-skip-permissions` presentes no processo de implementação e no de QA.
- [x] Alinhar o shell do frontend ao mockup v2.6.1: menu lateral, área de trabalho e painel contextual; Atendimento e Contatos preservados; demais módulos marcados Em construção. Run `run_89dd53ac693b`, Task `task_e74eaad77e3f`, Dispatch `ctx_2400dbf67366`.
- [x] Revisar e corrigir rótulos do menu conforme mockup e inventário: “Conversas & Atendimentos”, “Contatos & Empresas”, remoção de “Caixa de Correio” e inclusão de “Meus E-mails” como Em construção. Task `task_d79adf834b9b`, Dispatch `ctx_0d67e5c3021d`.
- [x] Validar a correção no runtime local: build/typecheck reportados aprovados; somente `doctorsale-mvp-web-1` recriado; API, DB e volume preservados; `/healthz`, liveness e readiness 200; hash do mockup conferido. Sem commit, push ou publicação.
- [x] Revisar capturas e refazer composição de Conversas conforme estrutura do mockup (fila, chat, detalhes) e topbar dentro da área principal; alinhar Contatos. Tasks `task_59de76851eb4` e `task_a35e16121de7`, Dispatches `ctx_571d95f7cdfa` e `ctx_2547f45d9000`.
- [x] Corrigir botão Editar de largura total e conferir fila em viewport 1000x800. Capturas/manifesto em `artifacts/qa/run_89dd53ac693b-ui-revision-2/`; web atualizado e saudável, API/DB/volume intactos.
- [ ] Receber aceite visual do usuário. Capturas em 760 px já existem na QA funcional; perfis sem permissão não têm screenshots próprios e continuam como lacuna visual, embora as restrições tenham sido exercitadas na jornada.
- [x] Verificar as funções implementadas do MVP após a revisão visual: `scripts/verify-local.sh` exit 0 (15/15 DB, 28/28 E2E API, 1/1 persistência, readiness 503→200, scan sensível sem ocorrência); navegador cobre login, conversas, requisição, fechamento, contatos, perfis e responsividade 1440/1000/760. QA no Run `run_1fa2ae025cd8`, Task `task_cfa3ece3533f`, Dispatch `ctx_2f6565b79062`.
- [x] Revalidar asserção SV-04 (expectativa incorreta: Supervisão tem `queues.view_all`, então conversa encerrada no canal acessível responde 200); ocultação sensível Supervisão 5/5; busca sintética por e-mail 2/2 e busca por CPF na UI 4/4. Follow-up Tasks `task_da77b79b9bc1` e `task_7effe347097c`, Dispatches `ctx_0f1e68b86064` e `ctx_249135afdc45`. Nenhuma correção de produto necessária.
- [x] Remover do diretório de evidências a cópia do roteiro que continha e-mail sintético em texto plano; confirmar que o roteiro com CPF ficou fora dos artefatos e registrar a correção no relatório. Task `task_2da008c7b7d4`, Dispatch `ctx_5807d578cef9`; sem alteração de código ou runtime.
- [x] Reconciliar as referências atuais de CTT-03/06: busca de contatos cobre nome/e-mail/telefone e CPF com permissão sensível; CNPJ de contato permanece fora do contrato. A busca de empresas por nome/CNPJ está implementada e testada (`contact-companies.ts`, `company-search.test.mjs`, QA `CONTACT-COMPANY-SEARCH-QA.md`). A anotação antiga do acceptance foi histórica; adendo registra a cobertura posterior. Roadmap corrige a distinção sem promover pendências.

## Estado atual

As funções existentes no MVP local de Saúde passaram por suíte serial de 21 arquivos E2E em ambiente descartável, builds e testes unitários; persistência após reinício foi validada separadamente. Isso não fecha o `verify-local.sh`, que reiniciaria/migraria o Compose principal, nem significa que todos os módulos foram implementados. O projeto continua parcial em relação ao mockup: oito módulos estão marcados Em construção e o aceite visual do usuário permanece pendente. A divergência documental CTT-03/06 sobre e-mail foi reconciliada; CTT-10 recebeu fatia parcial de Saúde (sexo e idade calculada); peso/altura seguem pendentes por P-12. Próxima ação: avançar em fatias aprovadas sem assumir permissões ou converter propostas em requisitos. Decisões de produção seguem pendentes. Evidências integradas em `docs/qa/INTEGRATED-E2E-QA.md`.

- [ ] Decisão para desbloquear Produtos e Serviços: definir permissões próprias de leitura/inclusão no catálogo. A proposta aprova inclusão e visualização de estoque, mas a matriz de permissões atual não define como concedê-las. Não alterar permissões por inferência.
- [x] Entregar o catálogo local de Atividades aprovado em C-08/MK-127: 15 tipos padrão, comportamento configurável, criação/edição/inativação/exclusão, validação de API, RLS por organização e trilha de auditoria. Evidência: `docs/qa/ACTIVITY-TYPES-QA.md`; migration `0024_activity_types.sql`; E2E 1/1 e builds aprovados.
- [x] Implementar a fatia CTT-21 de atividades realizadas em contatos: migration `0025_contact_activities.sql`, API tenant/RLS append-only, UI no cartão com responsável selecionável separado do registrador, auditoria sem descrição e controle de leitura/gravação de texto por `contact.sensitive.read`. E2E conjunto 2/2; fluxo no Chrome em desktop/compacto. Relatório `docs/qa/CONTACT-ACTIVITIES-QA.md`.
- [ ] Execução/automação externa por comportamento de Atividades continua gated por BL-08/BL-10. CTT-21 local registra, programa e gera lembretes internos; não envia mensagem por canal. C-08/MK-127 aprovam catálogo e comportamentos; manter o rótulo `➕` no trecho descritivo da proposta e não promover comportamento operacional externo.
- [x] Migration 0031 e integração C-08 × CTT-21 concluídas após autorização do usuário. Vínculo por organização, backfill sem alteração de snapshots, aliases persistentes sem equivalências semânticas, `ever_used` no mesmo registro e bloqueios em rename/inativação/exclusão. Verificador QA novo com 0001–0031, db-checks 31/31, E2E integrado 80/82 (0 falhas, 2 skips), persistência 1/1, readiness 503→200, logs sem ocorrência sensível; E2E focal 21/21; backend 38/38/typecheck e frontend build. Revisão independente aceitou o código; verification lock cobre quatro ordens. Evidências em `artifacts/qa/20261208T155113Z/` e relatórios C-08/CTT-21. Compose principal não alterado nem migrado. Permissão própria do catálogo e execução externa continuam sem decisão/gated.
- [ ] Fidelidade visual do formulário CTT-21 ao modal do HTML: QA em 1440×900/760×900/390×844 confirmou fluxo sem overflow/erro JS, mas apontou apresentação inline e ordem dos campos diferentes; worker `task_f0ff4e91caa6` / `ctx_09c9390ef097` está ajustando modal, segmentos e responsividade. Nenhum registro foi salvo durante a inspeção visual.
- [x] CTT-21: programação e lembretes internos persistentes, inbox por responsável e conclusão manual entregues em 0027; sem envio por canais. Automação por e-mail/canais requer integração/status real do provedor e não pode apresentar o modo local como envio. Ver subfatias desta data abaixo.
- [ ] Resolver modelo de roteamento de CONV-09 antes de implementar fila preferencial: filas pertencem a um único canal no modelo local atual; garantir coerência canal/fila sem trocar silenciosamente a preferência por fallback.
- [x] Estabilizar e repetir validação integrada E2E sem tocar o Compose principal: 70/70 em 21 arquivos (inclusive perda de escopo), jornada repetida 14/14 após remover colisões de nomes fixos e persistência pós-restart 1/1 em volume temporário. Builds backend/frontend e unitários 17/17 passaram. Ver `docs/qa/INTEGRATED-E2E-QA.md`; `verify-local.sh` completo permanece fora desta rodada.

## Meta de funcionamento de nível de produção

### QA paralela dos módulos — atualização 2026-12-09 15:01-03

- [ ] DSB runtime QA segue ativa: `task_a35eeccb2112` / `ctx_d054fe0d3c0c`; não aceitar sem migration fresh/upgrade e testes reais em PostgreSQL descartável.
- [x] Recebidos resultados parciais, sem aceite: DSP/LST `task_d6da7e77cf56` / `ctx_d75af177ab1a` executou somente API (23/26 asserções); script não enviava `expectedRevision`, testava uma rota de validação não descrita no contrato e comparava arrays de referência para isolamento. `sha256sum -c` do manifesto falhou (14 linhas malformadas). Não usar o “88%” como cobertura dos requisitos.
- [x] Recebido resultado parcial de Flows `task_59114a658b97` / `ctx_ea5b1abcb33e`: API testada, UI, menu global, perfil sem `flow.value.view`, capturas e limpeza não executados. Ambiente de QA deixado ativo para continuação.
- [x] Recebido resultado parcial de Chat `task_cd400a114eaf` / `ctx_68547cf4c571`: follow-up `task_730bcf2b60f9` testou API com par sintético, mas nenhum navegador; quatro falhas eram assertions no nível errado de `error.code`. Script continha senha de fixture hardcoded, removida pelo coordenador e substituída por `SEED_PASSWORD`; procurar vazamentos nos demais artefatos e regenerar manifesto.
- [ ] Follow-ups ativos: DSP/LST `task_06628896fd71` / `ctx_8bf940ee1266`; Flows `task_82193a16351b` / `ctx_efb13b45b49a`; Chat browser real `task_a66a70a763b8` / `ctx_f6deb3eb0d76`.
- As quatro usam Claude Haiku 4.5. Specs auto-contidas em `artifacts/coordination/production-loop-20261209/specs/`; validação com dados sintéticos/ambientes descartáveis; sem alteração no Compose principal, integrações reais, disparos, deploy ou edição de código pelos workers de QA.
- A auditoria modular continua DRAFT até revisão factual pelo coordenador. As Tasks de QA devem distinguir evidência de código/API/navegador e documentar falhas sem mascará-las como aceite.
- [ ] Próxima ação: revisar relatórios, logs, capturas, manifests e hashes ao receber worker_done; corrigir lacunas confirmadas e continuar a próxima fatia aprovada. Produção global permanece parcial.

- [x] Implementar catálogo local de tags conforme REC §9: migração 0008 com RLS, API tenant-scoped (`access.view`/`access.manage`), criação e edição/inativação sem DELETE, interface integrada em Configurações e contrato local. Tipos de Flow são exibidos mas não editados/criados neste módulo; a permissão por tipo continua pendente. Tags de conversão permanecem separadas.
- [x] Validar migration 0001–0008 e rotas de tags em banco/API descartáveis: login/list/create/duplicate/inactivate/Flow guard/no DELETE/logout = 200/200/201/409/200/409/404/204; evidência em `docs/qa/TAGS-LOCAL-QA.md`. Não aplicadas ao runtime principal.
- [x] Revisar Tags visualmente em 1600×900 e 760×800 e criar uma tag de QA pela interface; console sem erros, GET 200/POST 201. Capturas e manifesto em `artifacts/qa/2026-12-07-tags-visual/`.
- [x] Implementar vínculo de tags permanentes de Contato (CTT-17/29): migration 0009 com RLS/FKs compostas por tenant/tipo, leitura exige `contact.sensitive.read`; atualização exige também `contact.write`, porque CTT-17 permite rótulos que revelem convênio. Sem criar permissão não aprovada. Teste E2E focal repetido 1/1 em PostgreSQL tmpfs após o gate de privacidade; cobre leitura negada/ocultada para Consulta, tipo, tenant, inativação e persistência; visual 1600×900/760×800 sem erros. Evidência `docs/qa/CONTACT-TAGS-QA.md`, capturas em `artifacts/qa/2026-12-07-contact-tags-visual/`. Incluído no `scripts/verify-local.sh`.
- [x] Fechar busca de contato por e-mail em CTT-03 e alinhar ao mockup: campo único com ícone e filtragem enquanto digita (debounce 250 ms) para nome, CPF, celular ou e-mail; servidor busca por substring, respeita `contact.sensitive.read` para CPF, mascara telefone e omite e-mail/dados sensíveis na lista. E2E focal em DB tmpfs passou 1/1, cobrindo quatro modos pelo campo unificado, busca explícita por e-mail, privacidade, curingas e isolamento por organização; builds aprovados. Evidência `docs/qa/CONTACT-SEARCH-QA.md`; contrato local atualizado.
- [x] Implementar fatia CTT-15: migration 0011 registra primeiro contato, remoção e histórico; API/UI permitem consultar e remover manualmente; filtro integra a busca. A regra local conta conversas inbound distintas (não mensagens na conversa reutilizada), interpretação ainda sem confirmação na fonte.
- [x] Implementar EML-05/CTT-06: migration 0012 classifica e-mail Individual/Coletivo; Individual único por tenant, Coletivo repetível; UI/API suportam cadastro e edição. Preflight falha se a base já possuir duplicidades individuais, sem classificação automática.
- [x] Completar checagem de duplicidade CTT-06: API verifica telefone, CPF e e-mail Individual; quando há `contact.read`, retorna referência segura do cadastro existente e a interface oferece abri-lo. Teste por API e fluxo no navegador com dados sintéticos; captura em `artifacts/qa/2026-12-07-contact-duplicate-open-visual/`. Busca aproximada EML-14 continua pendente.
- [x] Validar migrations 0001–0012 do zero e seed em PostgreSQL 16 descartável; 5 E2Es focais (busca, tags, filtros, primeiro contato, e-mail) passaram; builds backend/frontend e unitários 17/17 aprovados; capturas visuais de filtros e cartão em 1600×900 revisadas. Evidências em `docs/qa/CONTACT-FILTERS-QA.md` e `artifacts/qa/2026-12-07-contact-qualification-visual/`.
- [x] Implementar listas configuráveis CTT-09 por organização em migration 0013, API tenant-scoped e Configurações; defaults de status/relacionamento/categoria vêm do catálogo e todos os caminhos de criação os resolvem. Renomear propaga para contatos na mesma transação; opção usada pode ser inativada, não apagada; regras de default e valores de sistema são protegidas. Dois E2Es (filtros e listas) passaram após migrations 0001–0013 e seed em PostgreSQL 16 tmpfs. Evidências atualizadas em `docs/qa/CONTACT-FILTERS-QA.md`.
- [x] Validar CTT-09 em banco/API descartáveis: `npm run build` backend/frontend; unitários 17/17; migrations 0001–0013 e seed sintético; E2Es focais 2/2. Runtime Compose principal não foi migrado nem reiniciado.
- [x] Implementar parte local de EML-14 em migration 0014, índices trigram e comparação com justificativas para nome/e-mail/celular/CPF; preflight e bloqueio de cadastro sem confirmação; candidatos respeitam `contact.read`, CPF respeita `contact.sensitive.read`; serialização por organização evita dois cadastros semelhantes passarem juntos; inbound simulado permite vincular candidato ou confirmar outro contato. Nenhuma união automática.
- [x] Validar EML-14: migrations 0001–0014 e seed em PostgreSQL 16 descartável; 20 E2Es focais passaram, incluindo quatro critérios de similaridade, privacidade, tenant, confirmação, entrada simulada, corrida, CTT-09, EML-05 e jornada. Backend/frontend builds e unitários 17/17 aprovados. Inspeção visual CTT-09 e alerta manual em desktop e compacto; corrigida compressão dos campos das listas. Evidências em `docs/qa/CONTACT-SIMILARITY-QA.md` e `artifacts/qa/2026-12-07-eml14-visual/`.
- [x] Implementar CTT-16 local em migration 0015: prazo configurável por organização, sem default (NULL desativa); sweep tenant-scoped, idempotente/concurrent-safe em lotes; contato sem atividade vira Inativo; nova conversa inbound reativa Inativo para Ativo; Perdido/Cancelado são preservados; histórico/auditoria registra Sistema e motivo. Atividade local considerada: contato, abertura de conversa e mensagens; eventos agendados ficam para o módulo de Atividades.
- [x] Validar CTT-16 em Postgres 16 descartável: migrations 0001–0015 + seed; 21 E2Es focais; concorrência, idempotência, startup catch-up, máximo inteiro, atividade recente, terminais e histórico; builds aprovados e tela de configuração revisada em 1600×1000/760×900. Evidências `docs/qa/CONTACT-STATUS-AUTOMATION-QA.md` e `artifacts/qa/2026-12-07-ctt16-visual/`. Compose principal permaneceu intacto no schema 0003.
- [x] Implementar CONV-25 em migration 0016: CRUD de respostas pessoais somente do usuário autenticado; escopo tenant/owner e autorização `conv.message` no servidor; auditoria sem conteúdo; nenhum grant novo; botão marcador no compositor permite criar/editar/excluir e inserir no rascunho para revisão sem enviar. Promoção para biblioteca da empresa não implementada (proposta).
- [x] Validar CONV-25: migrations 0001–0016 e seed em Postgres tmpfs; 22/22 E2Es focais limpos, unitários backend 17/17, builds backend/frontend; isolamento entre usuários/tenants e 403/404 server-side; revisão visual 1600×1000/760×900, inserção no campo sem envio. Evidência `docs/qa/PERSONAL-QUICK-REPLIES-QA.md` e `artifacts/qa/2026-12-07-conv25-visual/`. Não usar o Compose principal nem declarar CONV-24 completo.
- [x] Implementar CONV-24 local em migration 0017: respostas compartilhadas por fila, busca, atalho `/`, popover de acordo com o mockup, inserção no rascunho, `{nome}` interpolado e administração sob `access.manage`. `{protocolo}` permanece literal pois não há significado definido no modelo; promoção de respostas pessoais continua proposta.
- [x] Validar CONV-24 em Postgres 16 tmpfs: migrations 0001–0017 + seed, E2E focal 1/1 para autorização/tenant/fila/ativação; builds backend/frontend e unitários 17/17; Chrome 1600×1000/760×900 confirmou âncora, atalho `/`, interpolação parcial e rascunho sem envio. Capturas `artifacts/qa/2026-12-07-conv24-visual/`; QA `docs/qa/COMPANY-QUICK-REPLIES-QA.md`. Nenhuma migration no Compose principal.
- [x] Implementar CONV-26 local em migration 0018: persistir `reply_to_message_id`, FK composta que restringe citação à mesma conversa, retorno `replyTo` no detalhe; compositor do agente e canal simulado conseguem citar mensagem existente. Suporte a canais reais continua dependente do adaptador/provedor.
- [x] Validar CONV-26 em PostgreSQL 16 descartável: migrations 0001–0018 + seed; E2E 1/1 comprovou citação do agente e do contato, persistência, UUID inválido/inexistente e bloqueio de outra conversa; backend unitários 17/17 e builds passaram. Revisão Chrome 1600×1000/760×900 encontrou estado stale após aceite; refresh da lista agora atualiza o detalhe. Capturas em `artifacts/qa/2026-12-07-conv26-visual/`; relatório em `docs/qa/CONVERSATION-MESSAGE-REPLIES-QA.md`. Compose principal permaneceu sem migrations.
- [x] Implementar CONV-27 local em migration 0019: status/horário de saída persistidos, progressão sent→delivered→read ou sent→failed, idempotência e retry após falha; rotas requerem `conv.simulate`, mensagem e conversa escopadas; canal simulado explicitamente indicado. Runtime recebe UPDATE apenas nas cinco colunas de entrega, mantendo mensagem append-only.
- [x] Validar CONV-27: Postgres 16 tmpfs com migrations 0001–0019 + seed; E2E CONV-27/26 2/2, db-checks 16/16, backend unitários 17/17 e builds aprovados; Chrome 1600×1000 e 760×900 revisou status lido/falha/retry, horários e ícone ↩ corrigido. Relatório `docs/qa/CONVERSATION-DELIVERY-STATUS-QA.md` e capturas `artifacts/qa/2026-12-07-conv27-visual/`. Nenhuma migration no Compose principal.
- [x] Implementar CTT-14 local em migration 0020: consentimento promocional sem evento = ausente; registro manual inclui canal e ator; revogação manual; histórico append-only por revisão/contato; exige `contact.write`, leitura em card/histórico exige `contact.read`; auditoria não registra texto/prova.
- [x] Validar CTT-14 em PostgreSQL 16 tmpfs: migrations 0001–0020 + seed; E2E 1/1 inclui concessão, idempotência, revogação, concorrência, autorização e cross-tenant; db-checks 19/19 confirmam RLS e sem UPDATE/DELETE de eventos; unitários 17/17 e builds aprovados. Chrome em 1440×900 confirmou opt-in inicial e registro pela UI; capturas `artifacts/qa/2026-12-07-ctt14-visual/`, relatório `docs/qa/CONTACT-MARKETING-CONSENT-QA.md`. Nenhuma migration no Compose principal.
- [ ] EML-14 segue parcial: fluxo real de Meus E-mails ainda não existe e suporte a `pg_trgm` precisa ser confirmado no banco-alvo quando arquitetura for aprovada. Contatos não está completo: CTT-15 aguarda confirmação da unidade de interação; cadastro completo, Empresas, captura automática de consentimento e variações de Saúde seguem pendentes conforme fonte. CTT-16 local está implementado conforme item abaixo; atividades agendadas ainda não fazem parte do cálculo.
- [x] Implementar o cronômetro visível de pausa previsto em CONV-02 usando `pause_started_at` persistido; build frontend aprovado e jornada browser sintética demonstrou atualização do contador. Captura em `artifacts/qa/2026-12-07-pause-timer-visual/`.
- [ ] Completar CONV-02: motivos/duração/aprovação aparecem no detalhamento CONV-02 como validados, enquanto PROP §4 marca tempo máximo e aprovação como ➕. Manter a divergência e esclarecer a autorização que identifica/configura o “supervisor” antes de implementar o workflow de aprovação.

- [x] Receber direção para levar todos os módulos e fluxos aprovados a funcionamento completo, sem declarar placeholders concluídos.
- [x] Registrar roteiro proposto com critérios, dependências e gates em `docs/architecture/PRODUCTION-READINESS-ROADMAP.md`; não constitui arquitetura de produção aprovada.
- [x] Revisão independente do roteiro: Run `run_8c06d8510992`, Task `task_283d56b6cc57`, Dispatch `ctx_cf3e7ad3482e`. Relatório do worker apontou 25 achados: faltavam IDs aprovados/aplicados, ordem de dependências, gates e divergências; também havia critérios técnicos e afirmações de estado sem fonte. Roteiro revisado e ampliado com matriz ID/estado/fatia/gate. Worker não examinou código nem evidências QA.
- [ ] Fechar alvo: produto local completo com integrações simuladas ou integrações reais/publicação mediante decisões e autorizações específicas. Pergunta enviada ao usuário; nenhuma integração ou publicação executada.
- [x] Converter a primeira fatia liberada em tarefa com escopo, critérios e proibições: Usuários e Acesso (GAP/escopo/visão) conforme C-01/C-02/C-12/C-14/C-15 e PRM-R1–R4. Task `task_c1b1d4009053`, Dispatch `ctx_59cadfbd930a`, Claude Haiku; worker concluiu a implementação local sem operar runtime principal.
- [x] Receber a implementação de Sobre a Empresa: Task `task_2a0c6c291d2a`, Dispatch `ctx_2b0af0f4d0cd`; API, migração 0005, UI, unitário e E2E novos. Worker reportou 14/14 unitários, 8/8 testes da fatia e navegação em 1440/760. A divergência da unidade de negócio ficou preservada; sem aplicar migração ao Compose. Relatório `docs/qa/SOBRE-EMPRESA-QA.md`.
- [x] Revisar e validar a fatia no coordenador: migrações `0001`–`0005` e seed em Postgres descartável `tmpfs`; E2E Usuários/Acesso, concorrência Master, perda de escopo e empresa 28/28; backend unitário 14/14; typechecks e build frontend aprovados. Corrigida contagem de caracteres Unicode no nome para corresponder a `char_length` do PostgreSQL. Lock transacional por organização protege a invariável de Master; regressão passou.
- [x] Adequar Configurações à navegação agrupada da referência HTML: grupos internos e estados das seções; partes não implementadas desabilitadas. Screenshot/revisão visual da navegação interna e Canais registrados em `artifacts/qa/2026-12-07-config-distribution-visual/`.
- [x] Iniciar Canais e Filas após liberar a dependência funcional de Sobre a Empresa: Task `task_01792fa0c760`, Dispatch `ctx_ab5133aaa69f`, Codex no workspace atual. Escopo local/provider-neutral, R1/R2, distribuição e precedência de horário; sem credenciais, conexões reais, runtime ou volume. Worker perguntou sobre o follow-up visual de Configurações; coordenador liberou início, mantendo esse aceite visual separado.
- [x] Receber e revisar configuração de Canais e Atendimento local: worker `task_01792fa0c760` concluído; coordenador incluiu edição do nome e exibição do ID de fila e ampliou o E2E para permissão `queues.manage`. Backend 17/17, build/typecheck frontend, migrações 0001–0006 + seed e E2E focal `canais-atendimento` 1/1 em Postgres descartável. Sem acesso ou alteração ao Compose/volume.
- [x] Implementar e validar a regra básica de distribuição automática CONV-08 local: migração 0007, presença disponível/pausa, elegibilidade por grupo/canal/fila/perfil/capacidade, atribuição sem aceite e permanência em fila quando o agente está pausado ou não há candidato. Builds passaram; backend unitários 17/17; PostgreSQL descartável aplicou migrações 0001–0007 + seed e fluxo HTTP sintético confirmou atribuição e exclusão do agente pausado. Detalhes em `docs/qa/CANAIS-ATENDIMENTO-QA.md`.
- [x] Revisar visualmente Canais e Atendimento e a presença em 1600×900 e 760×800. A revisão encontrou e corrigiu colisão `.wip` que fazia os indicadores da navegação cobrirem rótulos; capturas, manifesto e network/console em `artifacts/qa/2026-12-07-config-distribution-visual/`. Build frontend passou após a correção.
- [ ] Completar P2: operadores das regras de prioridade CONV-08 não estão especificados. Em CONV-02, motivos/duração/aprovação constam como validados no detalhamento, mas tempo máximo/aprovação estão marcados ➕ em PROP §4; manter a divergência e definir autorização/identidade de supervisor antes do workflow de aprovação. Provedores reais seguem fora do escopo.
- [x] Registrar incidente reportado pelo worker: API principal reiniciou acidentalmente; verificação somente leitura confirmou serviço saudável, `RestartCount=5`, DB schema `0001`–`0003` e migration 0005 ausente. Worker informa dados inalterados; coordenador não reiniciou serviço nem alterou volume. Detalhes em `docs/qa/SOBRE-EMPRESA-QA.md`.
- [x] Revisar a implementação e validar o núcleo local de P1: migração 0004, API, UI no shell e E2E específico 17/17; coordenador repetiu a validação isolada de acesso, jornada, dados sensíveis e perda de escopo em banco descartável: 38/38. Corrigido auto-bloqueio ao manter `access.manage` sem `access.view`; teste correspondente passou. `docs/qa/ACESSO-USUARIOS-QA.md` registra limites e evidências.
- [ ] Completar a fatia P1 de Usuários e Acesso: criação/convite depende de decisão de identidade e credencial inicial; revisão visual independente e caminho positivo de `transfer-targets` continuam pendentes. O lock de Master passou regressão concorrente. R6 e demais divergências permanecem nos rótulos originais.
- [x] Endurecer a verificação local de hashes scrypt: só aceitar os parâmetros e tamanhos fixos que a aplicação gera; backend typecheck e unitários 17/17 aprovados. A decisão de hash de produção segue pendente no gate P0.
- [ ] Manter o objetivo de produto completo aberto: avançar às demais fatias aprovadas; não declarar pronto o restante dos módulos ou a operação em produção. CTT-14/16 e CONV-24/25/26/27 locais concluídos parcialmente/por escopo; `{protocolo}`, captura automática de consentimento, suporte por provedores reais e deploy seguem fora do escopo autorizado.
- [ ] Reconciliar Orca do Run `run_8c06d8510992`: check no terminal original `term_a0900506-07b2-48b9-b0cc-58b9a5170f97` retorna `stable_pane_required`; tentativa 2026-12-07 gerou ID `5a71226d-b7f0-46cf-9679-5fcfc22a8a6b`; novo check nesta continuação retornou `stable_pane_required`, request ID `e091c31f-437f-4e8d-bdaf-92486726349a`; nenhum foi reenviado. Run/task-list/worker-list via terminal atual `term_b342dccf-2625-4019-84cb-c1d2fc78ccfe` lidos, workers encerrados e peek sem mensagens; request-show dos IDs históricos `7efd72d0-a143-426e-9713-9af8cf3f517e`, `d584c169-dc3e-4612-86c4-3fcfc22a8a6b` e `701ef37b-e351-48c8-afd3-f81ac80c1ab5` retornou `absent` sob a identidade atual, sem prova de efeito. Estado continua `UNRECONCILED`; sem retry cego. HEAD local e `origin/main` lidos de volta em `df75e95962545d382905c2c448c2264950f9cf36`; alterações locais seguem sem commit/push. Jira N/A conforme decisão da direção.
- [x] Revisar visualmente o alerta de similaridade EML-14 na entrada simulada em Chrome headless, 1600×1000 e 760×900; causas, telefones mascarados e ações de vínculo/criação legíveis, sem sobreposição. Capturas/hash em `artifacts/qa/2026-12-07-eml14-visual/`; Meus E-mails real e decisão arquitetural de `pg_trgm` seguem pendentes.
- [x] Revisar CONV-24 visualmente em desktop/compacto; popover permanece dentro do viewport e o rascunho foi preenchido sem envio. `{protocolo}` permanece literal enquanto o modelo não definir identificador. Ver manifesto de capturas em `artifacts/qa/2026-12-07-conv24-visual/`.


## Continuação · 2026-12-07

### Subfatias finais em revisão · busca, resiliência de interface e privilégios · 2026-12-07

- [x] Corrigir busca de empresas: texto sem dígitos não gera comparação CNPJ `LIKE '%%'`; busca focal 1/1, empresas-profissional 1/1, backend unitários 17/17 e typecheck. QA em PostgreSQL descartável/tmpfs com dados sintéticos; `docs/qa/CONTACT-COMPANY-SEARCH-QA.md`.
- [x] Corrigir estados e falhas de Contatos/Empresas: loading/erro/vazio/retry, proteção contra resposta obsoleta, preservação do sucesso após falha de refresh, reset seguro de formulário/CPF, contraste e acessibilidade. Frontend build/typecheck e Chrome headless focal 10/10 com fixtures sintéticas; `docs/qa/CONTACT-UI-RESILIENCE-QA.md`.
- [x] Revisão visual read-only concluída em 22 capturas (9 inspecionadas), viewports 1440×900/390×844; sem overflow horizontal, sem regressão observada do `--muted`; hash HTML igual ao manifesto. Limites e 404 de rotas não mockadas em `artifacts/qa/2026-12-07-contact-ui-visual/RELATORIO.md`.
- [x] Corrigir texto concatenado do aviso de listas: parágrafos separados; aviso só some após sucesso do retry, evitando cadastro desabilitado sem explicação. Diff revisado pelo coordenador; frontend build/typecheck e teste focal 10/10 em três execuções (Task `task_4e1b031d4b7b`, Dispatch `ctx_dd3122e49b25`). Posicionamento do cartão no mobile e divergências D1–D3 permanecem sem decisão inferida.
- [x] Adicionar migration `0030_least_privilege_users_sessions.sql`: o papel runtime não pode ler hashes de senha/token nem atualizar sessões diretamente. PostgreSQL 16 descartável/tmpfs, seed sintético, `db-checks` 31/31, teste negativo sem a migration e autenticação/resolução/revogação exercitadas; backend build/typecheck e unitários 17/17. Relatório `docs/qa/LEAST-PRIVILEGE-USERS-SESSIONS-QA.md`.
- [x] Isolar `scripts/verify-local.sh` no projeto/volume/porta QA próprios; validação sintática e guardas negativas passaram. A execução completa do script não foi feita; nenhum serviço QA foi iniciado por essa tarefa. Principal Compose permaneceu no schema 0003.
- [ ] Migration 0030 permanece somente em código local e QA descartável, não aplicada ao Compose principal. Gates de produção e objetivo global continuam abertos.
- [x] Orca Run `run_8c06d8510992`: check no terminal `term_b342dccf-2625-4019-84cb-c1d2fc78ccfe` entregou os resultados `task_f0cd841d12ec` / `ctx_a41ac65f86de` (revisão visual) e follow-up `task_4e1b031d4b7b` / `ctx_dd3122e49b25` (correção), ambos succeeded e revisados pelo coordenador. Run histórico segue UNRECONCILED pelas tentativas anteriores sem pane estável; estes resultados não reconciliam o Run inteiro.
- [x] `verify-local.sh` executado em espelho QA com secrets sintéticos: db-checks 31/31, E2E 80/82 pass (0 falhas, 2 skips), persistência 1/1, readiness 503→200, scan de logs 0, seed recusado em produção; projeto/volume/rede/imagens QA removidos, Compose principal saudável e sem recursos QA remanescentes. Relatório `docs/qa/VERIFY-LOCAL-QA.md`, resumos sanitizados `artifacts/qa/2026-12-08-verify-local/`.
- [x] Executar separadamente os dois skips protegidos do verify-local: CTT-10 Business e `scope-loss` passaram 3/3, sem skip, em PostgreSQL tmpfs e API conectada ao mesmo DB. Readback confirmou cleanup e IDs/volumes/redes do Compose principal iguais. Evidência `artifacts/qa/2026-12-08-verify-local-specialized/`. Limite: o build desta prova acessou registro npm e a rede edge permitia egress apesar da proibição da tarefa; não classificar como prova offline, não repetir download sem autorização específica.
- [x] Auditoria read-only de fatias aprovada concluída: relatório `/tmp/claude-1000/s/592907819336/scratchpad/DOCTORSALE-proximas-fatias-task_6810bcb35887.md`. Recomenda CONV-11 disponibilidade (sem migration), CTT-02 alternância Lista/Cards e CONV-37 índice/busca; CTT-02 é a próxima fatia de UI por corresponder ao pedido explícito de seguir o HTML. CONV-37 tem riscos de privacidade e não será iniciada antes da análise da implementação.
- [x] Implementar fatia CTT-02 Lista/Cards: alternância acessível, tabela/cards responsivos, empresa/gerente e convênio condicionado a Saúde + `contact.sensitive.read`. Revisão de capturas desktop/mobile pelo coordenador; E2E API 2/2 em PostgreSQL tmpfs e API loopback. Tasks `task_f8408eb9f9c6` / `ctx_b0fbed82840b` e `task_bcab6d414018` / `ctx_15e4afcd6eb7`. QA `docs/qa/CTT-02-LISTA-CARDS-QA.md` e artefatos `artifacts/qa/2026-12-07-ctt02-contact-search-run-8c06d8510992/`.
- [ ] CTT-02 parcial contra CTT-01/02: foto e selo Telegram sem fonte de dados confirmada; coluna de ações/olho, ordenação e paginação/rolagem estão ausentes. Não inventar campo nem alterar o HTML de referência.
- [x] Revisão visual de abertura de cadastro contra a referência: HTML usa drawer sobreposto de 840 px com Escape e fechamento; app mantém painel dividido, sem fechamento/volta equivalente, e aperta rótulos no desktop. Capturas não cobrem detalhe mobile. Relatório read-only em `/tmp/claude-1000/s/488380469627/scratchpad/ctt-contact-visual-review.md`; próxima fatia autorizada pela direção anterior: adaptar o fluxo ao drawer após concluir a paginação em andamento.
- [x] E2E API CTT-02: `tests/e2e/contact-search-views-api.test.mjs` passou 2/2 (Saúde/permissão sensível e Negócios sem convênio) sem skip, com PostgreSQL tmpfs e API loopback 18381; migrations 0001–0030 + seed sintético. QA `docs/qa/CTT-02-LISTA-CARDS-QA.md`; logs `artifacts/qa/2026-12-07-ctt02-contact-search-run-8c06d8510992/`. Task `task_bcab6d414018` / Dispatch `ctx_15e4afcd6eb7`; containers/redes/secrets removidos, Compose principal intacto.
- [x] CTT-01 contatos/empresas — paginação e ordenação server-side por colunas, com cursor atrelado a sort/direção, filtros, desempate estável e convênio respeitando permissão sensível. E2E focal 14/14 (contatos 13/13, empresas 1/1), 0 falhas/0 skips, via runner Node 22 em rede Docker `--internal` sem portas publicadas ou egress, PostgreSQL tmpfs e migrations 0001–0030 + seed. Task `task_b617ab131c46` / Dispatch `ctx_2c77177283c6`; manifestação completa em `artifacts/qa/2026-12-07-ctt01-pagination-run-8c06d8510992/manifest.md`. O teste de Negócios usa conexão direta parametrizada ao DB sintético e restaura `org_type` em `finally`. Esta evidência cobre API e isolamento da execução; não cobre proxy web/navegador. As tasks de implementação anteriores (`task_cea6498b034a`, `task_daf2e125394b`) não foram reavaliadas separadamente nesta rodada. Visão Meus/Grupo/Todos segue proposta pendente; sem restrição inferida.
- [x] E2E CONV-11 em `tests/e2e/conversation-transfer-availability.test.mjs`: fixture preserva o 403 sem `conv.transfer` e concede/restaura a permissão somente ao Master dentro do banco descartável. PostgreSQL tmpfs, label QA, secrets RO, API loopback 18280; migrations 0001–0030 + seed; focal **12/12**, backend typecheck/build e unitários 17/17. Containers/rede QA removidos; Compose principal saudável e intacto. QA `docs/qa/CONV-11-AVAILABILITY-QA.md`, artefatos `artifacts/qa/2026-12-07-conv11-availability-run-8c06d8510992/`. Tasks `task_ceaddfacb962`, `task_7e228e956e29`, `task_802061c63dd5`; Dispatches `ctx_e1ddc061533b`, `ctx_e12ea11a06a6`, `ctx_ca1fbfe4b6b2`.

### Subfatia CONV-11 · disponibilidade de agentes · 2026-12-07

- [x] `GET /api/conversations/:id/transfer-targets` devolve `availability` para agentes elegíveis: `available`, `paused` ou `offline`; ausência de presença resulta em `offline`. Consulta é tenant-scoped, não expõe motivo/horário de pausa e não filtra destinos pela disponibilidade. Sem migration.
- [x] E2E focal 12/12 em stack temporário com migrations 0001–0030 + seed; backend typecheck/build e unitários 17/17. Fixture de teste restaura a permissão temporária ao final. Main Compose permaneceu saudável e não recebeu migrations ou grants. Evidência em `docs/qa/CONV-11-AVAILABILITY-QA.md` e `artifacts/qa/2026-12-07-conv11-availability-run-8c06d8510992/`.
- [ ] Não cobre transferência efetiva com destino pausado/offline, fila inativa nem diferença de autorização GET/POST; integrações reais, carga e deploy permanecem fora do escopo.

### Auditoria CTT-01 · decisão de visão pendente · 2026-12-07

- [x] Revisão read-only comparou CTT-01/03 ao HTML preservado e identificou diferenças visuais/funcionais: ações diretas/olho, selo Telegram e foto ausentes; busca limita a 20 sem ordenação/paginação; tabela de empresas parcial. Relatório do worker `/tmp/claude-1000/s/367037827792/scratchpad/ctt-01-gap-review.md` (scratchpad, não evidência canônica).
- [x] Auditoria de acesso confirmou que busca/card usam tenant/RLS + `contact.read`; visão “Meus / Meu grupo / Todos” para Contatos aparece em proposta e não tem semântica aprovada. Não alterado por não converter proposta em requisito. Aguardando decisão do produto antes de restringir busca, card ou subrotas.
- [ ] CTT-02 API focal pendente: `tests/e2e/contact-search-views-api.test.mjs` está preparado, validação em stack descartável em andamento.

- [x] Implementar fatia local CTT-07/11/23/24: empresas com listagem/cards e CRUD base, gerente e cadastro profissional do contato; caminho inline para cadastrar empresa com nome preenchido e retornar ao contato. Migration `0021_companies_professional_contacts.sql`; relatório `docs/qa/COMPANIES-PROFESSIONAL-QA.md`.
- [x] Validar migration 0001–0021 + seed sintético em PostgreSQL 16 tmpfs; API focal cobriu CNPJ, unicidade por tenant, gerente, busca/paginação, vínculos e exclusão/inativação; browser cobriu cadastro/vínculo/cards/retorno/criação inline. Backend typecheck/build, unitários 17/17 e frontend typecheck/build aprovados; E2E serial same-origin com CSP 71/71 em 22 arquivos. Restart somente da API preservou dados com Postgres ativo; reinício do banco e `persistence.test.mjs` não executados.
- [ ] Restante de Contatos e Empresas continua aberto: CTT-08/10, flows/documentos e ações ligação/e-mail/flow, lotes/importação/exportação e demais módulos; a linha do tempo CTT-23 agrega somente atividades locais CTT-21. Integrações reais e deploy seguem não autorizados. Migration 0021 não aplicada ao Compose principal.
- [ ] Orca Run `run_8c06d8510992` continua UNRECONCILED. Check no terminal original falhou com `stable_pane_required`, request `ac98aeb7-0734-42ae-af40-3acfc22a908`; não reenviar.


### Subfatia CTT-08 · data de nascimento · 2026-12-07

- [x] Adicionar migration `0022_contact_birth_date.sql`, validação server-side de datas ISO reais, retorno no card e campos de criação/edição; a idade calculada segue o CTT-10 e não foi incluída. Contrato local e roteiro atualizados; relatório `docs/qa/CONTACT-BIRTH-DATE-QA.md`.
- [x] Validar do zero migrations 0001–0022 + seed em PostgreSQL 16 tmpfs; typecheck/build backend, unitários 17/17, typecheck/build frontend, E2E focal 1/1; suíte serial same-origin/CSP 72/72 em 23 arquivos, 0 falhas/0 ignorados, inclusive teste de perda de escopo com container explícito.
- [ ] Revisão gráfica interativa não executada. CTT-08 permanece parcial (gerente/fila preferencial/ações e outras seções); CTT-10 tem fatia parcial Health; peso/altura seguem pendentes por P-12; demais seções também pendentes. Migration 0022 não aplicada ao Compose principal.
- [x] Revalidar o backend no runtime Node 22: typecheck/build e unitários 17/17; API Node 22 atrás de proxy same-origin/CSP; suíte integrada atualizada para 73/73 em 24 arquivos após migration 0023. A validação visual interativa desta subfatia ainda não foi concluída.

### Subfatia CTT-06/08/18 · gerente de contas · 2026-12-07

- [x] Migration `0023_contact_account_manager.sql`, atribuição inicial somente a usuário ativo do mesmo tenant e exibição de nome no cartão/busca; sem expor e-mail. A atribuição exige `contact.write` e `contact.read`.
- [x] Validar migrations 0001–0023 + seed sintético; backend Node 22 typecheck/build e 17/17 unitários; frontend build; E2E integrado 73/73 em 24 arquivos, 0 falhas/0 ignorados. Relatório `docs/qa/CONTACT-ACCOUNT-MANAGER-QA.md`.
- [x] Verificar persistência da migration 0023: ambiente isolado PostgreSQL 16 com volume temporário; jornada 14/14; restart do Postgres e API; `persistence.test.mjs` 1/1; GET do contato confirmou gerente após reinícios. Volume, containers, rede e segredos descartáveis limpos; Compose principal não alterado. Evidência atualizada em `docs/qa/INTEGRATED-E2E-QA.md`.

### Subfatia CTT-08 · observações do contato · 2026-12-07

- [x] Migration `0026_contact_observations.sql`: armazenamento tenant-scoped separado, RLS e limite de 2.000 caracteres. API/UI permitem criar, editar e limpar com `contact.write` + `contact.sensitive.read`; sem permissão o endpoint não consulta/devolve o texto. Auditoria registra contagem de campos, nunca o conteúdo.
- [x] Backend/frontend build; unitários 17/17; E2E focal observações/privacidade/CTT-08 7/7; persistência após reinício de DB/API descartáveis 1/1; RLS/grants verificados; Chrome 1440×900 e 760×900 sem erro/overflow. Relatório `docs/qa/CONTACT-OBSERVATIONS-QA.md`.
- [ ] CTT-08 continua parcial: fila preferencial, demais seções e ações; CTT-10, CTT-20/22 e restantes módulos permanecem abertos conforme fonte. Migration 0026 não aplicada ao Compose principal.
- [ ] Edição de gerente continua bloqueada até decisão de permissão específica (CONV-10). CONV-09/fila preferencial depende de regra para preferências em canal diferente do canal de entrada. Migration 0023 não aplicada ao Compose principal. Sem integrações reais ou dados reais.
- [x] Revisar visualmente cartão e campo de gerente em Chrome headless, 1440×900 e 760×900. Layout desktop agora apresenta pares de campos em duas colunas conforme a referência; compacto mantém uma coluna, sem overflow horizontal; edição mantém gerente somente leitura. Capturas, hashes e limites em `artifacts/qa/2026-12-07-ctt08-manager-visual-r2/`.

- [ ] Orca check solicitado na continuação atual retornou `stable_pane_required`, request `0f4596ff-57f3-4673-bc5e-cd9538f14464`; não reenviado. Run permanece UNRECONCILED.


### Subfatia CTT-21 · programação e lembretes internos · 2026-12-07

- [x] Migration `0027_contact_activity_reminders.sql`: estados programada/concluída, offsets aprovados, notificações persistentes e tenant-scoped, conclusão com ator; a UI segue os campos e rótulos do mockup preservado. Nenhum envio por e-mail, WhatsApp, Telegram ou Direct.
- [x] Backend/frontend build, unitários 17/17, E2E focal 2/2 e db-checks 22/22. API reiniciada no Compose QA descartável; mesma atividade programada/notificação persistiram.
- [x] Revisão visual complementar CTT-21: formulário realizado/programado, lembrete interno, notificação atribuída, contador não lido e ação Marcar lido conferidos via Orca em desktop e iPhone 12 390×845 sem overflow. Relatório `docs/qa/CONTACT-ACTIVITY-VISUAL-QA.md`, capturas `artifacts/qa/2026-12-07-contact-activity-ui/`.
- [ ] CTT-16 não passou a considerar atividades agendadas; a opção Automação do mockup depende de integração/canal e autorização externa; FLW-09/10 e demais requisitos continuam pendentes/gated conforme a fonte. Relatório `docs/qa/CONTACT-ACTIVITY-REMINDERS-QA.md`.
- [x] QA exclusivo `doctorsale-reminders-qa`, porta 18083, removido após validação; Compose principal permaneceu saudável em `0003_supervisao_role`. Hash do HTML de referência preservado.
- [ ] Orca Run `run_8c06d8510992` continua UNRECONCILED. O terminal original informado não está presente na lista atual; não repeti o check após `stable_pane_required`.


### Subfatia CTT-20 · linha do tempo do contato · 2026-12-07

- [x] API/UI juntam conversas autorizadas por `conv.view`, mudanças de status, primeiro contato e atividades; filtros Todas, Programadas, Realizadas e Coletadas dos módulos; conversa abre no módulo de atendimento. A descrição de atividade permanece condicionada a `contact.sensitive.read`.
- [x] E2E focal passou 2/2 junto aos cenários CTT-21, cobrindo fontes/filtros, visibilidade e abertura de conversa. Build backend/frontend passou. Orca Chrome 1440×900/760×900 revisado; CTA abriu conversa; viewport/body sem overflow e console sem erros JS; capturas em `artifacts/qa/2026-12-07-contact-activity-reminders/screenshots/`.
- [ ] CTT-20 parcial: E-mails, Flows e Agenda de Serviços ainda não têm módulos que forneçam eventos; identificador de protocolo segue indefinido na fonte/modelo e não é fabricado.
- [x] CTT-23: timeline da empresa pagina por cursor estável e soma todas as atividades dos contatos vinculados; descrições respeitam `contact.sensitive.read`, isolamento por tenant e ordenação cronológica. QA focal 1/1, db-checks 22/22 e revisão desktop Orca; relatório `docs/qa/COMPANY-TIMELINE-QA.md` e evidências `artifacts/qa/2026-12-07-company-timeline/`.
- [ ] Parcial: timeline da empresa ainda não agrega eventos de E-mails, Flows e Agenda, cujos módulos/fontes estão ausentes. Nenhum estado de proposta foi alterado.


### Subfatia CTT-23 · linha do tempo da empresa · 2026-12-07

- [x] Endpoint tenant-scoped e seção do card agregam todas as atividades dos contatos atualmente vinculados, com paginação por cursor (50 por padrão, até 100 por página), com estado, responsável, contato clicável e data cronológica; descrição protegida por permissão sensível. Build backend/frontend, unitários 17/17, E2E focal 1/1 e db-checks 22/22 aprovados em Compose QA isolado.
- [x] Revisão visual desktop Orca carregou 50+1 atividade via botão em viewport 1603×884; document/body sem overflow horizontal. Captura e relatórios em `artifacts/qa/2026-12-07-company-timeline/`. Compose principal não foi reiniciado nem migrado.
- [ ] CTT-23 continua parcial: eventos de E-mails, Flows e Agenda e as demais seções/ações ainda dependem dos módulos e gates registrados.


### Subfatia CTT-10 · Saúde · 2026-12-07

- [x] Migration `0028_contact_health_sex.sql`: `sex` textual opcional em tabela sensível; idade calculada no servidor; campos Health protegidos por `contact.sensitive.read` e ocultos/rejeitados em Business. Nenhum novo grant ou vocabulário controlado foi inferido.
- [x] Backend/frontend builds, unitários 17/17, E2E focal 2/2, suíte integrada 79/79 (fora `persistence.test.mjs`, que requer cenário de reinício dedicado), db-checks 23/23; Orca desktop 1603×884 e iPhone 12 390×844 sem overflow. Evidência `docs/qa/CONTACT-HEALTH-QA.md`, capturas `artifacts/qa/2026-12-07-ctt10-health/`.
- [ ] Peso/altura continuam pendentes conforme P-12; CTT-10 e Contatos permanecem parciais. PostgreSQL descartável/tmpfs usado; Compose principal mantido no schema 0003.
- [ ] Orca Run `run_8c06d8510992` permanece UNRECONCILED; check solicitado retornou `stable_pane_required`, request `2b10823b-c1de-42eb-bb6e-c704280f44be`; sem nova tentativa.


### Subfatia CTT-26 · histórico de alterações · 2026-12-07

- [x] Contrato e migration `0029_contact_change_history.sql`: histórico append-only tenant-scoped/RLS, apenas nomes canônicos de campos, ator e horário, sem armazenar valores antigos/novos. GET exige `contact.read`; campos sensíveis são filtrados por `contact.sensitive.read` e eventos sem campos visíveis são omitidos. Registro só quando PATCH causa mudança efetiva.
- [x] UI no cartão traduz chaves de campos, mostra ator/horário e trata carregamento, erro, vazio e recarga após salvar. Outros históricos especializados (status, consentimento e primeiro contato) continuam separados.
- [x] Workers Claude Haiku 5.5 em paralelo: UI `ctx_35929962e785`, testes E2E `ctx_93ef892381ef`, auditoria read-only `ctx_e8ef12215c23`; Tasks `task_c06a31217cb0`, `task_3345e9ee552f`, `task_d05430af2c8b`, todos settled. Correções após revisão: remover GRANT de sequence inexistente; comparar data como string ISO do PostgreSQL; filtrar sensíveis no SQL antes do LIMIT.
- [x] Validação QA: migrations 0001–0029 + seed sintético em PostgreSQL 16 tmpfs; backend build/unitários 17/17, frontend build/typecheck, E2E focal 11/11, integrada 90/90 sem cenário de persistence dedicado, db-checks 25/25; revisão Orca desktop 1603×884 e iPhone 12 390×844, sem overflow (390/390/390). Relatório `docs/qa/CONTACT-CHANGE-HISTORY-QA.md`; capturas `artifacts/qa/2026-12-07-ctt26-change-history/`.
- [ ] CTT-26 só cobre alterações efetivas via PATCH; não combina os históricos específicos já existentes nem atividades originadas por módulos futuros. Compose principal permaneceu saudável no schema 0003, sem migration/restart. Run Orca `run_8c06d8510992` mantém reconciliação histórica UNRECONCILED devido às tentativas antigas de check sem pane estável; as três Tasks desta fatia foram lidas e confirmadas como concluídas.

### Continuação CTT-01 e drawer de contatos · 2026-12-07

- [x] Runner E2E CTT-01 concluído após trocar a fixture Business de `docker inspect/exec` para conexão `pg` parametrizada ao DB tmpfs na rede interna. Rede com `internal=true`, somente db/api/runner, um único network por container, `PortBindings={}`; teste de egress negativo falhou como esperado; migrations 0001–0030 e seed concluíram; 14/14 pass, 0 fail, 0 skip. `clinica-qa` restaurada a `saude`, recursos temporários removidos, Compose principal com IDs/StartedAt/RestartCount/mounts/health iguais antes/depois. Registro completo e incidente corrigido de caminho de secret em `artifacts/qa/2026-12-07-ctt01-pagination-run-8c06d8510992/manifest.md`. Limite: runner por service-DNS, sem proxy/browser.
- [x] QA visual de drawer em 1440×900 e 760×900: 30/33 checagens passaram. Falhas: foco não retorna à linha porque `inert` é removido tarde; “Voltar ao contato” perde o cadastro aberto. Cabeçalho, seções e rodapé também divergem do mockup; faltam cenários loading, erro ao gravar e criação bem-sucedida. Manifesto/capturas em `artifacts/qa/2026-12-07-ctt-drawer-visual/`.
- [x] Follow-up funcional do drawer: foco volta à linha após `inert` sair e navegação Empresa → Voltar reabre o mesmo cadastro; typecheck e Vite build passaram, QA sintético 37/37. Task `task_2c029e0da55e` / `ctx_7ee046eb5f84`; capturas em `artifacts/qa/2026-12-07-ctt-drawer-fix-run-8c06d8510992/`. A revisão visual do coordenador encontrou divergências restantes do mockup (overlay, cabeçalho/ações, seções/cartões e rolagem dupla a 760 px); logo, drawer não está aceito visualmente.
- [x] Follow-up 2 de fidelidade visual do drawer concluído (Task `task_3894cfe5f7a8` / Dispatch `ctx_207c0cbc2333`): cabeçalho com avatar/selos/nota, oito rótulos/seções com cartões, rodapé por modo, overlay transparente e remoção da rolagem dupla em 760 px. Os 37 testes funcionais anteriores + 14 checagens visuais = **51/51**, typecheck e build Vite temporário passaram. Evidências `artifacts/qa/2026-12-07-ctt-drawer-fidelity-run-8c06d8510992/`. Revisão do coordenador confirma aproximação substancial; `.inp.ro` cinza ainda difere dos campos rótulo/valor, por isso a fidelidade visual segue parcialmente aberta.
- [x] Follow-up 3 de fidelidade: rótulo NOME DO CONTATO e campos somente leitura de Informações gerais, Qualificação, Saúde e Profissional em caixas cinza; edição permaneceu inalterada. Typecheck/build passaram e 58/58 checagens (51 anteriores + 7 novas) em 1440×900/760×900. Task `task_0c7367f736cf` / Dispatch `ctx_d309fcc3029f`; evidência `artifacts/qa/2026-12-07-ctt-drawer-fields-run-8c06d8510992/`. Diferença de ícones e falta de pixel diff permanecem; a ordem da seção geral ainda difere.
- [x] Follow-up 4 do drawer: Informações gerais na ordem do mockup; tipo do e-mail separado; CPF oculto sem permissão sensível; fila preferencial em leitura e declarada indisponível enquanto compatibilidade canal/fila aguarda decisão; observações em largura total. Typecheck/build e roteiro sintético 66/66 em 1440×900/760×900. Task `task_5d569041d7d1` / Dispatch `ctx_6303d577a2dd`; evidência `artifacts/qa/2026-12-07-ctt-drawer-fields-order-run-8c06d8510992/`. Permanecem diferenças de ícones, fila em duas linhas, sem pixel diff e sem aprovação global.
- [x] Revisão estática independente de login/sessões `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`, Task `task_b109cbbab035` / Dispatch `ctx_9d106cf46cea`: 11 defeitos locais e 7 gates de produção separados; nenhum teste/runtime executado. Coordenador corrigiu a observação de fuso do roadmap (2026-12-08 UTC cai em 2026-12-07 local; fuso da evidência original não informado).
- [x] Hardening DEF-01–03: limiter poda chaves vencidas e falha fechado no teto de 10.000; login de slug desconhecido não cria auditoria sem organização; logger explícito serializa rota e status e redige campos sensíveis. Task `task_a00d682f1c66` / Dispatch `ctx_5816dc769aa3`; backend unitários 33/33, typecheck, E2E segurança 8/8 via Nginx; 17 falhas da suíte completa também ocorrem no controle anterior (sem regressão nova identificada). Manifesto `artifacts/qa/2026-12-07-auth-session-hardening-run-8c06d8510992/manifest.md`. Limitação: conta inexistente numa organização existente também não é auditada; função/migration necessária não foi criada por estar fora do escopo autorizado. Gates de produção não alterados.
- [x] Mapa de lacunas `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` entregue (Task `task_522f7dcd7eb7` / Dispatch `ctx_064e064f036e`): 224 IDs REC §1 classificados em 15 prontos, 27 parciais, 86 ausentes, 71 gated, 19 pendentes e 5 N/A. Propostas/estados originais preservados; gates de permissão, identidade, arquitetura e integrações não viram requisitos aprovados.

### Continuação CTT-23 e próxima fatia · 2026-12-07

- [x] Auditoria read-only das próximas fatias aprovada concluída, Task `task_e125be6c09e4` / Dispatch `ctx_11f06337b020`; relatório `artifacts/qa/2026-12-07-next-approved-slices-run-8c06d8510992/report.md`. Detectou cinco recursos já implementados embora o mapa os marque ausentes/não verificados e recomendou CONV-37 busca por palavra no histórico como próxima candidata segura. Propostas/gates preservados.
- [x] QA independente da seção Contatos da empresa, Task `task_4705271922ce` / Dispatch `ctx_cd7684342eeb`; evidência em `artifacts/qa/2026-12-07-ctt23-company-contacts-run-8c06d8510992/`. Teste focal 1/1, navegador 7/7, API complementar 5 PASS/1 FAIL/1 SKIP. FAIL reproduzível: 101 contatos vinculados → 100 retornados sem cursor/aviso. Skip: negação sem `contact.read`; proxy ainda não coberto. Referência visual revisada: código divergia em título, cargo, telefone, status e botão.
- [x] Contrato local atualizado antes da implementação, `docs/contracts/MVP-LOCAL-HTTP.md`: `GET /api/companies/:id` primeira página de até 100 e `contactsNextCursor`; nova rota de continuação por empresa, sort nome/id, cursor UUID opaco, campos segundo mockup e mesmos limites `contact.read`/tenant. Contrato continua explicitamente local, não de produção.
- [x] Concluída: paginação por keyset sem migration; primeira página de 100 e continuação sem truncamento; UI da seção de acordo com o HTML preservado. Task `task_94220b140309` / Dispatch `ctx_f03ba8bea505`. API QA focal 3/3 para 0/3/100/101/205 e cursores/tenancy, regressão de empresas 2/2, browser headless 8/8 (respostas da API QA capturadas; não proxy em tempo real), backend/frontend typecheck e build aprovados. Evidência `artifacts/qa/2026-12-07-ctt23-pagination-run-8c06d8510992/manifest.md`.
- [x] Autorização das duas rotas sem `contact.read`: teste Fastify inject com principal sintético 3/3, incluindo controle positivo e sonda que falha se atingir DB; Task `task_ad6f935e74bf` / Dispatch `ctx_52ba4e8bf11e`. Limite: `requireAuth` real/matriz de perfil não cobertos. `reports/permission-403-gap.tap` documenta SKIP para perfil persistido inexistente; não foi apresentado como PASS. Hashes `SHA256SUMS` conferidos pelo coordenador.
- [ ] CTT-23 continua parcial: faltam Flows, Documentos e fontes E-mail/Agenda; proxy/browser em tempo real e suíte E2E integrada não foram executados nesta fatia. O Compose principal não mudou; sem migration aplicada, deploy, commit ou push. Objetivo de produção global permanece aberto.
- [x] Refinamento de escopo: não implementar campos manuais CTT-12 por inferência; REC CTT-12 exige preenchimento automático por canal e selo Telegram após validação real (BL-08). A ideia no mapa de fatias é proposta local, não requisito normativo aprovado.
- [ ] Run `run_8c06d8510992` permanece aberto para coordenação do objetivo global; as Tasks CTT-23 desta rodada concluíram. Sem commit/push/PR, deploy ou mudança no Compose principal. Jira N/A por decisão da direção.
- [x] CONV-37/MK-25 concluída localmente: busca por palavra e índice, navegação ao hit e janela `aroundMessageId` para mensagens além das 200 iniciais. E2E API 3/3, UI 1/1, typechecks/builds; ver atualização 2026-12-08 abaixo e `artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/`. Permanece parcial para filtros, limite de 50 protocolos e timeline unificada.
- [x] Refinamento de escopo: não implementar campos manuais CTT-12 por inferência; REC CTT-12 exige preenchimento automático por canal e selo Telegram após validação real (BL-08). CTT-12 manual no mapa de fatias é proposta local, não requisito normativo aprovado.
- [ ] Run `run_8c06d8510992` segue aberto; sem commit/push/PR, sem deploy e sem mudanças no Compose principal. Jira N/A por decisão da direção.

## Continuação · CONV-37 e drawer de Contatos · 2026-12-08

- [x] CONV-37/MK-25: busca por palavra, índice e navegação para protocolo/mensagem implementados localmente. A análise independente corrigiu a leitura do HTML: `uHist(c)` percorre `c.msgs` e separadores de protocolo; não há divergência semântica observável nas fixtures fornecidas. Janela opcional `aroundMessageId` mantém a resposta padrão sem query e torna acessível mensagem após as 200 iniciais. API E2E 3/3 (250 mensagens, ordem, isolamento e erros), UI 1/1, typechecks/builds e hashes conferidos. Tasks `task_d9612d0234b4`/Dispatch `ctx_b5159a5ede8c` e auditoria `task_77ceb3b5f338`/`ctx_2a3160f3f31e`. Evidência `artifacts/qa/2026-12-08-conv37-history-window-run-8c06d8510992/`.
- [x] CTT-02 drawer: r1 verificou que largura/estrutura já existiam; r2 removeu véu e permite interação com a lista conforme mockup; r3 refaz a busca após gravação e atualiza resultados/filtro. UI drawer 6/6, contact-ui-resilience 10/10, Lista/Cards 2/2, typecheck/build e hashes conferidos. Tasks `task_a74b43bb1081`, `task_dd071b82f444`, `task_e1a5f96a36ab`; evidência em `artifacts/qa/2026-12-08-ctt02-contact-drawer-run-8c06d8510992/` (r1), `...-r2/` e `...-r3/`.
- [ ] CONV-37 continua parcial: limite local de 50 protocolos, sem filtros, timeline unificada com Flows/Documentos/fontes futuras e quebra visual com motivo/tag; número curto de protocolo não existe no modelo. A janela UI é simulada por fixture curta, enquanto o caso de 250 mensagens é coberto no E2E API.
- [ ] CONV-11 observação de transferência continua pendente de decisões humanas: destinatário para transferência a fila, visibilidade de dados sensíveis, tabela/migration, limite e localização no histórico. Nenhuma alteração de API/modelo/migration foi feita; solicitação de decisão enviada ao usuário.
- [ ] Run global segue aberto para fatias restantes e decisões de produção; sem commit/push/PR/deploy, GitHub remoto sem alteração (HEAD e `origin/main` `df75e95962545d382905c2c448c2264950f9cf36`), Jira N/A. Atualização posterior sobre Compose consta abaixo.

## CTT-20 filtros · revisão de testes e incidente de runtime · 2026-12-08

- [x] Implementação de testes CTT-20 restrita a testes/documentação, Tasks `task_9542c96ca6e8`, `task_d452c9f6a85b` e `task_afd24b1cb1b0` (Dispatches `ctx_e388c90de90d`, `ctx_4bd46d192d37`, `ctx_734dcc482ae7`). O arquivo cria contato/atividades sintéticas e verifica filtros por IDs exatos, ordenação, sensibilidade, isolamento e entrada; o destino exige BASE_URL HTTP loopback explícito, sem credenciais/path/query/hash, porta 18080 recusada. Sem execução E2E após a correção.
- [x] Hardening de destino da Task `task_d5504dd8ae73`/Dispatch `ctx_3fce88a6aff3`: BASE_URL é normalizada por `URL.origin`, cada rota usa `new URL(path, origin)` e Origin usa a mesma origem; o teste puro verifica barra final sem fazer rede.
- [x] QA CTT-20 executado em alvo isolado autorizado: build/migration e serviços QA saudáveis; E2E **9/10**, com falha na ordenação cronológica DESC entre itens nos índices 1/2; portanto CTT-20 segue sem aceite. O stack principal manteve os mesmos IDs/estados dos quatro containers no baseline; stack QA encerrado e volume sintético preservado. Evidências em `docs/qa/CONTACT-TIMELINE-QA.md` e `artifacts/qa/2026-12-08-ctt20-isolated/`.
- [x] Corrigir a falha confirmada de ordenação: `String(Date)` descartava milissegundos e podia encaminhar eventos do mesmo segundo ao desempate pelo ID. Comparador agora usa epoch em ms; regressão unitária confirma subsegundo e empate exato. Backend unitários 38/38, typecheck aprovado. Tasks de implementação/auditoria `task_98fd6640440f`/`ctx_1076b40ce319` e `task_12a21c083a2b`/`ctx_eaed288aa1f3` (Claude Haiku); causa da auditoria independente concordou com a implementação.
- [x] Completar teste positivo de `conv.view`: IDs da timeline comparados às visões `entrada`, `minhas`, `encerrados`. E2E CTT-20 final 10/10, 0 skips no Compose QA isolado. Manifesto atualizado em `docs/qa/CONTACT-TIMELINE-QA.md`; volume QA sintético preservado e IDs dos quatro containers principais iguais ao baseline.
- [ ] CTT-20 continua parcial: eventos de E-mails, Flows e Agenda não existem na integração local; protocolo não tem semântica aprovada. Não promover a conclusão integral do módulo.

## Auditorias de gates de produto e produção · 2026-12-08

- [x] Auditoria read-only dos gates técnicos de produção (`task_83543f772d9a` / `ctx_01feda6af023`): concluiu que o MVP e o produto não podem ser chamados de prontos para produção. Evidência e lista priorizada preservadas em `artifacts/qa/2026-12-08-production-gates/production-gates-report.md`.
- [x] Auditoria read-only das decisões de produto (`task_7b68c141492e` / `ctx_cbda1dab8edc`): 17 decisões que bloqueiam código local e 11 decisões para uso real/produção, com estado, dependência e fontes, em `artifacts/qa/2026-12-08-production-gates/product-decisions-report.md`. BL-01/matriz e BL-02/identidade são os principais desbloqueios; nenhuma decisão foi tomada pelo coordenador.
- [x] Reconciliar tracking: o aceite de Saúde anteriormente marcado é agora descrito como aceite funcional parcial; aceite formal local fica aberto até QA-15/16/19 e itens parciais do roteiro ACC serem fechados.
- [x] Rebaixar a conclusão histórica de DEF-03: `logger:false` pertencia a snapshot anterior. O workspace atual tem logger estruturado/redaction e dois testes focais, incluídos em backend 38/38. `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md` recebeu adendo; QA-15 ponta a ponta continua pendente.
- [x] Corrigir referências incorretas no mapa de lacunas (DV-05/06/07/09/10/15) e registrar DV-18 (conflito interno CPB-10) e DV-19 (referência D-07/D-08 em Agendas), preservando os rótulos de divergência/pendência.
- [ ] Direção decidir as questões priorizadas no pacote antes de iniciar as fatias bloqueadas; owner técnico, política de identidade, permissões e arquitetura de produção seguem pendentes.
- [!] Incidente de runtime reportado pela execução inicial do worker: `docker compose -p doctorsale-mvp down`, tentativa de `docker volume rm doctorsale-mvp-pgdata` recusada por volume em uso, `docker system prune -f --volumes` liberou 1,537 GB sem escopo de projeto e novo `up --build` teve falha da migration 0006 antes de nova subida. Inspeção somente leitura às 03:18 UTC encontrou web/API/DB `Up` e saudáveis, migration finalizada com código 0 e volume presente. Integridade de dados/schema e identidade dos recursos removidos não puderam ser confirmadas; nenhuma recuperação ou limpeza adicional foi feita. Não usar o resultado anterior como aceite.
- [x] Revisão estática de segurança CTT-20 `task_5a99e05c0289`/`ctx_695a04fbd9a3`: sem vulnerabilidade explorável encontrada; dúvida sobre escopo de atividades/status/primeiro contato registrada sem inferir permissão ou semântica.
- [x] Auditoria corrigida `task_b9f29b5b9d0b`/`ctx_cd7f20c96c44`: CONV-05 depende de BL-01; nenhuma próxima fatia de produto aprovada foi considerada implementável sem decisão humana. CONV-11 permanece no gate já solicitado. Run `run_8c06d8510992` permanece aberto; sem commit, push, PR ou deploy.

## C-08 × CTT-21 · modal do cartão de contato · 2026-12-08

- [x] Alinhar o formulário ao modal do HTML preservado: ordem e campos, modo segmentado, grade responsiva, lembrete apenas interno, foco/teclado/fechamento e rodapé. Tasks `task_f0ff4e91caa6` / `ctx_09c9390ef097`; follow-up para subtítulo `task_c66290eef5e0` / `ctx_6f89e42e571f`. O nome do contato vem de `card.fullName` e é associado como descrição acessível, sem editar a referência.
- [x] Coordenador revisou fonte, QA reportado e captura; frontend build aprovado. Teste visual focal 68/68 nas larguras 1440×900, 760×900 e 390×844; focais de atividades 22/22. Evidências `docs/qa/CONTACT-ACTIVITIES-QA.md` e `artifacts/qa/2026-12-08-contact-activity-modal/`.
- [ ] CTT-21/C-08 seguem parciais: automação de canal permanece gated por BL-08/BL-10, permissão própria C-08 ainda não foi decidida, e atividades externas não foram implementadas nem simuladas como enviadas. Migration 0031 permanece somente no QA `doctorsale-c08-final`; Compose principal sem migration/restart.
- [ ] Run global continua aberto para demais fatias locais aprovadas e gates. Sem commit/push/PR ou deploy; Jira N/A.
- [x] Reconciliação GitHub read-only: `HEAD`, `origin/main` e `git ls-remote origin refs/heads/main` em `df75e95962545d382905c2c448c2264950f9cf36`. Alterações locais não commitadas/untracked permanecem fora do remoto; nenhum PR. Jira dispensado pela direção.

## Prontidão de produção · primeira rodada de correções locais · 2026-12-08

- [x] Auditoria técnica somente leitura `task_ed6c76f9701e` / `ctx_9b54378cedf2`: relatório P0/P1/P2 em `/tmp/claude-1000/s/969996350624/scratchpad/prontidao-producao-2026-12-08.md`. DEF-01/02/03 já corrigidos no código; gaps locais destacados incluem cookie em 401, `no-store`, logs não ignorados e CI; decisões sobre identidade, hash, retenção, hosting e RPO/RTO preservadas como gates.
- [x] Matriz de cobertura somente leitura `task_fb356a532615` / `ctx_74f04544aef1`: `/tmp/claude-1000/s/969996350624/scratchpad/matriz-requisitos-2026-12-08.md`. Corrigidas referências atuais no mapa para login, logout, presença, aceite, gerente, transferência, encerramento, empresas, atividades, histórico e Canais; CTT-20 reconciliado com E2E final 10/10/0 skips. Outras anotações NÃO VERIFICADO permanecem sem promoção.
- [x] Proteção Git local: adicionados ao `.gitignore` apenas `backend/server.js.log` e `frontend/vite.uiqa.log`; conteúdo não lido; `git check-ignore -v` confirmou ambos.
- [x] P1-01 (DEF-06): cookie apresentado com valor que não autentica é expirado no 401; sem cookie/vazio preserva resposta. Revisão do coordenador aceita após inspeção de `requireAuth`, handler, 3 unitários e 5 E2E em QA isolado: `task_35d90666d78c` / `ctx_14b28897be13`; typecheck, backend 41/41 e E2E junto a security 13/13 reportados. Limites: sem execução contra imagem antiga, sem revisão do tratamento de 401 no frontend e sem suíte integral `verify-local.sh`. Ver adendo em `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`.
- [x] P1-03 (parcial, item local de cache): `Cache-Control: no-store` em `/api/` via Nginx, com cabeçalhos de segurança preservados. Revisão do coordenador aceitou após inspeção da config e 5 E2E HTTP focais, security 8/8 e build frontend reportados em QA isolado: `task_36063ed61474` / `ctx_0d0a12fd31f6`. Teste de proxy em QA; hosting real não coberto.
- [x] Aceite técnico local das duas subfatias, sem declarar aceite global. P1-03 continua parcial: limite de requisições exige taxa decidida pela operação; HSTS exige hosting HTTPS. Não foram alterados dependências, permissões, algoritmo de senha, migrations, Compose principal, hosting, deployment, nem remotos. Backup/RPO/RTO, identidade e arquitetura continuam bloqueados por decisão específica.
- [x] P1-02: senha do login é lida sem trim; testes sintéticos confirmam `login_ok` só com valor exato (com e sem espaços) e `login_fail` com valores aparados/incorretos. Fonte e assertions revisadas pelo coordenador; typecheck, focais 3/3 e backend unitários 44/44 reportados (`task_bcd332b31dfc`, `task_ab91144863b0`, `task_9809b420ea15`). Sem E2E/stack/seed; política e senha só composta por espaços permanecem pendentes. Adendo em `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`.
- [ ] QA-15 executado em QA isolado (`task_075117912a72` / `ctx_96b68cc2d184`), mas não aceito: API logs, respostas de erro e logs JSON sem canário/CPF; Chrome DevTools registra URLs completas em erros 400/404 quando a busca GET inclui termo/CPF; respostas autorizadas 200/201 contêm o conteúdo do atendimento por necessidade funcional. Cobertura restante: erro 500/traces, roteiro QA-01..12 integral, auditoria QA-16 e rede completa QA-21. Relatório `/tmp/claude-1000/s/960062304862/scratchpad/qa15-relatorio.md`; stack sintético isolado `doctorsale-qa15-0812` permaneceu ativo, sem teardown. QA-15 e a regra de console/rede no roteiro são proposta técnica; não promovê-las a requisito aprovado. API atual usa GET para busca; qualquer migração de contrato aguarda decisão.


## Próxima cobertura modular · auditorias paralelas · 2026-12-08

- [x] Auditoria somente leitura PRD-01–PRD-12 (`task_ead0071d8ec5` / `ctx_2395aa1a7a40`), relatório `/tmp/claude-1000/s/428741167072/scratchpad/prd-01-12-auditoria-fatias.md`: os 12 itens são Validado na REC, mas nenhuma fatia é implementável sem decisões; o plano local exclui Produtos, BL-01/chaves de permissão pendentes, modelo/migration e defaults de estoque por aprovar; PRD-08 não tem entidade de pedido/orçamento para definir item em uso; fórmulas PRD-09–12 não especificadas. Nenhum código alterado. Não promover propostas/defaults por inferência.
- [x] Auditoria somente leitura LST-01–15 / DSP-01–12 (`task_7e3eb45cf322` / `ctx_d8c9f7abed92`), relatório `/tmp/claude-1000/s/097394142122/scratchpad/auditoria-listas-disparos-task_7e3eb45cf322.md`: nenhum módulo (tela/rota/tabela/permissão) implementado; CTT-14 é base sem filtro de público. Cortes em avaliação: CRUD de listas (permissão sem nome aprovado), contagem elegível (sem envio) e registro local de campanha (vocabulário de estado pendente). LST-03/04 dependem de Produtos; envio real, integração, custos e itens ➕ permanecem fora.
- [ ] Decisão de contrato de busca de contatos (POST body vs GET): pendente; pergunta ao usuário enviada devido à restrição do AGENTS.md sobre mudanças de API.
- [ ] Próxima ordem para incluir catálogo de Produtos no escopo de implementação exige decidir explicitamente escopo (plano local atual o exclui), permissões, migration/modelo, defaults de estoque e definição de item em uso.


## Busca de contatos · GET → POST · autorização 2026-12-08

- [x] Direção autorizou migrar busca para POST JSON e incluir as fatias de produção debatidas; propostas e semânticas não definidas continuam rotuladas.
- [x] Contrato atualizado antes da implementação em `docs/contracts/MVP-LOCAL-HTTP.md`: campos de busca no body, GET removido, resposta preservada; request body é conteúdo funcional, precisa de HTTPS em hosting e não deve ser registrado nem ecoado em erros. Critério QA ajustado em `docs/qa/MVP-LOCAL-ACCEPTANCE.md`, ainda marcado como roteiro proposto.
- [x] Backend/UI (`task_d915f5f3c3cd` / `ctx_1fe1ff822908`) e consumidores E2E/verificador (`task_5722b0359f60` / `ctx_f488c3a737bf`) migrados; revisão do coordenador confirmou rota POST, body estrito, GET removido e nenhuma chamada GET fora do teste negativo. Typecheck backend/frontend, build frontend e backend unitários 61/61 reportados; novo `backend/test/contact-search.test.ts` (17 testes).
- [x] Teste integrado aceito localmente: 16 arquivos E2E em série, 69 aprovados, 0 falhas finais e 3 skips declarados; stack isolado saudável, readiness 200, logs sem segredos/canários. Reruns documentados para frontend/dist antigo e marcador de persistência ausente. Relatório `docs/qa/CONTACT-SEARCH-POST-QA.md`; detalhes temporários em `/tmp/claude-1000/s/100288126170/scratchpad/qa-1208/`. Stack `doctorsale-contact-post-1208` permanece ativo para revisão.
- [ ] Descoberta externa de consumidores não disponível: chamada local `postman status` abriu o app desktop e não forneceu estado de CLI; `rg` identificou consumidores locais nos E2E, verificador Python, mockups de teste e UI. Não foi consultado Context Graph.


## Continuação · QA focal Produtos e Serviços · 2026-12-09

- [x] Corrigir e validar o recorte de Produtos/Serviços/Pagamentos/Descontos: migration 0035 para permissões explícitas do Master; correções de parâmetros da busca, defaults opcionais, números JSON e DELETE sem corpo; fixtures antigas alinhadas ao schema/assinatura atual e IDs de cenários independentes.
- [x] Evidência: backend typecheck/build, 125/125 testes backend; produtos 20/20; regras e simulador 24/24; E2E 1/1. QA isolado `doctorsale-prd-qa-20261209`, volume `doctorsale-prd-qa-20261209-pgdata`, encerrado sem apagar o volume. Ver `docs/qa/PRODUCTS-SERVICES-QA.md` e diretório `artifacts/qa/prd-products-20261209T130341Z-master/`.
- [x] Reconciliação task PRD `task_b2267a7263c0` / `ctx_ea56f0ae054e`: worker fez alterações em migration 0035 e fixture do teste, mas não executou QA. Coordenador confirmou que SHA256 da migration atual (`a4bb074f…`) é idêntico à cópia usada no overlay QA; fixture `products.test.ts` foi modificada em 10:26 e seu resultado focal foi gerado em 10:27 (20/20); suite backend completa gerada em 10:34 (125/125). Assim a evidência local cobre a migration e os testes registrados; não se atribui execução ao worker. Sem validação do volume principal.
- [ ] Produção global segue parcial: não validar hosting, integrações reais, backup/RPO/RTO, escala nem módulos com estados proposta/pendência/Em construção. Mantidos os gates; sem deploy/commit/push/PR.
- [x] Jira N/A por decisão da direção. GitHub/HEAD remoto historicamente em `df75e95962545d382905c2c448c2264950f9cf36`; este trabalho permanece local e não commitado. Orca Run `run_8c06d8510992` preservado; a execução atual foi coordenada localmente sem criar outro dispatch.

- [x] Incidente de ambiente documentado: uma invocação Compose sem `qa.env` apontou para `doctorsale-mvp-pgdata`; o serviço `migrate` iniciou e falhou antes da API. Container DB parado; não verificado se alguma migration aplicou. Schema/dados do volume principal permanecem incertos e não foram inspecionados nem alterados nesta retomada. Exige reconciliação antes de uso.


## Coordenação paralela de prontidão · 2026-12-09

- [x] Quatro Tasks Claude Haiku concluídas: cobertura modular `task_a2cb5af7c5ad` / `ctx_916667e28871`; segurança/backend `task_284cd1c1214c` / `ctx_8791cfec2759`; interface vs HTML `task_d6562172ca7e` / `ctx_64b43d7ed1d8`; operação/recuperação `task_84a3edb37deb` / `ctx_483b884a1243`. Specs e receipts em `artifacts/coordination/production-loop-20261209/`.
- [x] Revisão local confirmou bypasses em atribuição de perfil e de canal/fila/grupo/membros. Implementação local adota a decisão PRM-R6 e aditivo de menor privilégio em `DECISIONS-DELEGATED-2026-12-08.md`, sem reclassificar os rótulos das fontes do produto.
- [x] Auditoria operacional viu zero containers/redes principais e nove volumes DoctorSale; o volume principal existe, mas conteúdo/schema são desconhecidos. Não usar o volume como QA.
- [x] Auditoria independente `task_883c0607fe88` / `ctx_864836bd1fc6` concluiu: 3 caminhos confirmados de escalada em `/api/access/users` e `/api/access/groups`; 34/40 endpoints mutáveis passaram no recorte revisado. Hipóteses restantes incluem concorrência/sessão stale. Relatório recebido; não equivale a aceite da correção.
- [x] PRM-R6/escopo aceito tecnicamente em código/testes locais: `task_e0ce657068ce` / `ctx_4ff5ac6023b9` implementou política compartilhada chamada por `app.ts`; `task_bd21edd23538` / `ctx_1b797b9415f8` acrescentou 23 testes de rota com `buildApp` e pool sintético auditável. Coordenador revisou cenários e executou os dois focais: 38/38; `npm run typecheck` e `git diff --check` passaram. Limite: sem PostgreSQL real não há prova de RLS/rollback/advisory lock; suíte anterior cancelou 44 testes que exigem `DATABASE_URL`. Isso não é aceite de produção.
- [x] Preparação LST concluída em modo read-only: plano `task_d21b6ae6bfdd` / `ctx_f1c81b437532` e mapa de referência `task_a5e0fc33f447` / `ctx_194ac3ff1ba1`. Pacote/errata/manifesto em `docs/readiness/2026-12-09-lists-intelligent/`. O plano é rascunho; corrige-se antes de implementar porque pedido/PDF estão gated e `campaigns` não existe.
- [x] Preparação DSP read-only concluída: plano `task_0fc5c048229e` / `ctx_4a0dcf577335` e mapa visual `task_3979015b23a1` / `ctx_644345d06fa7`; o plano foi publicado inadvertidamente pelo worker em [artifact Claude](https://claude.ai/artifact/CNxkWhnYRContWi9mEoViF), apesar da proibição. Não aceito como contrato; incidente externo registrado para reconciliação. Nenhuma ação de remoção/publicação foi feita pelo coordenador.
- [ ] Ciclo backend LST/DSP local entregue no follow-up `task_c990f0e8eb3d` / `ctx_4f9fe86a3f93`: migrations 0036–0037, rotas de listas/campanhas, rascunho versionado, duplicação, agendamento manual como metadado, simulação com candidatos `simulated_not_sent`, cooldown local, destinatários com PII minimizada e métricas de entrega indisponíveis. Evidência de QA e hashes em `artifacts/qa/dsp-lst-local-20261209/`: typecheck, focal 57/57, suíte 220/220 sem falhas/cancelamentos/skips, migrations 0001–0037 manifestadas. Logs históricos de 203 testes (159 pass/44 cancelados) permanecem separados e não sustentam a execução atual. Revisão independente `task_2b43f3a4b9e1` / `ctx_227318e86314` concluiu “aceitável com pendências (backend focal)”; identificou defesa de profundidade do trigger, semântica de status, idempotência, leitura de listas, testes de concorrência e lacunas documentais em `artifacts/coordination/production-loop-20261209/dsp-lst-review.md`. Correções delegadas a `task_81110744c104` / `ctx_dbf876ab3b5d`, com migration 0039 após a Chat 0038. UI segue em `task_504cbde0a543` / `ctx_1957d368f508`; landpage, pedido, PDF, exportação, integração e gates continuam incompletos.
- [ ] Deploy e integrações reais continuam fora de autorização. Incidente do volume principal requer reconciliação controlada; workers não podem acessar o volume. Prontidão global continua parcial até correções/gates e validação completa.

## Flows · continuação QA backend e handoff UI · 2026-12-09

- [x] QA de backend em PostgreSQL 16 descartável/tmpfs: migrations `0001`–`0041`, seed sintética e `backend/test/flows.test.ts` **14/14**. Testes cobrem filtro `contactId` e interseção com tenant/visibilidade, erro para UUID inválido e `contact.read` obrigatório. Manifesto `artifacts/qa/contact-flow-association-local-20261209-r5/MANIFEST.sha256` validado; HTML de referência manteve SHA-256 antes/depois; container e diretório temporário de segredos removidos. Nenhum provedor externo chamado.
- [x] Correção de fixtures: `LoginThrottleStore` passou a requerer chave também nos testes de integração que constroem `AppConfig` manualmente; chaves sintéticas de teste foram adicionadas em Flows, Produtos, DSP/LST e Chat, sem fallback no runtime. Expectativa do filtro `scope=group` corrigida para refletir dois flows visíveis via responsável pertencente ao grupo Equipe.
- [ ] UI Flows segue parcial. Task `task_424327bbcad5` / Dispatch `ctx_9ee573c7ff8a` reportou build/typecheck e QA parcial em `artifacts/qa/flows-ui-local-20261209/REPORT.md`; ainda faltaram inspeção 390×844, paginação observada com `hasMore=true`, jornadas completas de formulários e teste de atribuições/C-14.
- [x] Follow-up 1 encerrou parcialmente (Task `task_301a9dadb169` / Dispatch `ctx_08ec68a401c8`; `artifacts/qa/flows-ui-local-20261209/REPORT-followup.md`): demonstrou paginação e jornadas centrais, mas não cobriu tarefas, conflito `expectedVersion`, perfis limitados, erro de API, filtros/quadro e teclado/foco. Sem aceite do módulo.
- [ ] Follow-up 2 enviado ao mesmo worker no Run `run_8c06d8510992`: Task `task_fa6d6b07b2f4` / Dispatch `ctx_3ec6fac2ebe4`, terminal `term_830692b2-fe67-4919-a0fe-5a1073442b40`; spec `artifacts/coordination/production-loop-20261209/specs/flows-ui-followup-round2.md`. Aditivo `flows-ui-followup-flw21-addendum.md` (message `msg_ab07ad7775d9`) adiciona requisito aplicado Cards/Lista/Calendário conforme HTML. Escopo frontend e QA Flows; revisar diff/evidências quando Orca reportar settlement.
- [ ] Não iniciar Dashboard Vendas/Flows antes de aceitar Flows, conforme aditivo local DSB. Dashboards Business ainda precisa implementação; Dashboard Saúde continua gate separado.
- Produto e prontidão de produção continuam parciais. Nenhum commit/push/PR/deploy; integração real, dados reais e o volume principal seguem fora do escopo. Jira N/A por decisão da direção.

## Limite distribuído de login · aceite local · 2026-12-09

- [x] Coordenador aceitou tecnicamente a Task `task_20468e7aba78` / Dispatch `ctx_f4a93e23a50e`. A reconciliação documentada em `artifacts/coordination/production-loop-20261209/reviews/login-throttle-coordinator-acceptance.md` aplica A11/A12: o pedido original de exatamente cinco verificações concorrentes foi supersedido; requisito atual limita falhas confirmadas a cinco por janela e verificações ativas a uma por chave. Respostas `429 busy` concorrentes não contam falha.
- [x] Evidência local final: manifesto `artifacts/qa/login-throttle-distributed-local-20261209/SHA256SUMS` íntegro; PostgreSQL focal 8/8; suíte backend final 313/313, 0 falhas/cancelamentos/skips; migrations fresh e upgrade até 0041; db-checks 64/64; typecheck/build; ensaio entre dois processos. O TAP final resolve a nota obsoleta do relatório do worker que mantinha a suíte global como pendente.
- [ ] Limite do aceite: não valida hosting, limite por IP/origem confiável, segredo/rotação em produção, backups/retention, gates GATE-02/04, P-05, owner técnico, identidade ou política de senha. Sem deploy, integrações reais, commit, push ou PR; volume principal continua fora de QA.

## Hardening fail-closed do Compose local · 2026-12-09

- [x] Revisão da configuração revelou defaults de Compose para projeto, porta, volume e imagens que podiam reutilizar recursos existentes, inclusive `doctorsale-mvp-pgdata`, cujo conteúdo/schema segue desconhecido. Corrigidos `compose.yaml` (cinco valores obrigatórios), `.env.example` e export do projeto QA em `scripts/verify-local.sh`; README agora preserva o histórico como histórico e bloqueia operação do stack principal antes da reconciliação.
- [x] Verificações read-only de configuração: Compose recusou quando os valores obrigatórios estavam ausentes e renderizou com identificadores/imagens QA explícitos; `sh -n scripts/verify-local.sh scripts/local-secrets.sh`, `git diff --check` passaram. Hash do mockup permaneceu `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
- [x] Auditoria read-only de empacotamento/recovery concluída pela Task `task_28de6cfdab57` / Dispatch `ctx_3698df1f5360` (Claude Haiku 4.5); relatório `artifacts/coordination/production-loop-20261209/reviews/production-packaging-readiness-current.md`. Sem achados críticos locais; apropriado para desenvolvimento/QA isolado, não para release de produção. Dezoito gates de infraestrutura, identidade, operação, compliance e produto permanecem abertos. Limitações: não executou runtime nem inspecionou volume principal.

## Reconciliação de gates e ambiente · 2026-12-09

- [x] Snapshot atual complementar à auditoria de 2026-12-08 em `docs/readiness/2026-12-09-production-gates-reconciliation/`: login distribuído e `PUBLIC_ORIGIN` foram aceitos tecnicamente só local; GATE-02/04 de produção, identidade, hosting, owner, P-05, retenção, backup/restore e demais gates seguem abertos.
- [x] Docker metadata read-only às 16:52 UTC: nenhum container com label `com.docker.compose.project=doctorsale-mvp`, nenhuma entrada desse projeto em `docker compose ls`; volume `doctorsale-mvp-pgdata` existe, criado 2026-12-08T00:13:32-03:00, labels de Compose confirmadas. Sem mount/read/cópia/conteúdo ou operação do volume; integridade e backup permanecem desconhecidos.
- [x] Git `HEAD` e `origin/main`: `df75e95962545d382905c2c448c2264950f9cf36`; busca GitHub de PRs abertos no repositório não retornou resultados. Sem commit/push/PR/deploy nesta rodada; Jira N/A conforme direção.
- [ ] Run `run_8c06d8510992` ainda requer reconciliação: UI Flows Task `task_fa6d6b07b2f4` / Dispatch `ctx_3ec6fac2ebe4` segue ativa; contrato inicial DSB Task `task_0dd7416bf738` / Dispatch `ctx_8b2aa9ee514b` foi entregue, mas devolvido com correções pelo follow-up `task_83fb526b3a12` / Dispatch `ctx_c95173cb2d41`. A revisão de empacotamento está concluída; revisar relatório/diff antes de aceitar.

## Reconciliação de workers e revisão DSB · 2026-12-09 14:32-03

- [x] Auditoria read-only terminou: `task_379e69e7cbfc` / `ctx_929bc3a9780d`, relatório `artifacts/coordination/production-loop-20261209/reviews/approved-module-gap-audit.md`. Mantida como draft: o sumário declara 42 requisitos e também 224 requisitos/13 módulos; essa inconsistência exige correção e auditoria das contagens antes de aprovar a priorização anexa.
- [ ] DSB backend entregue em `task_bddc3f6ce645` / `ctx_08b76a65e8a6`; build passou no workspace, mas revisão estática encontrou bloqueios de migration, contrato, parâmetros SQL e cobertura. Não aceitar até QA descartável demonstrar os endpoints. Follow-up corretivo `task_f68c605a2ba3` / `ctx_882c095f0464` está ativo, Claude Haiku 4.5.
- [ ] Flows follow-up ativo `task_3aa44f41b596` / `ctx_cf545e1a30cd`, Claude Haiku 4.5. Escopo implementa o item global Minhas Tarefas e demonstra ausência de valores com `flow.value.view` apenas em ambiente de QA descartável.
- Task duplicada DSB `task_3ac29c97f958` cancelada antes de dispatch. Tentativa de follow-up Flows com Codex (`task_4ebf41ca72ac`) parada; permanece blocked no Orca, substituída pela Task `task_3aa44f41b596`.
- [ ] Task read-only para corrigir os totais/matriz da auditoria: `task_9379b3e87ce8` / `ctx_7b43db335223`, spec `artifacts/coordination/production-loop-20261209/specs/approved-module-audit-reconciliation.md`.
- Próxima ação: verificar os três Dispatches ativos por mensagem Orca, revisar diffs/logs/hashes, corrigir relatórios e atualizar handoff. Sem commit/push/PR/deploy; Jira N/A.
- [ ] Estado após novas checagens: DSB runtime QA `task_a35eeccb2112` / `ctx_d054fe0d3c0c`; Flows UI/perm QA `task_68dcab1d789a` / `ctx_0d3b97e036b8`; correção da auditoria `task_da75e3e78db2` / `ctx_3cbde4b5c6d7`. Todos Claude Haiku 4.5 ativos; specs no diretório de coordenação.
- [ ] Entregas anteriores ainda não aceitas: DSB `task_f68c605a2ba3` tem build confirmado, mas manifest/checksum, logs de suite/DB e QA real incompletos; Flows `task_3aa44f41b596` implementou menu, mas a confirmação de permissão ficou estática e sem browser/capturas. A revisão da auditoria continua DRAFT por afirmações sem suporte e propostas tratadas como aprovadas.
- [x] Task `task_da75e3e78db2` corrigiu a primeira divergência da auditoria; manifesto válido confirmado em execução a partir do diretório `reviews/`. A inspeção ainda encontrou cobertura UI desatualizada (Flows/LST/DSP descritos como sem UI) e percentuais sem cálculo confiável.
- [ ] Reconciliação atual: DSB QA runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c`, Flows browser/permission QA `task_68dcab1d789a` / `ctx_0d3b97e036b8` e correção factual da auditoria `task_93ee476d9fb2` / `ctx_11ae8fb33dd4` ativos com Claude Haiku 4.5.
- Auditoria de módulos continua DRAFT e não será usada como aceite de produto; validação por evidência do workspace segue pendente.

## Continuação coordenada · 2026-12-09

- [x] Aceite limitado da leitura de Minhas tarefas: Task `task_dffa5c226c43` / Dispatch `ctx_a1a2b8fd589e`; relatório `artifacts/qa/flows-task-read-permission-20261209/REPORT.md`; manifesto validado a partir da raiz. Resultado: testes focais 11/11, API 10/10 e navegador 20/20; leitura via `flow.view`, mutações ainda exigem `flow.task.manage`. Flows como módulo permanece parcial.
- [ ] DSP: Task `task_c745badb5e1a` / Dispatch `ctx_41a46640e527`; API e interface de buckets/busca implementadas em andamento, 92/92 testes focais e frontend typecheck/build reportados aprovados. Suíte completa retornou exit 1 (359: 320 PASS, 32 cancelados, 7 ignorados); browser/manifesto seguem pendentes. O coordenador negou uma permissão para substituir temporariamente `backend/src/dsp-lst.ts` no worktree compartilhado durante comparação de baseline.
- [ ] Menu responsivo: Task `task_741284cc15cd` / Dispatch `ctx_67ec4fd53b91`, indicador de permissão negada. Análise de 15 cenários está em 10 PASS; os cinco casos em 760 px montaram o sidebar na classe expandida e não comprovam o estado compacto pedido. Evidência precisa ser refeita ou a decisão de breakpoint relatada com fidelidade.
- [ ] DSB runtime: Task `task_a35eeccb2112` / Dispatch `ctx_d054fe0d3c0c` segue ativa. Corrigido `email_type` inválido na fixture; o arquivo focal ainda reporta 7/32 PASS e 25 FAIL, suíte completa recente 327 PASS/25 FAIL. Coordenador pediu falhas individuais, correção dentro do escopo e novo exit 0; sem aceite.
- Git: HEAD e `origin/main` permanecem `df75e95962545d382905c2c448c2264950f9cf36`; alterações locais não commitadas. GitHub sem PR criado; Jira N/A conforme decisão da direção. Sem deploy, integração real ou uso de dados reais.

## Reconciliação de QA local · 2026-12-09 15:52-03

- [x] FLW-01: Task `task_5a873d2e5fdc` / Dispatch `ctx_1d9305211ef3` corrigiu abas Oportunidades/Processos/Minhas tarefas e navegação. Focal 9/9, navegador 35/35, API de isolamento 6/6, typecheck/build exit 0; manifesto 30/30 validado a partir da raiz. Isso não completa Flows.
- [x] CHT-01: Task `task_a66a70a763b8` / Dispatch `ctx_f6deb3eb0d76` substituiu os relatórios antigos com QA real de navegador. API 23/23; UI sem falhas nos cenários executados, B09 depende de recarga, cinco cenários não rodaram; manifesto 30/30 validado no diretório do pacote. Chat segue parcial.
- [x] Indicador de menu LST/DSP: Task `task_741284cc15cd` / Dispatch `ctx_67ec4fd53b91`, 15/15 cenários, respostas API por perfil, 9 testes de UI, typecheck/build exit 0 e manifesto 38/38. A reprovação AUTHZ-02 do QA anterior não se reproduziu no build atual: o menu bloqueia as duas opções e mostra indicador. Só a apresentação do bloqueio foi aceita; não fecha os módulos. Overflow interno da faixa no mobile permanece como observação.
- [ ] DSP-03: Task `task_c745badb5e1a` / Dispatch `ctx_41a46640e527` encerrou com outcome `failed`; o escopo focal teve 92/92, API 9/9, navegador 16/16, typecheck/build exit 0 e manifesto 27/27, mas a suíte backend completa saiu com exit 1, associada a falhas DSB. Sem aceite até resolução e execução global verde.
- [ ] DSB runtime: Task `task_a35eeccb2112` / Dispatch `ctx_d054fe0d3c0c` é o único worker ativo. Teste focal isolado agora registra 17/32 PASS, 15 FAIL; dados de attendance/series retornam 500, conversão passa 6/6. Suíte completa: 337 pass, 15 fail, exit 1. Revisão estática encontrou provável offset entre `visibility(..., 3)` e `baseParams` (`orgId` em `$1`, visibilidade em `$2–$6`); coordenador enviou correção solicitada para ambas as rotas, a confirmar em QA. Nenhum aceite.
- [ ] QA cruzado: por engano uma rodada de login/logout sintético do menu ocorreu na aba do stack `doctorsale-c08-final`, porta 18282. Sem mudança intencional em containers, volume ou dados. Uma consulta agregada somente leitura de 10 minutos encontrou 5 `login_ok`, 4 `logout`, 5 sessões recentes e 1 ativa; os registros não puderam ser atribuídos ao evento. Não houve revogação nem limpeza. Aviso enviado ao dispatch proprietário `ctx_6f89e42e571f`; follow-up `task_bc04dd809b3c` não acessou o banco, então a atribuição permanece aberta.
- [x] GitHub/Orca reconciliados: `HEAD` e `origin/main` em `df75e95962545d382905c2c448c2264950f9cf36`; nenhum PR aberto; Run `run_8c06d8510992` com DSB ativo. Sem commit, push, PR ou deploy. Jira N/A.
- Prontidão global permanece parcial; integrações reais, hosting/identidade, retenção, TLS/proxy, backup/restore, módulos incompletos e estado do volume principal não foram comprovados.


## Continuação coordenada · 2026-12-09 16:06-03

- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c`: 15 respostas 500 em attendance/series, hipótese de bind offset ainda precisa ser provada pela execução e suíte completa.
- [ ] LST paginação `task_7ecd15d60061` / `ctx_6f67e3cef4bb`, Claude Haiku 4.5: API `hasMore`, UI e testes de limites/filtros/tenant. Ativo; sem aceite; PostgreSQL e browser ainda não executados no primeiro relato.
- [ ] CTT-01/02/08 drawer visual `task_751283b4453d` / `ctx_835c16c1cd48`, Claude Haiku 4.5: comparação local com HTML preservado, desktop e edição móvel; mudanças de frontend apenas para diferenças comprovadas. Ativo; sem aceite.
- [ ] Rever diffs, execução focal, typecheck/build, capturas e manifestos de cada entrega; manter produto e produção parciais até evidência integral. Sem deploy/publicação/integração real/commit/push/PR; Jira N/A.

## Reconciliação atual do ciclo · 2026-12-09 16:22-03

- [x] LST paginação `task_7ecd15d60061` / `ctx_6f67e3cef4bb` aceita somente na fatia após PostgreSQL tmpfs 97/97 e browser 2/2; evidências `artifacts/qa/lst-pagination-20261209/`. O módulo LST completo segue parcial.
- [ ] CTT follow-up `task_a2ac9924d748` / `ctx_68cfe643517d`: teste 3/3, aria-labels e manifesto SHA256 válidos; revisão visual mostrou o drawer aberto nas duas capturas desktop, então não foi aceito. Correção `task_fa5579d0d247` / `ctx_d0b36d915880` ativa.
- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` segue ativo, sem aceite; falhas attendance/series e suíte completa aguardam resolução comprovada.
- Produto e produção continuam parciais. Sem deploy, publicação, integração real, dados reais, commit, push ou PR. Jira N/A. Volume principal fora do QA.

## Próxima cobertura CTT · 2026-12-09 16:27-03

- [x] Estados lista/cards: quatro capturas (desktop/mobile) inspecionadas pelo coordenador sem drawer; Chrome/Node 22 3/3; manifesto SHA256 válido. Aceite somente da lista/cards, não do módulo CTT.
- [ ] Drawer, edição móvel, teclado/foco e estado vazio permanecem sem evidência na rodada atual. Follow-up Orca `task_7e6fe9268ead` / `ctx_f26e3a981cae` ativo, sem backend ou integração.
- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` ativo e sem aceite; app e readiness continuam parciais.

## Continuação coordenada · 2026-12-09 16:38-03

- [ ] Produtos: bug de unidade confirmado por inspeção do componente. Estado do input guarda centavos e o submit multiplica novamente, então R$ 100,00 pode virar 1.000.000 centavos. Worker `task_797196bf9709` / Dispatch `ctx_892e75c88330` iniciado no Run `run_8c06d8510992`; aceite depende de create/edit via UI mockada, build/typecheck, diff restrito e revisão dos artefatos/hashes.
- [ ] CTT follow-up `task_d49f6b1fe971` / `ctx_25c86ba6a62d` encerrou com asserts reais do drawer conforme relato; estado vazio e edição móvel continuam sem cobertura segundo o próprio relatório. Não aceitar módulo completo.
- [ ] DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` permanece sem settlement verificável; Orca retorna liveness unverifiable e terminal ativo. QA e prontidão global seguem parciais.
- GitHub/Git reconciliados: branch main local e remota em `df75e95962545d382905c2c448c2264950f9cf36`, sem PR; mudanças locais não commitadas. Jira N/A. HTML de referência SHA256 esperado. Sem deploy, publicação, integrações ou dados reais.

## Revisão CTT de navegador · 2026-12-09

- [ ] Auditoria da suíte reportada 6/6 encontrou falso positivo: CTT-08 confirma callback sem verificar `.contact-drawer`; testes usam seletor inválido `.pnl.drawer`; relato de drawer não implementado contradiz o JSX/CSS existente. Não aceitar drawer/keyboard com essa evidência.
- [ ] Follow-up `task_d49f6b1fe971` / `ctx_25c86ba6a62d` ativo: asserts de DOM corretos, fechar por Escape/X, editar contato em 390×844 via PATCH sintético e estado vazio; manifestos/relatório/capturas revistos antes de aceite.
- [ ] DSB runtime `task_a35eeccb2112` / `ctx_d054fe0d3c0c` ativo, sem aceite; módulos e prontidão global parciais.

## Handoff após dispatch · 2026-12-09 16:38-03

- [ ] Produtos: `frontend/src/Products.tsx` converte o preço para centavos no input e volta a multiplicar por 100 no envio. Task `task_797196bf9709` / Dispatch `ctx_892e75c88330` está pronta no Run `run_8c06d8510992`; revisão de create/edit, teste de UI mockada, build e evidências ainda pendentes.
- [ ] CTT `task_d49f6b1fe971` / `ctx_25c86ba6a62d` reportou correção de assertions do drawer/teclado; edição móvel e estado vazio continuam sem cobertura. Sem aceite integral.
- [ ] DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` retorna `ready`, `liveness=unverifiable`, terminal ativo; aguardar settlement sem inferi-lo.
- GitHub main e HEAD local conferidos iguais em `df75e95962545d382905c2c448c2264950f9cf36`; sem PR/commit/push. Jira N/A. Mockup imutável com hash esperado. Produção global parcial, sem deploy/publicação/integrações reais/dados reais.

## Follow-up de Produtos · 2026-12-09 16:43-03

- [ ] Correção de centavos: `task_797196bf9709` reportou UI 2/2 em duas execuções, typecheck e build; diff de source confere. Hashes de arquivos fonte/teste conferem, mas o manifesto não valida por ter bases relativas mistas. Não aceitar a fatia até normalizar caminhos e repetir `sha256sum -c` da raiz.
- [ ] A revisão confirmou famílias dependentes do filtro externo e alerta de sucesso apagado pelo `loadAllData()`. Follow-up `task_bf29d80c742d` / `ctx_0034871061c3` pronto para corrigir os dois fluxos e acrescentar regressões; API sintética apenas.
- [ ] DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` permanece sem settlement verificável. Produto/prontidão global parciais; sem commit, push, PR, deploy ou integração real.

## QA CTT em paralelo · 2026-12-09 16:45-03

- [ ] Teste CTT anterior cobre drawer aberto/fechado, mas não busca vazia nem edição móvel. Componente implementa formulário/PATCH; mock de busca usa `query`, ao passo que o frontend envia `q`. O cenário de filtragem anterior não comprova o contrato real.
- [ ] Follow-up `task_7e2368a2b06b` / `ctx_bd015a59bba0` pronto: cobrir string sem resultados e editar/salvar nome sintético em viewport 390×844; ajustar somente mock/fluxo local e corrigir frontend apenas se o cenário provar defeito. SHA256 e evidência em pacote novo.
- [ ] Produtos `task_bf29d80c742d` e DSB `task_a35eeccb2112` também seguem pendentes; não declarar prontidão global.

## Aceite funcional focal — Produtos · 2026-12-09 16:47-03

- [x] Frontend create/edit Produtos aceita nesta fatia: UI mockada 2/2 sem skips, payloads 12345 e 29 centavos, categoria/família corretas com filtro externo em “Todas categorias”, banner persiste e pode ser fechado. Typecheck/build reportados exit 0; manifesto SHA256 14/14 conferido da raiz; referência HTML intacta. Evidência `artifacts/qa/products-price-ui-20261209/`.
- [ ] Limites do aceite: não prova API real, aparência visual, pagamentos/descontos ou o módulo inteiro. Módulo e prontidão global parciais.
- [ ] CTT busca vazia/edição móvel `task_7e2368a2b06b` / `ctx_bd015a59bba0`; DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` sem settlement verificável.

## Revisão CTT/Flows e QA visual · 2026-12-09 16:53-03

- [x] CTT UI/mock: 8/8 reported; assertions e manifest SHA256 15/15 revisados, cinco screenshots desktop/mobile inspecionados e sem defeito visual identificado na fatia. Nenhuma chamada API real, semântica backend nem campos alternativos provados. CTT como módulo continua parcial.
- [ ] Flows: API visual/UI reportada na continuação, mas `continuation4` não prova leitura de valueCents: Flow ID no setup ficou `null`, retorno Master sem item e teste limitado sem item é vacuamente verde. 403 de POST/PATCH é evidência válida somente de escrita. Reexecutar GET limitado/Master com fixture confirmada e asserções que falham quando ID/flow faltam.
- [ ] QA visual Produtos `task_7c0f2fbbca11` / `ctx_a0d0d03aec7a` pronto; DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` segue sem settlement verificável. Nenhum commit/push/PR/deploy.

## Diagnóstico DSB · 2026-12-09 16:55-03

- DSB worker aguarda 18382; `ss` read-only confirma sem listener nessa porta. Único container relacionado encontrado é `dsb-qa-final-db-1` healthy em 18384; não conectei nem inspecionei conteúdo/volume, e ownership não foi estabelecido.
- Enviado `msg_e781c0d3592b` ao dispatch `ctx_d054fe0d3c0c` com a discrepância e orientação para confirmar seu próprio recurso antes de prosseguir; sem mudança de infraestrutura, sem cleanup. Não inferir conclusão nem autorização para usar o container observado.
- QA visual Produtos `task_7c0f2fbbca11` / `ctx_a0d0d03aec7a` está live. Objetivo global permanece ACTIVE/parcial.

## Reconciliação de workers · 2026-12-09 17:07-03

- [ ] Produtos: follow-up visual `task_81c39794c783` / `ctx_db8e3fbae9c5`, Claude Haiku 5.5, ativo. Corrigir CSS, drawer PRD-03/MK-90 e revisar suporte existente para foto; não inventar persistência/API. Sem aceite.
- [ ] Flows: `task_59897b4394db` / `ctx_b58e676236fb`, Claude Haiku 5.5, ativo. Jornadas click-a-click de criação, edição, etapa/checklist, encerramento, tarefas, permissões e viewport móvel; somente interface/testes.
- [ ] Chat Interno: `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` está `ready/live`, porém `activity=blocked`, aguardando escolha interativa no terminal Claude (“Resume from summary”). O Orca informou que mensagem não responde ao prompt; precisa de ação humana no terminal para retomar. A validação de erros não começou.
- [ ] DSB: `task_a35eeccb2112` / `ctx_d054fe0d3c0c` permanece `ready/live`; investigar/validar as falhas de runtime descritas acima. DSP-03 segue sem aceite enquanto a suíte completa falha.
- Conflito de escopo CHT-01: `recursos-e-configuracoes.md` valida texto, áudio, arquivos, fotos, imagens e vídeos; o contrato local `LOCAL-INTERNAL-CHAT.md` exclui mídia e limita a texto. Sem storage/retention aprovado, mídia não foi inventada e permanece gap aberto.
- HEAD local e `origin/main` conferidos como `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list --state open` retornou vazio. HTML preservado com SHA256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Jira N/A por decisão da direção; sem commit/push/PR/deploy. Produção global parcial.

## Revisão Products e próximo ciclo · 2026-12-09 17:09-03

- Produtos `task_81c39794c783` / `ctx_db8e3fbae9c5` terminou, mas não foi aceito integralmente. Relatório indica 4/4 no teste novo e manifest válido; inspeção direta encontrou o layout mobile da foto quebrado, e o worker relata dois testes antigos incompatíveis após a mudança.
- Revisão de requisitos confirmou gaps de produto não resolvidos: SKU não obrigatório/único conforme PRD-03; API PUT não persiste todos os campos do cadastro; as abas Categoria, Pagamento, Descontos, Simulador e Cross-sell continuam sem CSS. Follow-up `task_69d03832d39c` / `ctx_a7c6ad1906d0` ativo para contrato API, backend, UI, regressões e evidência. Foto continua gated por storage/API não definidos.
- Flows `task_59897b4394db` / `ctx_b58e676236fb` e DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c` seguem ativos. Chat `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` está live, porém bloqueado no prompt Claude “Resume from summary”; requer ação humana no terminal do worker.
- CHT-01: requisito de produto lista mídia; contrato `LOCAL-INTERNAL-CHAT.md` limita texto. Preservado como conflito/gate sem inventar storage.
- GitHub/Git reconciliados: HEAD e origin/main `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list` vazio. Jira dispensado por decisão. HTML SHA esperado preservado. Sem commit/push/PR/deploy. Objetivo de produção permanece parcial.

## Reconciliação após retorno dos workers · 2026-12-09 17:18-03

- [x] Flows UI `task_59897b4394db` / `ctx_b58e676236fb`: o check Orca reportou `worker_done`. Relatório informa browser 22/22 com fixture sintética (desktop/mobile), build scratch e typecheck, regressão focal 11/11. Diff revisado: erro de lista elimina itens e `hasMore` obsoletos. Aceite limitado à lista e à UI exercitada; integração backend real e módulo completo seguem pendentes. Pacote `artifacts/qa/flows-ui-validation-20261209/`.
- [ ] Follow-up Flows quadro/linha do tempo `task_9db8d8d94b8f`: Claude atingiu limite; stop confirmado em `ctx_ae1897645d0f`. Retry da mesma Task, sem duplicar, iniciado com Codex em `ctx_c75a91844eeb` (ready).
- [ ] Produtos PRD `task_69d03832d39c`: Claude atingiu limite; stop confirmado em `ctx_a7c6ad1906d0`. Retry da mesma Task com Codex iniciado em `ctx_fc0629f692a3` (ready). Há alterações parciais no workspace: `Products.tsx` teve splice e tsc reportado, mas atualização dos testes interrompeu com assert e a task não foi aceita. Instrução aplicada no retry distingue SKU obrigatório para produto (PRD-03), opcional para serviço, único por tenant quando preenchido.
- [x] Corrigida a decisão local contraditória: `DECISIONS-DELEGATED-2026-12-08.md` agora alinha SKU de produto ao requisito aprovado e preserva opcionalidade de serviço; nenhum rótulo da fonte normativa foi alterado.
- [ ] DSB e Chat: sem retorno novo neste check; prevalece o último estado registrado em 17:09-03. Não inferir liveness ou settlement atual.
- Run `run_8c06d8510992`; HEAD/origin-main e PR foram verificados pela última vez às 17:09-03; Jira N/A por decisão. Pacote Flows usa manifest relativo a `evidence/` conforme relatório; sem novo aceite global, commit/push/deploy ou uso do volume principal.

## Revisão de estado de erro Flows · 2026-12-09 17:29-03

- [ ] Follow-up `task_9db8d8d94b8f` / `ctx_c75a91844eeb`: arquivo de E2E atual registra 32/32 (0 falhas/0 skips) na fixture; build/typecheck scratch também existem. Coordenador inspecionou capturas desktop/mobile do erro e identificou que a UI ainda mostra zero real quando a query falha (`0 em aberto`, `0 flows`, “Nenhum flow nesta etapa”) apesar de limpar os antigos. Isso não é um estado de dados válido.
- [ ] Mensagem `msg_3c5c62655bf4` enviada ao dispatch para renderizar contagens como indisponíveis durante erro, esconder empty-state, preservar retry, acrescentar assertions desktop/mobile e atualizar evidências. Aguardando nova execução completa, report e manifesto; sem aceite até revisão.
- Produtos `task_69d03832d39c` / `ctx_fc0629f692a3`: ainda sem report final; outputs mostram typechecks backend/frontend com exit 0. O resultado/exit do teste puro de SKU está truncado nesta leitura e não será presumido. CRUD/API integrado, UI, testes completos, capturas e manifesto seguem para revisão.
- Ambos os workers estavam `live` no último `worker-read`. DSB/Chat não revalidados nesta transição. Produção global parcial; sem commit/push/PR/deploy, dados reais ou uso do volume principal.

## Reconciliação coordenada · 2026-12-09 17:35-03

- Flows follow-up `task_9db8d8d94b8f` / `ctx_c75a91844eeb`: aceite focal. Código limpa estado obsoleto em quadro/timeline; browser E2E 32/32, typecheck e build scratch aprovados; manifesto 44/44 validado. Capturas desktop/mobile mostram contagem indisponível e ausência de cards/dados/totais falsos após falha, com retry. Limite: fixture em memória, sem prova de integração runtime/backend real. Evidências em `artifacts/qa/flows-stale-error-followup-20261209/`.
- Chat Interno browser QA `task_83b2e108a8a3`: Task `completed`; manifesto validado; browser sintético e API 23/23 registrados. NOT RUN: UI para 500/401/rede, conflito 409, paginação e notificações. Duas sessões não recebem atualização em tempo real; recarga é necessária conforme contrato local. Task separada `task_7966cd32e5a6` / `ctx_c8ff0e9cb20b` segue dispatch ativo, parado em prompt humano; instrução `msg_a3baf965dd40` está retida pelo Orca, portanto nenhum resultado novo.
- Produtos `task_69d03832d39c` / `ctx_fc0629f692a3`: ativa. Registro disponível: typechecks aprovados e validação pura 16/16; browser/build e API de integração seguem sem fechamento. Mensagem `msg_1c2b42511115` pediu conclusão após liberação do navegador. PRD-05 é aprovado para arquivos sintéticos em volume privado local, mas falta implementação de API/UI; dados reais/produção continuam gated.
- DSB `task_a35eeccb2112` / `ctx_d054fe0d3c0c`: dispatch permanece pendente, liveness não verificável e propriedade do PostgreSQL incerta. Não houve acesso ou mutação ao volume principal ou recurso de terceiro.
- Estado de sistemas: Run `run_8c06d8510992`; HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`; sem commit, push, PR ou deploy; Jira N/A; mockup SHA esperado. Arquivos locais de produto permanecem não commitados. Prontidão global permanece parcial.
- Próxima ação: fechar Products com evidência revisada, destravar Chat somente após saída do prompt, resolver o estado de propriedade do DSB e continuar a implementação de módulos aprovados.

## Revisão do Products e retry DSB · 2026-12-09 17:50-03

- `task_69d03832d39c` / `ctx_fc0629f692a3`: `worker_done` succeeded; coordenador aceitou somente o escopo focal. Manifesto r3 86/86, screenshots desktop/mobile estáveis, E2E browser 12/12 e backend puro 16/16 registrados; build/typechecks aprovados. Relatório independente: `artifacts/coordination/production-loop-20261209/reviews/products-focal-review-20261209.md`. Rotas integradas não foram testadas com banco isolado; módulo não está completo.
- PRD-05 `task_bcc7222f3d21` / `ctx_27aed8e7deca`: primeira dispatch terminou sem alterações porque o worker corretamente exigiu revisão explícita da dependência. A revisão agora está documentada e libera a tarefa; retry sequencial será iniciado. Cross-selling aparece como modal independente, diferente do drawer do mockup; `task_9efc0462fca2` pendente e dependente de PRD-05 trata essa lacuna.
- DSB Task original `task_a35eeccb2112` / `ctx_d054fe0d3c0c` falhou por quota do Claude; terminal antigo fechado pelo Orca. Evidência de 337/359 full suite, 15 falhas, hipótese de bind offset e instrução de banco seguro foram passadas ao retry Codex `ctx_8420c804ab99`, ativo. Aceite depende de teste focal com e sem filtros, depois suite completa.
- Chat `task_7966cd32e5a6` segue parado no prompt de continuação; `msg_a3baf965dd40` não chegou ao agente. Ação exige pessoa, sem contornar terminal. QA browser base `task_83b2e108a8a3` concluída, mas erro visual não verificado.
- Agenda de Serviços continua sem autorização de implementação: Business AGD-01–14 em validação de mockup e Health a definir. Nenhuma proposta foi promovida.
- Run/estado atual reconciliado parcialmente: HEAD=origin/main `df75e95962545d382905c2c448c2264950f9cf36`, mudanças locais não commitadas, sem PR/deploy; Jira N/A, HTML de referência intacto. Produção global parcial.

## Liberação formal da Task PRD-05 · 2026-12-09 17:52-03

- O primeiro dispatch `ctx_27aed8e7deca` encerrou sem tocar nos arquivos, pois o trabalhador exigiu revisão explícita da dependência. A revisão está documentada em `artifacts/coordination/production-loop-20261209/reviews/products-focal-review-20261209.md`. Retry da mesma Task `task_bcc7222f3d21` / `ctx_7c3d524e4545` foi iniciado e recebeu liberação explícita na mensagem `msg_36756986014f`.
- O coordenador autorizou volume privado nomeado exclusivo de Product Files, montado somente na API em `/var/lib/doctorsale/product-files`; somente essa montagem/env não secreta pode ser adicionada ao Compose. Manter `read_only`, volume pgdata e demais mounts intactos; não subir/recriar Compose principal.
- Workers ativos confirmados pelo Orca: PRD-05 `ctx_7c3d524e4545`, DSB `ctx_8420c804ab99`, Chat `ctx_c8ff0e9cb20b` (este último parado no prompt interativo, sem receber mensagem). Task Cross-selling `task_9efc0462fca2` aguarda PRD-05.
- Produtos focal aceita contrato/UI/testes locais; banco integrado ainda sem teste. Agenda não implementada pois status Business está Em validação e Health a definir.
- Git/Orca/catalog: sem commit/push/PR/deploy; Jira N/A; `PROJECT_CATALOG.yaml` passou parse pelo pacote Node `yaml`, `git diff --check` sem erros; mockup hash esperado.

## Revisão de proveniência Flows follow-up 3 · 2026-12-09 19:08-03

- [ ] A saída do dispatch `task_942f4110e525` / `ctx_11001a8ba486` revelou que foram copiados screenshots/logs das continuações anteriores para o novo pacote e que duas tentativas de setup falharam (`npm run migrate`: script ausente; migração manual: `DB_APP_USER` inválido). A validade do manifesto sobre esses arquivos não prova uma execução nova. Nada foi aceito.
- [x] Coordenador respondeu ao worker (`msg_0a5ffd9fd3b7`): executar QA isolada conforme spec nos gaps ainda não provados; manter as falhas; não copiar ou sobrescrever evidências históricas; somente parar recursos com ownership da Task comprovado; sem mudar grants/permissões para fechar os casos FLW-14/FLW-33.
- Worker confirmou remover seu container nomeado `flows-qa-db-20261209`; `docker inspect` posterior retornou `No such object`. Um listener Node/Vite em 5173 ainda foi observado e permanece sob verificação de ownership; não encerrado pelo coordenador. Orca ainda mostra a Task ativa.
- O material consolidado atual é rascunho e não serve como aceite até separar proveniência e gerar nova evidência para os gaps selecionados. Nenhum módulo adicional aceito; produção global continua parcial.

## Resultado parcial e retry Flows browser · 2026-12-09 19:12-03

- [ ] Task `task_942f4110e525` / `ctx_11001a8ba486` reportou `worker_done`, porém a revisão de `REPORT-CONTINUATION6-NEW.md` mostra somente typecheck/build, análise de fonte e referências históricas. Nenhuma jornada nova de browser/API foi executada; 26 capturas citadas pertencem à continuation2 histórica. O manifesto `execution-new/MANIFEST.sha256`, conferido da raiz, cobre somente os logs de typecheck/build, `git-diff-stat` vazio e HTML. Aceite recusado para a cobertura funcional desta Task; não presumir defeito de produto.
- O log de códigos lista um teste `flows.test.ts` exit 0 na tentativa rerun, mas não há TAP/saída completo nem esse artefato no manifesto novo; não é prova revisável desta entrega. Migration inicial falhou (`npm run migrate` não existe) e segunda migração falhou com `DB_APP_USER` incorreto; essas falhas permanecem documentadas.
- O follow-up `task_fb9a0120e04c` / `ctx_c604b4e51448` começou, encerrou turno sem `worker_done` após tentar usar `orca orchestration check` dentro do terminal próprio, e gerou escalation `msg_rest_499a6995f30050eded6b8920`. O coordenador respondeu com orientação de retomar a mesma Task (`msg_87e6e957665e`); `worker-show` confirmou liveness `live` após a mensagem. Não iniciar duplicata.
- Para segurança, o container `flows-qa-db-20261209` criado pelo worker está ausente após cleanup; listener Node/Vite em 5173 foi observado e seu ownership ainda não está confirmado pelo coordenador. Não encerrado. Seguimento foca browser React com fixtures in-memory, sem grants, DB ou backend, para testar estados UI restantes. Sem aceite de Flows.

## Aceites focais e continuidade de Flows · 2026-12-09 19:01-03

- [x] PRD-06 Cross-selling no drawer: Task `task_9efc0462fca2` / Dispatch `ctx_1197b63da2eb` reportou `worker_done`. Coordenador revisou `artifacts/qa/products-cross-sell-drawer-20261209/REPORT.md`, executou `sha256sum -c` a partir da raiz (todos os itens OK), leu os trechos relevantes de `Products.tsx` e `products.ts`, inspecionou capturas de referência/local desktop e mobile e conferiu browser 6/6 e PostgreSQL isolado 24/24. Frontend/backend typecheck e builds passam; HTML preservado. Aceite focal limitado à seção no drawer, busca/vínculo/ordem/remoção/erro e rejeição/ocultação de itens inativos com tenant isolado. A UI foi testada com API mock; a semântica backend com DB efêmero. Produtos, proxy/produção e demais gates permanecem parciais. Bundle >500 kB continua aviso.
- [x] CHT-01 matriz visual de falhas B18–B23: Task `task_7966cd32e5a6` / Dispatch `ctx_8b44c063fb35` e follow-up de manifesto `task_efc0829248b7` / Dispatch `ctx_55778761896d` concluídos. Relatório e DOM/capturas no pacote `artifacts/qa/internal-chat-b18-b23-20261209/`; browser real Orca 18/18, 0 falhas/skips; typecheck/build exit 0; coordenador conferiu SHA-256 34/34 após a execução final. Aceite apenas de UI sintética para 401/403/500/rede/retry/409/histórico; backend real, persistência, concorrência, sessão real e mídia não foram atestados. Chat continua parcial.
- [ ] Próxima fatia aprovada de Flows despachada: `task_942f4110e525` / `ctx_11001a8ba486` (Claude Haiku 4.5), com spec em `artifacts/coordination/production-loop-20261209/specs/flows-ui-contract-followup3.md`. Escopo é completar jornadas de browser ainda abertas em cima do contrato local, sem mudanças de backend, permissões, seed, contrato, Compose ou mockup; usar fixtures/DB descartável. Aguarda worker e revisão independente; não é aceite do módulo.
- Reconciliação de sistemas: Orca Run `run_8c06d8510992`; Git HEAD e `origin/main` lidos como `df75e95962545d382905c2c448c2264950f9cf36`; `gh pr list --state open` vazio; mudanças locais e arquivos de implementação não commitados continuam no workspace. Jira N/A por decisão. Sem commit/push/PR/deploy/publicação, integrações reais ou dados reais. HTML v2.6.1 manteve SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`. Prontidão de produção global permanece parcial.
# Reconciliação de encerramentos Orca · 2026-12-09 20:13-03

- EML follow-up `task_f3f06fc77a71` / Dispatch `ctx_ba10f8058b64` finalizado e revisado. Aceite focal local limitado a EML-01/06/07 e isolamento/filtros/encerramento EML-08; grants de runtime agora são por coluna e testes focalizados passaram (48/48 DB fresh/upgrade, 14/14 API). Relatório `artifacts/qa/email-queue-local-20261210/report.md`; browser não repetido após ACL e suíte backend completa pós-ACL continua pendente. EML-08 tag em item aberto, EML restante, retenção e integração real sem aceite.
- DSP-03 `task_9dfe3a18aea0` / Dispatch `ctx_834af21c3a09` finalizado e revisado. Aceite focal somente para comportamento local coberto (9/9 API, 16/16 browser, backend 406/406 reportado, typecheck/build); não fecha DSP/LST. Relatório `artifacts/qa/dsp03-closeout-20261210/REPORT.md`.
- Checagem explícita do Run `run_8c06d8510992` no terminal `term_9d7951e4-b2d1-4d51-8164-4569d1c68599` retornou “No messages.” Host atual está em Node 20, abaixo do requisito Node >=22, e há vários stacks Docker ativos sem ownership verificado; por isso não se reutilizou runtime/banco nem se repetiu a suíte integrada pós-ACL.
- Mockup de referência permanece preservado; sem deploy, commit, push ou PR. Produção global segue parcial, integrações reais/dados reais fora do escopo e gates do roadmap permanecem abertos. Jira N/A por decisão da direção.
## Reconciliação DSB-05/06 e fila seguinte · 2026-12-09 22:06-03

- `task_eaf129a289ed` / `ctx_0c2f4d312fe8` terminou. Relatório revisado e manifesto SHA-256 validado integralmente; HTML v2.6.1 permanece no hash esperado. A fatia local implementa indicadores de oportunidades, valores protegidos por `flow.value.view` e ranking usando o ator histórico de fechamento. Evidência reportada: backend 550 aprovados, 0 falhas e 7 ignorados; E2E Vendas 9/9 em duas execuções, regressão Atendimento 8/8, typechecks e build.
- Aceite limitado a DSB-05/06 onde há fatos locais: conversão/receita por Lista aguardam LST-11 e vínculo flow→lista; DSB-07/08 não implementados; regras de funil permanecem Proposta. O gate antigo de DSB-02 na Visão rápida também continua a corrigir. Bundle reportado em 645,32 kB precisa de avaliação própria se otimização for requisito.
- `task_ff259eeace41` / `ctx_0bec3bbeba5c` permanece live em FLW grants 0048. Tarefas sequenciais: `task_707c8beb2459` (CONV-39 follow-up), `task_2ee16e5c1167` (PRD-08) e nova `task_cb3802700937` (PRD-07, dependente de PRD-08, migration prevista 0051). Spec: `artifacts/coordination/production-loop-20261209/specs/prd07-configurable-stock-20261210.md`; decisão local emenda PRD-07 para flags independentes default true e threshold default 10 sem alterar valores existentes.
- Relatório DSB em `artifacts/qa/dashboards-sales-dsb05-06-20261210/REPORT.md`; sem commit/push/PR/deploy. Jira N/A; prontidão global parcial.

## DSB-02 · Visão rápida de oportunidades · 2026-12-09 22:08-03

- Inspeção confirmou que `/api/dashboards/sales` já existe e aplica autorização/visibilidade; a aba Vendas o consome, mas a Visão rápida continua rotulando oportunidades como bloqueadas por F8. Task `task_c7ac4cb606e2` / `ctx_b41c5d047c8d` está ativa com Claude Haiku 5.5 para exibir somente fatos locais permitidos, corrigir contrato e demonstrar autorização/ausência de valores, retry, período e mobile. Sem alteração de backend, fontes, regras Proposta, permissões ou migrations.
- Origem/scope e limites: DSB-02 é Validado; agendamentos dependem de AGD; conversão/receita por Lista depende de LST-11/vínculo; `flow.value.view` controla receita. Nenhum desses itens indisponíveis deve virar zero.
## FLW-12 · conversa iniciada a partir do Flow · 2026-12-09 22:12-03

- Confirmado no REC §2: FLW-12 é Validado e ausente no backend (não há rota POST para criar conversa). A referência pede canal, template WhatsApp, fila, registro do protocolo no Flow e observância de CONV-03/05.
- Task `task_81523a56a83c` criada pendente após PRD-07 `task_cb3802700937`, evitando colisão com CONV-39 e a cadeia 0049–0051. Spec `artifacts/coordination/production-loop-20261209/specs/flw12-start-conversation-from-flow-20261210.md`: prova de tenant/visibilidade, idempotência, integridade de timeline, erro/retry e testes browser/Postgres; nenhum envio ou falsa entrega externa.
- DSB-02 e FLW grants continuam ativos; sem nova conclusão do Orca nesta leitura.
## Aceite focal DSB-02 e incidente de screenshots · 2026-12-09 22:17-03

- **DSB-02 Visão rápida** `task_c7ac4cb606e2` / `ctx_b41c5d047c8d`: aceite focal para cartões de oportunidade local. Relatório lido; manifesto SHA-256 completo validado; capturas desktop/mobile inspecionadas; E2E 9/9, regressões vendas 9/9 e rankings atendimento 8/8, typecheck/build exit 0 reportados. Sem `flow.view` não há request; sem `flow.value.view` não há receita nem placeholder financeiro. Agendamentos (AGD), conversão/receita LST, série DSB-03 e funis Proposta DSB-07/08 permanecem abertos. Parecer `artifacts/coordination/production-loop-20261209/reviews/dsb02-quickview-coordinator-review-20261210.md`.
- **Incidente de proveniência:** E2E de regressão de Vendas sobrescreveu 1 PNG no pacote DSB-05/06; os arquivos fonte também mudaram intencionalmente em DSB-02. O manifesto antigo agora falha em exatamente 4: `Dashboards.tsx`, `dashboards.css`, `LOCAL-DASHBOARDS.md` e `screenshots/mobile-390-vendas-popup.png`. As outras entradas, inclusive HTML, continuam válidas. Manifesto/relatório históricos preservados; captura mobile histórica marcada inválida, sem reconstrução fingindo original. Manifesto DSB-02 novo íntegro e evidência separada.
- FLW grants 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` continua ativo; sem novo `worker_done` desta tarefa nesta leitura. Prontidão global permanece parcial.
## DSB-03 · série local de oportunidades · 2026-12-09 22:21-03

- DSB-03 é Validado e implementável usando `flows.kind='opportunity'`, `created_at` e `closed_at`, mas sua série está ausente. Task `task_8644c8f6b318` / `ctx_4be55ff694bd` ativa com Claude Haiku 5.5, independente das migrations FLW. Spec `artifacts/coordination/production-loop-20261209/specs/dsb03-opportunity-series-20261210.md` exige tenant/visibilidade, UTC, `flow.view`, só contagens, Postgres descartável e browser E2E, sem filtros de fila/canal/agente ou valores.
- Semântica local segue LOCAL-DASHBOARDS §4.3: geradas por criação, fechadas por oportunidades ganhas (`status='won'`), sem misturar perdas/cancelamentos. DSB-07/08 Proposta continuam fora.
- FLW grants 0048 `task_ff259eeace41` / `ctx_0bec3bbeba5c` segue ativo; nenhum resultado novo recebido nesta leitura.

## PRM-R8 · revogação administrativa de sessões · 2026-12-12

- Contrato de `POST /api/access/users/:id/revoke-sessions` registrado em `docs/contracts/MVP-LOCAL-HTTP.md`; implementação Fastify e botão confirmado em `frontend/src/Acesso.tsx`. Migration 0061 cria função `SECURITY DEFINER` tenant-scoped para preservar `sessions` sem `UPDATE` direto do runtime. Requer `access.manage`, Master-only ao atingir outro Master, 409 para autoalvo, auditoria com contagem sem credenciais ou dados pessoais.
- Testes sintéticos de rota 28/28; typecheck e build do backend em `/tmp` aprovados; typecheck e build do frontend aprovados com dependências existentes e lockfile idêntico (bundle >500 kB persiste). Build backend no destino padrão não pôde substituir `backend/dist` por permissões preexistentes; nenhum `dist` foi alterado.
- PostgreSQL 16 descartável/tmpfs com migrations `0001`–`0061`: integração real como `doctorsale_app` passou 4/4, cobrindo revogação de sessões ativas, preservação de expiradas, tokens invalidados, auditoria mínima, idempotência, ausência de `UPDATE` direto, grant `EXECUTE`, aplicação imediata de mudança de permissão e isolamento tenant. `db-checks` 69/69; testes Fastify 28/28; `verify-local.sh` E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200 e scan de logs 0; Chrome/Playwright confirmou a UI e 401 após revogar sessão sintética. Builds/typechecks aprovados. PRM-R8 agora PRONTO localmente; outras lacunas de Acesso e segurança permanecem. Evidências em `artifacts/qa/20261212T201155Z/` e `artifacts/qa/prm-r8-browser-20261212/`. Sem commit/push/PR/merge/deploy ou alteração do servidor.
- **Errata 2026-12-12 17:41 BRT:** a execução acima usou o Node do sistema v20.19.2, abaixo do requisito `>=22`. Regressão compatível com CI em Node v22.23.4 passou 843/850 (7 skips declarados, 0 falhas); bootstrap/recuperação passou 15/15 em outro cluster descartável. Resumo em `docs/qa/BACKEND-REGRESSION-NODE22-20261212.md`.

## Reconciliação transversal · 2026-12-12 19:01 BRT
- [x] GitHub read-back: branch `codex/prod-readiness-local` = `87c9186561e1e519e121c334cdd944566b8a8f1e`; `main` = `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Alterações atuais são uncommitted; nenhuma publicação foi feita.
- [x] Catálogo de portfólio local atualizado na entrada DoctorSale; sintaxe revisada visualmente, parser indisponível (PyYAML, Ruby/YAML, yq e dependências JS YAML ausentes).
- [ ] Orca read-back pendente: a skill selecionou `orca-dev` via `ORCA_DEV_REPO_ROOT`; comando retornou `command not found`. Não foi usado executável alternativo. Jira N/A por decisão.

## Otimização de carregamento e verificação final · 2026-12-12 19:08 BRT
- [x] Módulos carregam sob demanda com fallback acessível; entrada caiu para 255,54 kB minificado/79,40 kB gzip, todos os chunks JS abaixo de 100 kB e sem aviso de 500 kB.
- [x] Verificação em Compose isolado após o split: db-checks 75/75, E2E 81 pass/0 fail/2 skips, persistência 1/1, readiness 503/200, scan 0. Projeto, containers, volumes, redes e segredos específicos removidos. Detalhes em `docs/qa/ONBOARDING-VERIFY-20261212.md`.
- [ ] Permanecem os requisitos e gates globais do plano: BL-01, BL-02 parcial, módulos aprovados incompletos, privacidade/base legal, aceite da empresa, provedores e credenciais, observabilidade, revisão/aceite de produto e autorização de go-live. Servidor segue intocado.

## F1 · Dashboards com acesso por página · 2026-12-12
- Migration local `0064_dashboard_page_permissions.sql` adiciona permissões de página para Visão rápida, Atendimento e Vendas; `dashboard.view` continua gate geral. Os grants anteriores são preservados e o Master futuro recebe as páginas existentes.
- Shell, abas e rotas API verificam os novos grants; demais gates de dados e escopo continuam ativos. Página sem grant não é mostrada; teste de regressão de Vendas inclui perfil autorizado a Flow, mas sem acesso à página Vendas.
- Typechecks backend/frontend passaram. PostgreSQL descartável aplicou `0001`–`0064`; quatro suítes de Dashboard passaram 150/150; build Vite e `git diff --check` passaram. Dependências já existentes de lockfile idêntico foram ligadas temporariamente e removidas, sem instalação. Smoke visual pendente. Estado da fatia: PARCIAL. Produção segue bloqueada por outros gaps e gates, servidor intocado e alterações sem publicação. Evidência: `docs/qa/DASHBOARD-PAGE-PERMISSION-QA-20261212.md`.
- Reconciliação final: GitHub read-back manteve feature `87c9186561e1e519e121c334cdd944566b8a8f1e` e `main` `d5cd61570f767356c6ba91e914e8f789c7cc897e`; diffs atuais continuam locais. Catálogo do portfólio atualizado. Orca read-back segue pendente porque o executável exigido pela skill `orca-cli` (`orca-dev`) não existe no ambiente; Jira N/A. Nenhuma alteração em serviço/servidor.

## F1 · Configuração de motivos de encerramento · 2026-12-12
- [x] Criados endpoints tenant-scoped para consultar, criar, renomear e inativar motivos; CRUD de configuração protegido por `access.manage`, leitura por `access.view`, auditoria e sem exclusão física. Migration `0065` limita INSERT/UPDATE por coluna, revoga DELETE/TRUNCATE e bloqueia renomear motivos usados via trigger.
- [x] UI em Configurações; build frontend e typecheck backend aprovados; Fastify inject `access-routes.test.ts` 30/30 com Node 22.23.4; nomes de motivos já usados são imutáveis; integração PostgreSQL confirmou criação, renomeação de motivo não usado, inativação e isolamento tenant; `git diff --check` aprovado.
- [x] Migration `0065` aplicada e grants/RLS exercitados em PostgreSQL descartável; tags de conversão no encerramento adicionadas em `0066`.
- [x] Smoke visual da página de motivos em Chrome headless com fixture sintética: formulário, motivos ativo/inativo, sem overflow horizontal ou exceções JS; `artifacts/qa/20261213-conv38-visual/close-reasons-settings-desktop.png`.
- [ ] Matriz de permissão por seção permanece aberta. BL-01 e prontidão do primeiro cliente continuam incompletos. Sem commit, push, deploy ou toque no servidor.

## F1 · Tag de conversão em CONV-38 · 2026-12-13
- [x] `0066_conversation_conversion_tags.sql` adiciona referência tenant-scoped, valida tag de conversa ativa e protege a escolha após encerramento com trigger.
- [x] Tela de encerramento lista tags autorizadas; API persiste a tag no protocolo, detalhe, timeline e auditoria. Jornada E2E cobre escolha, persistência e rejeição de tag inválida sem fechar; typecheck/builds aprovados.
- [x] Stack QA Compose exclusivo: migrations, db-checks 75/75, E2E 81/83 (2 skips, 0 falhas), persistência 1/1, readiness 503/200, log scan 0; trigger direto testado em transação revertida. Containers, redes e volumes removidos. Relatório `docs/qa/CONV38-CONVERSION-TAG-QA-20261212.md`; evidência `artifacts/qa/20261213T000048Z/`.
- [x] Smoke visual do modal em Chrome headless com fixture sintética: motivo obrigatório e tag opcional visíveis, sem overflow horizontal e sem exceções JS; captura `artifacts/qa/20261213-conv38-visual/close-modal-desktop.png`. O escopo visual cobre somente o modal.
- [ ] CONV-38 ainda parcial: BL-05/DV-15 não define se tag de conversão tem tipo próprio; código local reutiliza tag `conversation` sem resolver essa decisão. Também faltam observação, pesquisa de satisfação, resposta rápida pós-encerramento, razões por canal e integração de Flow. Prontidão do primeiro cliente continua incompleta.

## Reconciliação atual · CONV-39 encerramento na Entrada · 2026-12-12
- O mapa antigo dizia AUSENTE, mas a rota/UI e follow-up de 0049 implementam motivos MK-29, grant exclusivo, histórico, visibilidade e encerramento versionado. Corrigido para PRONTO focal após verificação atual.
- PostgreSQL tmpfs exclusivo, migrations `0001`–`0066`: `conversation-close-in-queue.test.ts` 21/21, zero skips; Chrome headless fixture: `conversation-close-in-queue.test.mjs` 7/7; screenshots desktop/mobile em `artifacts/qa/20261213-conv39-ui/`. O teste agora aceita `CONV39_EVIDENCE_DIR`, evitando sobrescrever evidência histórica em futuras execuções.
- Relatório `docs/qa/CONV39-CLOSE-IN-QUEUE-QA-20261212.md`; mapa e totais recalculados para 24 PRONTO / 112 PARCIAL / 37 AUSENTE / 74 GATED / 20 PENDENTE / 5 N/A / 1 MOCKUP.
- Grant não é concedido implicitamente aos perfis padrão; Master deve configurar `conv.close_in_queue`. Canais reais e prontidão integral continuam parciais. Container efêmero removido; stacks preexistentes intocados. Sem commit/push/PR/deploy.


## CONV-39 no verificador integrado · 2026-12-12
- O teste `tests/e2e/conversation-close-in-queue.test.mjs` usa o `BASE_URL` do app de QA quando fornecido; `scripts/verify-local.sh` agora compila/serve a UI da própria execução antes do teste e grava evidências no diretório único por execução. Nenhum endpoint real é chamado: API interceptada por fixtures.
- Execução Compose isolada `doctorsale-prod-readiness-conv39-20261212`: `db-checks` 75/75; regressão E2E 81 aprovados/0 falhas/2 skips; CONV-39 UI 7/7; persistência 1/1; readiness 503/200; scan de logs 0. Evidência: `artifacts/qa/20261213T002545Z/`; manifestos de screenshots ao lado. Recursos identificados por esse projeto foram verificados ausentes após cleanup.
- Apenas validação local focal. CONV-39 permanece PRONTO localmente; módulo Conversas e prontidão global seguem incompletos. Nenhuma alteração no servidor, publicação ou commit. Orca read-back pendente (`orca-dev` ausente conforme regra da skill); Jira N/A.


## Errata DV-15/BL-05 · 2026-12-12
- A decisão D-15 já existia em `docs/readiness/2026-12-12-full-production-plan/coordinator-decisions.md`, mas o gap map e o relatório CONV-38 ainda a tratavam como não decidida. Reconciliado: atributo explícito da conversa encerrada associado a tag `conversation`, separado do motivo livre; sem novo tipo global. Rótulos da REC/PROP preservados.
- BL-05 deixa de bloquear a implementação técnica; a empresa piloto poderá validar a interpretação no aceite do módulo. CONV-38 continua PARCIAL por observação/pesquisa, resposta rápida, escopo por canal e regra de Flow (CONV-32). Não houve alteração de código nem no servidor.


## BL-01 · grant sem implementação · 2026-12-12
- Auditoria estática encontrou `dsp.approve_volume` declarada e oferecida no editor, sem endpoint ou fluxo de aprovação, e marcada como proposta ➕. D-22: manter visível e rotulada, impedir novas concessões na API/UI e preservar grants antigos sem efeito operacional; não criar limiar ou fluxo por inferência. O catálogo contém 63 chaves e 62 concedíveis.
- Mudanças em `permissions.ts`, `access-policy.ts`, `app.ts`, `Acesso.tsx`, testes focais e E2E. Typecheck backend; política/API 49/49; Compose integrado: db-checks 75/75, regressão 82 pass/0 fail/2 skips, UI CONV-39 7/7, UI BL-01 1/1, persistência 1/1, readiness 503/200, scan 0. Evidência `artifacts/qa/20261213T005314Z/` com hashes verificados; recursos da execução removidos. GitHub remoto segue inalterado (feature `87c9186`, main `d5cd615`), catálogo atualizado/read-back feito; Orca read-back pendente por `orca-dev` indisponível conforme skill, Jira N/A. BL-01 global permanece PARCIAL. Nenhuma alteração de servidor.

## Salvaguarda de data de nascimento · 2026-12-12

- [x] Corrigido vazamento de data de nascimento em cards, histórico e escrita sem `contact.sensitive.read`, sob decisão D-23/PRM-R10. UI evita reenviar ou limpar o campo sem permissão; rótulo da permissão agora inclui nascimento.
- [x] Backend focal 2/2, typecheck e E2E Compose `sensitive-hidden` 5/5 passaram; o E2E verifica card e histórico. Verificador completo em `artifacts/qa/20261213T011925Z/`: db-checks 75/75, E2E 82 pass/0 fail/2 skips, CONV-39 UI 7/7, BL-01 UI 1/1, persistência 1/1, readiness 503/200 e log scan 0; checksums validados e recursos exclusivos removidos.
- [x] Corrigidas colisões de nomes sintéticos por fuzzy match em `contact-email-type.test.mjs` e `journey.test.mjs`, usando prefixos aleatórios únicos; nova execução completa passou.
- [ ] Mudanças permanecem locais, sem commit/publicação. GitHub e Orca sem read-back nesta atualização; BL-01 e PRM-R10 permanecem parciais.

## BL-01 · concessões sem ação · adendo D-24 · 2026-12-12

- [x] Auditoria estática encontrou `products.cost.view` e `products.export` no catálogo sem uso no backend/endpoint. As duas seguem não concedíveis; grants legados sem efeito permanecem ao editar perfil. Rótulos de REC/PROP preservados.
- [x] Catálogo atual: 65 chaves, 62 concedíveis, 3 indisponíveis. API/UI, testes de política/rota 50/50 e typecheck aprovados.
- [x] Compose completo `artifacts/qa/20261213T012557Z/`: db-checks 75/75, E2E 82 pass/0 fail/2 skips, UI CONV-39 7/7, UI BL-01 1/1 para as três chaves, persistência 1/1, readiness 503/200, logs 0; hashes validados e recursos removidos.
- [ ] BL-01 segue parcial: permissões ausentes para outras capacidades e revisão integral da matriz ainda pendentes. Nenhuma mudança no servidor.

## CONV-12 · lembrete interno de pendência · 2026-12-13
- [x] Implementação local: migration `0067_conv_pending_reminders.sql`, parser de data/hora ISO futura com fuso, campo opcional `Lembrar em`, alerta interno de sino atribuído ao criador e marcação como lido. Sem dado do contato no alerta e sem integração externa. Decisão D-25 registrada; REC continua `Validado`.
- [x] Backend typecheck/build e frontend typecheck/build (Node 22); parser unitário 2/2; DB checks 77/77; UI/API Chrome headless 12/12; verificador integrado 82 pass/0 fail/2 skips, persistência 1/1, readiness 503→200, log scan 0; `sh -n` e `git diff --check`.
- [x] Migration 0067 presente em banco fresh; SQL focal aplicada sobre tabela sintética pré-0067 preservou linhas existentes, criou índice e grants esperados. E2E provou alerta privado ao criador, sem ID/conteúdo, e baixa de leitura. Relatório `docs/qa/CONV12-REMINDER-QA-20261213.md`; evidência `artifacts/qa/20261213T020917Z/` com manifestos conferidos.
- [x] Projeto Compose QA, volumes e redes exclusivos removidos e conferidos ausentes; nenhum serviço preexistente tocado.
- [ ] CONV-12 segue PARCIAL pela pendência no logout ausente; snapshot completo oficial 0066→0067, navegadores/dispositivos reais e aceite da primeira empresa continuam pendentes; template/envio real GATED. Sem commit, publicação ou alteração no servidor.

## Regressão backend integral em PostgreSQL 16 · 2026-12-13

- [x] Oito grupos de testes, em DB descartável migrado até 0067: 867 testes, 860 pass, zero falhas e 7 skips nos casos login-throttle sem URLs dedicadas; `db-checks` 77/77.
- [x] Evidência e hashes: `docs/qa/BACKEND-REGRESSION-NODE22-0067-20261213.md`, `artifacts/qa/20261213T025935Z/backend-regression-node22/`. Stack, volumes, redes e porta 18477 removidos/conferidos ausentes.
- [x] Read-back Orca confirmado para worktree `prod-readiness-local`. GitHub feature remota em `87c9186`, `main` em `d5cd615`; mudanças locais não commitadas. Jira N/A por decisão.
- [ ] Prontidão do primeiro cliente segue incompleta; gaps funcionais aprovados e gates externos listados no plano continuam abertos. Servidor de produção intocado.


## Errata de escopo · CTT-12 · 2026-12-13

As notas históricas de 2026-12-11/12 que proibiam campos manuais antecedem a decisão técnica D-27. D-27 autoriza somente links HTTPS informados manualmente, sem selo de canal ativo; automação e validação Telegram seguem gated por BL-08. Implementação local e evidência focal em `docs/qa/CTT12-MANUAL-SOCIAL-PROFILES-QA-20261213.md`. Parser 2/2, E2E social 1/1, db-checks 80/80, E2E integrado 83/0/2 skips, browser focal 13/13. Verificador completo mais recente teve 1 falha transitória de timing em CONV-39 (6/7); teste focal repetido passou após ajuste, sem nova execução completa. CTT-12 permanece PARCIAL; readiness do primeiro cliente permanece incompleta. Sem publicação, deploy ou alteração de servidor.


## CTT-12 · verificador integrado repetido · 2026-12-13

A execução completa após o ajuste de timing passou: db-checks 80/80, E2E 83/0/2 skips, CONV-39 UI 7/7, BL-01 1/1, CONV-12 UI/API 1/1, logout UI/API 10/10, persistência 1/1, readiness 503→200 e log scan 0. Evidência `artifacts/qa/20261213T033913Z/`. O projeto QA exclusivo e seus volumes, redes e imagens foram removidos e conferidos ausentes; nenhum stack preexistente foi alterado. Isso supersede a nota de falha transitória descrita acima. CTT-12 permanece parcial e readiness para primeiro cliente continua incompleta.


## PERM-05 · resultado integrado · 2026-12-13 01:02 BRT

- [x] Implementada prévia somente leitura do acesso efetivo via `loadUserAccess`, sem impersonação ou conteúdo; exige `access.view`, oculta alvo fora do tenant, evidencia grants implementados e separa chaves sem ação. D-28; fonte normativa mantém rótulo; PERM-05 fica PARCIAL.
- [x] Verificador Compose isolado `artifacts/qa/20261213T035734Z/`: DB checks 80/80; E2E 84/0/2 skips; browser UI 2/2 para PERM-05/BL-01; CONV-39 7/7; CONV-12 UI/API 1/1; logout UI/API 10/10; persistência 1/1; readiness 503→200; scan de logs 0. Regressão EML-14 2/2 depois de tornar CPF sintético aleatório e com checksum inválido. Recursos exclusivos removidos/conferidos ausentes.
- [x] Backend typecheck, build integrado Docker e `git diff --check`/`sh -n` aprovados. Typecheck frontend direto não disponível por ausência de `node_modules`; nenhuma dependência instalada.
- [ ] Global primeiro cliente continua aberto: matriz de permissões, restantes requisitos aprovados, privacidade/base legal, aceite da empresa, contratos e credenciais de provedores, e-mail, revisão e autorização de go-live.
- [ ] Somente local e não commitado; GitHub `main` d5cd615 e feature 87c9186 inalterados. Sem publicação/deploy/alteração de servidor ou serviços existentes.


## CTT-01/08 · telefone e e-mail nativos · 2026-12-13 01:16 BRT

- [x] D-29 habilita `tel:` e `mailto:` no card completo, com clique explícito; ausência/invalidez desabilita ação. Não inicia chamada/envio; nada novo é exposto na lista. Iniciar conversa continua gated.
- [x] Docker frontend build + Chrome headless 8/8 em Node 22; ações verificadas com fixture `.test`, 1440×900/390×844. Evidência `artifacts/qa/20261213T041840Z/` e QA `docs/qa/CTT01-NATIVE-CONTACT-ACTIONS-QA-20261213.md`.
- [x] `git diff --check` passou. Containers/volumes/imagens QA exclusivos removidos após execução; outros projetos conferidos preservados.
- [ ] CTT-01/08 permanecem parciais; integrações reais, iniciar conversa e demais lacunas não concluídas.
- [ ] Verificador integrado adicional `artifacts/qa/20261213T041143Z/` foi interrompido com 143 em CONV-12 após seis cenários PASS; não declarar full-green. Sem publish/deploy ou alteração no servidor.

## QA de integração local · 2026-12-13
- [x] Node 22: migrations/seed, DB 80/80, E2E 84 pass/0 fail/2 skips, CONV-39 UI 7/7, BL-01 UI 2/2, CONV-12 UI/API 1/1, logout 10 casos PASS e seed recusado em produção: `artifacts/qa/20261213T042608Z/`.
- [x] Persistência repetida em projeto limpo separado: jornada sintética 14/14, reinício DB/API/web, persistência 1/1, readiness 503→200 e log scan 0; `artifacts/qa/20261213-persistence-r8/`, manifestos conferidos; recurso/marker sintético removidos.
- [ ] O verificador amplo não concluiu a etapa final de reinício na mesma execução; não registrar aprovação integral. Relatório `docs/qa/LOCAL-VERIFY-PERSISTENCE-20261213.md`.
- [ ] Primeiro cliente permanece bloqueado por gaps aprovados e gates de privacidade/base legal, aceite da empresa, provedores/contratos e autorização de go-live. Sem commit/push/deploy ou alteração no servidor.
- [x] Reconciliação: catálogo YAML parseado e lido de volta; comentário Orca do worktree atualizado e lido de volta; `origin/main` d5cd615 e feature 87c9186 conferidos. Jira N/A.


## PRM-R10 · privacidade de atividades CTT-21 · 2026-12-13
- [x] D-30 aplicada no código local: catálogo, atividades, timeline e lembretes exigem `contact.sensitive.read`; responsável precisa de perfil ativo com a permissão. Lembretes de conversas preservados como fluxo independente.
- [x] Backend typecheck + compilação em `/tmp`, frontend TypeScript/Vite build em `/tmp`, `git diff --check`; DB checks 80/80; regressão E2E 105 pass/0 fail/2 skips; UI CONV-39 7/7, BL-01 2/2, CONV-12 12/12, logout 10/10; persistência 1/1, readiness 503→200 e scan de logs 0. Evidências em `artifacts/qa/20261213T050008Z/` e `artifacts/qa/20261213T050400Z/`.
- [ ] PRM-R10 permanece parcial: revisão de outros módulos, documentos e valores/margens. Relato D-30: `docs/qa/ACTIVITY-SENSITIVE-ACCESS-D30-20261213.md`.
- [ ] Ainda faltam revisão de outros módulos, documentos e valores/margens. Nenhuma alteração no servidor.


## Follow-up local D-30 · timeline de empresa CTT-23 · 2026-12-13

A auditoria de privacidade identificou exposição residual de metadados da atividade na timeline de empresa CTT-23. A API agora retorna timeline vazia para perfil sem `contact.sensitive.read`, após validar a empresa. Backend typecheck/build e E2E focal sintético passaram (1/1). Evidência com manifesto: `artifacts/qa/20261213T051713Z/`. Compose isolado e seus recursos foram removidos; serviços preexistentes permaneceram intocados. A decisão D-30 e o contrato cobrem timelines de contato e empresa. PRM-R10 e prontidão global continuam parciais. Sem commit, push, deploy ou alteração no servidor.


## Integração local completa · 2026-12-13

Verificador `scripts/verify-local.sh` em Node 22.23.4 e Compose QA exclusivo: DB checks 80/80; E2E 106 pass, 0 fail, 2 skips declarados; CONV-39 UI 7/7; BL-01 UI 2/2; CONV-12 UI/API 1/1; logout UI/API 10 cenários PASS; seed recusado em `production`; persistência 1/1; readiness 503→200; scan de logs 0. Evidência e manifestos: `artifacts/qa/20261213T052410Z/`. Uma tentativa anterior parou no guard allowlist do próprio teste e foi removida; registro em `artifacts/qa/20261213T052211Z/`. Projeto, volumes, redes e imagens exatos foram removidos; `doctorsale-verify` permaneceu saudável. Isso comprova a regressão local coberta, não aceite global de produção. Nenhuma alteração no servidor ou publicação.

## Continuação local · D-31 PRM-R10 · 2026-12-13
- [x] Implementado custo/margem sensível de Produto/Serviço sob `products.cost.view`, migration 0069, leitura/escrita protegidas e UI condicional; sem inferir custos existentes.
- [x] Verificação integrada isolada: db-checks 80/80, E2E 106/108 (0 falhas, 2 skips), foco D-31 1/1, UI grantability 3/3, persistência 1/1, readiness 503/200 e scan de log 0. Evidência bruta com SHA256 em `artifacts/qa/20261213T053816Z/`; stack removida, `doctorsale-verify` saudável.
- [x] Contrato, gap map e decisão atualizados. D-31 supersede D-24 somente para `products.cost.view`; ainda duas permissões indisponíveis. PRM-R10 permanece parcial por documentos/CTT-22 e revisão integral.
- [ ] Ainda não pronto para primeiro cliente. Continuar gaps aprovados sem tocar no servidor; aceite legal/privacidade, empresa, provedores/contratos e autorização de go-live permanecem pendentes. Sem commit/push/deploy.

## Auditoria de dependencias CTT-22/BL-07 · 2026-12-13
- [x] Corrigida a descricao desatualizada de BL-07: T-05 ja decide storage privado compativel com S3, criptografia em transito/repouso e antimalware.
- [x] CTT-22 continua AUSENTE; documentados os entregaveis pendentes: adapter/storage e varredura, provedor/contrato, motor OCR/processamento e UI de tipos/validade, com acesso sensivel protegido por PRM-R10.
- [ ] Proxima fatia: implementar/testar adapter e varredura somente em QA descartavel, sem escolha/contratacao de provedor e sem servidor; respeitar pendencias de OCR, retencao, base legal e dados reais.
- [x] Plano CTT-22 decomposto em critérios verificáveis (adapter S3, scanner, metadados e tipos/validade, UI/alertas, OCR após decisão) mantendo rótulo REC/PROP e gates externos.

## CTT-22 · follow-up de protocolo · 2026-12-13
- [x] Migrations `0001`–`0070` aplicadas em PostgreSQL descartável 16.16. A assinatura SigV4 inicialmente falhou contra Garage; terminação dos cabeçalhos canônicos corrigida e PUT/GET/DELETE repetidos aprovados.
- [x] ClamAV INSTREAM aprovou arquivo sintético limpo e bloqueou EICAR. Migration 0070: enqueue/claim/retry/backoff/reclaim/complete e sweep de upload `pending` vencido → outbox durável aprovados com papel/escopo tenant de QA.
- [x] Typecheck Node 22.23.4 e `git diff --check`. Evidência `docs/qa/PRIVATE-STORAGE-ANTIMALWARE-QA-20261213.md`. Stack/volume/rede e segredos sintéticos removidos pelo nome único; `doctorsale-verify` saudável antes e depois.
- [x] Follow-up com stack de nome exclusivo: runtime `PrivateObjectDeletionWorker` removeu objeto no Garage e concluiu job persistido, sem erros. Recursos removidos; serviços existentes preservados.
- [ ] As stacks testaram Garage e ClamAV locais; não representam provedor comercial, EasyPanel, contrato, retenção, TLS/proxy, carga ou aceite para dados reais. Worker foi validado localmente, mas sua configuração operacional EasyPanel permanece pendente.
- [ ] CTT-22 continua AUSENTE: documentos de contato/empresa, UI, tipos/validade/alertas e OCR. Arquivos locais existentes não foram migrados. Nenhum servidor/serviço existente foi tocado.

## CTT-22 · adapters locais iniciais · 2026-12-13
- [x] Implementados `S3CompatibleObjectStore` e `ClamAvScanner`; configuração/startup e arquivos de Produtos consomem os adapters. Produção falha fechado sem storage e scanner; sem dependência nova.
- [x] Migration 0070 e worker adicionam outbox durável para exclusão de objetos; função de claim retorna apenas chave opaca e API não recebe SELECT/UPDATE/DELETE direto na fila.
- [x] Backend typecheck Node 22.23.4 e `git diff --check` passaram.
- [ ] Migração SQL, S3/ClamAV e worker ainda não foram exercitados. Configuração EasyPanel/provedor pendente; arquivos locais legados exigem migração verificada. Rotas/UI de CTT-22, tipos, validade, alertas e OCR não existem. CTT-22 continua AUSENTE; produção não pode aceitar arquivo até configurar e validar os serviços. Próximo: verificação em stack descartável e implementar APIs tenant-scoped.

## CTT-22 · documentos CRM locais · 2026-12-13
- [x] Migration 0071 adiciona tipos por tenant e owner, defaults Saúde/Negócios, documentos de contato/empresa, validade, RLS/FKs compostas e sweep de uploads S3 pendentes.
- [x] APIs para tipos, upload/lista, metadados, download autenticado e remoção pela outbox; leitura exige `contact.sensitive.read`, escrita também `contact.write`. OCR fica `not_configured`.
- [x] UI de documentos nos cards de contato/empresa, com upload, seleção de tipo, validade, download, remoção e alerta visual de validade. A UI oculta conteúdo sem permissão sensível.
- [x] QA em stack local exclusiva: DB checks 92/92; E2E API 2/2; UI drawer 10/10; builds Node 22, smoke dos cabeçalhos web e `git diff --check`. Evidência `docs/qa/CTT22-DOCUMENTS-QA-20261213.md`. Stack parada; volumes preservados.
- [ ] CTT-22 agora PARCIAL, não produção: OCR/progresso e alertas agendados não existem; configuração comercial S3/ClamAV, retenção/base legal/aceite, migração dos arquivos locais de Produtos e gate de go-live continuam. Nenhum servidor, serviço preexistente ou GitHub foi alterado.

## Regressão integrada com CTT-22 · 2026-12-13
- [x] `verify-local.sh` executado em Node 22.23.4 e Compose exclusivo: DB 92/92; E2E 108 pass/0 fail/2 skips; CTT-22 API 2/2; PRM-R10 1/1; UI CONV-39 7/7, BL-01 3/3, CONV-12 1/1, logout 10 cenários; persistência 1/1; readiness 503→200; logs 0.
- [x] Imagens foram compiladas antes do teste inicial; tentativa subsequente de rebuild falhou por DNS do registry, então a execução integrada final usou `DOCTORSALE_QA_BUILD=0` com os IDs registrados. Evidência `docs/qa/INTEGRATED-VERIFY-CTT22-20261213.md`, artefatos/hashes `artifacts/qa/20261213T071326Z/`.
- [x] Stack `doctorsale-verify-ctt22-20261213` parada após execução, volumes preservados; `doctorsale-verify` permaneceu healthy. Sem ação em servidor ou outros serviços.
- [ ] Resultado local não representa rebuild final, homologação externa ou aceite para primeiro cliente. CTT-22 e prontidão global seguem parciais; itens legais, privacidade/retenção, integração/provedor, aceite empresarial e go-live permanecem gates.

## CTT-13 · foto manual e limite do proxy · 2026-12-13
- [x] Migration 0072, API privada tenant-scoped e upload manual no drawer; mídia permitida PNG/JPEG/WebP com limites e validação de assinatura/dimensão, armazenamento privado fail-closed em produção.
- [x] Corrigida regex Nginx da rota de foto após teste >32 KiB expor uso acidental do limite global. Regressão API via proxy: foto e documentos maiores que 32 KiB passaram; db-checks 96/96; UI drawer 11/11.
- [x] Gap map: CTT-13 AUSENTE → PARCIAL; CTT-02 removida referência obsoleta de foto ausente. Relatório `docs/qa/CTT13-PHOTO-PROXY-QA-20261213.md`.
- [ ] Não houve reexecução verde completa: segunda rodada no mesmo volume teve uma falha em jornada por duplicidade de fixture após a primeira execução; teste focal adicional bateu no limitador de login (429). Nova stack QA foi impedida pelo esgotamento do pool de redes Docker. CTT-13/22 e primeiro cliente continuam parciais.
- [ ] Sem commit/push/deploy/servidor. Seguir sem alterar serviços de produção; integrações EasyPanel/provedor, fotos de canal, OCR/alertas, privacidade/retenção, aceite e go-live seguem pendentes.

## Verificação integrada limpa · 2026-12-13
- [x] Repetida com prefixo aceito pela allowlist e banco QA novo: Node 22.23.4, PostgreSQL 16, imagens construídas do worktree; db-checks 96/96, E2E 109/0/2 skips, PRM-R10/D-31 1/1, CONV-39 7/7, BL-01 3/3, CONV-12 1/1, logout 10 cenários, seed production recusado, persistência 1/1, readiness 503→200, log scan 0.
- [x] CTT-13 foto e CTT-22 documentos >32 KiB passaram via proxy. Relatório `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`, artefatos `artifacts/qa/20261213T083311Z/`; SHA256SUMS verificado.
- [x] Projeto QA parado e redes próprias removidas; volumes preservados. `doctorsale-verify` permaneceu saudável. Relato anterior de bloqueio por pool de redes fica supersedido por esta execução limpa.
- [ ] Ainda não há homologação do EasyPanel/provedor, decisão e aceite de privacidade/base legal/retensão, aceite do cliente ou autorização de go-live. Produto não está liberado para o primeiro cliente. Sem commit/push/deploy ou alteração em produção.

## Regressão backend e guardas do release · 2026-12-13
- [x] `backend/npm test` em Node 22.23.4/PostgreSQL 16.16 após migrations 0001–0072: 870 contabilizados, 863 pass, 0 fail, 7 skips declarados.
- [x] Focais PostgreSQL omitidos por padrão: login throttle 8/8; runtime-role com cluster vazio 17/17; bootstrap Master em cluster vazio 15/15. Um ensaio combinado tentou runtime-role num cluster já migrado, e o hook corretamente não conseguiu remover `doctorsale_app`; foi preservado como tentativa não aceita e repetido em cluster limpo. Nenhuma alteração de produção.
- [x] Backend typecheck passou; `scripts/test-release-guards.sh` 18/18; auditorias read-only dos lockfiles (`npm audit --package-lock-only --omit=dev` API, sem `--omit=dev` web) reportaram zero vulnerabilidades em 2026-12-13; dependências não foram instaladas/atualizadas.
- [x] Relatório `docs/qa/BACKEND-REGRESSION-NODE22-0072-20261213.md`; TAP/migração e SHA256SUMS em `artifacts/qa/backend-regression-20261213/`. Nenhuma senha apareceu nos logs testados.
- [ ] Esta evidência técnica não satisfaz integrações reais, aceite funcional/privacidade do cliente ou autorização de go-live. Servidor permanece intocado e GitHub refs sem escrita.

## D-07 · carga QA local · 2026-12-13
- [x] Ensaio sustentado por 901 s com 10 usuários sintéticos e 9.000 buscas somente leitura: 100% HTTP 200, 0 erros, p95 30,7 ms; critérios 10 usuários/900 s, p95 <1 s e 5xx <0,5% aprovados.
- [x] Relatório `docs/qa/D07-LOCAL-LOAD-QA-20261213.md`; NDJSON e SHA256SUMS `artifacts/qa/20261213T085157Z/`. Verificação dos hashes passou.
- [x] Contêiner auxiliar, contêineres e redes da stack de carga removidos; volumes preservados; `doctorsale-verify` continua saudável.
- [ ] Resultado não é teste de carga de produção/EasyPanel nem habilita dados reais ou go-live. Permanecem gates de produto, privacidade/legal, integração/provedor, aceite empresarial e autorização.

## D-04 · inventário técnico preliminar de dados · 2026-12-13
- [x] Inventariadas no código as categorias de identidade, contatos/empresas, saúde/consentimento, mensagens, e-mail local, dados comerciais, arquivos, auditoria e segurança; registrados fluxos atuais/ausentes e controles observados. Documento `docs/privacy/TECHNICAL-DATA-INVENTORY-FIRST-CUSTOMER.md`.
- [x] Corrigido `docs/operations/private-file-storage.md`: protocolo S3/ClamAV/outbox foi validado em stack descartável; CTT-22 já tem APIs/UI; EasyPanel/provider, retenção, região, observabilidade e aceite continuam abertos.
- [ ] D-04 não fecha: finalidade/base legal, papéis das partes, transparência, retenção/eliminação, fornecedor/região/contratos, resposta a incidente e autorização para dados reais exigem aceite empresarial competente. O documento não é parecer jurídico.
- [x] Somente leitura local de schema/código e atualização documental; nenhum teste, serviço, servidor ou configuração GitHub foi alterado.

## Auditoria estática de permissões · 2026-12-13
- [x] Auditoria estática do catálogo: 65 chaves declaradas; 63 concessíveis e 2 indisponíveis (`dsp.approve_volume`, `products.export`). As 2 chaves sem referências de rota foram confirmadas como indisponíveis; contagem de referências não substitui revisão semântica de cada autorização.
- [x] Corrigida linha desatualizada de Produtos/Serviços no gap map: D-31 tornou `products.cost.view` concessível; `products.export` continua indisponível. Relatório BL-01 de 2026-12-12 permanece fotografia histórica D-24.
- [ ] BL-01/perfis continuam parciais: não existe matriz aprovada por cliente de perfil × ação/escopo, e perfis padrão além dos grants técnicos explicitamente decididos exigem configuração deliberada no onboarding. Não inferir acesso por nome do perfil nem promover propostas.
- [ ] Sem teste ou alteração de código nesta auditoria; sem deploy, servidor ou publicação.

## Recontagem atual do mapa de lacunas · 2026-12-13
- [x] Recalculei por faixa de IDs a seção 10.3 de `docs/qa/PRODUCTION-READINESS-GAP-MAP.md`, corrigindo totais desatualizados: REC §1 = 15 PRONTO, 88 PARCIAL, 27 AUSENTE, 69 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP; configurações §9 = 12 PARCIAL, 2 AUSENTE, 2 GATED e 1 PENDENTE; PERM/PRM-R/C = 9 PRONTO, 16 PARCIAL, 4 AUSENTE e 3 GATED. Total classificado: 273 IDs; linha agregada de mockup excluída.
- [ ] A contagem é mecânica sobre classificações registradas, não revisão de aceite item a item. As 88 parciais, 27 ausentes e 69 gated em REC §1 mostram que o produto ainda está longe do alvo de todos os requisitos aprovados.

## D-33 · exportação local de Produtos · 2026-12-13
- [x] Endpoint CSV tenant-scoped com filtros por tipo/categoria/família/busca/status, permissão `products.view` + `products.export`, custo e estoque protegidos por grants próprios, CSV seguro, `no-store`, limite de 50.000 e auditoria sem conteúdo exportado. UI e concessibilidade implementadas. Decisão D-33 registrada.
- [x] Backend focal 76/76, Produtos 25/25, E2E exportação/custo 1/1, E2E geral 109 pass/0 fail/2 skips, db-checks 96/96; typecheck passou. Harness Node 20 corrigido e CONV-39 UI 7/7.
- [ ] Verificador integrado completo após a correção do harness: segunda rodada interrompida com código 143 durante E2E geral. Evidência detalhada em `docs/qa/PRODUCT-EXPORT-D33-20261213.md`; não inferir green completo.
- QA usou três projetos/volumes/portas exclusivos; todos os projetos foram parados pelo nome exato, volumes preservados. Sem alterações no servidor, outros serviços, GitHub ou deploy.
- Prontidão do primeiro cliente permanece incompleta; 88 itens REC §1 PARCIAL, 27 AUSENTE e 69 GATED, além dos gates de cliente/privacidade/provedores/go-live. Não fechar objetivo global.

## D-34 · importação CSV de Produtos e Serviços · 2026-12-13
- [x] Implementado fluxo create-only com `products.import`, migration 0073, prévia, validação integral, escopo tenant, atomicidade, deduplicação e exclusão explícita de custo/estoque/capacidade importados.
- [x] Backend typecheck; migration 0073 em banco PostgreSQL descartável; PRD-Import 2/2; suíte Produtos 27/27; `git diff --check`.
- [x] Build TypeScript/Vite do frontend passou em Node 22.
- [x] Regressão integrada limpa com migration 0073: db-checks 96/96; E2E 109/0/2 skips; D-31 1/1; CONV-39 7/7; BL-01 5/5; CONV-12 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; log scan 0. Evidência `artifacts/qa/20261213T105901Z/`, SHA256SUMS validado. Importação browser 1/1 (prévia, cancelar, confirmar) adicionada ao `scripts/verify-local.sh`. Produtos e Serviços e prontidão de primeiro cliente seguem parciais; nenhum deploy, push ou alteração no servidor.
- Evidência: `docs/qa/PRODUCT-IMPORT-D34-20261213.md`.

## D-35 · respostas após commit em Produtos · 2026-12-13
- [x] Eliminados `reply.send()` dentro dos callbacks `withTenant` em `backend/src/products.ts`; scanner AST final encontrou zero ocorrências.
- [x] Backend build/typecheck Node 22; Produtos + Regras 51/51; integração limpa após 0073, DB 96/96, E2E 109/0/2 skips, importação UI 1/1, D-31 1/1, CONV-39 7/7, BL-01 5/5, CONV-12 1/1, logout 10, persistência, readiness 503/200 e logs sem ocorrências. `git diff --check` passou.
- Evidência `docs/qa/PRODUCT-TRANSACTION-REPLY-D35-20261213.md`; hashes `artifacts/qa/20261213T110509Z/`. QA exclusivo parado, volumes preservados.
- [ ] A prontidão do primeiro cliente permanece incompleta por gaps de produto e gates de aceite empresarial/privacidade, integração real e go-live. Nenhum deploy/servidor/GitHub foi alterado.

## PERM-04 · visão por módulo para Contatos e Empresas · 2026-12-13
- [x] Implementados migration local 0076, níveis `none/mine/group/all`, grant ceiling para não Master, editor de perfis e escopo tenant-scoped em endpoints principais e agregações indiretas. Cadastros novos em `mine/group` ficam atribuídos ao usuário.
- [x] Frontend build Vite em `/tmp` passou; teste sintético de política 19/19; backend supplemental typecheck com deps reutilizadas/stub Argon2 passou; build Docker API/web Node 22 passou.
- [x] Revalidação posterior: migration 0076 aplicada em PostgreSQL 16; E2E `contact-module-view` e suíte completa cobriram none/mine/group/all, empresas, grupos e isolamento tenant; DB 96/96, E2E final 111/113 pass/0 fail/2 skips. Relatório `docs/qa/PERM04-CONTACT-VIEW-QA-20261213.md`, evidência `artifacts/qa/20261213T134203Z/`.
- [ ] PERM-04 continua PARCIAL até aceite da matriz de perfis pelo cliente. Gaps de produto e aceites externos continuam bloqueando o primeiro cliente. Servidor, serviços, GitHub, commit/push/deploy não alterados.
## Fechamento de revalidação local · 2026-12-13
- [x] Reexecutada a validação integrada local com migrations 0001–0076: db-checks 96/96; E2E 111/113 pass, zero falhas, dois skips declarados; UI CTT-27 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 browser 1/1; CONV-12 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; log scan 0.
- [x] Validada a migration 0076 e a cobertura `contact_view` com PostgreSQL/E2E. Corrigido erro de runtime não tratado em carregamento de timeline/histórico.
- [x] Evidências em `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-20261213.md`, `docs/qa/PERM04-CONTACT-VIEW-QA-20261213.md` e `artifacts/qa/20261213T134203Z/`. Ambiente QA isolado parado; volumes preservados. `git diff --check` aprovado após revisão.
- [ ] Primeiro cliente ainda não está pronto: gaps de produto aprovado, aceites de cliente/privacidade, contratos e verificação de canais/provedores, revisão operacional e autorização explícita de go-live permanecem pendentes. Sem alteração de servidor/EasyPanel/serviços existentes, GitHub, commit, push ou deploy.

## CTT-27 API/runtime · 2026-12-13
- [x] `contact-operations.test.mjs` integrou API com PostgreSQL e verificou importação CSV create-only/atômica, prévia, duplicidade, exportação sem dados sensíveis e com proteção de fórmula, lote de gerente/tag e inclusão/remoção em lista rascunho com revisão incrementada.
- [x] Integrado completo atualizado: 111/113 E2E pass, sem falhas, 2 skips declarados; DB checks 96/96 e gates focais passaram. Artefatos em `artifacts/qa/20261213T134203Z/`.
- [x] UI CTT-27 passou smoke real desktop (importação, seleção, gerente, tag, listas e CSV); item PRONTO local, ainda sem aceite do cliente e teste móvel. Sem publicação/deploy/alteração no servidor.


## CTT-19 · associação de Flows a empresas · 2026-12-13
- [x] Implementado filtro `companyId` em `GET /api/flows` com permissão `contact.read`, validação de UUID, combinação AND, tenant e escopo de visibilidade; documentado em `docs/contracts/LOCAL-FLOWS.md`. UI lista Flows no card da empresa sem ultrapassar o escopo do usuário.
- [x] Testes API/PostgreSQL de empresa, UUID inválido e isolamento de tenant; teste UI de empresa 6/6; FLW-18/CTT-19 6/6; integração limpa DB 96/96, E2E geral 111/113 pass/0 fail/2 skips, D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CONV-12 1/1, logout 10, persistência, readiness 503→200, log scan 0. Evidência `artifacts/qa/20261213T140248Z/`.
- [x] CTT-19 PRONTO local; CTT-23 continua PARCIAL por OCR, alertas e storage/provedor. Stack QA parado; volumes preservados.
- [ ] Readiness de primeiro cliente continua bloqueada por gaps aprovados e gates de aceite/privacy/provedores/operação/go-live. Sem alterações no servidor/EasyPanel/serviços existentes/GitHub, commit, push ou deploy.


## PERM-04 · proteção da timeline por `contact_view` · 2026-12-13
- [x] Identificado e corrigido controle de acesso ausente em `GET /api/contacts/:id/timeline`; usa `contactVisibilitySql` antes de ler fontes. Teste de integração confirma own 200, colega fora de mine 404, `none` 404.
- [x] Validação completa limpa PostgreSQL 16: DB 96/96; E2E 111/113, zero falhas e 2 skips declarados; CTT-19 6/6 e focais aprovados; persistência, readiness e log scan aprovados. Artefatos `artifacts/qa/20261213T142011Z/`.
- [ ] PERM-04 parcial até aceite da matriz/perfis e escopos dos demais módulos. Nenhuma alteração externa, publicação ou deploy.

## PERM-04 · vínculos respeitam `contact_view` · 2026-12-13
- [x] Contato não pode ser criado/atualizado com empresa invisível; Flow não pode ser criado/editado com contato ou empresa invisível. Retorno uniforme 404.
- [x] Regressão integrada limpa aprovada: DB 96/96; E2E 111 pass, 0 fail, 2 skips; CTT-19 6/6; demais verificações integradas sem falha. Artefato `artifacts/qa/20261213T142847Z/`.
- [ ] Aceite da matriz/perfis e gates de cliente ainda pendentes; readiness global não foi declarada concluída.

## PERM-04 · exportação e lote · 2026-12-13
- [x] Cobertura E2E de visão `mine` para exportação CSV (sem contato peer) e ação em lote (peer retorna 404).
- [x] Fixture CPF sintético ampliada para reduzir colisão entre execuções; integração limpa passou DB 96/96, E2E 111/113 (2 skips declarados), focais, persistência, readiness e log scan. Artefatos `artifacts/qa/20261213T143730Z/`.
- [ ] Aceite de perfis/módulos e gates globais continuam abertos; nenhuma alteração externa.


## PRM-R4 · histórico de Flow em conversas · 2026-12-13
- [x] Evento de início não persiste o título do Flow; detalhe/timeline de conversa ocultam origem sem `flow.view`. Timeline do Flow oculta `conversationId` sem `conv.view` ou fora do escopo. Regressão API/PostgreSQL FLW-12 passou 26/26; fixture declara `contact_view=all`, coerente com 0076.
- [x] QA integrado limpo reconstruído em `artifacts/qa/20261213T150949Z/`: DB 96/96, E2E 111/113 (2 skips declarados), focais e readiness passaram, log scan 0. Relatório `docs/qa/PRMR4-HISTORY-SENSITIVE-QA-20261213.md`.
- [ ] PRM-R4 continua parcial: inventário dos demais eventos de histórico e aceites permanecem. QA será parado preservando volumes; sem ação em servidor/EasyPanel/GitHub, commit/push/deploy.

## CONV-09 / CTT-18 · fila preferencial · 2026-12-13
- [x] Decisão local BL-03 aplicada: gerente ativo e autorizado → fila preferencial compatível → fila padrão; gerente offline/em pausa espera na fila compatível; preferência incompatível é auditada e usa padrão, sem troca de canal silenciosa.
- [x] Migration 0077, catálogo scoped, cadastro/edição e roteamento inbound simulado implementados. Focal PostgreSQL/API 9/9; integração migrations 0001–0077: DB 96/96, E2E geral 111 pass/0 fail/2 skips, focais e readiness/log scan aprovados. Evidência `docs/qa/CONV09-PREFERRED-QUEUE-QA-20261213.md`, `artifacts/qa/20261213T153530Z/`.
- [ ] CONV-09/CTT-18 PARCIAIS até inbound real por provedores, configuração por canal e aceite do cliente. BL-03 está resolvido como decisão técnica local; CONV-08 e demais gaps seguem. Sem servidor/EasyPanel/GitHub/deploy, commit ou push.

## PRM-R4 · visibilidade dos históricos de Contatos · 2026-12-13
- [x] Corrigida autorização ausente em quatro endpoints (`status-history`, `change-history`, `first-contact-history`, `marketing-consent/history`): todos validam `contactVisibilitySql` antes de consultar eventos; fora do escopo retorna 404 uniforme.
- [x] E2E `contact-module-view` agora verifica mine e none para os quatro endpoints. Verificação integrada migrations 0001–0077: DB 96/96; E2E 111 pass/0 fail/2 skips; CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 UI 1/1; CONV-12 UI 1/1; CTT-27 UI 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; log scan 0. `git diff --check` passou.
- Evidência `docs/qa/PRMR4-HISTORY-SCOPE-QA-20261213.md`, `artifacts/qa/20261213T154731Z/` com manifesto e SHA256SUMS. QA parado pelo projeto exato e volumes preservados.
- [ ] PRM-R4 permanece PARCIAL enquanto os outros campos/eventos de histórico nos módulos não forem inventariados e comprovados. Nenhuma mudança em servidor/EasyPanel/serviços existentes/GitHub; sem commit/push/deploy.

## PRM-R4 · históricos de contato e ocultação de motivo sensível · 2026-12-13
- [x] Quatro endpoints de histórico agora validam `contactVisibilitySql` antes da consulta; `mine/none` fora de escopo retorna 404. Motivo livre de mudança de status é `null` sem `contact.sensitive.read` tanto em `status-history` quanto na timeline.
- [x] E2E prova visão mine/none e marcador sintético ausente do corpo bruto. Corrigido bind SQL e teste de persistência para usar Master quando o contato inbound não tem gerente de conta.
- [x] Verificador integrado limpo concluído com projeto/volumes novos: DB 96/96; E2E 111 pass/0 fail/2 skips; focais e UI passaram; persistência 1/1; seed production guard recusado; readiness 503→200; scan de logs 0. Evidência final `artifacts/qa/20261213T160645Z/`, relatório `docs/qa/PRMR4-HISTORY-SCOPE-QA-20261213.md`.
- [ ] PRM-R4 ainda requer inventário dos outros campos/eventos de histórico nos demais módulos; não declarar prontidão global. QA final parado pelo projeto exato, volumes preservados; produção, servidor, EasyPanel, serviços existentes e GitHub intocados; sem commit/push/deploy.

## Escopo das rotas de empresa · 2026-12-13
- [x] Ficha, timeline, edição e exclusão de empresa agora aplicam `contact_view`, uniformizando com listagem, contatos vinculados e Flows. Contrato API atualizado; ação fora de escopo retorna 404 sem mutação.
- [x] E2E `contact-module-view` passou 1/1 (também no grupo integrado: teste 32); `mine` nega leitura/timeline/escrita, preservando empresa, e `group` permite leitura autorizada. Atividades isoladas: 9/9.
- [ ] Verificação integrada não concluída: execução nomeada fora da allowlist e tentativa com prefixo permitido teve falha intermitente em lembrete de atividade (110 pass, 1 fail, 2 skips); DB checks 96/96. Detalhes em `docs/qa/COMPANY-VIEW-SCOPE-20261213.md` e `artifacts/qa/20261213T163230Z/`. Typecheck local não executável por `tsc` ausente/Node 20; build API/web via Docker e `git diff --check` passaram.
- [x] Somente os dois projetos Compose QA desta rodada foram encerrados por nome exato; volumes de QA preservados. Servidor/EasyPanel/serviços/GitHub e publicação intocados.
- [ ] Primeiro cliente continua não pronto; seguir correções locais e inventário cross-module PRM-R4, sem declarar release completa.

## CTT-21 · concorrência do lembrete interno · 2026-12-13
- [x] Corrigida a corrida do `GET /api/notifications`: inbox aguarda `pg_advisory_xact_lock` se scheduler periódico detém o lock; periodic sweep mantém `pg_try_advisory_xact_lock`. Unit test novo cobre a escolha do lock.
- [x] No Compose QA Node 22: db-checks 96/96, E2E principal 111 pass/0 fail/2 skips; o caso completo de lembretes passou 3/3 execuções adicionais. TAP e SHA256 em `artifacts/qa/20261213T164046Z/reminder-reruns/`.
- [ ] Integração completa não fechou: a sessão do script terminou durante o terceiro caso da UI CONV-39, após registrar 2/7 casos e sem `summary.txt`. O unit test novo não rodou devido a dependências locais `tsx`/TypeScript ausentes; não instaladas. Relatório `docs/qa/ACTIVITY-REMINDER-SCHEDULER-RACE-QA-20261213.md` preserva limites e evidências.
- [x] Somente a stack QA `doctorsale-prm-reminderlock-20261213` foi encerrada; containers/redes exatos ausentes e volumes QA preservados. Servidor/EasyPanel/serviços/GitHub intocados; sem commit/push/deploy.
- [ ] CTT-21 e prontidão do primeiro cliente continuam sem aceite global; continuar gaps aprovados e verificação abrangente.

## PRM-R4 · busca de histórico de conversa por contato · 2026-12-13
- [x] `GET /api/contacts/:id/history`, com e sem `q`, valida `contact_view` antes de listar conversas ou devolver excertos de mensagens; fora do escopo retorna 404. Teste E2E cobre mine e none, contato próprio/peer e os dois modos.
- [x] Revalidação limpa integral: DB 96/96; E2E 111 pass/0 fail/2 skips; focais/UI aprovados; persistência 1/1; production seed guard; readiness 503→200; logs 0. Evidência final `artifacts/qa/20261213T161326Z/`, relatório `docs/qa/PRMR4-HISTORY-SCOPE-QA-20261213.md`.
- [ ] PRM-R4 segue parcial até inventário de históricos nos demais módulos. QA exato encerrado com volumes preservados; sem mudanças em produção, servidor, EasyPanel, serviços existentes, GitHub, commit, push ou deploy.
- [ ] Tentativa integrada CTT-21 posterior: Compose validou configuração e construiu imagens, mas daemon Docker retornou `network … not found` na subida do DB; testes nem iniciaram. Projeto QA exato encerrado, volumes preservados. Registro atualizado em `docs/qa/ACTIVITY-REMINDER-SCHEDULER-RACE-QA-20261213.md`; integração e unit test permanecem pendentes.
- [x] Revalidação integrada subsequente passou em stack limpa Node 22: DB 96/96; E2E 111/0/2 skips; CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10 PASS; CTT-27 1/1; seed guard, persistência, readiness 503→200 e scan logs 0. Artefatos/hash `artifacts/qa/20261213T165127Z/`. Stack QA exata encerrada com volumes preservados. Unit test CTT-21 passou 1/1 em container temporário Node 22, com origem read-only e sem instalação no worktree. Readiness do cliente segue globalmente incompleta.


## FLW-19 · responsável padrão em modelos de processo · 2026-12-13

Implementado localmente: migration 0078 associa responsável padrão ativo do mesmo tenant apenas a modelos de processo; API permite configurar/limpar, valida tenant/estado e herda na criação sem responsável explícito. Override explícito segue sujeito a `flow.assign`; mudanças não reatribuem flows existentes. Se o padrão ficar inativo, a criação falha com 409 até correção. UI mostra seleção e pré-seleciona padrão. Contrato atualizado; FLW-19 permanece PARCIAL pelos demais gaps, inclusive D-02 e configuração abrangente.

Verificador integrado limpo `scripts/verify-local.sh`: DB 96/96; E2E 112 pass/0 fail/2 skips declarados; CONV-09/10 9/9; CTT-19 6/6; FLW-19 UI 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10 PASS; CTT-27 1/1; seed guard, persistência 1/1, readiness 503→200 e scan de logs 0. Evidência `artifacts/qa/20261213T172035Z/` e `docs/qa/FLW19-DEFAULT-RESPONSIBLE-QA-20261213.md`. Stack de QA removida por nome exato, volumes preservados. Servidor/EasyPanel/serviços/GitHub remoto sem alterações; sem commit/push/deploy. Prontidão para primeiro cliente segue aberta.


## CTT-28 · tags profissionais · 2026-12-13

Implementado localmente vínculo de tags `professional` separado de tags `contact` (migration 0079, FK composta tenant/tipo, RLS e grants mínimos). API exige permissões de Contatos existentes e aplica `contact_view` em leitura/escrita; auditoria guarda só contagem. UI mostra tags roxas no bloco Profissional do card e cabeçalho de Conversas. Teste E2E cobre tipo, tenant, acesso, inativação e visão `mine`; Chrome cobre card 12/12 e cabeçalho dentro da suíte de Conversas.

Verificação integrada limpa: DB 98/98; E2E 113 pass/0 fail/2 skips; focais CONV-09/10 9/9, CTT-19 6/6, FLW-19 1/1, D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CTT-27 1/1, CTT-28 UI 12/12, logout 10 cenários; persistência, seed guard, readiness 503→200 e scan de logs 0. Evidência `docs/qa/CTT28-PROFESSIONAL-TAGS-QA-20261213.md` e `artifacts/qa/20261213T175107Z/` (SHA256SUMS verificado). Compose QA encerrado por nome exato; volumes sintéticos preservados.

CTT-28 continua PARCIAL enquanto matriz de permissões por tipo (BL-01) não for resolvida e aceita. Sem alteração de servidor/EasyPanel/serviços/GitHub remoto, sem commit/push/deploy. Prontidão do primeiro cliente segue aberta.

## CONV-40 · encerramento de conversas em lote · 2026-12-13

Implementação local parcial: nova permissão `conv.close.bulk` Master-only por padrão (migration 0081), rota transacional limitada a 100 conversas da mesma fila, checagem de escopo/estado/versão, motivo obrigatório, tag de conversão opcional, evento e auditoria próprios por protocolo; UI com filtro de fila, seleção e confirmação explícita. Mensagem não vazia retorna `provider_unavailable`; não há envio simulado. CONV-40 permanece PARCIAL sem provedor real, verificação automatizada desta fatia e aceite funcional. Nenhuma alteração remota ou no servidor.

- [x] CONV-40 validado localmente: API/UI 2/2; CONV-01 10/10; CTT-28 Chrome 12/12. Stack fresca DB 100/100, E2E 113/0/2 skips, persistência, seed guard, readiness e log scan aprovados. O script integrado foi encerrado pelo limite da sessão durante CTT-28; a etapa restante passou separadamente. Evidência `docs/qa/CONV40-BULK-CLOSE-QA-20261213.md`.
- [ ] CONV-40 permanece PARCIAL por mensagem opcional sem provedor aprovado e aceite funcional do cliente. Primeiro cliente não liberado; privacidade/jurídico, provedores/contratos, aceite, revisão operacional, go-live ainda abertos. Sem mudança no servidor/EasyPanel/GitHub remoto, sem commit/push/deploy.

## CONV-36 · tags manuais de conversa · 2026-12-13

Migration 0082, API e UI locais implementam aplicação manual de tags `conversation` com `conv.tag.apply`, Master-only por padrão, permissão adicional, isolamento tenant, controle de versão, bloqueio após encerramento, evento/auditoria agregada e filtro na fila. QA isolado passou API/PostgreSQL 1/1 (Master concedeu pelo endpoint real e sessão do agente refletiu a chave; perfil seed restaurado e fixtures removidas), UI Chrome 2/2 e DB checks 102/102. Evidência `docs/qa/CONV36-CONVERSATION-TAGS-QA-20261213.md`, artefatos `artifacts/qa/20261213T222956Z-conv36/`. A cobertura foi adicionada a `scripts/verify-local.sh`; sintaxe validada.

- [ ] CONV-36 permanece PARCIAL até aceite funcional e validação operacional no primeiro cliente; tags automáticas seguem GATED (BL-09). Compose exato parado, volumes preservados. Nenhuma alteração no servidor, EasyPanel, serviços preexistentes ou GitHub remoto; sem commit/push/deploy. Orca read-back reconciliado no worktree `prod-readiness-local` (in-progress, HEAD 87c9186).

## Verificação integrada local · 2026-12-13

`scripts/verify-local.sh` passou no Compose `doctorsale-readiness-20261213`: DB 102/102; E2E base 113/0/2 skips; CONV-36 API 1/1 + UI 2/2; focais CONV-40 2/2 API e UI, CONV-09/10 9/9, CTT-19 7/7, FLW-19 1/1, D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, C-11 1/1, CONV-12 1/1, logout 10 cenários, CTT-27 1/1 e CTT-28 12/12; seed guard, persistência, readiness e log scan aprovados. Verificador estático de referências achou 69 chaves, 68 concedíveis e apenas `dsp.approve_volume` explicitamente indisponível sem referência de backend; isso não certifica autorização semântica. Relatório `docs/qa/INTEGRATED-VERIFY-CONV36-20261213.md`; hashes finais em `artifacts/qa/20261213T224845Z/`. Primeiro cliente segue sem liberação por gaps/gates globais. Stack QA parada, volumes preservados; sem servidor, EasyPanel, serviços existentes, GitHub remoto, commit/push/deploy.

## Revisão de testes de autorização Dashboard/Flows · 2026-12-14

Fixtures antigas que pediam agregação usando `flow.view_global` foram alinhadas ao catálogo atual: os testes agregadores usam equipe sintética ampla com `flow.view_group`; novos testes para Vendas/série/funil verificam que grant legado sem equipe produz agregados vazios de escopo próprio; o teste de Flows comprova 403 no pedido global. TypeScript parse e `git diff --check` passaram. Não rodei a suíte backend por falta de dependências e pela regra de não instalar sem ordem específica. **Pendente antes da release:** execução em CI da suíte backend completa, revisão semântica cross-module de autorização, aceite do cliente e gates de privacidade/provedor/operacionais. Sem commit/push/deploy, sem mudanças em servidor/EasyPanel/serviços existentes.
## PRM-R4 · fechamento local de subrecursos · 2026-12-14

- [x] Fotos, documentos de contatos/empresas e atividades privadas validam `contact_view` nas consultas/mutações auditadas; importação CSV exige visão `all` para impedir inferência por duplicidade global. E2E mine cobre os caminhos de leitura/alteração descritos no relatório.
- [x] `scripts/verify-local.sh` passou em duas execuções isoladas; final DB 102/102, E2E 114/116 (0 falhas, 2 skips declarados), focais, persistência 1/1, seed guard, readiness 503→200 e scanner de logs 0. `SHA256SUMS` validado em `artifacts/qa/20261214T031334Z/`.
- [ ] PRM-R4/PERM-04 e CTT-13/21/22 permanecem PARCIAIS; semantic authorization reviewer segue false e upload-finalization/conclusão cross-scope não têm E2E dedicado. Relatório `docs/qa/PRM-R4-CONTACT-SUBRESOURCES-SCOPE-QA-20261214.md`.
- [x] Stack QA removida por projeto exato, volumes sintéticos preservados. Servidor/EasyPanel/serviços preexistentes/GitHub remoto sem alterações; sem commit/push/deploy. Primeiro cliente não liberado.

## Verificação integrada retomada · 2026-12-14

- [x] DB 102/102; E2E principal 114/0/2 skips; focais listados no relatório; CONV-11 regressão PostgreSQL 13/13; persistência 1/1; seed guard, readiness 503→200 e scan de logs 0.
- [x] O script agregado encerrou com código 143 após BL-01 6/6; as etapas restantes foram retomadas manualmente e passaram no mesmo Compose. Não registrar como wrapper único exit 0. Relatório `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-RETRY-20261214.md`; evidências `artifacts/qa/20261214T070649Z/`.
- [x] Projeto QA exato limpo; volumes sintéticos preservados, porta liberada e `doctorsale-verify` saudável. `main` GitHub continua `d5cd6157`; nenhuma escrita remota, produção/EasyPanel/serviços, commit/push/deploy.
- [ ] Primeiro cliente continua NÃO LIBERADO: auditoria semântica global de autorização, CI regressiva verde, gaps e gates externos de privacidade/fornecedor/aceite/operação/go-live permanecem pendentes. Exceções do usuário: rotação de credenciais, backup externo e designação de responsável.

## Simulação local do backend e read-back GitHub · 2026-12-14

- [x] Backend local no container Node 22: TAP geral 888 (881 pass, 0 fail/cancelados, 7 skips declarados; exit 0); focais 187/187; npm ci/audit (0 findings)/typecheck/build/migrations 0001–0085 passaram. Relatório `docs/qa/LOCAL-BACKEND-CI-SIMULATION-20261214.md`, artefatos `artifacts/qa/backend-auth-review-20261214/`.
- [ ] Não é CI oficial: read-back GitHub para main d5cd6157 e branch 87c9186 encontrou zero runs/status checks; alterações locais não integradas. Checker heurístico de permissões sem missing reference, mas ainda `semantic_authorization_reviewed:false`.
- [ ] Primeiro cliente NÃO LIBERADO: auditoria semântica completa, CI oficial após integração, gaps aprovados e gates externos continuam pendentes. Servidor/EasyPanel/serviços/produção intocados; sem commit/push/deploy.

## Read-back público read-only · 2026-12-14

- [x] GET sem sessão em `/`, `/healthz`, `/api/health/live` e `/api/health/ready` respondeu HTTP 200; readiness publicou schema 0058. GitHub `main` está em 0058, branch feature remota em 0060 e worktree atual em 0085 (migrations 0061–0085 sem commit). O digest/commit implantado não foi identificado; readiness não significa aceite. Evidência `docs/qa/LOCAL-BACKEND-CI-SIMULATION-20261214.md`.
- [x] Nenhum acesso ao painel ou alteração no servidor/EasyPanel/produção foi feito.
- [ ] A versão pública não representa as mudanças locais de implementação. Primeiro cliente continua não liberado; integração/CI oficial e gates funcionais/externos seguem pendentes.

## Repetição do wrapper integrada · 2026-12-14

- [x] Stack QA nova alcançou health e DB checks 102/102; checker rodou sem referência inesperada ausente. Runner recebeu exit 143 durante o E2E principal, depois de iniciar subteste 33; artefatos parciais em `artifacts/qa/20261214T072434Z/`. Sem afirmar passe/falha da suíte interrompida.
- [x] Containers/redes exatos removidos, volumes sintéticos preservados, porta 18475 liberada. Outros projetos/produção intocados.
- [ ] O wrapper completo exit 0 permanece sem evidência. Passes da tentativa anterior são por etapa e estão registrados no relatório.

## Produtos · escopo e cálculo do simulador · 2026-12-14

- [x] Isolado o cálculo de políticas e regras de pagamento por escopo global/categoria/família; corrigida concatenação de `numeric` textual na soma e validado contrato monetário (centavos inteiros, percentuais e faixas). Evidência `docs/qa/PRODUCT-PRICING-SCOPE-QA-20261214.md`.
- [x] Suíte focal PostgreSQL 28/28; typecheck/build Node 22; diff check aprovados.
- [ ] PERM-03 continua PARCIAL; primeiro cliente não liberado por revisão semântica global, CI oficial e gates funcionais/externos ainda pendentes. Sem servidor/EasyPanel/GitHub remoto/commit/push/deploy.

## PRM-R6 · escalada de visão por atribuição/convite · 2026-12-14

- [x] `PUT /api/access/users/:id` e `POST /api/access/invitations` agora verificam `contact_view` do perfil-alvo contra a visão do ator antes de qualquer mutação.
- [x] `access-routes.test.ts` 40/40; integração PostgreSQL `doctorsale_app`, migrations 0001–0085, 11/11; build/typecheck passaram. Prova negativa: gestor `mine` não atribui/convida perfil `all`, retorna 403, mantém associação e não insere convite. `docs/qa/PRM-R6-CONTACT-VIEW-ASSIGNMENT-QA-20261214.md`.
- [ ] PRM-R6 continua parcial/proposto; auditoria semântica global, demais escopos, CI GitHub e gates de primeiro cliente continuam abertos. Sem produção/EasyPanel/GitHub writes, commit/push/deploy.

### Revisão adicional: grupos Equipe e `contact_view=group` · 2026-12-14
- [x] Gestor sem visão global de contatos não cria nem mantém grupos com `isEquipe=true`; pode rebaixar um grupo Equipe, reduzindo o acesso.
- [x] Regressão Fastify 42/42 e integração PostgreSQL 16 com `doctorsale_app` 12/12 passaram; Master cria Equipe e gestor mine não cria nem amplia membros. Typecheck/build Node 22 aprovados. Evidência e cleanup em `artifacts/qa/20261215-prm-r6-team-postgres-case/README.md`.
- [ ] PRM-R6 e revisão semântica global seguem parciais; nenhuma mudança em produção, EasyPanel ou GitHub remoto, sem commit/push/deploy.

## Regressão integrada final local · 2026-12-14

- [x] `scripts/verify-local.sh` chegou a `concluído` em stack nova/exclusiva: DB checks 102/102; E2E 114/116, zero falhas e dois skips declarados; todos os focais do script aprovados; seed guard; persistência 1/1; readiness 503→200; scan de logs 0. Imagens API/web e migrations 0001–0085 aprovadas. Evidência e manifesto validado: `docs/qa/INTEGRATED-VERIFY-FIRSTCLIENT-FINAL-20261214.md`, `artifacts/qa/20261214T085429Z/`.
- [x] Stack QA exata parada; volumes sintéticos preservados. Diff do estado dos outros containers locais vazio antes/depois do stop. Nenhum serviço existente foi reiniciado/parado. Sem escrita em servidor, EasyPanel, DNS, banco de produção, credenciais, GitHub remoto, commit, push ou deploy.
- [x] Reconciliação de contagem do mapa: REC §1 = 17 PRONTO, 90 PARCIAL, 21 AUSENTE, 71 GATED, 19 PENDENTE, 5 N/A e 1 MOCKUP; texto narrativo divergente corrigido para os totais da tabela.
- [ ] Primeiro cliente continua **NÃO LIBERADO**: `semantic_authorization_reviewed:false`, alterações locais sem CI oficial, gaps aprovados e gates de privacidade/base legal/retensão, provedores/e-mail, aceite da empresa, operação e autorização de go-live. Exceções do usuário: rotação de credenciais, backup externo e designação de responsável.
- [x] Read-back GitHub atualizado: `main` em `d5cd6157`, branch remota `codex/prod-readiness-local` em `87c9186`; CI #16 passou no commit anterior `a29683f` em 12/12. Isso não valida o worktree local corrente. Fonte pública: https://github.com/adriano2bx/doctorsale/actions.

### Errata e reexecução após correções focais · 2026-12-14

- [x] A evidência integrada anterior foi sucedida por `artifacts/qa/20261214T091757Z/`; manifesto SHA256SUMS conferido. DB 102/102, E2E 114 pass/0 fail/2 skips declarados, CTT-28 12/12, focais do verificador, seed guard, persistência 1/1, readiness 503→200 e scan de logs 0.
- [x] A stack `doctorsale-firstclient-release2-20261214` foi parada por nome exato; volumes sintéticos preservados; diff dos estados dos outros containers antes/depois vazio.
- [x] Inspeção focal de 16 famílias da administração de acessos corrigiu auto-remoção de `access.view`/`access.manage`; typecheck/build e rotas 43/43 passaram em Node 22 descartável. Relatório `docs/qa/ACCESS-ADMIN-SELF-LOCKOUT-QA-20261214.md`.
- [ ] Isto não fecha a revisão semântica global (`semantic_authorization_reviewed:false`), CI GitHub para o worktree, lacunas aprovadas, privacidade/base legal/retenção, provedores/e-mail, aceite, operação ou go-live. Primeiro cliente não liberado. Sem produção/EasyPanel/GitHub remoto/commit/push/deploy.

### Rechecagem npm audit · 2026-12-14

- [x] Backend e frontend: `npm audit` (todas as dependências) e `npm audit --omit=dev --audit-level=high` sem vulnerabilidades; execução Node 22, lockfiles read-only, sem alterações. Evidência com SHA256SUMS em `artifacts/qa/20261214T093500Z-npm-audit/`.
- [ ] Não substitui SBOM/scanner de imagem, CI oficial ou pentest; gaps e gates do primeiro cliente continuam abertos.

### Reconfirmação pública read-only e Compose EasyPanel · 2026-12-14

- [x] GET público `/`, `/healthz`, `/api/health/live`, `/api/health/ready`: 200; `/api/me` sem sessão: 401; homepage `noindex`, MVP local/dados fictícios; schema servido `0058_dsp_campaign_permanent_gate`.
- [x] `sh deploy/easypanel/validate-compose.sh`: exit 0, 33 verificações estáticas.
- [ ] Schema público permanece anterior ao worktree 0085; validação estática não prova deploy, proxy/SSL ou readiness funcional. Sem escrita em servidor/EasyPanel.

### Revisão focal de outliers de autorização · 2026-12-14

- [x] AST 247 rotas/45 fontes; quatro endpoints sem auth literal classificados como health/login/redeem. Sete handlers autenticados sem `need()` literal conferidos em código e testes: `/api/me`, settings/channels, checklist por atribuição atual, notificações por destinatário e flow-tasks por permissão/ownership/escopo.
- [x] Não foi encontrado defeito adicional nesta amostra; evidência e limites em `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`.
- [ ] Revisão integral semântica dos 247 handlers ainda não concluída; `semantic_authorization_reviewed:false` e primeiro cliente não liberado.

### Teste dedicado do gate de configuração de canais · 2026-12-14

- [x] `GET /api/settings/channels`: perfil sem ambos grants recebe 403 sem nomes sintéticos; `channels.manage` e `queues.manage`, cada um isoladamente, recebem 200. Integração PostgreSQL 16, suíte 20/20, com TAP/SHA-256 em `artifacts/qa/20261214T095000Z-channels-get/`.
- [x] Runner descartável saiu; DB QA sintético parado e volume preservado. Nenhum outro container local foi alterado; produção permaneceu intocada.
- [ ] A revisão rota→requisito segue incompleta; esta evidência não libera o primeiro cliente.

### Escopo da leitura de canais e filas · 2026-12-14

- [x] `GET /api/settings/channels` passou a filtrar canais/filas por visão ou atribuição efetiva e a devolver cabeçalho mínimo de canal para ator com somente escopo de fila; UI não mostra controles de canal fora do escopo. Achado, implementação e limites em `docs/qa/CHANNELS-QUEUES-SCOPE-READ-QA-20261214.md`.
- [x] PostgreSQL 16 focal 20/20; backend typecheck/build e frontend typecheck/build em Node 22. Evidências com SHA-256 nos diretórios listados no relatório. DB sintético parado, volume preservado; produção e serviços existentes intocados.
- [x] Extensão de escopo: nomes de usuários/grupos filtrados; settings globais ocultos sem `queues.manage`; alteração de grupo exige escopo completo; capacidades preservam overrides de usuários ocultos e rejeitam alterações fora do escopo. Regressão PostgreSQL 16/schema 0085 22/22 e builds backend/frontend aprovados. Evidências finais em `artifacts/qa/20261214T101800Z-settings-owner-scope-final/` e `artifacts/qa/20261214T101900Z-owner-scope-build/`.
- [ ] Isso fecha apenas a configuração de canais/distribuição; auditoria semântica global, CI oficial, reconciliação dos requisitos e gates do primeiro cliente continuam bloqueando liberação. Produção intocada.
- [x] Fila padrão fora do escopo é mascarada em GET/PATCH; salvar outros campos omite mudança e preserva associação no banco. Regressão 20/20 em schema 0085; backend/frontend build passaram novamente. Relatório atualizado em `docs/qa/CHANNELS-QUEUES-SCOPE-READ-QA-20261214.md`.

### C-10 · precedência de horários · 2026-12-14

- [x] Resolver do payload confirma precedência aprovada REC §9 item 4 (canal > fila > geral); teste focado 1/1 e typecheck backend Node 22 passaram. Evidência `artifacts/qa/20261214T102200Z-hours-precedence/`.
- [x] Decisão final da PROP §5 C-10 confirma canal > fila > geral e substitui a sugestão inicial de fila primeiro; teste do resolver do payload 1/1 + typecheck Node 22. C-10 PRONTO local; horários e mensagens por provedor continuam no gate de CONV-03.

### C-09 · limites de distribuição · 2026-12-14

- [x] Integração PostgreSQL 16/schema 0085 1/1 provou teto global, override individual acima do global, recusa de nova atribuição quando todos atingem capacidade e distribuição contínua quando global e override são nulos. Typecheck Node 22 passou. Evidência `artifacts/qa/20261214T103000Z-c09-capacity/`.
- [x] Gap map reclassificado de PARCIAL para PRONTO local. Sem dependência de provedor real para esse mecanismo; aceite do cliente e prontidão global continuam abertos.

### C-16 · aviso de Z-API · 2026-12-14

- [x] Selo acessível “Não oficial” e alerta aparecem somente para Z-API; nenhum controle de ativação/conexão. Chrome headless/API sintética 1/1 e build Node 22 aprovados.
- [x] C-16 classificado PRONTO localmente. Integração real continua GATED por BL-08. Relatório `docs/qa/ZAPI-NONOFFICIAL-BADGE-QA-20261214.md`; evidência/hashes `artifacts/qa/20261214T104500Z-c16-zapi-ui/`.
- [ ] Primeiro cliente permanece não liberado; CI oficial, requisitos e gates externos ainda pendentes.

### Grants indisponíveis · revisão estática · 2026-12-14

- [x] Callsite review dos 15 grants indisponíveis: `need()` e helpers de Flows/Dashboards fazem bloqueio por `grantable:false`; `dsp.approve_volume` não tem ação. Nenhum bypass de grant legado foi identificado nesta checagem.
- [ ] Revisão integral dos 247 handlers e campos/escopos ainda aberta; `semantic_authorization_reviewed:false`. Registro `docs/qa/SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`.

### PRM-R1/R2 · escopo das opções de recursos · 2026-12-14

- [x] `GET /api/access/resources` filtrado pelo escopo efetivo; exceções `channels.view_all` e `queues.view_all` são independentes. Rotas access 44/44, typecheck Node 22 aprovado.
- [x] Evidência `docs/qa/PRM-R1-R2-ACCESS-RESOURCE-SCOPE-QA-20261214.md`, artefatos/hash `artifacts/qa/20261214T111000Z-access-resource-scope/`; sem PostgreSQL, CI oficial ou publicação.
- [ ] Auditoria semântica global e gates do primeiro cliente continuam abertos.

### CTT-18 / CONV-10 · permissão de gerente de contas · 2026-12-14

- [x] Implementada `contact.manager.edit` conforme decisão delegada: grant inicial Master/Administrador, sem concessão aos demais perfis; options e candidatos filtrados por tenant e visão.
- [x] Rotas dedicadas para contatos e empresas permitem editar gerente sem `contact.write`, com auditoria e histórico; criação/edição combinada exige a permissão para `accountManagerId` explícito.
- [x] Backend focal Node 22 70/70, typecheck e frontend build aprovados; checker 71 declaradas/55 concedíveis/15 indisponíveis; `git diff --check` limpo. Relatório `docs/qa/CTT18-MANAGER-PERMISSION-QA-20261214.md`.
- [x] Revalidação integrada em QA isolado: PostgreSQL 102/102; E2E 115/0/2 skips; persistência 1/1; readiness 503/200; logs sensíveis 0. Backend Node 22 em grupos 903/0/7 skips e os oito casos condicionais de throttle passaram 8/8. Typecheck backend e build frontend passaram; migration 0087 corrige histórico de gerente no contato. Evidência `artifacts/qa/20261214T112453Z/`.
- [ ] Migrações 0086/0087 precisam passar pelo pipeline normal; aceite do cliente e provedores inbound reais continuam gates. Auditoria semântica global (247 handlers) segue aberta. Nada foi enviado ao servidor ou GitHub.

### Auditoria semântica · Produtos e Serviços · 2026-12-14

- [x] Revisão estática das 40 rotas: tenant, gates, custo/margem, estoque, import/export e simuladores. Sem bypass evidente nesta família. Relatório `docs/qa/PRODUCT-AUTHORIZATION-REVIEW-20261214.md`.
- [x] Confirmado que `products.discount.approve` permanece indisponível e bloqueia a rota que atualmente autoaprovaria sem pedido/segundo aprovador. Nenhuma proposta promovida.
- [ ] PRD-09–12 ainda parcial; revisão dos demais módulos e dos 247 handlers permanece aberta. Checker não será marcado semanticamente completo até reconciliação requisito/campo/escopo e evidência independente.


### Regressão de escopo em mutações de Contatos · 2026-12-14

- [x] Corrigidas as rotas de consentimento de marketing e remoção do primeiro contato, que não restringiam contato por `contact_view`.
- [x] PERM-04 cobre mutação própria e negação sem efeitos para colega; verificação isolada DB 102/102, E2E 115/0/2 skips, persistência 1/1, readiness 503/200, scan sensível 0. Evidência `artifacts/qa/20261214T114805Z/`; relatório `docs/qa/CONTACT-MUTATION-SCOPE-QA-20261214.md`.
- [ ] Revisão semântica dos 247 handlers, pipeline oficial, requisitos faltantes e gates externos/aceite continuam abertos. Nenhum deploy, push ou alteração no servidor.


### Mensagens de Conversas · saída real ainda indisponível · 2026-12-14

- [x] Revisão focal das rotas de saída, entrada simulada, entrega e retry; controles de permissão/visibilidade confirmados na evidência Node 22 `artifacts/qa/20261214T112453Z/backend-node22-batch-6.tap`. Relatório `docs/qa/CONVERSATION-OUTBOUND-SECURITY-QA-20261214.md`.
- [ ] Provedor real, contrato de integração, credenciais configuradas e homologação não existem no runtime atual. Backend recusa saída real em produção (503, sem efeitos); aceite operacional do cliente segue aberto.


### CI oficial · run 17 e correções · 2026-12-14

- [x] Commit `cb7f78b6f63d5ed11e2974f11a27b133ea040581` publicado somente na branch de trabalho para acionar CI; `main` intacta. Secret scan, container build/SBOM e EasyPanel Compose static guards passaram.
- [x] Corrigida asserção frontend que esperava texto antigo; suíte local Node 20 passou 14/14.
- [x] Corrigido `RUNTIME_CONFIG_TEST_ADMIN_URL` para serviço PostgreSQL isolado `postgres-bootstrap` (5433), evitando criar/apagar papéis na base principal da regressão.
- [ ] Aguardando CI Node 22 do novo commit para validar os ajustes; a rodada anterior teve um teste frontend e o teste backend runtime-config-hardening falhos. Sem merge/deploy/servidor.


### CI oficial · run 18 · 2026-12-14

- [x] Commit `e6c1c0e940a87b6489135a36b88e599e0076231a` passou CI: Backend Node 22/PostgreSQL 16 941/941; Frontend 14/14; npm audit 0 vulnerabilidades; secret scan, imagens OCI/SBOM e Compose guards verdes.
- [ ] Branch de trabalho ainda não integrada à main. Provedor de mensagens reais, requisitos funcionais restantes, auditoria semântica de 247 handlers e gates externos/aceite permanecem abertos. Sem deploy ou alteração do servidor.


- [x] CI run 19 passou no HEAD `f1dd85914b421a44869efaaa370a1a850fd6e0f3` (todos os jobs verdes), confirmando também o commit documental do run 18. Branch sem merge/deploy.


- [x] CI oficial run 20 passou integralmente no HEAD `d61a7bb8b73785036685189f450be9cb3ecc0931` (backend, frontend, secret scan, OCI/SBOM e EasyPanel guards). Reconciliação documental apenas; branch sem merge/deploy. Primeiro cliente continua bloqueado por gaps de produto, mensageria real, revisão semântica global e gates de privacidade/aceite/operação.


- [x] Hardening do parser ClamAV: resposta INSTREAM limitada a 1 KiB; suite sintética Node 22 3/3 (OK, FOUND e payload sem terminador), typecheck passou. Relatório `docs/qa/CLAMAV-RESPONSE-BOUND-QA-20261214.md`.
- [ ] CTT-22 e PRD-05 seguem parciais: falta homologar/configurar fornecedor de storage e ClamAV, observabilidade/retention, resolver base legal e migrar objetos legados. Sem dados reais nem mudança em produção.

- [x] CI oficial run 22 no commit `3f59159a9cd4771b0f692d77c1739f1c37587097`: backend 944/944 e demais jobs (frontend, secrets, OCI/SBOM, Compose) verdes. O hardening continua local à branch e não representa aprovação de storage real ou liberação de cliente.
## CTT-22 · corrida de visibilidade no upload de documento · 2026-12-14

- A finalização bloqueia o proprietário e o tipo documental ativo enquanto grava, serializando a alteração de gerente/inativação concorrente. Falha de upload S3 tenta enfileirar remoção e excluir apenas a linha `pending`; sweeper existente permanece como fallback de crash.
- Testes Fastify com doubles (fake S3/DB) 2/2 cobrem falha de gravação parcial e inativação antes da finalização; typecheck passou. Não prova integração do provedor nem do banco nesse ramo.
- Regressão em CI com PostgreSQL real e S3 falso passou os dois casos e removeu o tenant sintético; run 49301528248 no commit `903f0df1810a2c1f0f826a49b4f02aacf54ef7c5`: backend 948/948, frontend 14/14 e demais jobs verdes. Não homologa provedor S3 real.
- E2E determinístico com duas sessões PostgreSQL: troca de gerente aguarda lock, upload retorna 201 e mudança confirma depois; suíte integrada DB 102/102, E2E 115/0/2 skips declarados, readiness 503→200 e scan sensível 0. Evidência `docs/qa/CONTACT-DOCUMENT-OWNER-LOCK-QA-20261214.md` e `artifacts/qa/20261214T131639Z/`.
- CI run 49296533641 passou integralmente no commit `3bb9c1466fa473b9de845093d483fc86bce48378`: backend 944/944, frontend 14/14, secret scan, OCI/SBOM e Compose guards.
- CI run 49298357399 passou integralmente no commit `f5d6da0a07d08676574b4e62a55b3a257831b1c8`, incluindo a nova cobertura: backend 946/946, frontend 14/14, secret scan, OCI/SBOM e Compose guards.
- Sem integração de S3 nesta rodada. CTT-22 continua PARCIAL e primeiro cliente NÃO LIBERADO; nenhuma alteração no servidor/EasyPanel/produção/outros serviços.

## Errata documental CTT-22 · 2026-12-14

Corrigi no cabeçalho do gap map a afirmação superada “caminho S3 sem integração nesta rodada”. A integração atual usa PostgreSQL real e S3 compatível falso em CI (49301528248); não valida fornecedor comercial. CTT-22 permanece PARCIAL e primeiro cliente não liberado. `git diff --check` passou; sem mudança de runtime, serviço ou produção.

## Auditoria focal de autorização · leituras de Conversas · 2026-12-14

Revisadas `GET /api/conversations`, `GET /api/conversations/:id` e `GET /api/conversations/:id/timeline` contra PRM-R1/R2/R4 aprovados. Lista/detalhe/timeline exigem `conv.view` e aplicam `visibility()` para canal, fila, visão/ocultação e tenant; detalhe/timeline verificam visibilidade antes das fontes do histórico. E2E registrados cobrem fila, canal e outro tenant; regressão integrada documentada 114/116 (2 skips). Nenhum bypass identificado nesta fatia. Não cobre pesquisa, exportação, contadores ou mutações; `semantic_authorization_reviewed:false` permanece. Relatório no inventário semântico.

## Revisão focal de mutações de Conversas · 2026-12-14

Inspecionados os handlers de aceite, resposta simulada, transição de entrega/reenvio simulado e fechamentos individuais/em lote/na fila. Escopo de canal/fila/tenant é aplicado via `visibility()` sob lock; permissões específicas são verificadas; o lote exige que todos os itens pertençam ao conjunto autorizado. Sem bypass identificado nesta família. Não inclui requisição, transferência, pendências, tags ou regras de Flow; envio real continua bloqueado sem provedor. Auditoria global permanece incompleta.

## Revisão focal · transferência e Pendentes · 2026-12-14

Inspecionadas transfer e rotas CONV-12. Grant/owner/scope e elegibilidade de destino são validados; alteração de estado e ocultação do remetente ocorrem na transação. Testes E2E cobrem visibilidade do destino/remetente e inválido; integração Pendentes cobre visões, canal/fila/tenant e conflito concorrente. Sem bypass encontrado; lacunas de notificação/cross-channel e revisão semântica total continuam. Evidência no `SEMANTIC-AUTH-ROUTE-INVENTORY-20261214.md`.

## PRM-R10 · minimização do card de contato · 2026-12-14

`contactCard` agora não busca dados sensíveis no PostgreSQL quando o ator não possui `contact.sensitive.read`: SELECT usa NULL tipado, não junta `contact_sensitive`/`contact_observations` e não calcula idade. Payload externo não mudou. `contact-search.test.ts` 21/21 e typecheck Node 22 aprovados. Evidência no inventário semântico; revisão global continua pendente.

## PRM-R10 · minimização da exportação CSV · 2026-12-14

Exportação comum de contatos deixou de consultar `contact_sensitive`. JOIN e filtro por convênio são gerados apenas para solicitação explícita e grant válido. Regressão focal 24/24 e typecheck Node 22 passaram; nenhuma alteração de resposta. Detalhes no inventário semântico; auditoria global segue aberta.

## CTT-23 · contatos vinculados respeitam visibilidade independente · 2026-12-14

A revisão estática dos endpoints de detalhe, paginação e timeline confirmou filtro de `contact_view` dos contatos associados e da âncora do cursor. Acrescentado E2E para empresa visível com contato de outro responsável, cobrindo cartão e lista. Execução pendente; não considerar validado até rodar no QA identificado. Nenhum bypass encontrado na inspeção focal. `semantic_authorization_reviewed:false` permanece.

Tentativa do E2E no QA `doctorsale-firstclient-authz2-20261214` parou no login Master sintético (403), antes do cenário e de qualquer gravação de negócio; seed não corresponde ao checkout. Não repetir nesse stack nem redefinir credenciais. Caso novo continua pendente e pode haver contador de throttle atualizado.

CI run `49311036103` passou nos cinco jobs no commit `0361ed0e976b7e3c3522f383b3b97ee35e444224`. Esse CI não executa o E2E CTT-23; validação dinâmica permanece pendente. Nenhuma mudança em `main`, sem PR/merge/deploy/servidor.

## PRM-R10 · consulta de similaridade · 2026-12-14

Removida leitura/junção de `contact_sensitive` da checagem de similaridade sem CPF autorizado. Com `contact.sensitive.read` e CPF informado, consulta preserva a checagem. Testes focais Node 22 26/26 e typecheck aprovados em container isolado sem rede/read-only. PRM-R10 global continua parcial; revisar os demais campos e handlers sensíveis antes de certificar.

Follow-up PRM-R10 na resposta de conflito de `POST /api/contacts`: removido JOIN sensível sem CPF; caminho autorizado continua testado. Focal atualizado 28/28 Node 22 e backend typecheck aprovados. CI 49312539286 validou o commit anterior 4d8b448; a extensão do catch segue no próximo commit/CI. Revisão semântica global permanece aberta.

PRM-R10: busca paginada comum deixa de juntar/referenciar tabela sensível sem grant; busca autorizada por CPF e filtro de convênio preservam o escopo aprovado. `contact-search.test.ts` 30/30 e typecheck Node 22 passaram em container sem rede/read-only. CI pendente para o commit novo; revisar demais leitores antes de considerar PRM-R10 completo.

## PRM-R10 · regressão de busca de Contatos · 2026-12-14

- [x] Restaurar placeholder booleano de CPF no SQL autorizado e evitar alias de JOIN sensível no caminho sem grant.
- [x] Focal Node 22 31/31 e typecheck.
- [x] `scripts/verify-local.sh` QA isolado: PostgreSQL 102/102; E2E principal 115 aprovados/0 falhas/2 skips; grupo adicional 1/1; seed production guard, persistência, readiness 503→200 e scan sensível 0. E2E focal 6/6.
- [x] Relatório `docs/qa/CONTACT-SEARCH-MINIMIZATION-QA-20261214.md`; evidência sanitizada `artifacts/qa/20261214T145949Z/`.
- [ ] CI do commit `6e878c0f52aa299592ee0a8408510fc5d324fae7`, run 49316694325, ainda pendente.
- [ ] Auditoria semântica completa, requisitos e validações externas, gates de privacidade/aceite/go-live continuam necessários; primeiro cliente NÃO LIBERADO.

### Errata CI · PRM-R10 · 2026-12-14

Run 49316694325 do commit de código foi cancelado por supersessão; run 49316920314 no HEAD `06d6945be2006f46afb7816cbc88b2c0b2b20821` passou todos os cinco jobs (backend/PostgreSQL, frontend, secret scan, OCI/SBOM, Compose). O código corrigido está incluído nesse HEAD e no CI verde. Primeiro cliente permanece não liberado.

### CI final da branch de prontidão · 2026-12-14

- [x] Run 49317956361 success no HEAD `b7a388daa4ad3c8872e59632e33f10e3c37fcb44`; backend 960/960, frontend, secret scan, OCI/SBOM e Compose guards.
- [ ] Sem PR/merge/deploy. `main` d5cd615. Gates de primeiro cliente continuam abertos; produção intocada.

### Fechamento CI · 2026-12-14

Run 49317956361 success no HEAD b7a388d, todos os cinco jobs verdes (backend 960/960). Reconciliados GitHub/Orca/portfólio; `main` continua d5cd615 e este trabalho permanece branch sem PR/merge/deploy. Produção/EasyPanel/serviços existentes não tocados. Primeiro cliente não liberado.

### PR draft e recuperação de acesso · 2026-12-14

- [x] PR draft #1 aberto da branch completa para `main`: https://github.com/adriano2bx/doctorsale/pull/1; 56 commits/285 arquivos, sem merge.
- [x] CI do HEAD 576ce470, run 49318615809, passou 5 jobs (backend 960/960); CI da PR 49320137263 iniciou após criação.
- [x] Recuperação Master revisada estaticamente e registrada: one-shot em perfil isolado, sessão revogada/versionada, auditoria sem senha/e-mail, teste PostgreSQL existente. Ainda não implantada nem executada.
- [x] Corrigido status documental do E2E CTT-23 e do runbook.
- [ ] Primeiro cliente continua NÃO LIBERADO; gates de produto, autorização semântica global, privacidade, provedores, aceite e go-live pendentes. Sem alteração no servidor.

### Revisão focal de autorização · tarefas Flow · 2026-12-14

- [x] Revisar quatro rotas de tarefas, helpers e testes existentes; nenhum bypass encontrado neste recorte.
- [x] Registrar `docs/qa/FLOW-TASK-AUTHORIZATION-REVIEW-20261214.md` e atualizar inventário semântico.
- [ ] Revisão global dos 247 handlers, produto/privacidade/provedores/aceite/go-live seguem abertos; cliente NÃO LIBERADO.
- [ ] CI dos novos commits 5d7cb0b e documentação de estado pendente neste registro.
- [x] Sem deploy/merge/operação no servidor; PR #1 permanece draft.

### Revisão focal de autorização · Chat Interno · 2026-12-14

- [x] Revisar participantes, leitura e envio; nenhum bypass encontrado no recorte.
- [x] Alinhar comentário técnico do cursor com o contrato e registrar evidência.
- [x] `git diff --check` sem erros.
- [ ] CI da atualização, revisão global dos handlers e gates de primeiro cliente seguem pendentes.

### CI das revisões focais Flow/Chat · 2026-12-14

- [x] HEAD c0bfc2f: runs 49322284045 e 49322305564 passaram todos os cinco jobs.
- [x] Evidências focais Flow e Chat registradas; alteração de runtime inexistente, comentário atualizado.
- [ ] Auditoria de autorização global e gates de produto, privacidade, provedores, aceite e go-live continuam abertos. Sem merge/deploy/servidor.

### Revisão focal de Empresas · 2026-12-14

- [x] Revisar rotas de leitura/escrita e helpers; nenhum bypass encontrado no recorte.
- [x] Registrar relatório e atualizar inventário semântico.
- [ ] Auditoria global, cobertura de todos os requisitos e gates externos/cliente continuam abertos.

### PRM-R10 · requisição de Saúde · 2026-12-14

- [x] Evitar SELECT de convênio/plano sem grant e manter TUSS fora do caminho negado.
- [x] Regressão Node 22 2/2 e backend typecheck em container isolado read-only.
- [x] Relatório QA e erratas no mapa/inventário.
- [ ] CI do commit com a correção pendente; auditoria global e demais release gates continuam abertos.

### CI da correção PRM-R10 Requisição · 2026-12-14

- [x] Runs 49324904456 e 49324925376 passaram os cinco jobs no HEAD 786f55a.
- [x] Regressão Node22 2/2 e typecheck backend aprovados antes do push.
- [ ] Gates de produto, privacidade/dados reais, provedores, aceite e go-live continuam; nenhum deploy ou operação no servidor.

### PRM-R6 · associação de usuários a Equipes · 2026-12-14

- [x] Corrigir expansão de `contact_view=group` por associação fora do escopo do gestor.
- [x] Adicionar regressão de integração PostgreSQL: negação sem gravação e controle permitido no próprio grupo.
- [x] Backend typecheck Node 22 passou em container isolado read-only.
- [ ] CI do commit e integração PostgreSQL remota ainda pendentes; auditoria semântica global e release gates continuam abertos.

### Dashboards e sessão · reconciliação focal · 2026-12-14

- [x] Revisar estaticamente as rotas atuais de Dashboard contra gates, escopos e testes já registrados; sem bypass identificado neste recorte.
- [x] Registrar relatório `docs/qa/DASHBOARD-AUTHORIZATION-REVIEW-20261214.md` e atualizar inventário de autorização.
- [x] Reconciliar achados históricos de sessão com limitador compartilhado, auditoria, logger, cookie, senha e no-store atuais; pendências de hosting/política continuam explícitas.
- [ ] Auditoria semântica global, privacidade, hosting, provedores, aceite e go-live permanecem abertos. Primeiro cliente NÃO LIBERADO.
- [ ] Alterações documentais aguardam diff review e CI; sem merge, deploy ou operação no servidor.

### CI final · correção de sincronização CTT-22 · 2026-12-14

- [x] Falha isolada no CI `237c39b`: teste verificava a fila antes da confirmação de remoção pelo worker.
- [x] Ajustar a espera para confirmar exclusão e fila vazia, mantendo timeout e asserts.
- [x] CI push 49335105181 e PR 49335119293 passaram cinco jobs; backend Node 22/PostgreSQL 16 964/964, zero falhas/skips.
- [x] Frontend, secret scan, OCI/SBOM e EasyPanel Compose guards aprovados.
- [ ] Primeiro cliente continua NÃO LIBERADO: revisão semântica global, privacidade, hosting, provedores, aceite e go-live abertos. PR draft; sem merge/deploy/operação no servidor.

### Autenticação · cookies duplicados · 2026-12-14

- [x] Recusar cookies `ds_session` duplicados antes de consultar a sessão, limpar o cookie e cobrir com regressão.
- [x] Reconciliar DEF-11 e inventário semântico sem afirmar `__Host-`/hosting validados.
- [x] CI push 49336640854 e PR 49336669677 passaram cinco jobs; backend PostgreSQL 965/965, zero falhas/skips.
- [ ] Prefixo `__Host-`, TLS/proxy e demais gates do hosting publicados ainda não verificados; primeiro cliente permanece NÃO LIBERADO.

### Reconciliação de sistemas · HEAD e75c43c · 2026-12-14

- [x] GitHub read-back: PR #1 OPEN/draft para `main` d5cd615; branch `codex/prod-readiness-local` em `e75c43c`.
- [x] CI de código `520465b`: push 49336640854 e PR 49336669677, backend 965/965 e todos os cinco jobs verdes.
- [x] CI de reconciliação documental `e75c43c`: push 49337425493 e PR 49337446384, cinco jobs verdes.
- [x] Atualizar relatório integrado, Orca worktree e catálogo do portfólio para HEAD/PR atuais.
- [ ] Sem merge/deploy/servidor. Auditoria semântica global, gaps aprovados, privacidade, hosting/provedores, aceite e go-live seguem abertos; primeiro cliente NÃO LIBERADO.

### Revisão focal de tipos de atividade · 2026-12-14
- [x] Revisar handlers GET/POST/PUT/DELETE de `activity-types.ts`, tenant/RLS, alias legado e proteção de exclusão; nenhum bypass identificado no recorte.
- [x] Manter explícito que permissão própria para Configurações › Atividades está sem decisão (`docs/qa/ACTIVITY-TYPES-QA.md`); inventário global continua `semantic_authorization_reviewed:false`.
- [x] HEAD anterior 6558610 passou CI push 49338474207 e PR 49338494623, cinco jobs cada.
- [ ] Revisão semântica das demais rotas e demais gates de primeiro cliente permanecem abertos. PR #1 OPEN/draft; servidor intocado.

### CONV-11 · observação e notificação de transferência · 2026-12-14
- [x] Implementar observação opcional limitada a 500 caracteres, registro imutável na timeline e visualização no histórico.
- [x] Para destino usuário, gravar notificação interna somente ao destinatário; listar/ler sob `conv.view`, tenant, ownership e visibilidade atual.
- [x] Atualizar migration 0088, contrato HTTP, interface do transfer e sino.
- [x] Backend/frontend typecheck, frontend wiring focal 2/2 e `git diff --check` passaram.
- [ ] Integração PostgreSQL adicionada, aguarda CI Node 22/PostgreSQL 16. Build local falhou por EACCES nos diretórios de saída existentes; não ajustar permissões. CONV-11 e first-client readiness seguem parciais; servidor intocado.

### Correção do harness CONV-11 · 2026-12-14
- [x] Inspecionar CI PR 49341862139: migration/build e demais jobs passaram; backend 966/967, uma falha 415 apenas porque o helper do teste enviou POST sem JSON.
- [x] Alinhar teste aos POSTs da UI, que enviam `application/json` com `{}`.
- [ ] Re-run completo do CI e regressão PostgreSQL pendentes; sem liberação de CONV-11 até resultado verde.

### CI verde · CONV-11 observação/aviso · 2026-12-14
- [x] PR CI 49342592203 passou os cinco jobs; backend Node22/PostgreSQL16 967/967, zero falhas/skips, migration 0088 incluída.
- [x] Frontend build+wiring, Compose guards, secret scan e OCI/SBOM passaram.
- [ ] Push workflow 49342572709 ainda rodava nesta leitura; demais lacunas de CONV-11 e first-client gates seguem abertas. PR draft; sem merge/deploy/servidor.

### Revisão focal · respostas rápidas · 2026-12-14
- [x] Revisar estaticamente gates, ownership, tenant, visibilidade de conversa/fila e auditoria de respostas pessoais e compartilhadas.
- [x] Registrar `docs/qa/QUICK-REPLIES-AUTHORIZATION-REVIEW-20261214.md` e atualizar inventário; nenhum bypass neste recorte.
- [ ] Envio real, provedor, revisão global de 247 handlers e demais release gates permanecem pendentes; primeiro cliente NÃO LIBERADO.

### Revisão focal · Tags · 2026-12-14
- [x] Revisar catálogo, tenant/RLS, tipos e operações de aplicação por família; nenhum bypass cross-tenant aparente no recorte estático.
- [x] Registrar lacuna da permissão por tipo conforme REC §9/PROP §6, sem promover decisão pendente.
- [x] Evidência em `docs/qa/TAGS-AUTHORIZATION-REVIEW-20261214.md`; inventário semântico atualizado.
- [ ] Revisão global de autorização, definição aprovada para grants de aplicação e gates de primeiro cliente permanecem abertos. PR draft, sem merge/deploy/servidor.
- [x] CI push 49344076132 e PR 49344094923 do commit 4b16ac3 passaram cinco jobs cada; backend PostgreSQL 16, frontend, secret scan, OCI/SBOM e Compose guards verdes.
- [x] Verificador heurístico de referências: 71 grants declarados, nenhuma chave concedível sem referência literal inesperada; isso não conclui revisão semântica.

### Revisão focal · fila Meus E-mails · 2026-12-14
- [x] Revisar estáticamente sessão, permissionamento, owner, tenant/RLS, grants por coluna, busca e auditoria; nenhum bypass aparente neste recorte.
- [x] Registrar limites de provedor, caixas coletivas, envio/anexos/protocolo e retenção em `docs/qa/EMAIL-QUEUE-AUTHORIZATION-REVIEW-20261214.md` e inventário.
- [ ] Integração e retenção ainda sem aceite/homologação; auditoria global e demais gates de primeiro cliente permanecem abertos.

### CI verde · revisão fila de e-mail · 2026-12-14
- [x] CI push 49345000251 e PR 49344982401 do commit c7ad6a3 passaram cinco jobs cada; backend PostgreSQL 16, frontend, secret scan, OCI/SBOM e Compose guards verdes.
- [ ] Provedores/retention e demais gates permanecem abertos; sem merge/deploy/servidor.

### Revisão focal · conversas Pendentes · 2026-12-14
- [x] Revisar estáticamente escopo, permissões, ownership, corrida de retomada, janela e privacidade de observações/lembretes.
- [x] Registrar alcance e limites em `docs/qa/PENDING-CONVERSATIONS-AUTHORIZATION-REVIEW-20261214.md` e inventário.
- [ ] Revisão semântica global, requisitos CONV-12 remanescentes e outros gates de primeiro cliente permanecem abertos.

### Correção PERM-04 · conclusão de atividade após mudança concorrente de escopo · 2026-12-14
- [x] Fechar TOCTOU: lock de contato/atividade e rechecagem de `contact_view` antes da resposta.
- [x] Regressão PostgreSQL 16 concorrente 1/1, zero falhas/skips; backend typecheck passou.
- [x] Relatório/TAP registrados; apenas projeto Docker QA dedicado foi parado, volumes sintéticos preservados.
- [ ] CI oficial da branch e auditoria semântica global ainda pendentes; primeiro cliente permanece não liberado.

### PERM-04 · TOCTOU em atividades e lembretes
- [x] Corrigir conclusão de atividade e leitura de lembrete: serializar com troca de gerente e revalidar `contact_view`.
- [x] PostgreSQL 16 concorrente cobre ambos os endpoints; foco 1/1, zero falhas/skips; backend typecheck passou.
- [x] Relatórios e TAP local reconciliados; stacks QA criados nesta rodada parados com volumes mantidos.
- [x] CI oficial do commit combinado `fcd98da` passou: push `49350786358` e PR `49350805045`, cinco jobs verdes cada.
- [ ] Auditoria semântica global e gates de aceite/go-live permanecem pendentes; primeiro cliente NÃO LIBERADO.

### Verificação integrada local · 2026-12-14
- [x] `scripts/verify-local.sh`: E2E principal 115 pass/0 fail; suítes focais, UI, persistência, seed guard, readiness 503→200 e log scan 0 passaram.
- [x] API, DB e web healthy ao fim; containers QA exclusivos parados e volumes sintéticos preservados.
- [x] Typecheck backend, sintaxe E2E e `git diff --check` passaram.
- [x] Evidência local `artifacts/qa/20261214T173619Z/`.
- [x] CI remoto do commit `fcd98da` passou nos workflows push `49350786358` e PR `49350805045` (cinco jobs cada).
- [ ] Auditoria semântica integral e aceite/go-live seguem pendentes; primeiro cliente NÃO LIBERADO.

### Revisão focal · convites e sessões · 2026-12-14
- [x] Leitura estática de autorização/tenant e migrations 0061/0062; relatório `docs/qa/INVITATIONS-SESSIONS-AUTHORIZATION-REVIEW-20261214.md`.
- [x] Reconciliados testes de integração existentes para uso único, limites, revogação e isolamento; não executados nesta revisão.
- [ ] Auditoria semântica global, onboarding operacional, gates de cliente e go-live permanecem abertos; primeiro cliente NÃO LIBERADO.

### PRM-R9 · revogação ao inativar usuário · 2026-12-14
- [x] Inativação revoga tokens ativos na mesma transação do handoff; reativação exige novo login. Contagem fica auditada.
- [x] Access routes 44/44, backend typecheck e `git diff --check` passaram em Node 22.
- [x] CI verde no commit `9ad7283`: push `49360723789` e PR `49360734760`, cinco jobs cada; PostgreSQL confirmou revogação persistida, 401 após reativação e auditoria da contagem. Ver `docs/qa/USER-INACTIVATION-SESSION-REVOCATION-QA-20261214.md`.
- [ ] Auditoria semântica global e gates de primeiro cliente permanecem abertos.

### Organização e bootstrap do primeiro tenant · 2026-12-14
- [x] Revisão focal `company.ts`/migrations/bootstrap: sem bypass de tenant/autorização nas configurações; relatório `docs/qa/ORG-CONFIG-BOOTSTRAP-AUTH-REVIEW-20261214.md`.
- [x] Bootstrap one-shot oferece modos `evaluation` e `customer`; este último valida slug, nome e tipo explícitos e foi coberto por integração PostgreSQL descartável com criação usando exatamente os valores informados.
- [ ] Nenhum tenant real foi provisionado: dados de identidade/tipo do cliente não foram fornecidos nem aprovados. Convites exigem tenant existente; primeiro cliente NÃO LIBERADO até cadastro e gates gerais.
- [ ] Não presumir nome, slug ou tipo do primeiro cliente; `org_type` é imutável na ativação. Revisão semântica global permanece aberta.
### PRD-05 · autorização antes do parse de upload de produto · 2026-12-14
- [x] Confirmar sessão, grant e alvo tenant-scoped no `preParsing`, antes do corpo de até 20 MiB.
- [x] Revalidar após parse e antes do scanner; cobertura de 401/403/404 e desaparecimento concorrente (sem scanner/storage) passou 4/4 em Node 22; suite focal combinada 9/9 e typecheck passaram.
- [x] Registrar evidência e limites em `docs/qa/PRODUCT-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`.
- [x] CI push 49369977562 e PR 49369992760 passaram todos os cinco jobs, incluindo regressão Node22/PostgreSQL16, secret scan, Compose guards e OCI/SBOM.
- [ ] Homologação de scanner/storage comercial e gates gerais de primeiro cliente continuam pendentes. Sem produção/EasyPanel/servidor.
### CTT-13 · autorização antes do parse de foto de contato · 2026-12-14
- [x] Validar sessão, `contact.write` e visibilidade do contato em `preParsing`, antes de o parser que aceita até 20 MiB materializar o corpo (a validação funcional limita a imagem a 5 MiB).
- [x] Revalidar visibilidade após parse e antes de scanner; regressão sintética dos limites 4/4 e typecheck passaram.
- [x] Registrar limites e evidência em `docs/qa/CONTACT-PHOTO-UPLOAD-AUTH-BEFORE-PARSE-QA-20261214.md`.
- [x] CI push 49371687766 e PR 49371700021 passaram cinco jobs cada, incluindo regressão Node22/PostgreSQL16.
- [x] Revalidação após reconciliação documental: push 49372341860 e PR 49372357515 também passaram cinco jobs.
- [x] Follow-up com reconciliação das fotos: push 49372954830 e PR 49372971797 passaram cinco jobs.
- [x] Busca estática local encontrou três parsers binários customizados no backend; documentos, produto e fotos têm gate `preParsing` antes de bufferizar corpo.
- [x] Reconciliação adicional push 49373615639 e PR 49373627888: cinco jobs verdes cada.
- [ ] Homologação de scanner/storage ainda pendente; CTT-13 e primeiro cliente não liberados. Sem produção/EasyPanel/servidor.
### T-06 · cookie de sessão `__Host-` · 2026-12-14
- [x] Usar `__Host-ds_session` quando `cookieSecure=true`; manter cookie local HTTP e alinhar emissão, leitura, logout e expiração.
- [x] Focal auth-hardening 17/17 e typecheck Node 22; relatório `docs/qa/HOST-COOKIE-T06-QA-20261214.md`.
- [ ] Deploy/relogin não executados. TLS/HSTS/headers/portas e validação pelo domínio externo seguem pendentes; sem alteração no servidor/EasyPanel.
- [x] Regressões de bootstrap e Flow alinhadas ao cookie `__Host-` quando `cookieSecure=true`; fixture de desenvolvimento mantém `ds_session`.
- [x] CI do HEAD `85372df` passou nos cinco jobs tanto no push `49376981963` quanto na PR `49376997403`, incluindo regressão completa Node 22/PostgreSQL 16.
### CPB-27 / ORC-01–02 · configuração local · 2026-12-14
- [x] Criar categorias de requisição ligadas a funil de oportunidade e categoria de orçamento, com CRUD tenant-scoped e defaults neutros editáveis.
- [x] Proteger API com `flow.config.manage` + Business; limitar o funil ao tipo `opportunity`; limitar cores, validade, valores padrão e inativação de itens em uso.
- [x] Conectar tela de Configurações somente para Negócios.
- [x] Typecheck backend/frontend passou; atualizar mapa e QA sem promover itens gated.
- [x] Teste de integração PostgreSQL incluído na regressão 985/985; CI push `49384269563` e PR `49384281676` passaram cinco jobs cada. Criação/envio de orçamento, PDF, landpage, Copilot e notificação não fazem parte desta entrega.
- [ ] Primeiro cliente segue NÃO LIBERADO pelos gates globais. Sem alteração em EasyPanel/servidor/produção/outros serviços.

### FLW-17 · reconciliação do contrato · 2026-12-14
- [x] Corrigir afirmação obsoleta: item de checklist aparece em Minhas Tarefas como virtual e conclui/reabre pelo endpoint próprio, atualizando checklist e timeline; há evidência em `backend/test/flows.test.ts` e QA D-02.
- [x] Manter FLW-17 PARCIAL até aceite de cliente; não alterar requisitos ou aprovações.
- [ ] Submeter correção documental à CI; sem produção/EasyPanel/servidor.
### CONV-31 · criação manual de Flow a partir da conversa · 2026-12-14
- [x] Fonte conferida: REC §6.3 e PROP §3.3 marcam “Criar Flow manualmente” como Validado/✔; `flow.create` já é grantável. A classificação anterior como gated estava errada e foi corrigida.
- [x] Implementar criação vinculada com associação ao contato/empresa/protocolo, gerente responsável para conta nomeada, duplicidade visível e eventos nas duas linhas do tempo.
- [x] Expor modal em Atendimento com tipo/funil/etapa/título/valor/data; links entre Flow e conversa preservam visibilidade dos dois módulos.
- [x] Typecheck backend/frontend Node 22 passou.
- [x] API/PostgreSQL 1/1 e Chrome sintético 1/1 passaram; a API cobre gerente de conta, duplicidade sem revelar ID a quem não tem `flow.view`, timeline e tenant vizinho. Build Compose QA Node 22 e db-checks 102/102 passaram.
- [ ] Revisão independente de autorização e aceite operacional pendentes; manter PARCIAL. A falha anterior da regressão em `contact-activities.test.mjs` foi diagnosticada e corrigida em CTT-21; regressão atual passou 115/117, com 2 skips declarados e zero falhas.
- [x] Evidência focal `docs/qa/CONV31-FLOW-FROM-CONVERSATION-QA-20261214.md`; commit `27c83f0` no PR #1; CI run `49396813879` passou 5/5 jobs, backend Node 22/PostgreSQL 16 985/985.
- [x] Sem merge/deploy nem acesso/alteração de servidor/EasyPanel/produção.

### CTT-21 · commit de atividade antes de responder · 2026-12-14
- [x] Corrigir `POST /api/contacts/:id/activities` para enviar 201 após o commit de `withTenant`, evitando leitura imediata anterior à persistência.
- [x] Reproduzir falha anterior 1/80 e validar correção 80/80; execução integrada limpa passou DB 102/102, E2E 115 pass/0 fail/2 skips, focais, persistência 1/1, readiness 503→200 e log scan 0.
- [x] Relatório `docs/qa/CONTACT-ACTIVITY-COMMIT-BEFORE-RESPONSE-QA-20261214.md`; QA parado, volumes sintéticos preservados. Sem alteração em produção/EasyPanel/serviços.
- [x] CI oficial `49400895097` no commit de código `6acb497` e `49402153751` no HEAD documental `db283f1` passaram 5/5 jobs; backend Node 22/PostgreSQL 16 985/985 em ambos, demais jobs verdes.
- [ ] Seguir pelos gates globais do primeiro cliente; PR #1 permanece draft/open.

### Autenticação/proxy · reconciliação do estado atual · 2026-12-14
- [x] Reconciliar achados históricos: throttle compartilhado por conta via PostgreSQL e `Cache-Control: no-store` em `/api/` existem; evidências e limites registrados no adendo de `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`. CI oficial do commit `6acb497` passou 985/985 (run `49400895097`).
- [ ] Homologar endereço do cliente/rate limit por origem, TLS/HSTS/cookie Secure/confiança de proxy no hosting, MFA/recuperação/convite inicial conforme decisões aprovadas. Revisão semântica global e liberação do primeiro cliente continuam abertas.

### CTT-10 / isolamento de conversas · 2026-12-14
- [x] Executar os 2 cenários que a regressão integrada havia pulado em PostgreSQL `tmpfs` com guardas, fora da stack com volume persistente: 3/3; repetir `scope-loss`: 1/1. Evidência `docs/qa/SCOPE-ISOLATION-SKIPPED-E2E-QA-20261214.md`, artefatos/hash em `artifacts/qa/20261214T220852Z/`.
- [x] Tornar `scope-loss.test.mjs` repetível: contato com nome aleatório e encerramento da conversa em `finally`, após restaurar fila/canal. Os 2 casos permanecem skips na execução integrada padrão, pois exigem banco `tmpfs`; ver relatório para limite e setup.
- [ ] Revisão semântica global, gaps aprovados e gates de primeiro cliente seguem abertos.
- [x] CI do follow-up CTT-10/scope-loss, commit `61a1a9a`, run `49405594240`: 5/5 jobs; backend 985/985, zero falhas/skips.
## Autorização · configurações de Requisição e Orçamento · 2026-12-14
- [x] Revisadas estaticamente as cinco rotas de `requisition-settings.ts`; sessão, `flow.config.manage`, organização Negócios e tenant presentes; relatório adicionado.
- [x] Inventário AST atualizado para a superfície atual: 47 TS, 252 caminhos literais + 4 registros com template string; documentação anterior tinha 247 no snapshot inicial. Rotas de recursos/transferência cruzadas com evidências focais existentes.
- [ ] PROP mantém “Requisição e Orçamento” `➕`; não promovê-la a requisito. A extensão de `flow.config.manage` para CPB-27/ORC-02 e os perfis do cliente requer mapeamento explícito. Auditoria global permanece incompleta e primeiro cliente NÃO LIBERADO.

## Auditoria focal · autorização LST/DSP · 2026-12-14
- [x] Leitura estática das rotas, catálogo e contrato; nenhuma falha de autorização/tenant identificada nesta fatia. Audiência/candidatos mantêm `contact_view`; destinatários exigem grants e mascaram telefone.
- [x] Permissões ➕ permanecem fail-closed; publicação/simulação local não são envio externo. Parecer `docs/qa/DSP-LST-AUTHORIZATION-REVIEW-20261214.md`; inventário atualizado.
- [ ] Revisão global permanece incompleta (`semantic_authorization_reviewed:false`); LST/DSP e primeiro cliente seguem sem homologação. Sem testes novos ou alteração de produção.
- [x] CI oficial no commit focal `7eac6d1`: push `49420097202` e PR `49420106302`, ambos 5/5 jobs (backend Node22/PostgreSQL16, frontend, secret scan, Compose guards, OCI/SBOM).

## Recuperação break-glass do Master · 2026-12-14
- [x] Revisão estática encontrou barreiras do job one-shot e não encontrou endpoint de recuperação acessível a usuário da aplicação.
- [x] Alto privilégio `doctorsale_migrator`, permissões do EasyPanel não verificadas e operador declarado sem autenticação independente registrados; proposta de reset/2FA preservada.
- [ ] Não habilitar/executar no servidor; auditoria global e primeiro cliente permanecem abertos. Relatório `docs/qa/MASTER-PASSWORD-RESET-AUTHORIZATION-REVIEW-20261214.md`.

## Worker de exclusão de objetos privados · 2026-12-14
- [x] Revisão estática de worker, callsite, adapter e funções SQL; tenant/queue gates observados, sem bypass identificado. QA existente de storage sintético referenciado.
- [ ] Operação multi-instância, alertas/limites e storage comercial/restore não comprovados; PRD-05 permanece parcial. Relatório `docs/qa/PRIVATE-OBJECT-DELETION-WORKER-REVIEW-20261214.md`; auditoria global aberta.
- [x] CI oficial no commit `725181a`: push `49421766767` e PR `49421773017`, 5/5 jobs cada; backend Node22/PostgreSQL16, frontend, secret scan, Compose guards e OCI/SBOM verdes.

### LST-09 · link público mínimo de oferta · 2026-12-14
- [x] Implementar endpoint explícito de emissão/reemissão; persistir só hash; revogar token anterior; bloquear oferta vencida/encerrada; payload público mínimo sem sessão/cookie.
- [x] Criar página responsiva `/oferta`; token no fragmento, removido antes da chamada; `no-store`, `no-referrer`, `noindex`; ação de emitir/copiar link na lista publicada.
- [x] Migration `0091`; contrato LST, decisão delegada e mapa de gaps atualizados sem promover requisitos propostos.
- [x] Evidência de validação desta fatia: backend Node 22/PostgreSQL 16 989/989, frontend 18/18, E2E Chrome 2/2, build Docker frontend e aplicação da migration em DB descartável.
- [x] Criar relatório focal com evidências de testes/CI e limites explícitos; revisão independente de autorização/privacidade e aceite visual/funcional ainda são necessários antes de marcar LST-09 aceito.
- [ ] LST-09 permanece PARCIAL; PDF, chat, pedido, métricas e envio real ausentes/gated. Primeiro cliente NÃO LIBERADO; revisão semântica global, gates externos e hosting final seguem abertos.
- [x] Commit `efff846` enviado; CI push/PR 5/5 jobs. PR #1 aberto em draft, sem merge/deploy. Servidor, EasyPanel e demais serviços intocados.
- [x] Relatório `docs/qa/LST-09-PUBLIC-OFFER-QA-20261214.md` materializado com evidências, limites, CI push/PR 5/5 e reconciliação pendente do Orca.

### Guia EasyPanel · correção de estado e diagnóstico · 2026-12-14
- [x] Alinhar guia ao repositório público, registrar que `main` e o candidato no PR são diferentes e que não existe SHA/tag aprovado para go-live.
- [x] Incluir os erros efetivamente observados no painel e as verificações por etapa, sem segredos, com proteção explícita dos volumes e sem instruir alteração no servidor existente.
- [x] Commit `b57aca2` enviado e cabeça do PR #1 lida de volta; nenhum workflow foi disparado para o commit documental. CI de código `efff846` segue verde (5/5 jobs em push e PR). Primeiro cliente segue NÃO LIBERADO. Orca permanece UNRECONCILED.

### Revisão semântica · helpers de autorização e recontagem · 2026-12-14
- [x] Recontar com TypeScript AST: 47 arquivos fonte, 260 registros de rota (254 string literal, 6 templates; 4 com interpolação); preservar `247` apenas como contagem histórica.
- [x] Revisar `contact-search-input.ts`, `login-limiter.ts`, `pending-reminder-time.ts`, `migrations.ts` e callsites relevantes; testes focais Node 22 passaram 43/43. Parecer `docs/qa/SEMANTIC-AUTH-HELPER-REVIEW-20261214.md`.
- [x] Atualizar inventário e mapa de lacunas sem declarar cobertura global.
- [ ] Revisar requisito/rota/campo sensível/tenant/visão/estado/concorrência e testes para os 260 registros; `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO.

### Reconciliação da rota pública LST no inventário · 2026-12-14
- [x] Incluir `GET /api/public/lst/offer` entre as rotas intencionalmente anônimas; documentar bearer no cabeçalho, hash-only, payload mínimo, 404 genérico e evidências de validade/revogação.
- [x] Corrigir gap map: cinco rotas sem sessão no snapshot atual (health/live, health/ready, login, redeem de convite e leitura de oferta LST). Quatro templates AST usam interpolação.
- [ ] Auditoria das demais 255 rotas contra requisito/campos/tenant/escopo e perfis continua aberta; checker semântico permanece `false`.


## Verificação externa somente leitura · 2026-12-14

- Requisições públicas GET/HEAD em 22:50–22:51 BRT (15 Dec 2026 01:50 UTC): `https://doctorsale.com.br/` e `/api/health/ready` retornaram HTTP 200 via Cloudflare, TLS válido, sem envio de credenciais ou dados. A página enviou CSP, nosniff, DENY e no-referrer; readiness enviou `Cache-Control: no-store`.
- Readiness informou `schema=0058_dsp_campaign_permanent_gate`, coerente com a última migration de `origin/main` (`d5cd615`). A branch candidata (`ba975cf`) contém migrations até 0092. Isto confirma somente a disponibilidade e o schema do serviço principal naquele instante; não revela SHA/imagem, valida login nem autoriza dados de cliente. O PR #1 continua draft e não foi implantado.
- Nenhum servidor, EasyPanel, DNS, banco, volume, configuração ou serviço foi modificado. O primeiro cliente permanece NÃO LIBERADO por gaps de produto, auditoria semântica global, privacidade/base legal, provedores, aceite e go-live. Dispensados por decisão do usuário: rotação de credenciais, backup externo e designação de responsável humano. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261214.md`.

### HSTS · hardening da branch · 2026-12-15
- [x] Observação pública: domínio HTTPS válido; HSTS ausente na página e readiness.
- [x] Candidato local configura HSTS de um ano em todas as respostas Nginx; teste de cabeçalhos ampliado para interface, API e erros.
- [x] Smoke da imagem web 3/3; CI push `49445049364` e PR `49445053797` passaram 5/5 jobs cada no commit `495278e`.
- [ ] HSTS efetivo no domínio e GATE-04 seguem sem homologação; nenhuma alteração no servidor/EasyPanel.


### Reconciliacao do gate de hash de senha · 2026-12-15
- [x] Atualizar a revisão de autenticação: Argon2id já foi decidido e implementado no candidato; `security.ts` verifica Argon2id e preserva verificação scrypt legado, e migration 0059 rehasha após login válido sob lock. CI atual do candidato `495278e` passou nos workflows push/PR `49445049364`/`49445053797` (5/5 cada).
- [ ] Produção ainda não homologada: readiness pública reportou schema `0058`, anterior à migration `0059`; sem deploy autorizado, não há evidência de algoritmo/rehash no runtime. GATE-02 de produção e primeiro cliente continuam abertos; servidor intocado. Parecer reconciliado em `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md`.

### Auditoria focal · presença e avisos de transferência · 2026-12-15
- [x] Revisar estáticamente presença própria e notificações CONV-11: proprietário/destinatário, grant, tenant, visibilidade e RLS/FKs. Sem bypass identificado nesta fatia; observação livre exige minimização, sem inserir conteúdo clínico.
- [ ] Revisão global dos 260 registros permanece aberta (`semantic_authorization_reviewed:false`); sem teste novo nesta leitura e primeiro cliente NÃO LIBERADO. Relatório `docs/qa/PRESENCE-TRANSFER-NOTIFICATIONS-AUTH-REVIEW-20261215.md`.

### Rechecagem pública do domínio · 2026-12-14
- [x] GET somente leitura confirmou página pública HTTP 200 cujo título informa “MVP local (dados fictícios)”; `noindex` não limita acesso. Readiness 200 informou schema 0058, enquanto candidato local vai até 0092; HSTS continua ausente nas respostas públicas. Relatório `docs/qa/PUBLIC-ORIGIN-RECHECK-20261214.md`.
- [x] Revisão estática do workflow: permissões GitHub mínimas e Actions fixadas por SHA; npm audit + SBOM/proveniência, sem scanner de vulnerabilidades das imagens OCI.
- [ ] Primeiro cliente NÃO LIBERADO. Nenhuma mudança remota foi feita, conforme instrução expressa de não alterar o servidor. Não substituir a página nem publicar o candidato sem uma autorização que remova essa restrição e o aceite de go-live.

## Modo de interface cliente vs. avaliação · 2026-12-14
- [x] Corrigir os avisos permanentes de “avaliação/dados fictícios”: avaliação segue padrão fail-safe; build `customer` os remove sem alterar a simulação local nem integrações.
- [x] Propagar `DOCTORSALE_WEB_MODE` pelo Compose/Dockerfile e documentar que essa chave só muda a apresentação. Validador Compose passou; TypeScript passou; Vite builds e verificações dos bundles passaram em evaluation 1/1 e customer 1/1; `git diff --check` limpo.
- [x] CI no commit `06014ad`: push `49450587239` e PR `49450593146`, ambos 5/5 jobs. Bundles evaluation/customer 1/1 cada, wiring frontend 18/18, backend 991/991, Compose guards e Docker customer build passaram.
- [ ] Produção não foi modificada; o domínio ainda serve build de avaliação. Primeiro cliente NÃO LIBERADO. Evidência `docs/qa/FRONTEND-CUSTOMER-MODE-QA-20261214.md`.

## CTT-16 · atividades realizadas no cálculo de inatividade · 2026-12-15
- [x] Corrigir sweep para considerar `occurred_at` de atividades realizadas e `completed_at` de concluídas; atividades futuras apenas agendadas não contam como interação.
- [x] Adicionar teste PostgreSQL com quatro situações e limpeza de fixtures; TypeScript e `git diff --check` passaram localmente.
- [x] Corrigir fixture após a CI inicial revelar que `relationship` e `category` são obrigatórios por CTT-09; agora usa opções padrão sintéticas.
- [x] Tipar parâmetros UUID/text da fixture após segunda CI identificar inferência SQL ambígua.
- [x] CI final `042226c`: push `49453544586` e PR `49453545669`, 5/5 jobs cada; backend PostgreSQL 16 992/992, incluindo o teste de quatro situações.
- [ ] Scheduler/monitoramento final continua aberto; produção intocada e primeiro cliente NÃO LIBERADO. Evidência `docs/qa/CTT16-REAL-ACTIVITY-RESET-QA-20261215.md`.

### Reprodutibilidade das imagens do deploy · 2026-12-15
- [x] Fixar syntax frontend, Node 22 Alpine, Nginx Alpine e PostgreSQL 16.16 Alpine por digest observado nos builds verdes recentes.
- [x] Corrigir o guard Compose para exigir digest em cada linha `FROM` (o guard anterior podia aprovar base sem digest) e verificar o digest específico de Postgres.
- [x] `sh deploy/easypanel/validate-compose.sh` e `git diff --check` passaram localmente.
- [x] CI push `49454611958` e PR `49454620302`, commit `a7eab9b`, passaram 5/5 jobs cada; builds OCI por digest e guards Compose passaram. Scanner OCI foi adicionado e validado sob `Trivy v0.77.0` no follow-up abaixo. Digest reprodutível não significa livre de CVEs. Produção intocada; primeiro cliente NÃO LIBERADO. Relatório `docs/qa/BASE-IMAGE-DIGEST-PINNING-QA-20261215.md`.

### Varredura de CVEs nas imagens OCI · 2026-12-15
- [x] Adicionar scan Trivy aos OCI de API/web gerados com SBOM; gate HIGH/CRITICAL em SO e bibliotecas, inclusive não corrigidas.
- [x] Fixar action Trivy `v0.35.0` por SHA; inicialmente Trivy `v0.69.3`, versão segura após incidente supply chain de março/2026.
- [x] Execução inicial `49456058791`: o Trivy não abriu OCI tar; alterado Buildx para layout OCI em diretório (`tar=false`).
- [x] Scan `49456516678` encontrou 35 HIGH/CRITICAL na imagem API (34/1), todos no npm global, e 3 HIGH em BusyBox da imagem web. Removemos npm/npx só do runtime API e fixamos BusyBox, busybox-binsh e ssl_client `1.37.0-r32`.
- [x] CI do código `179b125`: push `49457840069` e PR `49457847190`, 5/5 jobs cada; backend 992/992, scans API/web sem HIGH/CRITICAL, smoke proxy e OCI `index.json` passaram.
- [x] Atualizar o scanner para Trivy `v0.77.0`, release oficial imutável (2026-12-01); CI `dbe6cc2` push `49458872241` e PR `49458879594`, 5/5 jobs cada; scans permaneceram sem HIGH/CRITICAL.
- [ ] Manter scanner/bases atualizados e escanear artefato de release; scan verde não é certificação. Nada foi publicado/implantado. Evidência `docs/qa/OCI-VULNERABILITY-SCAN-QA-20261215.md`.
## Isolamento de EasyPanel para candidato do primeiro cliente · 2026-12-15

- Parametrizado o alias da rede overlay do `web`: padrão `hermes_doctorsale_web`, substituível por alias único via `DOCTORSALE_EASYPANEL_WEB_ALIAS` para validação paralela.
- Atualizados `.env.example`, validador e guia. `sh deploy/easypanel/validate-compose.sh` aprovou as renderizações padrão e paralela; `git diff --check` passou. Nenhum recurso Docker/server foi tocado.
- Plano de validação/corte: `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md`; exige projeto e volumes novos, hostname HTTPS de validação e credenciais independentes, bootstrap único, aceite e reversão apenas da rota DoctorSale.
- [x] Commit `451ced1` enviado à branch existente; PR #1 read-back OPEN/DRAFT. CI push `49671097683` e PR `49671108394` passaram 5/5 jobs, incluindo backend/PostgreSQL, frontend, secret scan, Compose guards e OCI/SBOM/Trivy.
- [ ] Nenhum deploy, bootstrap, DNS, rota, merge ou escrita no servidor. Instrução expressa de manter o servidor intocado continua vigente. Cliente, domínio de validação, dados organizacionais, critérios de aceite, base legal/retenção e fornecedores ainda não identificados; primeiro cliente NÃO LIBERADO.

## Rechecagem pública somente leitura · 2026-12-15

- [x] Às 20:19 BRT, HEAD/GET públicos no domínio e readiness responderam 200 via Cloudflare; TLS verificado, CSP/nosniff/DENY/no-referrer presentes; HSTS ausente; título ainda “MVP local (dados fictícios)”/`noindex`; readiness `0058`. O candidato contém migrations até `0092`; SHA/digest em execução não foi identificado. Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261215.md`.
- [x] Nenhuma sessão, credencial, dado, configuração ou serviço foi acessado/modificado. A proibição de alteração do servidor segue em vigor.
- [ ] Primeiro cliente NÃO LIBERADO; PR #1 OPEN/DRAFT; revisão semântica global, gaps, cliente/base legal, fornecedores, aceite e hosting seguem abertos.

## Revisão estática de leitura de conversas · 2026-12-15

- [x] Revistos os GET de lista/detalhe e consultas dependentes: sessão + `conv.view`, filtro comum tenant/canal/fila/nível/ocultação, leitura de mensagens depois da confirmação de visibilidade. Nenhum bypass evidente nesta fatia; parecer `docs/qa/CONVERSATION-READ-AUTH-REVIEW-20261215.md`.
- [x] Corrigida a referência de base/CI em `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md` para HEAD `5863299c` e CI `49672821404`/`49672829817` (5/5 cada). CI para o commit documental `d33ed70`: push `49673883872` e PR `49673891287`, 5/5 cada; backend PostgreSQL e scans OCI passaram.
- [ ] Revisão dos 260 registros permanece aberta (`semantic_authorization_reviewed:false`); conteúdo de mensagens precisa de validação contextual do cliente. Primeiro cliente NÃO LIBERADO. Nenhuma mudança no servidor ou serviço existente.

## Worktree QA separado preservado · 2026-12-15

- [x] Read-back de `doctorsale-mvp-qa`: branch local `adrianooliveira-telefonia/doctorsale-mvp-qa`, HEAD `df75e959`; 2 arquivos rastreados modificados (`PROJECT_STATE.md`, `TRACKING.md`) e pastas `docs/qa/`, `tests/` não rastreadas antes desta sessão.
- [x] Nenhuma alteração, limpeza, checkout, cópia ou integração foi feita nesse worktree. O trabalho rastreável do objetivo segue em `prod-readiness-local`, PR #1.
- [ ] Primeiro cliente não liberado; manter a revisão semântica, gaps aprovados e gates externos registrados. Servidor/EasyPanel intocados.

## CONV-32 · autorização de etapa/responsável no Flow automático · 2026-12-15

- [x] Corrigir prévia para não listar etapas/usuários e limitar atribuição à regra configurada; endpoint retorna 403 para override sem permissões aprovadas.
- [x] Contrato HTTP atualizado; testes API/PostgreSQL 2/2, UI Chrome sintética 3/3, typecheck backend e build frontend no Docker passaram. CI `33a357b`: push `49678295535` e PR `49678301917`, 5/5 jobs cada.
- [x] Adendo de auditoria registra bypass e reconcilia conclusão anterior; detalhes em `docs/qa/CONV32-FLOW-ASSIGNMENT-AUTH-REVIEW-20261215.md`.
- [ ] Revisão semântica global incompleta, CONV-32 PARCIAL e primeiro cliente NÃO LIBERADO. Servidor/EasyPanel intocados.

## D-02 · autorização de notificações da checklist · 2026-12-15

- [x] Conferir tenant/destinatário e leitura cruzada; confirmar mascaramento do título do Flow e payload mínimo.
- [x] Reforçar teste E2E e rodar suíte Flows completa: 7/7 em PostgreSQL 16/Chrome sintético.
- [ ] Resultado focal sem bypass não completa a revisão global; primeiro cliente NÃO LIBERADO.

## Resgate de convites · revisão de evidência · 2026-12-15

- [x] Reconciliar análise da rota pública e migration 0062 com execução da suíte backend completa em CI Node 22/PostgreSQL 16: push `49680026936`, PR `49680038071`, ambos 5/5.
- [x] Registrar tentativa local Node 20 interrompida por SIGSEGV sem contabilizar como aprovação.
- [ ] Revisão global e gates de primeiro cliente continuam abertos.

## Checklist atribuído em Minhas Tarefas · 2026-12-15

- [x] Adicionado teste PostgreSQL para usuário sem `flow.view` com checklist atribuído: mostra somente item atribuído, título do Flow mascarado e detalhe segue `403`.
- [x] CI do commit `1312593`: push `49681638033` e PR `49681647375`, ambos 5/5 jobs; backend Node 22/PostgreSQL, frontend, guardas Compose, secret scan e builds/scans OCI verdes.
- [x] Parecer `docs/qa/FLOW-TASK-ASSIGNED-CHECKLIST-AUTH-REVIEW-20261215.md`; branch e PR #1 atualizados.
- [ ] Auditoria semântica global e gates externos de primeiro cliente continuam abertos; servidor/EasyPanel intocados.

## Ação de checklist por destinatário · 2026-12-15

- [x] Corrigida a UI que exigia `flow.move` (não grantable) apesar de a API autorizar assignment atual; tarefas pessoais mantêm `flow.task.manage`.
- [x] Regressão frontend 12/12, TypeScript passou; teste PostgreSQL cobre complete/reopen sem `flow.view` e sem `flow.move`.
- [x] CI `689ea4e`: push `49683454377` e PR `49683461107`, ambos 5/5, incluindo build de avaliação/cliente, backend, Compose, scans e proxy smoke.
- [x] CI da reconciliação documental `9d1e071`: push `49684004740` e PR `49684015390`, ambos 5/5.
- [x] Parecer `docs/qa/FLOW-CHECKLIST-COMPLETION-UI-AUTH-QA-20261215.md`; primeiro cliente continua NÃO LIBERADO e FLW-08 PARCIAL.

## Estado público e corte · 2026-12-16

- [x] Rechecagem pública somente de leitura: TLS/HTTP 200; avaliação/`noindex`, readiness 0058, HSTS ausente; candidato local até migration 0092.
- [x] Plano `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md` atualizado do SHA obsoleto para o código candidato `689ea4e` e evidências CI do código/docs.
- [x] Relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md` e `PROJECT_STATE.md` atualizados. Nenhuma sessão, alteração no servidor/EasyPanel, DNS ou serviços.
- [ ] GATE-04 e release de cliente permanecem abertos; não fazer deploy enquanto a restrição expressa de servidor vigente não for retirada.

## Download de documento privado sem cache · 2026-12-16

- [x] Identificada ausência de diretiva de cache em `GET /api/documents/:id/content`; adicionada resposta `Cache-Control: no-store`.
- [x] Teste de integração PostgreSQL + S3 sintético comprova status/bytes/cabeçalho; backend typecheck passou.
- [x] CI do código `97f0c99`: push `49685783156` e PR `49685792116`, ambos 5/5; log confirma o novo subteste na suíte completa.
- [x] Contrato HTTP e parecer `docs/qa/CTT22-PRIVATE-DOCUMENT-CACHE-REVIEW-20261216.md` registrados; servidor/EasyPanel intocados.
- [ ] CTT-22 permanece PARCIAL por storage/antimalware comercial, privacidade/retention, OCR/aceite e gates externos.

## CTT-22 · concorrência de escopo no download · 2026-12-16

- [x] Corrigida localmente a janela entre a autorização `contact_view` e a leitura de bytes: leitura protegida por bloqueio da linha do contato/empresa até validação do objeto.
- [x] Parecer documenta limite da evidência; não foram executados testes localmente nesta revisão.
- [x] CI push `49698684358` e PR `49698692265` passaram 5/5 jobs cada, com typecheck/build, regressão backend PostgreSQL, Compose, secret scan, builds/scans OCI e proxy smoke. Nenhuma execução local.
- [x] Nenhuma alteração em servidor, EasyPanel, DNS ou serviços publicados.

## CTT-13 · concorrência no download de foto privada · 2026-12-16

- [x] Corrigida localmente a janela de troca de `contact_view` durante a leitura da foto.
- [x] Parecer registra limites; nenhum teste local executado.
- [x] CI push `49699370537` e PR `49699379353` passaram 5/5 jobs cada; backend PostgreSQL, typecheck/build, Compose, scans e proxy smoke verdes.

## Rechecagem pública do DoctorSale · 2026-12-16 02:16 UTC

- [x] Dois GETs públicos sem autenticação confirmam HTTP/2 200, TLS, site de avaliação/noindex e schema readiness `0058` vs candidato `0092`.
- [x] HSTS ausente; Ray IDs registrados no relatório e no estado do projeto.
- [x] Plano de corte reconciliado com HEAD documental `ac1bd4c`, código `f01501b` e evidências CI recentes.
- [ ] GATE-04, revisão semântica global e demais gates de cliente seguem abertos. Nenhuma alteração no servidor/EasyPanel.

## Inventário AST de rotas e autenticação · 2026-12-16

- [x] Recontagem atual: 261 registros, incluindo 260 chamadas com verbo e um `app.route` com GET/POST = 262 handlers HTTP.
- [x] Triagem manual dos 11 resultados sem `requireAuth` inline; todos explicados por rota pública intencional, fail-closed ou helper de autorização.
- [ ] Revisão semântica requisito/campo/escopo/estado/perfil/concorrência dos 262 handlers permanece incompleta.

## Helpers centrais de política de acesso · 2026-12-16

- [x] Revisão estática de grantability, hierarquia de visão, filtros de contato e validação de escopo/grupos; nenhum bypass identificado nesta fatia.
- [x] Parecer focal registrado; testes existentes não foram executados localmente.
- [ ] Condições de corrida e reconciliação dos 262 handlers contra todos os requisitos/perfis continuam pendentes.

## GATE-03 · capacidade do limitador de login · 2026-12-16

- [x] Confirmado caminho de saturação: 10.000 slugs/e-mails sintéticos únicos podem esgotar a tabela antes da existência da conta; `/login` então falha fechado com 503 geral até o sweep.
- [x] Parecer QA, plano e relatório de segurança atualizados; sem teste de carga ou alteração de infraestrutura.
- [ ] Homologar rate limit por origem no proxy confiável, proteção contra bypass do origin e alerta/monitoramento. GATE-03 e primeiro cliente bloqueados.

## Runner local de QA · colisão de recursos · 2026-12-15

- [x] Encontrado conflito real: defaults `doctorsale-verify*` já existiam no Docker local, incluindo projeto ativo e volume persistente.
- [x] `scripts/verify-local.sh` recusa containers, volumes ou redes do projeto escolhido antes de criar evidência/segredos ou chamar Compose; teste fake Docker prova os três caminhos.
- [x] `sh -n` e `scripts/test-release-guards.sh` passaram (21 casos); preflight real default recusou com código 2. Só consultas read-only ao daemon; nenhum recurso existente alterado.
- [x] CI de `7c7c2fb`: push `49703827421` e PR `49703835490` passaram 5/5 jobs cada (backend Node22/PostgreSQL, frontend, Compose guards, secret scan e OCI/SBOM/Trivy).
- [x] Parecer `docs/qa/QA-RUNNER-ISOLATION-GUARD-20261215.md`.
- [ ] Suíte E2E ampla do runner não executada localmente: o Docker local tem múltiplos stacks ativos e 3.3 GiB disponíveis; CI verde do runtime não elimina a necessidade de homologação isolada. Primeiro cliente permanece NÃO LIBERADO pelos gates externos e de produto.
# Encerramento, tags e regras de Flow · revisão focal · 2026-12-16

- [x] Leitura estática focal das rotas de encerramento/tagging/configuração e migrations 0082–0084; nenhum bypass óbvio encontrado neste recorte.
- [x] Parecer `docs/qa/CLOSE-TAG-FLOW-SEMANTIC-REVIEW-20261216.md` registra divergências REC/PROP e limites da revisão.
- [x] Nenhum teste local executado; nenhum runtime/servidor alterado.
- [ ] Auditoria semântica de todos os handlers, aceite do primeiro cliente e gates de hosting/privacidade continuam abertos. Primeiro cliente NÃO LIBERADO.
- [x] CI do commit `80cc4d6a771303ca5b87e53706057a26becbc3ad` passou 5/5 em push `49715814185` e PR `49715822161`; PR #1 continua OPEN/DRAFT, sem merge/deploy.

## GATE-04 · origem pública · rechecagem somente leitura · 2026-12-16 04:16 UTC

- [x] GETs HTTPS anônimos confirmaram `/` HTTP 200 (página de avaliação/dados fictícios/noindex) e readiness HTTP 200/schema `0058_dsp_campaign_permanent_gate`; HSTS segue ausente.
- [x] CSP/nosniff/DENY/no-referrer presentes; Ray IDs no parecer `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0416UTC.md`.
- [ ] GATE-04 aberto: publicação servida não corresponde ao candidato conhecido; digest não identificado. Nenhum acesso autenticado ou alteração no servidor/EasyPanel/DNS/banco/volumes.

## Guia de instalação EasyPanel · 2026-12-16

- [x] Removida referência a SHA histórico candidato; o guia declara que não existe SHA/tag aprovada para go-live e exige consulta ao read-back atual.
- [x] Modo `customer` descrito como mudança visual apenas; sem inferência de funcionamento/aceite de módulos ou uso real.
- [x] `git diff --check` limpo; CI do commit `afd6c06` passou 5/5 no push `49717942698` e PR `49717952315`. PR permanece OPEN/DRAFT, sem merge/deploy.

## Mapa de lacunas · referência DSP/LST · 2026-12-16

- [x] Conferido source: `App.tsx:330` é Sair; `App.tsx:291` renderiza `CentralDisparos`; corrigida a referência no gap map.
- [x] Mantidas classificação PARCIAL e gates de envio real BL-08/BL-10; nenhum comportamento alterado.

## GATE-04 · read-back público anônimo · 2026-12-16 04:36 UTC

- [x] `/` e `/api/health/ready`: HTTP 200; página MVP local/dados fictícios/noindex e readiness schema 0058.
- [x] HSTS ausente; CSP/nosniff/DENY/no-referrer presentes. Ray IDs registrados em `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216-0436UTC.md`.
- [ ] GATE-04 permanece aberto: digest servido não identificado e origem não corresponde a release comprovada. Nenhum acesso autenticado ou alteração remota.

## PRIVACIDADE · checklist legal/operacional por operação · 2026-12-16

- [x] Criado checklist L-01–L-11 com links para LGPD compilada, orientação ANPD sobre incidentes e guia de agentes; inventário técnico faz referência ao checklist.
- [ ] Pendentes dados do primeiro cliente/fluxos, análise de base legal, papéis, transparência, retenção, fornecedores, direitos e resposta a incidentes. Não é parecer jurídico; não habilitar dados reais.

## GATE-04 · comparação candidata ↔ origem pública · 2026-12-16 04:51 UTC

- [x] Rechecados GETs públicos: HTTP 200; readiness schema `0058`; HSTS ausente e CSP pública divergente da Nginx candidata.
- [x] Conferido que `frontend/nginx.conf` já define HSTS; smoke runtime da CI cobre raiz/API/rotas de upload e passou em ambos os eventos de `e190728` (5/5 jobs).
- [ ] Digest/build publicado desconhecido; origem permanece sem homologação. Nenhuma escrita no host, EasyPanel, DNS, banco ou volumes.

## GATE-03 · reachability direta do origin · 2026-12-16 04:57 UTC

- [x] GET direto ao IP informado pelo usuário com Host/SNI do domínio respondeu readiness 0058; porta 80 redireciona para HTTPS.
- [x] Confirmado que limite/WAF apenas na Cloudflare seria bypassável; evidência em `docs/qa/ORIGIN-DIRECT-READONLY-CHECK-20261216-0457UTC.md`.
- [ ] Proteção de origin, limiter e alerta seguem pendentes. Sem escrita em servidor/firewall/Nginx/EasyPanel/DNS/banco/volumes.

## Reconciliação do plano de corte · 2026-12-16

- [x] Corrigido `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md` que apontava para candidato/CI antigos; agora registra HEAD `693e8e5`, CI push/PR `49724018703`/`49724023431` (5/5) e `main` `d5cd615`.
- [x] Plano alinhado ao read-back de origin direto e aos bloqueios atuais. `git diff --check` passou.
- [ ] PR continua OPEN/DRAFT; sem merge/deploy ou escrita no servidor. GATE-03/04, revisão semântica, privacidade/cliente/fornecedor/aceite mantêm primeiro cliente NÃO LIBERADO.

## CI da reconciliação do plano de corte · 2026-12-16

- [x] Commit `ff0f4a392473470519ada6dd6b3f178cb0929724`; CI push `49723509081` e PR `49723516228`, ambos sucesso 5/5.
- [x] Backend/PostgreSQL, frontend, guardas Compose, secret scan, builds/scans OCI/SBOM e smoke de proxy passaram. PR #1 OPEN/DRAFT, `main` não alterada.
- [ ] Primeiro cliente continua NÃO LIBERADO pelos gates documentados. Servidor/EasyPanel/DNS/banco/volumes intactos.


## Alinhamento do corte ao HEAD documental atual · 2026-12-16

- [x] Plano distingue HEAD documental `af76049` do código candidato `693e8e5`; CI push `49724603610` e PR `49724614350` passaram 5/5.
- [ ] Primeiro cliente continua NÃO LIBERADO. PR draft, sem merge/deploy ou alteração no servidor/EasyPanel/DNS/banco/volumes.

## CTT-21 · corrida de autorização e escopo do responsável · 2026-12-16

- [x] Achado focal: a sessão pré-transação podia ficar obsoleta durante revogação de grant/visão; responsável podia não ter acesso efetivo ou escopo do contato.
- [x] Criação/conclusão agora tomam lock compartilhado, recarregam o ator efetivo; responsável ativo, permissão sensível e visão do contato são validados sob o mesmo lock. Sem grants ou requisitos alterados. Parecer `docs/qa/CONTACT-ACTIVITIES-AUTHORIZATION-RACE-REVIEW-20261216.md`.
- [x] Inventário e gap map registram o limite; `git diff --check` limpo.
- [x] CI do commit `f7a64e5` passou 5/5: push `49726474701`, PR `49726480253`, incluindo backend/PostgreSQL. Nenhuma suíte foi executada localmente.
- [ ] CTT-21/C-08 seguem PARCIAIS; automação externa segue gated; revisão semântica global e primeiro cliente continuam não liberados. Sem mudança no servidor/EasyPanel.

## C-08 · revisão de autorização do catálogo · 2026-12-16

- [x] Revisão estática das quatro rotas: sessão, `access.view`/`access.manage`, tenant/RLS, validação/409 sem sobrescrita e exclusão com lock + `ever_used`. Sem bypass observado no recorte.
- [x] Parecer `docs/qa/ACTIVITY-TYPES-AUTHORIZATION-REVIEW-20261216.md`; inventário semântico atualizado. Nenhuma permissão/requisito alterado; testes não executados.
- [ ] Gate da permissão própria continua pendente; `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO.
## CTT-14 / CTT-15 · corrida de autorização do histórico do contato · 2026-12-16
- [x] Em consentimento promocional e remoção manual do selo de primeiro contato, adquirir o lock compartilhado de autorização dentro da transação, reler estado/grants/visão do ator e usar `contact_view` efetivo no `FOR UPDATE` do contato.
- [x] Registrar o achado e alcance em `docs/qa/CONTACT-HISTORY-WRITE-AUTHORIZATION-RACE-REVIEW-20261216.md`; atualizar inventário semântico e CTT-14/15 no gap map sem alterar seus estados.
- [x] Nenhum teste local adicionado/executado nesta revisão. CI Node 22/PostgreSQL e demais jobs passaram 5/5 no push `49728907359` e PR `49728913004` para o código `d524c18`.
- [x] PR read-back #1 OPEN/DRAFT, head `d524c18e577f17356b29c8e1a07d1756c5a714b3`, base `main` `d5cd61570f767356c6ba91e914e8f789c7cc897e`; corpo atualizado. `main` inalterada.
- [ ] `semantic_authorization_reviewed:false` e primeiro cliente NÃO LIBERADO; sem merge/deploy/alterações em servidor, EasyPanel, DNS, banco ou volumes.

## Corrida de autorização · gravações CRM de Contatos e Empresas · 2026-12-16
- [x] Proteger criação/edição de Contatos, alterações de gerente e criação/edição/exclusão de Empresas com lock compartilhado e revalidação de usuário/perfil/grants/visão até o commit. O endpoint independente de gerente de empresa confere grant/visão no `UPDATE`, sem introduzir dependência de `contact.write`.
- [x] Atualizar parecer focal, inventário semântico e gap map CTT-18/CTT-23. `git diff --check` passou; nenhum teste adicionado/executado localmente.
- [x] CI Node 22/PostgreSQL do código `c6efc83` passou 5/5 no push `49731410125` e PR `49731416034`. Os runs anteriores `937d098` e `ae15c0b` falharam (tipagem e expectativa de contrato, respectivamente); correções reconciliadas no candidato final.
- [x] Read-back reconciliado: PR #1 OPEN/DRAFT, HEAD `8af41a4`, base `d5cd615`; corpo atualizado, Orca e catálogo do portfólio apontam ao mesmo HEAD. CI documental push `49732111007` passou 5/5; CI do código CRM `49731410125`/`49731416034` passou 5/5. `semantic_authorization_reviewed:false`; primeiro cliente não liberado. Sem merge/deploy/servidor.

## CTT-21 · corrida ao marcar lembrete como lido · 2026-12-16
- [x] Identificar TOCTOU entre grants/`contact_view` da sessão e gravação de `read_at` em `POST /api/notifications/:id/read`.
- [x] Revalidar usuário/perfil/permissões e visão sob advisory lock compartilhado, mantendo-o até commit e preservando ownership/tenant/visibilidade. Relatório `docs/qa/CONTACT-ACTIVITY-REMINDER-READ-AUTHORIZATION-RACE-REVIEW-20261216.md`; gap map e inventário semântico reconciliados. `git diff --check` limpo.
- [ ] Nenhum teste específico foi adicionado/executado; CI da suíte existente não demonstra esta interleaving. Primeiro cliente permanece não liberado; sem merge/deploy/servidor.

## Canais e filas · revalidação em corrida de revogação · 2026-12-16
- [x] Proteger as seis mutações de configuração com lock compartilhado e releitura efetiva de usuário/perfil/grants/escopos dentro da transação; aplicar o escopo atual ao canal/fila e aos vínculos preservados.
- [x] Atualizar parecer `docs/qa/CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md`, inventário semântico e gap map. `git diff --check` limpo; nenhuma chave/permissão ou requisito foi criado.
- [x] CI Node 22/PostgreSQL e demais jobs do código `9fd9d0c` passaram 5/5 no push `49734720501` e PR `49734724131`; nenhum teste novo/local executado e CI não prova por si só a corrida específica. Revisão global de 262 handlers incompleta; primeiro cliente NÃO LIBERADO. Sem deploy/servidor.

## GATE-03/04 · rechecagem pública e direta de readiness · 2026-12-16 06:30 UTC
- [x] Repetir GET somente leitura pelo domínio e via `--resolve` para o IP de origem: ambos 200, schema `0058`; origem respondeu `server: nginx`; HSTS ausente nas duas respostas.
- [x] Registrar evidência em `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261216-0630UTC.md`. Digest da versão servida não identificado; GATE-03/04 abertos.
- [x] Não houve alteração em servidor/EasyPanel/DNS/banco/volumes nem em serviços existentes.
## CONV-12 / EML · revogação concorrente durante gravação · 2026-12-16
- [x] Revalidar `conv.transfer`, `conv.view` e `conv.close` sob o lock compartilhado em cinco mutações de Pendentes/Meus E-mails; visão atual em criar/retomar pendências; ownership/tenant preservados.
- [x] Parecer focal, dois pareceres de módulo, inventário semântico e gap map atualizados sem alterar rótulos/requisitos. `git diff --check` passou.
- [x] Nenhum teste local executado/adicionado; CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49737008353` e PR `49737013462`, sem provar especificamente a interleaving.
- [ ] Revisão global de 262 handlers segue incompleta (`semantic_authorization_reviewed:false`); CONV-12 PARCIAL, EML GATED, primeiro cliente NÃO LIBERADO. Servidor/EasyPanel/DNS/banco/volumes intocados.
## CTT-17 / CTT-28 · revogação concorrente em gravações de tags · 2026-12-16
- [x] Revalidar `contact.write`, `contact.sensitive.read` e `contact_view` sob o lock compartilhado nas rotas de tags de contato e profissionais.
- [x] Registrar parecer estático e atualizar gap map/inventário semântico; `git diff --check` passou.
- [x] Testes locais não adicionados/executados; CI Node 22/PostgreSQL e demais workflows passaram 5/5 no push `49738081624` e PR `49738087981`, sem comprovar especificamente a interleaving.
- [ ] CTT-17 PRONTO, CTT-28 PARCIAL mantidos; auditoria global incompleta e primeiro cliente NÃO LIBERADO. Servidor/EasyPanel/DNS/banco/volumes intocados.
## CONV-25 · revogação concorrente em respostas pessoais · 2026-12-16
- [x] Revalidar `conv.personal_quick_replies.manage` sob lock compartilhado nas mutações POST/PUT/DELETE.
- [x] Parecer estático, gap map e inventário semântico atualizados; ownership pessoal e tenant preservados; nenhum grant alterado.
- [ ] Testes locais não adicionados/executados; CI `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`, sem demonstrar especificamente a interleaving.
- [ ] Auditoria global e demais gates do primeiro cliente permanecem abertos; sem alteração no servidor/EasyPanel/DNS/banco/volumes.
## CHT-01 · revalidação no chat interno legado · 2026-12-16
- [x] Revalidar `conv.chat` sob lock compartilhado para consultas autenticadas e envio; eligibility/tenant/idempotência mantidos.
- [x] Registrar limites sem habilitar a função nem converter proposta em requisito aprovado; CHT-01 continua GATED.
- [ ] Revisão estática; nenhum teste local dedicado. CI `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`, sem prova específica da interleaving.
- [ ] Auditoria global e primeiro cliente continuam não liberados; sem mudança de servidor/EasyPanel/DNS/banco/volumes.
## CTT-09 · revogação concorrente nas listas de qualificação · 2026-12-16
- [x] Revalidar `access.manage` sob lock compartilhado nas mutações de lista.
- [x] Parecer estático, gap map e inventário atualizados; status do item preservado.
- [ ] Testes locais não adicionados/executados; CI `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`, sem cobertura específica da interleaving.
- [ ] Auditoria global e gates de primeiro cliente seguem abertos; servidor/EasyPanel/DNS/banco/volumes intocados.
## Catálogo de tags · revogação concorrente · 2026-12-16
- [x] Revalidar `access.manage` sob lock compartilhado nas mutações de criação/edição.
- [x] Registrar parecer e inventário semântico sem alterar grants/regras.
- [ ] Revisão estática, sem teste local dedicado; CI `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`, sem prova específica da interleaving.
- [ ] Auditoria global e primeiro cliente não liberados; produção intocada.
## CTT-27 · revogação concorrente em operações de contatos · 2026-12-16
- [x] Revalidar grants de import/export/bulk, grants específicos de ação e `contact_view` sob lock na transação.
- [x] Relatório estático, gap map e inventário semântico atualizados sem reclassificar requisito.
- [ ] Nenhum teste local adicionado/executado; CI de `a809e20` falhou no narrowing TypeScript da visão de importação e foi corrigido para gerente nulo; `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`. Nenhuma rodada prova especificamente a interleaving.
- [ ] Revisão semântica global e primeiro cliente não liberados; servidor/EasyPanel/DNS/banco/volumes intocados.
## CONV-24 · revogação concorrente em respostas compartilhadas · 2026-12-16
- [x] Revalidar grants e escopos efetivos nas leituras/CRUD de respostas compartilhadas sob lock.
- [x] Atualizar parecer, gap map e inventário mantendo decisão de produto pendente.
- [ ] Nenhum teste local dedicado; CI `cd822c1` passou 5/5 no push `49740433094` e PR `49740436236`, sem demonstração específica da interleaving.
- [ ] Revisão global e primeiro cliente não liberados; servidor/EasyPanel/DNS/banco/volumes sem mudança.
## CTT-22 · revogação concorrente em documentos privados · 2026-12-16
- [x] Revalidar grants e `contact_view` sob lock em documentos/types, leitura e exclusão; revalidar preParsing, preflight, registro pendente e finalização do upload.
- [x] Registrar parecer e atualizar gap map/inventário, preservando compensação local/S3 e gates atuais.
- [ ] Revisão estática, sem testes locais; CI pendente e não prova a interleaving upload/download.
- [ ] CTT-22 PARCIAL; primeiro cliente não liberado; nenhum servidor/EasyPanel/DNS/banco/volume foi alterado.

## CTT-13 · autorização e revogação concorrente em fotos privadas · 2026-12-16
- [x] Revalidar `contact.read`/`contact.write` e `contact_view` sob lock em leitura, preParsing, pré-scanner, reserva, finalização e exclusão de fotos.
- [x] Atualizar parecer, inventário semântico e BL-07 sem mudar a classificação do requisito.
- [x] Fixtures existentes usam usuário/perfil/grants sintéticos; nenhum teste foi adicionado ou executado localmente. CI `3c2cc6a` passou 5/5 no push `49742199710` e PR `49742206532`; a suíte não demonstra especificamente a interleaving.
- [ ] CTT-13 mantém status atual; revisão semântica global e gates do primeiro cliente permanecem abertos. Servidor/EasyPanel/DNS/banco/volumes intocados.

## PRD-05 · revogação concorrente em arquivos privados de produtos · 2026-12-16
- [x] Revalidar `products.files.manage` sob lock em listagem, upload, conteúdo e exclusão; upload repete validação antes do parse/scanner e na reserva/finalização.
- [x] Registrar parecer e reconciliar inventário/gap map sem alterar status de produto.
- [x] Fixture existente usa perfil/grant sintético; nenhum teste local adicionado/executado. CI `4348618` passou 5/5 no push `49743625291` e PR `49743633961`; não demonstra interleaving específica.
- [ ] Provider/antimalware/hosting e primeiro cliente seguem sem homologação; revisão semântica global continua incompleta. Servidor/EasyPanel/DNS/banco/volumes intocados.

## Flows CRM · revogação concorrente em leituras e mutações · 2026-12-16
- [x] Revalidar grants e escopos atuais sob lock em leituras; mascarar valores/títulos/IDs de conversa conforme grants atuais.
- [x] Revalidar grants, usuário ativo, vínculos de contato/conversa/valor e atribuições de checklist durante escrita.
- [x] Atualizar parecer, inventário semântico e gap map sem mudar status de CTT-19 ou grants.
- [x] Revisão estática e `git diff --check`; sem testes locais adicionados/executados. CI leitura `981f958`/`72cfb36`/`fdf742d`/`06d169a`, criação `f45cb4a`, mutações `2b0810c` e docs `339b85a` verdes em push/PR 5/5 (mutação `49757017905`/`49757027339`; docs `49757659994`/`49757667558`). Suítes existentes não provam interleaving.
- [ ] `semantic_authorization_reviewed:false`; auditoria dos 262 handlers e gates de primeiro cliente seguem abertos. Servidor/EasyPanel/DNS/banco/volumes intocados.

## CTT-16 · revogação de acesso e configuração concorrente do scheduler · 2026-12-16
- [x] Revalidar `access.view`/`access.manage` sob lock compartilhado na leitura/escrita da configuração.
- [x] Serializar atualização de prazo com lock do sweep do tenant; registrar parecer/inventário sem alterar status PRONTO de CTT-16.
- [x] Nenhum teste local adicionado/executado. CI `d436203` passou 5/5 no push `49744913246` e PR `49744921516`; não cobre especificamente a corrida.
- [ ] Scheduler/observabilidade e gates globais do primeiro cliente permanecem pendentes; servidor/EasyPanel/DNS/banco/volumes intocados.

## LST/DSP · escopo atual em audiência e simulação · 2026-12-16
- [x] Revalidar grants e `contact_view` em audiência LST, recipientes DSP e simulação/lançamento local sob lock compartilhado.
- [x] Registrar parecer e atualizar inventário/gap map; simulação continua sem envio real.
- [x] CI `357cd23` passou 5/5 no push `49746083555` e PR `49746091424`; nenhum teste local adicionado/executado, e suíte não prova interleaving específica.
- [ ] Revisão focal não cobre a família inteira; envio real, auditoria semântica global e gates do primeiro cliente permanecem abertos. Servidor/EasyPanel/DNS/banco/volumes intocados.

## CTT-20/21 · revalidação de leituras privadas · 2026-12-16
- [x] Revalidar grants, `contact_view` e escopo de conversas antes de leituras da timeline, catálogo de atividade e atividades privadas.
- [x] Registrar parecer focal e reconciliar inventário/gap map sem mudar status dos requisitos.
- [x] CI `01ecf65` passou 5/5 no push `49747825943` e PR `49747834241`; nenhum teste local adicionado/executado e CI não prova interleaving específica.
- [ ] Revisão semântica global e aceites externos do primeiro cliente continuam abertos; servidor/EasyPanel/DNS/banco/volumes intocados.

## Leituras principais e histórico de Contatos · 2026-12-16
- [x] Revalidar grants e `contact_view` sob lock em cartão, busca e históricos; histórico de conversas também exige `conv.view` e monta `visibility()` com escopo atual.
- [x] Registrar parecer e atualizar gap map/inventário mantendo CTT-23 PARCIAL.
- [x] CI `07b2ca3` passou 5/5 no PR `49750518167`; `3342960` passou 5/5 no push/PR `49751244622`/`49751252438`. Revisão estática, sem teste local dedicado, e suíte não prova a interleaving.
- [ ] Revisão semântica global, GATE-03/04 e gates externos do primeiro cliente permanecem abertos; produção intocada.

## Dashboards · revalidação durante revogação concorrente · 2026-12-16
- [x] Recarregar grants, perfil, visões e escopos sob lock compartilhado nas oito leituras; revalidar acesso de página/domínio e grant monetário atual.
- [x] Atualizar parecer e inventário semântico preservando estados do produto e `semantic_authorization_reviewed:false`.
- [x] Revisão estática e `git diff --check`; sem teste local dedicado. CI ainda pendente e não provará por si só a interleaving.
- [ ] Auditoria dos 262 handlers, GATE-03/04 e gates de cliente continuam abertos; sem alterações de produção.

## Tags e encerramento · revalidação contra revogação concorrente · 2026-12-16
- [x] Revalidar grants/visões e reconstruir escopo atual sob lock em catálogos, mutações de tag, regras Flow, prévia e encerramento individual/em lote/Entrada.
- [x] Atualizar parecer focal e inventário preservando grants e rótulos REC/PROP.
- [x] `git diff --check`; sem teste local dedicado; CI `48e3e07` passou 5/5 nos runs push/PR `49762870633`/`49762879403`, sem prova específica da interleaving.
- [ ] Revisão semântica dos 262 handlers e gates do primeiro cliente seguem abertos; sem mudanças de produção.

## Conversas, mensagens e requisição · revogação concorrente · 2026-12-16
- [x] Revalidar grants e escopos correntes em listagem/detalhe/timeline, aceite, mensagens simuladas/entrega/retry e leitura/escrita da requisição.
- [x] Revalidar `contact.sensitive.read` antes de selecionar dados de saúde; preservar envio apenas simulado.
- [x] Parecer focal e inventário semântico atualizados; `git diff --check`; nenhum teste local dedicado.
- [x] CI `53f0e62` passou 5/5 nos runs push/PR `49764806494`/`49764818301`; não prova a interleaving específica.
- [ ] Auditoria semântica global e gates do primeiro cliente seguem abertos, sem mudanças de produção.

## Transferências e notificações · revogação concorrente · 2026-12-16
- [x] Revalidar grants e escopos atuais em transferência, destinos, lista e marcação de notificações.
- [x] Registrar parecer focal/inventário; contratos preservados; `git diff --check` limpo; sem teste local dedicado.
- [x] CI `db8897e` passou 5/5 nos runs push/PR `49766364334`/`49766377958`; não prova a interleaving específica.
- [ ] Auditoria semântica global e gates do cliente continuam abertos. Sem mudança de produção.

## Administração de acesso · revogação concorrente · 2026-12-16
- [x] Revalidar `access.manage`, autoridade de concessão e escopos atuais sob lock exclusivo em mutações de perfis, grupos, usuários, convites e revogação de sessões.
- [x] Corrigir reuso de conversa no inbound simulado para montar visibilidade com o principal recarregado.
- [x] Revalidar `access.view` e escopos nas leituras de perfis, convites, grupos, usuários, prévia de visibilidade e recursos.
- [x] Parecer e inventário semântico atualizados; CI das mutações `30c6197` passou 5/5 nos runs push/PR `49768209667`/`49768218840`. Nenhum teste local dedicado; CI não prova especificamente a interleaving.
- [ ] CI do follow-up de leituras e escopo completo dos 262 handlers seguem abertos; GATE-03/04 e primeiro cliente permanecem NÃO LIBERADOS. Sem alterações de produção.

## Contatos e catálogos de organização · autorização concorrente · 2026-12-16
- [x] Atualizar gravações e pre-handler de contatos para usar o principal efetivo; duplicidade respeita `contact_view` e grant sensível atual.
- [x] Revalidar `org.view`/`org.manage` e `access.view`/`access.manage` na organização, departamentos/unidades e tipos de atividade dentro da transação.
- [x] Pareceres focal, inventário e estado atualizados; revisão estática e sem testes locais. CI de `8e1f7a9` passou 5/5 em push/PR; commit integrado `5aa77e0` passou CI push/PR 5/5 (`49771634118`/`49771647948`).
- [ ] Revisão semântica dos 262 handlers, GATE-03/04 e gates do primeiro cliente continuam abertos. Sem alteração em produção.

## Aproximação visual autenticada ao mockup · 2026-12-16
- [x] Comparar tela pública autenticada e mockup em desktop 1440×1000 e móvel 390×844; conta sintética sem filas/canais, sem criar registros ou carregar conversas por inferência.
- [x] Iniciar navegação lateral recolhida abaixo de 1600 px para aproximar o trilho compacto da referência; controle de expansão mantido e responsividade móvel preservada.
- [x] Registrar escopo, achados e limites em `docs/qa/MOCKUP-VISUAL-ALIGNMENT-20261216.md` sem conteúdo de contato ou screenshots versionadas.
- [x] Typecheck passou; Vite build passou com saída `/tmp/doctorsale-visual-build` (64 módulos). Build padrão bloqueado por permissões root-owned em `node_modules`/`dist`; permissões não alteradas.
- [x] CI `49914597342`/`49914615645`: frontend, backend, Compose guards e secret scanning passaram; container web falhou nos dois por Alpine `r32` indisponível (repositório oferece `r34`). Não alterado por estar fora do ajuste visual; requer follow-up de imagem/CI.
- [ ] Primeiro cliente não liberado por GATE-03/04, revisão semântica dos 262 handlers e gates de aceite/privacidade/fornecedores/hospedagem.
## Modo customer sem tenant de avaliação · 2026-12-16
- [x] Unificar modo de deployment da API, bootstrap e build frontend; `customer` padrão e `evaluation` explícito.
- [x] Falhar fechado em customer se banco contém o slug reservado de avaliação; proteger o slug no bootstrap customer; criar novo projeto/volume conforme guia, preservando avaliação para rollback.
- [x] `git diff --check` passou. Nenhum teste/build local executado; push solicitado pelo usuário acionará CI GitHub.
- [ ] CI e read-back GitHub pendentes; deploy fica a cargo do usuário. PR continua sem merge/go-live até gates abertos serem fechados.

## Correções pós-CI · modo customer e imagem web · 2026-12-16
- [x] Executar a consulta ao marcador de avaliação somente em modo `customer`; configurar o teste de startup no modo `evaluation`, que corresponde ao fixture sem migration 0093.
- [x] Atualizar pins Alpine da imagem web de `r32` para `r34`, conforme falha observada no CI.
- [x] `git diff --check` limpo; nenhum teste/build local executado.
- [x] Correção enviada em `a198505`; CI push/PR `49930342809`/`49930351779` passou 5/5 jobs cada.
- [x] Reconciliação documental `bbfc0cf`; CI push/PR `49930881854`/`49930889365` passou 5/5 jobs cada. Nenhum teste/build local dedicado.
- [ ] GATE-03/04, revisão semântica global e gates legais/privacidade/fornecedor/aceite do primeiro cliente seguem abertos; sem deploy/alterações em produção.

## Avisos de dados fictícios por modo · 2026-12-16
- [x] Remover “dados sintéticos” do formulário usado para cadastro de contato real.
- [x] Distinguir no chat interno a avaliação sintética do uso customer, com texto de minimização de dados; distinguir no disparos a avaliação do aviso de provedor não conectado.
- [x] Confirmar pelo código que API rejeita canal simulado com `NODE_ENV=production`; nenhum dado de seed pode ser criado por `seed.ts` em produção.
- [x] `git diff --check`; sem teste/build local dedicado. CI push/PR `49932441583`/`49932448125` passou 5/5 jobs cada.
- [ ] Auditoria ampla e gates de primeiro cliente permanecem abertos; sem deploy/alterações no servidor.

## Seed protegido no modo customer · 2026-12-17
- [x] Recusar o seed quando `DOCTORSALE_DEPLOYMENT_MODE=customer`, antes de segredo, conexão ou escrita, mesmo que `NODE_ENV=development`.
- [x] Registrar o achado e limite em `docs/qa/SEED-CUSTOMER-MODE-GUARD-20261217.md`; `git diff --check` limpo.
- [x] CI push/PR `50054856382`/`50054862993` passou 5/5 jobs cada. Sem deploy ou alteração no servidor.
- [x] Reconciliação `4bee154` passou CI push/PR `50055379969`/`50055391939`, 5/5 jobs cada.

## GATE-03/04 · rechecagem read-only · 2026-12-17
- [x] Revalidar readiness pelo edge e pela origem: ambos 200/schema 0058; origem direta responde; HSTS ausente; candidato local tem migrations até 0093.
- [x] Registrar evidência em `docs/qa/PUBLIC-AND-ORIGIN-READONLY-CHECK-20261217-1244UTC.md`; nenhuma escrita/alteração no servidor.
- [ ] Origin access control, deploy do candidato, digest/schema de runtime e HSTS continuam pendentes sob o escopo de deploy do usuário.


## Revalidação de autorização · Produtos e Serviços · 2026-12-17
- [x] Revalidar principal/grants dentro das transações tenant-scoped, sob o lock compartilhado de administração de acesso, para rotas transacionais do catálogo; decisão de custo/estoque/arquivo usa o principal atual. Commit `8a6bb39296d33981fdf7a93146f98f1872ac4950`.
- [x] CI push `50099152879` passou 5/5 jobs: backend/PostgreSQL (typecheck, build e regressão completa), frontend, guards Compose/permissões, secret scan e OCI/SBOM/vulnerability scans/proxy smoke. `git diff --check` passou.
- [x] Relatório em `docs/readiness/2026-12-17-product-auth-revalidation/`; nenhum grant ou status REC/PROP alterado. Rotas de arquivos mantêm revalidação especializada.
- [ ] Não há teste dedicado de corrida revogação/escrita; revisão semântica global ainda `false`. PRD-09–12, GATE-03/04, privacidade/retention, provedores e aceite do primeiro cliente continuam abertos. Nenhuma alteração em produção/deploy.


## CI · atualização do Alpine no build web · 2026-12-17
- [x] Diagnosticar falha em CI `50100127565`/`50100151034`: a versão `r34` dos pacotes Alpine deixou de ser elegível para a base/repositório atualizados. Não era erro do código de autorização.
- [x] Commit `0ba0a5803735bae3dd5d420ddaeb113963f08457` removeu a pinagem fixa de patch e preserva atualização de pacotes. CI push/PR `50100906018`/`50100927527` passou 5/5 jobs cada; build web, scanners de imagem e smoke do proxy passaram.
- [x] PR #1 OPEN/DRAFT; HEAD remoto atualizado. Sem alteração no servidor, deploy, DNS, banco ou volumes. Revisão global e primeiro cliente permanecem abertos.


## Read-back final · autorização em Produtos · 2026-12-17
- [x] Código `8a6bb39`: CI push/PR `50099152879`/`50099168026` passou 5/5 jobs.
- [x] Correção Alpine `0ba0a58`: CI push/PR `50100906018`/`50100927527` passou 5/5 jobs, incluindo builds e scans OCI.
- [x] Read-back `06dd97e`: CI push/PR `50101720689`/`50101743384` passou 5/5 jobs; branch sincronizada, PR #1 OPEN/DRAFT, Orca e catálogo reconciliados.
- [ ] Revisão semântica global, requisitos parciais PRD-09–12, GATE-03/04 e aceite de primeiro cliente continuam abertos. Sem deploy/alteração em produção.


## CTT-21 · leitura da caixa de notificações · 2026-12-17
- [x] Revalidar grants e `contact_view` atuais em `/api/notifications` sob lock compartilhado dentro da transação; dados continuam limitados a tenant/destinatário, sem concessão ou mudança REC/PROP.
- [x] CI push/PR `50103792083`/`50103806033` passou 5/5 jobs cada, incluindo typecheck/build e regressão completa backend/PostgreSQL; `git diff --check` limpo.
- [x] Teste focal Fastify modela revogação do grant sensível no scheduler e verifica lock/reload e ausência de SELECT de notificações após a revogação. CI push/PR `50106678640`/`50106693972` passou 5/5 jobs cada, incluindo regressão backend/PostgreSQL. O mock não prova uma interleaving PostgreSQL real.
- [x] Parecer canônico `docs/readiness/2026-12-17-notification-read-authorization/`.
- [ ] CTT-21, PRM-R5, revisão semântica global e primeiro cliente continuam abertos. Sem alteração em produção/deploy.


## PRM-R10 / CTT-27 · busca de contatos semelhantes · 2026-12-17
- [x] Corrigida a autorização obsoleta de `POST /api/contacts/similar`; grants e `contact_view` atuais são recarregados sob lock antes da comparação, incluindo CPF sensível.
- [x] Regressão sintética de grant revogado após autenticação; CI push/PR `50109148761`/`50109167238` passou 5/5 jobs cada, incluindo backend/PostgreSQL.
- [x] Relatório `docs/readiness/2026-12-17-contact-similarity-auth/`; nenhum teste local ou deploy.
- [ ] Teste usa pool mockado, não prova concorrência transacional real. PRM-R10/CTT-27 e revisão dos 262 handlers permanecem abertos.

## Presença do agente · revalidação de autorização · 2026-12-17
- [x] `GET/PUT /api/me/presence` recarregam `conv.message` e perfil atuais sob lock compartilhado antes de consultar/gravar; identidade atual usada na operação e auditoria.
- [x] Teste focal Fastify modela revogação pós-auth e confirma ausência de SELECT/INSERT; não prova interleaving transacional PostgreSQL.
- [x] Código commitado e enviado ao PR #1: `847b6c334daf26283f76e9cbde7d63813872fc48`. CI push/PR `50111094479`/`50111108567` passou 5/5 jobs cada.
- [x] Pacote `docs/readiness/2026-12-17-presence-auth-revalidation/`, aditivo do inventário e errata do parecer focal enviados como `d9e9cf2`; push CI `50111802672` passou 5/5 jobs. PR #1, Orca e catálogo lidos de volta para esse HEAD.
- [ ] Reconciliar o novo commit final de tracking/read-back e seu CI.
- [ ] Auditoria semântica de 262 handlers e gates do primeiro cliente seguem abertos; nenhum deploy ou alteração no servidor.

## Catálogos de tags · revalidação de grant sensível · 2026-12-17
- [x] `GET /api/contact-tags` e `/api/professional-tags` recarregam `contact.sensitive.read` sob lock na transação antes de ler o catálogo; escrita continua exigindo `contact.write` e grant sensível.
- [x] Teste Fastify modela retirada do grant depois da autenticação e verifica 403 sem SELECT em `public.tags` para ambos os endpoints. CI push/PR `50113500656`/`50113516172` passou 5/5 jobs cada.
- [x] Parecer `docs/readiness/2026-12-17-contact-tag-catalog-auth/`; pool mockado não demonstra interleaving PostgreSQL real. Nenhum teste executado localmente.
- [x] Read-back documental `e8c3cc7` passou CI push/PR `50114159626`/`50114168708`, 5/5 jobs cada; PR #1 OPEN/DRAFT, Orca e catálogo lidos de volta para o HEAD.
- [ ] Revisão semântica dos 262 handlers e gates do primeiro cliente permanecem abertos; produção/deploy intocados.

## Catálogos de configuração e qualificação · 2026-12-17
- [x] Revalidar `access.view` em `/api/settings/tags` e `/api/settings/contact-qualification-options`, e `contact.read` em `/api/contact-qualification-options`, sob lock na transação antes da leitura.
- [x] Teste Fastify cobre revogação pós-auth nos três GETs e ausência de SELECT ao catálogo; CI push/PR `50115382922`/`50115398077` passou 5/5 jobs cada.
- [x] Relatório `docs/readiness/2026-12-17-configuration-catalog-auth/`; pool mockado não prova corrida PostgreSQL real. Sem mudança de permissões REC/PROP.
- [x] Read-back documental `ef1588a` passou CI push/PR `50116173107`/`50116188174`, 5/5 jobs cada; PR #1 OPEN/DRAFT, Orca e catálogo lidos de volta para a rodada.
- [ ] Revisão dos 262 handlers e primeiro cliente não encerrados; produção intocada.

## Respostas rápidas pessoais · autorização de leitura · 2026-12-17
- [x] `/api/personal-quick-replies` revalida `conv.personal_quick_replies.manage` sob lock dentro da transação antes de ler o catálogo pessoal.
- [x] Regressão de revogação pós-auth confirma 403 e ausência de SELECT do conteúdo. CI push/PR `50117052422`/`50117062838` passou 5/5 jobs cada.
- [x] Parecer `docs/readiness/2026-12-17-personal-quick-replies-auth/`; teste de pool mockado não prova corrida real de PostgreSQL.
- [x] Código integrado ao HEAD `df8b733`; CI push/PR `50122505306`/`50122519549` passou 5/5 jobs cada. Parecer, inventário e registros raiz reconciliados nesta rodada; suite local não executada. Auditoria global e gates do cliente permanecem abertos; produção intocada.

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

- [x] `POST /api/auth/logout` revalida `conv.transfer` sob lock compartilhado na transação antes de criar Pendentes; regressão sintética de revogação após autenticação confirma 403 e ausência de efeitos.
- [x] Código `2cc2da4`; CI push/PR `50126721220`/`50126736696` passou 5/5 jobs cada. O caso focal consta como `ok 11` no log backend/PostgreSQL. Parecer `docs/readiness/2026-12-17-logout-pending-auth/`; inventário semântico atualizado.
- [ ] CI da reconciliação documental final e read-back dos registros externos.
- [ ] Revisão global dos 262 handlers, PRD-09–12, GATE-03/04, privacidade/retenção, integrações e aceite do primeiro cliente permanecem abertos. Sem merge/deploy ou alteração no servidor.

## Auditoria de acesso · catálogo de permissões · 2026-12-17
- [x] Revalidar `access.view` sob lock no `GET /api/access/catalog` antes de responder; manter payload e classificação REC/PROP sem alteração.
- [x] Adicionar regressão Fastify sintética para revogação de grant entre autenticação e consulta. `git diff --check` passou antes do commit; nenhum teste local foi executado.
- [x] CI do read-back `f1a3385` falhou apenas na asserção nova (objeto `error` comparado com string; o log confirmou 403). Commit `1517a19` corrige a asserção para `error.code`.
- [x] CI push/PR do HEAD `1517a19` (`50130346339`/`50130357691`) passou 5/5 jobs cada; regressão backend/PostgreSQL 1012/1012, incluindo o teste de revogação do catálogo (`ok 53`).
- [ ] CI desta reconciliação documental e read-back final pendentes.
- [ ] Revisão global de 262 handlers, gates GATE-03/04 e aceite do primeiro cliente seguem pendentes. Nenhum servidor/deploy foi alterado.

## Read-back CI · catálogo de acesso · 2026-12-17
- [x] CI documental do commit `82e3dee`: push `50131065537` e PR `50131078133`, ambos sucesso 5/5 jobs.
- [x] CI do código focal `f8d55a2`/correção de teste `1517a19`: push/PR `50130346339`/`50130357691`, 5/5 cada; backend/PostgreSQL 1012/1012.
- [ ] Permanecem: auditoria semântica global dos 262 handlers, GATE-03/04, PRD-09–12, decisões de privacidade/retenção, integração contratada e aceite do primeiro cliente. Sem merge/deploy ou alteração no servidor.

## GATE-04 · verificação pública do modo Customer · 2026-12-17
- [x] Read-only em `https://doctorsale.com.br/`: tela pública de login se identifica como `MVP local (dados fictícios)` e exibe aviso de `AMBIENTE DE AVALIAÇÃO`; nenhum formulário foi enviado.
- [x] Candidato `2336ffd` tem default Customer em EasyPanel, API e build web; a página servida não corresponde ao default do candidato. Causa ainda indeterminada entre configuração `evaluation` explícita e artefato antigo/diferente; digest/commit do servidor não identificado.
- [ ] Após deploy do operador: read-back de `DOCTORSALE_DEPLOYMENT_MODE=customer`, rebuild do commit pretendido, remoção do aviso/controles evaluation, digest/schema e tenant evaluation ausente.
- Evidência: `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`. Sem alterações em servidor/EasyPanel/DNS/banco/volumes. Primeiro cliente NÃO LIBERADO.

## Evidência do bundle Evaluation servido · 2026-12-17
- [x] Comparei o JS público com builds locais Customer/Evaluation do HEAD `d8f7d98`: Customer omite banner e Evaluation o contém; o bundle público contém aviso/instrução de dados fictícios, mas não corresponde aos hashes dos builds atuais.
- [x] HTML publicado ainda tem título `MVP local (dados fictícios)`; resposta não apresenta HSTS. Evidência e hashes em `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`.
- [ ] Operador deve definir Customer para API/web, rebuildar o bundle web do commit escolhido e validar HTML, bundle, digest e schema. Confirmar proteção da origem e HSTS. Sem alteração no servidor neste trabalho.

- [x] Correlação adicional: título servido coincide com o `frontend/index.html` da base `main` `d5cd615`, não com o título do candidato Customer. Indica provável deploy da base/artefato anterior, sem provar digest ou commit.
- [x] CI do commit comparativo `f33454e`: push `50134997690` e PR `50135006750`, 5/5 jobs cada.

## Configuração EasyPanel Customer-only · 2026-12-17
- [x] Compose EasyPanel define `customer` para API, bootstrap e build web sem interpolar a variável Environment; tags locais dizem `:customer`. Um override Compose explícito do painel ainda pode sobrescrever os valores.
- [x] `.env.example` e guia não pedem mais `DOCTORSALE_DEPLOYMENT_MODE`; avaliação segue somente nos fluxos locais/CI isolados.
- [x] Validador verifica que `DOCTORSALE_DEPLOYMENT_MODE=evaluation` no ambiente não muda o Compose base; override gerado pelo EasyPanel ainda precisa de conferência manual.
- [ ] Integrar/deployar branch e confirmar bundle e API Customer publicados; nenhum servidor foi alterado. GATE-03/04, revisão global e aceite seguem abertos.

## Read-back Customer-only EasyPanel · 2026-12-17
- [x] Commit `7dd9ec6` fixa modo Customer e nomes locais de imagem no Compose EasyPanel, retira `DOCTORSALE_DEPLOYMENT_MODE` do `.env.example` e documenta leitura do override gerado pelo painel.
- [x] Commit de ajuste `94748a3` faz o guard renderizar os perfis bootstrap/account-recovery para validar todos os serviços. CI push `50138483234` e PR `50138494128` passaram 5/5 jobs cada (PostgreSQL, frontend, Compose, secret scan e OCI/SBOM/proxy smoke).
- [ ] Operador ainda precisa integrar/deployar e ler de volta a configuração mesclada Customer, bundle, digest, commit, schema, TLS/HSTS e proxy. Sem alteração no servidor nesta atividade.
- [ ] GATE-03/04, revisão global dos 262 handlers, privacidade/retenção, storage/antimalware, provedores e aceite do primeiro cliente permanecem abertos. Primeiro cliente NÃO LIBERADO.

## Rechecagem GATE-03/04 · origem pública · 2026-12-17 19:37 UTC
- [x] GET anônimo: `/`, `/healthz`, `/api/health/ready` responderam 200; schema ainda `0058_dsp_campaign_permanent_gate`.
- [x] HTML/bundle público ainda mostram avaliação/dados fictícios; SHA-256 do JS permaneceu `4f534d806583a2d192295697f873142256c2ec081a68cc5ad7b2ac2489e7bf16`.
- [x] HSTS ausente no edge e em HTTPS ao origin direto; origin publicamente alcançável sem Cloudflare.
- [ ] Operador deve integrar/deployar candidata Customer; depois verificar configuração Compose mesclada, digest/commit/schema, HSTS, Cloudflare/origin, tenant/dados permitidos. Esta checagem não leu banco/volume e não alterou produção.


## CI · rechecagem pública GATE-03/04 · 2026-12-17
- [x] CI push `50140461013` e PR `50140469909` do commit de evidência `dab8d71` concluíram 5/5 jobs cada. Os checks validam pacote do repositório, não corrigem nem verificam a configuração remota.
- [ ] Página pública ainda Evaluation, HSTS ausente e origin acessível. Deploy e configuração do origin/Cloudflare continuam a cargo do operador; nenhum host foi alterado.

## Auditoria visual · sessão indisponível · 2026-12-17
- [x] Orca confirma página pública anônima em Evaluation e mockup local; nenhuma sessão autenticada disponível. Tentativas de screenshot não renderizaram frame.
- [x] Não submeti credenciais de produção à tela Evaluation; servidor e mockup permanecem inalterados.
- [ ] Retomar comparação visual autenticada depois do deploy Customer e com sessão disponível no Orca.


## CI da auditoria visual · 2026-12-17
- [x] CI push `50143513938` e PR `50143522846` do HEAD `ff46f56b129f1c0a1a90e025a7e52463cd02c250` concluíram 5/5 jobs cada: backend/PostgreSQL, frontend, EasyPanel Compose guards, secret scan e container builds/SBOM.
- [ ] Customer publicado e verificado, GATE-03/04, revisão semântica global de autorização, privacidade/retenção, storage/antimalware, provedores e aceite do primeiro cliente permanecem abertos. PR OPEN/DRAFT; sem merge/deploy/alteração no servidor.


## Revisão estática Customer · dados sintéticos · 2026-12-17
- [x] Registrei em `docs/qa/CUSTOMER-SYNTHETIC-DATA-STATIC-REVIEW-20261217.md` as guardas do build/runtime Customer, do seed e da organização reservada Evaluation. Avisos de avaliação na UI são condicionados ao modo Evaluation.
- [x] Limite preservado: é evidência de código, não confirmação do bundle/banco remoto. A leitura pública ainda encontrou Evaluation/artefato antigo.
- [ ] Operador publica Customer e confere Compose mesclado, HTML/bundle, commit/digest/schema; depois retomar auditoria visual autenticada. Sem servidor alterado.


## Releitura GATE-03/04 · divergência entre nginx candidato e resposta pública · 2026-12-17 20:08 UTC
- [x] Edge Cloudflare e origem HTTPS direta servem o título Evaluation, respondem 200, omitem HSTS e mostram CSP sem `blob:`; `frontend/nginx.conf` no candidato configura HSTS e `img-src ... data: blob:`.
- [x] Divergência registrada em `docs/qa/PUBLIC-CUSTOMER-MODE-READONLY-20261217.md`; sem atribuir causa a uma camada específica porque digest/configuração efetiva não estão identificados.
- [ ] Após deploy, conferir override Compose mesclado, resposta do web container/Traefik/Cloudflare, digest e commit; manter origem direta fechada e HSTS presente. Nenhuma alteração remota nesta checagem.


## CTT-13 · revisão focal de autorização de fotos · 2026-12-17
- [x] Leitura estática de GET/PUT/DELETE, escopo, scanner, RLS e sweeper registrada em `docs/qa/CONTACT-PHOTO-AUTHORIZATION-REVIEW-20261217.md`; sem bypass óbvio no recorte.
- [x] Inventário semântico reconciliado. Nenhum teste novo nem integração real com S3/ClamAV.
- [ ] CTT-13, base legal/consentimento/retenção e aceite continuam pendentes; auditoria global permanece `false`. Sem alteração no servidor.


## Read-back deploy e sessão visual · 2026-12-17 20:19–20:20 UTC
- [x] Edge e origin ainda servem Evaluation, HSTS ausente, CSP antiga e readiness schema `0058`; leitura registrada no relatório público.
- [x] Aba Orca pública permanece sem sessão autenticada; campos vazios e nenhuma credencial submetida. Comparação visual autenticada aguarda deploy Customer e sessão.
- [ ] Primeiro cliente continua NÃO LIBERADO; sem alteração em produção/servidor.


## Guard CSP · proxy web · 2026-12-17
- [x] Smoke existente reforçado para exigir diretivas completas de CSP, inclusive `img-src` e `media-src` com `blob:`, em rotas root/API/upload. Uso de `URL.createObjectURL` confirmado no frontend.
- [x] CI push `50150225669` e PR `50150240153` do commit `f1fb04c` passaram 5/5 jobs cada. A validação do container não substitui read-back edge/origin pós-deploy. Nenhum teste local nem alteração no servidor.


## Read-back CI CSP · 2026-12-17
- [x] Commit `f1fb04c` passou 5/5 jobs no push (`50150225669`) e no PR (`50150240153`).
- [ ] Deploy Customer, divergência de CSP/HSTS pública, GATE-03/04 e demais gates seguem abertos; host não alterado.

## Conversão in-place do tenant antigo · 2026-12-18
- [x] Implementado caminho opt-in no serviço `migrate`, mesma instalação/banco/volumes; preserva hash do Master e catálogos, atualiza identidade, revoga sessões e registra auditoria.
- [x] Typecheck, 4 testes focais e guardas Compose passaram; `git diff --check` limpo.
- [x] PR #3 integrada em `main` no merge `d9c0de7b0d4bcb352597ff09d560ebad859537eb`; CI `50335949752` passou 5/5 jobs, incluindo PostgreSQL e scan OCI/SBOM.
- [ ] Conversão/deploy ainda não executados no EasyPanel; servidor e volumes intactos.

## Merge na main · 2026-12-18
- [x] PR #1 integrada; merge `93581024b218bd85fa3071cb85d5d001094e132b` confirmado em `origin/main`.
- [x] CI push/PR `50150891659`/`50150912444`: 5/5 jobs em cada workflow.
- [ ] Deploy e validação de produção continuam sob responsabilidade do usuário; não foram executados. Primeiro cliente NÃO LIBERADO até conclusão dos gates documentados em `PROJECT_STATE.md`.
## Promoção in-place · estado transitório de presença · 2026-12-18
- [x] Diagnóstico do bloqueio: `agent_presence:1` é estado operacional criado por login, não dado de negócio.
- [x] A conversão agora aceita a tabela de presença e a redefine para offline ao revogar sessões, na mesma transação; a recusa para dados operacionais permanece ativa e não apaga registros.
- [x] Guia EasyPanel atualizado para descrever a regra.
- [x] PR #5 (`b9b8f12`) integrada à `main` em `29874bd75b93d7a9777ad743182bd933e7e7df91`; CI `50338995846` passou 5/5 jobs, incluindo backend/PostgreSQL, Compose, frontend, secret scan e build/scan OCI.
- [ ] Usuário pode repetir o deploy único no mesmo EasyPanel; nenhum teste local foi executado e servidor, banco, volumes e deploy não foram alterados por esta tarefa.

## Ciclo visual · PR #8 · 2026-12-18
- Commit `aee6f3c670374673c9a319028a713e3a55da0000` enviado e lido de volta na branch e PR #8; PR OPEN/mergeable. CI `50362427291` passou 5/5 jobs: frontend, backend/PostgreSQL, secret scan, guardas Compose e build/scan OCI/SBOM.
- Evidência local: frontend 19/19, shell E2E 9/9, Flows S1 1/1 e roteiro completo 7/7. A fixture usa somente respostas vazias sintéticas para chamadas laterais; sem alteração de autorização ou comportamento do produto.
- Tasks `task_1619d0c9418f`, `task_50db64f7a77e` e auditoria `task_17aedfb60ca5` concluídas. Reauditoria no Chrome 156 com fixtures sintéticas reproduziu quatro P2: tooltip após rolagem; item ativo cortado em 320px; alinhamento do ícone/h1 em ≤760px; chips de Configurações cortados com zoom simulado 200%. Relatório read-only: `/tmp/claude-1000/s/590695023709/scratchpad/qa/PR8-refinement-reaudit-browser.md`.
- Correção `task_9a5e875f9ffc` / Dispatch `ctx_714eaf2df0db` concluída. No build final, E2E de layout 14/14, shell permissions 9/9, Flows 7/7, `tsc --noEmit` e Vite passaram; `git diff --check` limpo. Fontes no scratchpad comparados byte a byte aos fontes do worktree. Evidência detalhada: `/tmp/claude-1000/s/590695023709/scratchpad/PR8-p2-layout-fixes-report.md`; build anterior reproduz 9 falhas dos problemas reportados. O nome por extenso da marca fica oculto abaixo de 420 px para manter o menu ativo inteiro visível; escolha visual a revisar no próximo ciclo.
- Permanecem gates que dependem de Safari/VoiceOver, leitor de tela, zoom textual real e toque. Fuso organizacional e diferença das abas de Produtos continuam decisões pendentes, sem promover requisitos.
- Nenhum deploy/merge ou alteração no servidor. Mockup de referência preservado. Jira dispensado por decisão da direção. Auditoria independente das telas restantes continua necessária antes de finalizar PR #8.
