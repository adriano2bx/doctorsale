# Verificação integrada local · 2026-12-13

## Resultado

Executada `scripts/verify-local.sh` com Node 22.23.4, PostgreSQL 16, imagens construídas do worktree atual e Compose exclusivo `doctorsale-qa-firstclient-20261213` na porta loopback 18346.

- Migrations e seed idempotentes; `db-checks` **96/96**.
- E2E serial: **109 pass, 0 fail, 2 skips declarados**. Inclui foto de contato e documentos via Nginx, ambos com payloads sintéticos acima de 32 KiB.
- PRM-R10/D-31 **1/1**; UI CONV-39 **7/7**; UI BL-01 **3/3**; CONV-12 UI/API **1/1**; logout desktop/mobile **10 cenários aprovados**.
- Seed recusado em `NODE_ENV=production`; persistência após restart **1/1**; readiness com DB parado/recuperado **503 → 200**; busca de vazamento de segredos/dados sintéticos nos logs **0 ocorrências**.
- Estado final durante verificação: api/db/web saudáveis.

Artefatos sanitizados: `artifacts/qa/20261213T083311Z/`; hashes SHA-256 verificados em `SHA256SUMS`. A suíte de drawer com CTT-13 havia passado separadamente **11/11**, evidência `artifacts/qa/ctt13-photo-ui-20261213/`.

Complementos de qualidade do mesmo worktree: backend typecheck Node 22.23.4 aprovado; regressão backend com migrations 0001–0072: 870 contabilizados, 863 pass/0 falhas/7 skips; testes PostgreSQL opcionais reaplicados por focais: login throttle 8/8, runtime-role em cluster vazio 17/17 e bootstrap Master em cluster vazio 15/15. Detalhes e hashes em `docs/qa/BACKEND-REGRESSION-NODE22-0072-20261213.md` e `artifacts/qa/backend-regression-20261213/`. Guardas negativas de release passaram **18/18**; auditoria atual dos lockfiles (API runtime e web) encontrou **0 vulnerabilidades**. Não houve instalação/atualização.

## Isolamento e limites

A tentativa anterior usou nome de projeto fora da allowlist de um teste e parou nesse guard. Foi parada pelo nome exato, preservando os volumes. Esta execução usou o prefixo permitido e completou toda a verificação. Após a execução, somente os containers e redes do projeto QA desta rodada foram parados/removidos; seus volumes de banco e arquivos foram preservados. O stack de verificação preexistente `doctorsale-verify` permaneceu saudável. Redes vazias de QA previamente criadas por estas rodadas também foram removidas; nenhum container conectado foi afetado.

Isto é evidência local com dados sintéticos, não teste contra EasyPanel ou provedor externo, aceite de produção, revisão jurídica/privacidade, validação com cliente nem autorização de go-live. CTT-13 e CTT-22 seguem parciais. Nenhum commit, push, merge, deploy ou alteração no servidor.

## Revalidação posterior · 2026-12-13

Uma rodada posterior com migrations `0001`–`0076` foi concluída em stack Compose local exclusivo, Node 22.23.4 e PostgreSQL 16: db-checks **96/96**; E2E **110/112 aprovados, 0 falhas, 2 skips declarados**; D-31 **1/1**; CONV-39 **7/7**; BL-01 **5/5**; importação CSV **1/1**; CONV-12 **1/1**; logout **10 cenários**; persistência **1/1**; readiness com DB parado/recuperado **503→200**; scanner de logs **0 ocorrências**. Incluiu PERM-04 em PostgreSQL e E2E, além da correção do erro de runtime não tratado no histórico de atendimento.

Artefatos: `artifacts/qa/20261213T131533Z/`. Duas execuções preliminares foram descartadas: uma iniciou com alias Docker `db` ambíguo em projetos QA simultâneos; outra encontrou allowlist antiga de nome do projeto em um teste UI. Os recursos QA envolvidos foram tratados apenas por nome exato e volumes foram preservados. Depois da validação, o Compose desta rodada foi parado sem remover os volumes. Nenhum serviço externo, servidor, EasyPanel ou serviço existente foi modificado. A verificação local não conclui aprovação de produto, privacidade, fornecedor, cliente ou go-live.

## Revalidação CTT-27 · 2026-12-13

Após adicionar os E2E API e UI de operações de contato, a rodada limpa final concluiu com migrations `0001`–`0076`, db-checks **96/96**, E2E **111/113 aprovados, 0 falhas, 2 skips declarados**; UI CTT-27 **1/1**, D-31 **1/1**, CONV-39 **7/7**, BL-01 **5/5**, importação de Produtos **1/1**, CONV-12 **1/1**, logout **10 cenários**, persistência **1/1**, readiness **503→200**, logs **0**. CTT-27 passou em runtime/PostgreSQL em importação/exportação e todas as ações em lote incluídas no teste. Evidência atual: `docs/qa/CTT27-CONTACT-OPERATIONS-QA-20261213.md`, `artifacts/qa/20261213T134203Z/`. CTT-27 passa a PRONTO local após smoke desktop real; gates de produto/cliente e demais gates de primeiro lançamento continuam abertos.


## Revalidação CTT-19 · 2026-12-13

A listagem `GET /api/flows` agora aceita `companyId`, exige `contact.read`, combina o filtro com os demais parâmetros e mantém o escopo de visibilidade e isolamento tenant. A ficha da empresa exibe os Flows vinculados e o estado sem permissão/erro/vazio. O contrato está em `docs/contracts/LOCAL-FLOWS.md`.

- Build de frontend e typecheck passaram; build Docker API/web passou. A compilação de UI focal usou saída temporária em `/tmp` porque `frontend/dist` e o cache Vite existentes são root-owned neste workspace.
- Teste visual sintético da listagem e da ficha de empresa: **6/6**.
- Execução integrada limpa `scripts/verify-local.sh`, migrations 0001–0076, PostgreSQL 16: DB **96/96**; E2E geral **111/113 aprovados, 0 falhas, 2 skips declarados**; suíte FLW-18/CTT-19 **6/6**, incluindo API/PostgreSQL para filtro por empresa, UUID inválido e tenant; focais D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CONV-12 1/1, logout 10; persistência 1/1; readiness 503→200; log scan 0.
- Evidência: `artifacts/qa/20261213T135633Z/`. Compose QA parado sem apagar volumes. Foram reutilizadas duas redes externas de QA vazias para contornar pools IPv4 locais esgotados; nenhuma rede/conteiner de serviço ativo foi alterada. A tentativa anterior que falhou removeu somente a rede recém-criada e vazia do próprio projeto QA.
- CTT-19 passa a **PRONTO local**. A classificação não certifica release nem aceite de cliente/provedor. O primeiro cliente continua bloqueado por requisitos aprovados parciais/ausentes e gates de privacidade, cliente, operação, provedores e autorização explícita de go-live. Nenhuma alteração em servidor/EasyPanel/serviços existentes/GitHub; sem commit/push/deploy.

## Addendum de segurança PERM-04 · 2026-12-13

A rota `GET /api/contacts/:id/timeline` agora aplica a visão `contact_view` antes de buscar eventos. E2E real verifica acesso ao contato próprio em `mine`, 404 para contato de colega e 404 em `none`. Execução limpa final: DB 96/96; E2E 111/113 pass, 0 fail, 2 skips declarados; CTT-19 6/6; demais focais aprovados; persistência 1/1; readiness 503→200; log scan 0. Artefatos `artifacts/qa/20261213T142011Z/`. O container deste projeto de QA foi parado sem remover volumes. PERM-04 permanece parcial só para matriz/aceite e visões dos demais módulos ainda não implementadas.

### Revalidação posterior · vínculos respeitam `contact_view` · 2026-12-13
- Corrigidos os vínculos em cadastro/edição de contato e criação/edição de Flow para impedir referências a empresas/contatos fora do escopo do usuário. Regressões cobrem os caminhos e retornos 404 uniformes.
- Reexecução limpa: DB 96/96; E2E 111/113 pass, 0 falhas, 2 skips declarados; CTT-19 6/6; D-31 1/1; CONV-39 UI 7/7; BL-01 UI 5/5; D-34 browser 1/1; CONV-12 1/1; logout 10 cenários; persistência 1/1; readiness 503→200; log scan 0. Artefatos `artifacts/qa/20261213T142847Z/`.
- Stack QA parada sem remover volumes. Primeiro cliente continua não liberado pelos gates externos e gaps restantes descritos no mapa; nenhum servidor/EasyPanel/serviço existente ou GitHub remoto foi alterado.

### Revalidação posterior · exportação/lote e fixture sintética · 2026-12-13
- E2E PERM-04 adicional comprova que exportação sob visão `mine` não contém contato de outro gerente e que ação em lote não pode alterá-lo. CPF sintético inválido agora usa espaço de 8 dígitos aleatórios em vez de 4, reduzindo colisões dentro da suíte.
- Execução limpa final `artifacts/qa/20261213T143730Z/`: DB 96/96; E2E 111 pass/0 fail/2 skips declarados; CTT-19 6/6; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10; persistência 1/1; readiness 503→200; scan de logs 0. Stack QA foi encerrada e os volumes foram preservados.

### PRM-R4 · evento de Flow na timeline de conversa · 2026-12-13
- Removido o título livre de Flow do `conversation_events.label`; o rótulo constante evita que `conv.view` revele título sem exigir `flow.view`. FLW-12 consulta o detalhe e timeline pela API como ator com `conv.view` sem `flow.view`, e confirma que a origem oculta o Flow e que o rótulo é genérico. Fixtures explicitam `contact_view=all` após a separação de visão implementada em 0076.
- Corrigido também o vínculo inverso: `GET /api/flows/:id/timeline` agora retorna `conversationId` somente quando `conv.view` e a regra de visibilidade da conversa permitem acesso; regressões cobrem falta de permissão e fora de escopo. O endpoint recebe a função de visibilidade compartilhada para aplicar a política corretamente.
- Teste focal FLW-12: **26/26**, zero falhas. Rodada integrada reconstruída `artifacts/qa/20261213T150949Z/`: DB 96/96; E2E 111 pass/0 fail/2 skips declarados; CTT-19 6/6; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; CTT-27 1/1; logout 10; persistência 1/1; readiness 503→200; log scan 0.
- PRM-R4 permanece **PARCIAL**: falta inventariar e revisar demais campos/eventos históricos de outros módulos; PRM-R5 continua mais amplo. QA local não é aceite de cliente nem autorização de go-live. Stack de QA foi parado após registro, com volumes preservados; servidor/EasyPanel/GitHub sem alterações.

## Revalidação CONV-09/10 · 2026-12-13

Stack QA novo, migrations `0001`–`0077`, API/web construídos do worktree atual: db-checks **96/96**; E2E principal **111 pass / 0 fail / 2 skips declarados**; CONV-09/10 **8/8** na verificação integrada; CTT-19 6/6, D-31 1/1, CONV-39 7/7, BL-01 5/5, D-34 1/1, CONV-12 1/1, logout 10 cenários, persistência 1/1, readiness **503→200**, varredura de logs **0**. O teste focal foi ampliado para catálogo/atribuição fora do escopo e reexecutado **9/9** (`artifacts/qa/20261213T153530Z/conv09-conv10-routing-final.txt`). Artefatos integrados: `artifacts/qa/20261213T153530Z/`.

CONV-09/CTT-18 permanecem **PARCIAIS**: inbound real por provedor, configuração/aceite operacional e gates de primeiro cliente não foram testados. Ver `docs/qa/CONV09-PREFERRED-QUEUE-QA-20261213.md`. O pool IPv4 automático do Docker estava esgotado; sub-redes privadas distintas foram configuradas e conferidas para QA, sem conectar redes/serviços existentes. Stack será encerrado pelo projeto exato, preservando volumes; nenhum deploy, servidor, EasyPanel, GitHub ou outro serviço foi tocado.
