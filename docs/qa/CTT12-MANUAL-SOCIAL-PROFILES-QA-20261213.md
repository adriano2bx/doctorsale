# CTT-12 · links sociais manuais — QA focal

**Data:** 2026-12-13 (BRT)
**Worktree:** `prod-readiness-local`, branch `codex/prod-readiness-local`, base remota `87c9186`
**Escopo:** persistir e exibir URLs de perfil informadas manualmente em contatos. Sem integração externa e sem dados reais.

## Decisão e limites

D-27 permite links HTTPS manuais para WhatsApp, LinkedIn, Facebook, Instagram, Telegram e TikTok. Um link manual não comprova que o canal está ativo e a interface não mostra selo de validação. O histórico guarda apenas os nomes dos campos (`social.*`), nunca os valores. CTT-12 permanece **PARCIAL**: preenchimento automático e validação do Telegram dependem de provedores reais (BL-08). Rótulos da REC/PROP foram preservados. Uma nota anterior em `TRACKING.md` que proibia esses campos descrevia o escopo antes de D-27; este registro a supersede sem apagar o histórico.

## Implementação

- Migration `0068_contact_social_profiles.sql`: tabela tenant-scoped, RLS e grants de menor privilégio.
- Validação por plataforma: HTTPS, hostname permitido, sem credenciais, query/hash ou caminho vazio; limpar é permitido.
- API de contato aceita criação/edição parcial e devolve `socialProfiles` no detalhe.
- Drawer de contatos exibe e edita os links, com aviso de que não indicam canal ativo.
- Auditoria inclui chaves de campo, sem conteúdo dos links.
- DB checks incluem RLS e grants da tabela.

## Verificações e resultado

- Parser/unitários: **2/2**.
- E2E API social: **1/1**, cobrindo criar, atualização parcial, limpar, host inválido, isolamento entre organizações e histórico sem valores.
- PostgreSQL novo e controles de banco: **80/80**.
- E2E geral na execução integrada: **83 pass, 0 fail, 2 skips**.
- Browser focal com build atual do Docker: **13/13** — drawer/links 6/6 e CONV-39 7/7. Capturas sintéticas: `artifacts/qa/ctt12-social-ui/09-social-profiles-view-1440.png` e `10-social-profiles-edit-1440.png`.
- A execução completa mais recente não terminou verde: após os 83 E2E, uma asserção imediata do teste CONV-39 falhou por timing (`artifacts/qa/20261213T033121Z/conversation-close-in-queue-ui.txt`, 6/7). A espera pela atualização de DOM foi acrescentada e a suíte focal repetida passou 7/7; junto com o drawer, 13/13. O verificador completo não foi reexecutado após essa correção, portanto o resultado combinado não é declarado totalmente verde.
- A execução anterior completa `artifacts/qa/20261213T032353Z/` passou os gates então existentes, mas antecede a asserção de histórico social sem valores.

## Estado de release

Esta evidência aceita apenas a fatia técnica local. Não é aceite de módulo nem autorização de produção. Integrações reais, revisão independente desta alteração, privacidade/base legal, aceite do primeiro cliente e autorização de go-live continuam pendentes. GitHub não recebeu commit/push; nenhum deploy ou alteração no servidor de produção ocorreu. A stack temporária `doctorsale-verify-social-final` não está em execução.

## Reexecução integrada final

Após a correção de sincronização DOM no teste CONV-39, o `scripts/verify-local.sh` completo foi executado em projeto Compose, volumes e porta exclusivos (`doctorsale-verify-ctt12-rerun`, `18480`) e passou: DB checks 80/80; E2E 83 pass/0 fail/2 skips; CONV-39 UI 7/7; BL-01 UI 1/1; CONV-12 UI/API 1/1; CONV-01/12 logout UI/API 10/10; persistência 1/1; readiness 503 com DB indisponível e 200 após recuperação; scan de logs 0. Evidência bruta em `artifacts/qa/20261213T033913Z/`. Containers, volumes, redes, imagens e porta dessa execução foram removidos/conferidos ausentes. Os outros projetos Docker permaneceram intocados.
