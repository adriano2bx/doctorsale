# LST/DSP · respeito a `contact_view` na prévia e simulação · 2026-12-14

## Achado

A prévia `GET /api/lst/lists/:id/audience` e a preparação de candidatos em `simulateCampaign` consultavam os contatos do tenant sem aplicar o `contact_view` do ator. A rota de destinatários já filtrava pela visão de Contatos, mas o agregado da prévia podia revelar contagens de fora do escopo e a simulação gravava referências de contato fora da visão autorizada.

## Correção

As consultas de contagem e de fotografia agora aplicam `contactVisibilitySql` com a organização, o usuário e o nível efetivo de `contact_view`. A regra cobre `all`, `mine`, `group` e `none`. A lista continua sendo tenant-scoped; consentimento promocional, estado ativo e janela local permanecem requisitos adicionais da simulação. A API não inclui nome, telefone ou ID na resposta da prévia.

## Regressão adicionada

`backend/test/dsp-lst.test.ts` agora usa somente dados sintéticos para criar um gestor `mine`, um contato sob sua responsabilidade e outro sob responsável diferente. O caso verifica que:

- a prévia conta apenas o contato visível e não inclui valores identificadores;
- um perfil `contact_view=none` recebe contagem vazia;
- a simulação persiste somente o contato visível no snapshot de candidatos.

Typecheck backend com Node 22 passou em container sem rede e filesystem read-only. A integração PostgreSQL da suíte `dsp-lst.test.ts` aguarda CI no branch. Sem alterações de schema, catálogo de permissões, requisito de produto, provedores ou servidor. A simulação continua sem envio externo.

## Limites

Esta correção fecha somente o escopo de contatos na prévia e na geração de candidatos de LST/DSP. Não valida a autorização semântica global, aceite de negócio, envio real, consentimento por canal, provedor, privacidade/base legal nem prontidão do primeiro cliente. O primeiro cliente permanece NÃO LIBERADO.

## Errata do CI · 2026-12-14

O primeiro CI após a alteração (run 49330572039) falhou na integração: o marcador usado para inserir o predicado não correspondia ao `WHERE` do CTE e PostgreSQL respondeu `08P01` por quantidade de parâmetros incompatível. A montagem agora usa o marcador exato e falha explicitamente se ele desaparecer. Typecheck Node 22 e `git diff --check` passaram após a correção. A nova regressão PostgreSQL ainda aguarda o CI do commit corretivo; não declarar o achado resolvido até esse resultado.

## Segunda errata CI · isolamento da fixture · 2026-12-14

A execução 49331317203 confirmou que o CTE agora roda e a consulta retorna 200; falharam quatro asserts porque os dois contatos sintéticos adicionados ao tenant compartilhado alteravam contagens esperadas por testes preexistentes. O caso de regressão foi movido para um tenant sintético próprio, sem modificar a fixture comum. Typecheck Node 22 e `git diff --check` passaram após o isolamento. CI/PostgreSQL do commit seguinte ainda pendente; manter o achado sem aceite até a regressão completa passar.

## CI final · 2026-12-14

No commit `941adf5e3c61a9a54a37e1186583734203e9968f`, a regressão passou no CI run 49332320312 e no run de PR 49332301573: cinco jobs verdes em cada execução. O backend Node 22 + PostgreSQL 16 passou **964/964**, zero falhas ou skips. Isso confirma a correção e a regressão com tenant isolado. O alcance segue focal: não conclui a auditoria semântica global nem libera primeiro cliente.
