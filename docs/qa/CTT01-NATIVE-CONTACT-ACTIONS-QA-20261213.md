# CTT-01 / CTT-08 · ações nativas de contato · QA local

**Data:** 2026-12-13 01:18 BRT
**Branch:** `codex/prod-readiness-local` · base remota `87c9186` · código não commitado
**Decisão:** D-29 em `docs/readiness/2026-12-12-full-production-plan/coordinator-decisions.md`.

## Comportamento

No card completo do contato, **Ligar** abre um URI `tel:` derivado apenas dos dígitos do telefone armazenado, e **Enviar e-mail** abre um rascunho `mailto:` para o endereço individual ou coletivo associado. Ambos exigem clique explícito; DoctorSale não inicia chamada nem envia mensagem. Endereço ausente/inválido mantém o controle desabilitado. A lista preserva telefone mascarado e e-mail não é adicionado à busca. **Iniciar conversa** segue indisponível sem integração de canal; Criar Flow mantém seu gate atual.

## Evidência

- Build frontend no Docker `frontend/Dockerfile` passou; saída `artifacts/qa/20261213T041840Z/docker-build.txt`.
- Chrome headless, fixture totalmente sintética, `contact-drawer-ui.test.mjs`: **8/8**, incluindo viewports 1440×900 e 390×844, destinos `tel:`/`mailto:` e estado desabilitado para telefone/e-mail ausente ou inválido. Saída `artifacts/qa/20261213T041840Z/contact-drawer-ui.tap`.
- O teste conferiu que abrir o card não grava nem envia nada; o e-mail `ana@example.test` é domínio reservado de fixture, e nenhum link foi acionado pelo teste.
- Hashes em `artifacts/qa/20261213T041840Z/MANIFEST.sha256`. Docker image/container e diretório compilado temporário foram removidos.
- `git diff --check` passou.

## Limites

O teste confirma a geração correta dos links no Chrome, não a existência/configuração de discador ou aplicativo de e-mail no dispositivo. Não executou chamada, enviou e-mail nem validou integração de canal/provedor. CTT-01 e CTT-08 permanecem PARCIAIS por iniciar conversa, ações rápidas diretamente na lista e outras lacunas já registradas no mapa. A rodada integrada separada `artifacts/qa/20261213T041143Z/` passou build, DB 80/80, E2E 84/0/2 skips, CONV-39 7/7 e PERM-05/BL-01 UI 2/2, mas encerrou com código 143 durante a etapa CONV-12, após seis cenários reportados PASS; não a conto como aprovação integral.

Nenhum dado real, serviço remoto ou servidor foi usado ou alterado. Nenhuma chamada ou mensagem foi disparada.
