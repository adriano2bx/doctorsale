# Revisão focal de autorização · LST/DSP · 2026-12-14

## Escopo e método

Leitura estática dos handlers em `backend/src/dsp-lst.ts`, catálogo em `backend/src/permissions.ts`, contrato `docs/contracts/LOCAL-DSP-LST.md`, inventário semântico e evidências de escopo existentes. Nenhum teste foi executado e nenhum código de runtime, grant ou requisito de produto foi alterado.

## Resultado

Não identifiquei bypass de sessão, permissão ou tenant nas rotas examinadas. Todas as rotas de negócio chamam `requireAuth` e `need`; consultas e mutações passam por `withTenant` e usam `organization_id` nos predicados. As rotas que leem uma lista a partir de campanha também exigem `lst.view`. Transições carregam e mutam a campanha dentro do tenant do principal.

- Listas: listagem/detalhe/prévia exigem `lst.view`; criação exige `lst.manage`; publicação e encerramento exigem `lst.publish`; prévia de audiência também exige `contact.read`. Edição e duplicação usam `lst.edit`, que o catálogo mantém indisponível (`grantable: false`).
- Campanhas: leitura exige `dsp.view`; criação/edição/duplicação/agendamento exigem `dsp.manage`; operações que leem lista também exigem `lst.view`; simulação/atalho de lançamento exigem `dsp.launch`, `lst.view` e confirmação explícita de que não houve envio.
- Métricas, transições e destinatários usam `dsp.report`, `dsp.pause`, `dsp.end` e `dsp.recipients.view`; essas permissões permanecem indisponíveis no catálogo e são recusadas pelo gate central. Destinatários também exigem `contact.read` e `contact_view`, retornando somente nome, telefone mascarado, categoria, canal e estado.
- Prévia e fotografia de candidatos aplicam `contact_view`, conforme a correção já documentada em `LST-DSP-CONTACT-VIEW-SCOPE-QA-20261214.md`; persistência local não inclui telefone, e-mail ou nome. A evidência anterior é focal e não substitui esta revisão.

## Limites e decisões preservadas

O comportamento revisado é local: agendamento não dispara, simulação não envia, publicação grava snapshot privado e não entrega token público, e métricas reais de provedor não existem. Portanto, a permissão aprovada `lst.publish` não constitui autorização para envio externo; o texto do catálogo foi preservado, sem inferir que envio esteja pronto. `dsp.launch` permanece como decisão delegada para simulação local. As marcações ➕ e o bloqueio fail-closed de permissões indisponíveis permanecem intactos.

Esta revisão não cobre execução real de provedores, consentimento por canal como prova de elegibilidade comercial, retenção/base legal, comportamento da interface com perfis reais, nem homologação/aceite do módulo. Não altera `semantic_authorization_reviewed:false`: o inventário global continua incompleto.

## Conclusão

Sem achado de bypass nesta revisão estática focal. LST/DSP continua uma fatia local não homologada para primeiro cliente; envio real e aceite do módulo seguem bloqueados pelos limites documentados. Nenhum teste, deploy, publicação ou acesso ao servidor foi realizado.
