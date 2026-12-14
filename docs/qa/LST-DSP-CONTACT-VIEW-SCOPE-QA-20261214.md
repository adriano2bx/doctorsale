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
