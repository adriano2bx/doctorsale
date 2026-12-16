# Canais, filas e opções de configuração: leitura limitada por escopo · 2026-12-14

## Achado

Na revisão de `GET /api/settings/channels`, a autorização verificava se o ator tinha `channels.manage` ou `queues.manage`, mas a consulta retornava todas as linhas de canais e filas do tenant. As rotas de mutação já aplicavam `channelIds`/`queueIds`; assim, leitura e escrita tinham limites diferentes. A proposta de configuração define escopo de dados de canal/fila separadamente dos grants (PROP §3.1).

## Correção

- A coleção de canais agora inclui somente canais Master/`channels.view_all` ou atribuídos ao ator, além do cabeçalho mínimo do canal pai quando o ator só tem escopo de uma fila atribuída.
- Filas aninhadas agora incluem somente as filas Master/`queues.view_all` ou atribuídas ao ator.
- O cabeçalho pai sem escopo de canal não expõe estado/configuração de canal, fila padrão nem vínculos de acesso; `channelConfigurable` informa ao frontend para ocultar os controles desse canal.
- O ID da fila padrão só aparece para ator com escopo dessa fila. Se ela estiver fora do escopo, a UI esconde o seletor e PATCH de outros campos omite `defaultQueueId`; a API preserva o vínculo existente e mascara o ID também na resposta.
- Opções de usuários e grupos excluem nomes de entidades com recursos fora do escopo do ator. Grants só de `channels.manage` não recebem horários/capacidades globais nem flags de distribuição de grupo.
- Alterar distribuição de grupo exige que canais e filas associados ao grupo estejam no escopo do gestor. Atualizar capacidade valida os usuários alvos no escopo e substitui overrides somente dos usuários ativos visíveis, preservando overrides ocultos.
- O tenant continua sendo aplicado por `withTenant`; as rotas de escrita mantêm os gates e verificações de escopo existentes.

## Verificação

- `backend/test/channels.test.ts`: 22/22 em PostgreSQL 16 sintético, schema 0085; inclui perfis sem grant/escopo, filtragem de usuários/grupos, campos globais, grupo fora do escopo, preservação de fila padrão oculta e capacidade individual oculta, além de visão Master.
- Backend: TypeScript typecheck e build passaram em Node 22.
- Frontend: TypeScript typecheck e Vite production build passaram em Node 22.
- Evidências e SHA-256: `artifacts/qa/20261214T101800Z-settings-owner-scope-final/` e `artifacts/qa/20261214T101900Z-owner-scope-build/`.
- PostgreSQL sintético exato foi parado depois da execução; volume preservado. O runner foi descartável. Nenhum outro container, servidor, EasyPanel, produção ou GitHub remoto foi alterado.

## Limites e prontidão

Esta revisão fecha as leituras de recursos e opções de configuração tratadas aqui, não a revisão semântica global das 247 rotas. Os IDs opacos de vínculos existentes continuam no payload de recurso para preservar associações sem nome; remoção de vínculo invisível segue recusada pelos handlers de escrita. Também permanecem pendentes os demais gaps funcionais e gates de primeiro cliente; `semantic_authorization_reviewed` continua `false` e o primeiro cliente não está liberado.

## Adendo · minimização de UUIDs ocultos · 2026-12-16

Commit `db707ce` passou a omitir UUIDs de usuários/grupos fora da visão em recursos de canal/fila. Ao salvar, o backend preserva relações ocultas atuais automaticamente e continua recusando novas relações ocultas. A integração A-01 prova ausência de IDs na resposta e preservação no banco para canal e fila sem reapresentação pelo cliente. O primeiro CI revelou uma asserção antiga ainda esperando `403` na rota de fila; ela foi alinhada ao comportamento escolhido. CI final do commit `c2572b1`: push `49690835910` e PR `49690843899`, 5/5 jobs; backend/PostgreSQL 994/994, zero falhas/skips. Ver `CHANNEL-SETTINGS-AUTHORIZATION-REVIEW-20261216.md`.
