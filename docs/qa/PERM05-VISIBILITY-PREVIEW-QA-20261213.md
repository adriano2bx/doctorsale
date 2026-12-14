# PERM-05 · prévia “O que este usuário vê” — QA focal

**Data:** 2026-12-13 (BRT)
**Worktree:** `prod-readiness-local`, branch `codex/prod-readiness-local`, base remota `87c9186`
**Decisão:** D-28, em `docs/readiness/2026-12-12-full-production-plan/coordinator-decisions.md`.

## Comportamento entregue

A interface Usuários e Acesso oferece **Prévia de acesso** para pessoas com `access.view`. O servidor calcula a projeção por `loadUserAccess`, a mesma fonte de perfil, permissões, grupos e escopo usada para criar a sessão.

A projeção informa permissões com ações disponíveis; canais e filas efetivos (incluindo `view_all`); nível de visão de conversas e regras de grupo Equipe, ocultação por transferência e pendência privada; acesso a contatos e categorias sensíveis; e caixa local própria de e-mail. Perfil ou usuário inativo resulta em acesso efetivo desativado. Grants legados sem ação são separados e não contados como efetivos.

A prévia não troca a sessão, não impersona, não abre conteúdo real de conversa/contato/e-mail e não altera dados. `access.view` é exigido no servidor; alvo inexistente ou de outro tenant retorna 404. A API não retorna endereço de e-mail de conta, IDs de conversas ou valores sensíveis.

## Limites

PERM-05 passa de AUSENTE para **PARCIAL**. Esta tela mostra as regras existentes e o escopo configurado, sem renderizar registros reais como se a sessão pertencesse ao alvo. Visão por módulo ainda é incompleta, sobretudo e-mails de outras pessoas, integrações externas e partes ainda não implementadas de PRM-R1..R11. E-mail próprio local usa o gate presente (`conv.view`); caixa externa não está conectada. A prévia não prova comportamento de dados sem uma jornada de cada módulo/perfil.

## Evidências

- Backend typecheck: passou.
- E2E de acesso/API: **84 pass, 0 fail, 2 skips** (inclui criação de perfis com e sem `contact.sensitive.read`, escopo de canais/filas/Equipe, e-mail local, 403 para ator sem `access.view`, 404 para alvo fora do tenant e ausência de conteúdo).
- Browser UI sintético: **2/2** (grant legado indisponível e prévia de acesso).
- DB checks: **80/80**.
- Build e verificador integrado em projeto Compose exclusivo recém-criado: `artifacts/qa/20261213T035734Z/`; E2E 84/0/2 skips, CONV-39 7/7, PERM-05/BL-01 UI 2/2, CONV-12 UI/API 1/1, logout UI/API 10/10, persistência 1/1, readiness 503→200, scan de logs 0.
- O teste de similaridade EML-14 usava CPFs sintéticos com sete dígitos iniciais fixos; no banco QA persistente isso podia acionar uma semelhança indevida. A fixture passou a gerar uma sequência aleatória de checksum deliberadamente inválido. Regressão focal EML-14: **2/2**, incluindo no banco QA reutilizado.
- `git diff --check` e `sh -n scripts/verify-local.sh` passaram. Frontend foi compilado/testado pelo build do Compose; `npm run typecheck` direto no diretório frontend não está disponível porque esta worktree não tem `node_modules` locais (`tsc` ausente), sem instalar dependências.
- Containers, volumes, redes, imagens e porta `18481` da stack `doctorsale-verify-perm05-rerun` foram removidos e ausência conferida; outros stacks e serviços não foram tocados.

## Estado de release

Evidência de implementação local, não aceite global de produção. A matriz completa, requisitos por módulo, revisão independente, privacidade/base legal, aceite da empresa e autorização específica de go-live continuam pendentes. Sem commit, push, PR, merge, publicação, deploy ou alteração do servidor.
