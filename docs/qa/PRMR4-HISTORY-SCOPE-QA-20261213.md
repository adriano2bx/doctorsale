# PRM-R4 · escopo dos históricos de Contatos · 2026-12-13

## Lacuna e correção

Quatro rotas consultavam histórico por organização e contato, mas não aplicavam a visão do contato (`none`, `mine`, `group`, `all`). Um usuário com `contact.read` podia consultar os históricos de um contato atribuído fora do seu escopo usando a API, mesmo que o card e a timeline retornassem 404.

As rotas `status-history`, `change-history`, `first-contact-history` e `marketing-consent/history` agora validam o contato com `contactVisibilitySql` antes de ler qualquer evento. Identificadores invisíveis retornam o mesmo 404 usado pela ficha. Os campos sensíveis da change-history continuam filtrados pela permissão sensível existente.

O E2E `tests/e2e/contact-module-view.test.mjs` verifica os quatro históricos em visão `mine` (colega fora do escopo) e em visão `none` (contato próprio também invisível). A suíte usa exclusivamente organizações, contatos e usuários sintéticos.

## Evidência

- Stack isolada Compose: projeto `doctorsale-prmr4scope-20261213`, porta loopback 18416, volume de banco `doctorsale-prmr4scope-pgdata`, volume de arquivos `doctorsale-prmr4scope-files`, redes QA `10.254.182.0/24` e `10.254.183.0/24`.
- Migrations e seed: sucesso; schema atualizado até 0077.
- DB checks: 96/96.
- E2E integrado: 111 pass, 0 fail, 2 skips declarados.
- CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 UI 1/1; CONV-12 UI 1/1; CTT-27 UI 1/1; logout 10 cenários; persistência 1/1.
- Readiness: 503 com DB parado e 200 após recuperação; varredura de logs: 0 ocorrências sensíveis.
- `git diff --check` e `sh -n scripts/verify-local.sh` passaram.
- Evidências brutas sanitizadas: `artifacts/qa/20261213T154731Z/`; `manifest.md` e `SHA256SUMS` dentro do diretório.

A stack foi encerrada pelo nome exato com `docker compose -p doctorsale-prmr4scope-20261213 down --remove-orphans`; os volumes de QA foram preservados. Nenhum outro contêiner, rede, servidor, EasyPanel, GitHub ou serviço foi alterado.

## Limites e estado

PRM-R4 permanece PARCIAL. Esta correção fecha apenas a autorização de escopo desses quatro históricos. Ainda falta inventariar e provar a ausência de dados sem permissão nos demais campos e eventos de histórico de outros módulos. PRM-R5, privacidade, aceite do cliente e demais gates de primeiro cliente também continuam abertos. Isso não é aceite de produção nem autorização de go-live.

## Revalidação final após ocultar motivos de status

A primeira rodada após a alteração foi interrompida por um erro real de bind PostgreSQL no histórico de status (`contactView=all`); o parâmetro foi corrigido e os E2E focais de filtros e escopo passaram 2/2. Uma execução integrada incremental relatou uma falha intermitente em teste de concorrência de CTT-21; a suíte focada repetiu 9/9. A confirmação final foi feita com banco QA novo e `scripts/verify-local.sh` completo, que terminou com sucesso em `artifacts/qa/20261213T160645Z/`:

- Migrations/seed: sucesso; DB checks 96/96.
- E2E geral: 111 pass, 0 fail, 2 skips declarados.
- CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 UI 1/1; CONV-12 UI 1/1; logout 10 cenários; CTT-27 UI 1/1; persistência 1/1.
- Seed em `NODE_ENV=production` recusado; readiness 503→200; varredura de log 0 ocorrências sensíveis.
- Build API/web executado na stack limpa; todos os serviços saudáveis no encerramento do verificador.

O E2E de visão de contato confirma agora também que o motivo sintético de status não aparece em `status-history` nem na timeline para perfil sem `contact.sensitive.read`, e que os quatro históricos continuam inacessíveis fora do escopo.

Manifesto e hashes da rodada final estão no diretório de evidência. A stack `doctorsale-firstclient-clean-20261213` foi encerrada com remoção apenas dos contêineres/redes do projeto; volumes sintéticos preservados. O resultado local não completa o inventário cross-module de PRM-R4 nem os gates externos de primeiro cliente.

## Revalidação de busca do histórico de conversa · rodada final

A revisão estática encontrou também `/api/contacts/:id/history`, incluindo a busca por texto `q` que retorna excertos de mensagens. O endpoint agora valida `contact_view` antes de listar protocolos ou buscar trechos; os dois modos retornam 404 fora do escopo. O E2E verifica contato próprio, colega fora de `mine` e visão `none`, com e sem `q`.

O verificador completo foi executado novamente em stack QA limpa e terminou em sucesso, migrations 0001–0077: DB 96/96; E2E 111 pass, 0 fail, 2 skips declarados; CONV-09/10 9/9; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 UI 1/1; CONV-12 UI 1/1; logout 10 cenários; CTT-27 UI 1/1; persistência 1/1; seed production guard; readiness 503→200; log scan 0. Evidência final substituta: `artifacts/qa/20261213T161326Z/`, manifesto e SHA256SUMS.

A stack `doctorsale-firstclient-history-20261213` foi encerrada pelo nome exato; somente seus contêineres e redes foram removidos, volumes QA preservados. PRM-R4 segue PARCIAL enquanto a revisão cross-module de histórico não for concluída.

## Inventário de superfícies revisadas nesta fatia

- Históricos de Contatos: mudança de status, mudança de campos, primeiro contato, consentimento promocional, timeline unificada e protocolos/busca por texto.
- Atividades: descrição e lembretes exigem `contact.sensitive.read`; timeline de empresa omite descrição sem a mesma permissão.
- Atendimento: timeline exige `conv.view` e a visibilidade de canal/fila; eventos de início por Flow não carregam título livre. Mensagens e excertos continuam sujeitos a `conv.view` e ao escopo do protocolo.
- Flows: timeline exige `flow.view`; vínculo de conversa só retorna quando o usuário também pode abrir a conversa. Eventos expõem identificadores/campos controlados, não notas livres de contato.

Esta lista descreve a superfície coberta nesta revisão, não é certificação de todos os eventos/campos históricos do produto. Ficam pendentes revisão equivalente em outros módulos e confirmação da classificação de textos configuráveis de motivos/taxonomias pelo cliente.
