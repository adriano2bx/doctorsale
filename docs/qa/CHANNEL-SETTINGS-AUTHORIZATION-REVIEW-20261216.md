# Autorização das configurações de canais e distribuição · 2026-12-16

## Escopo

Leitura estática de `backend/src/channels.ts` e `backend/test/channels.test.ts` contra PROP §3.1, §5 (C-09 e C-10) e REC §11.1/11.3. Abrange `GET /api/settings/channels` e as mutações `PATCH /api/settings/distribution-groups/:id`, `PATCH /api/settings/channels/general-hours`, `PATCH /api/settings/distribution-capacity`, `PATCH /api/settings/channels/:id`, `POST /api/settings/channels/:id/queues` e `PUT /api/settings/queues/:id`.

## Resultado

- Leitura requer `channels.manage` ou `queues.manage`; restringe canais/filas a `channelIds`/`queueIds`, mascara campos do canal pai e fila padrão fora da visão, filtra nomes de usuários/grupos que expandiriam o escopo e oculta horários/capacidade globais do perfil somente `channels.manage`.
- `channels.manage` governa alteração do canal e exige que o ator veja o canal. `queues.manage` governa distribuição, horários e filas. Criar fila exige canal visível; editar fila exige fila visível. Troca do default exige visibilidade da fila antiga e da nova.
- Alterações dos vínculos de usuários/grupos com canal/fila são limitadas pelo escopo. UUIDs de donos ocultos são omitidos dos recursos e listas; ao salvar, o backend preserva relações ocultas atuais sem exigir que o cliente reapresente os IDs. Vínculos ocultos novos continuam negados.
- Alteração de grupo de distribuição exige escopo sobre todos os recursos associados. Atualização de capacidade aceita somente usuários ativos e visíveis; substitui apenas overrides visíveis e preserva os ocultos. Escritas usam `withTenant`, filtros de `organization_id`, validação de associações e auditoria sem conteúdo desnecessário.
- C-09 conserva ausência de limite como padrão e permite exceção global por usuário; C-10 aplica precedência de horas canal → fila → geral. Nenhuma chave de permissão, estado de requisito ou proposta foi alterada.

## Evidência e limites

- O teste de integração `A-01` em `backend/test/channels.test.ts` cobre perfis sem grant, sem escopo, canal manager, queue manager, Master, grupo fora de escopo, default oculto, capacidade individual invisível, minimização de UUIDs e preservação das relações ocultas em canais e filas. CI do commit `c2572b17680806c850233ca1293e5a5c7c912564`: push `49690835910` e PR `49690843899` passaram 5/5 jobs cada. Backend Node 22 + PostgreSQL 16: 994/994, 0 falhas, 0 skips; os dois novos subtestes passaram.
- Não identifiquei bypass de tenant ou de escopo nos handlers examinados. A exposição dos UUIDs foi eliminada e a regressão confirma preservação das associações; não prova todos os campos/concorrências do produto nem conclui a matriz das 260 rotas.
- PR #1 permanece OPEN/DRAFT. `semantic_authorization_reviewed:false`; primeiro cliente NÃO LIBERADO. Sem mudança em permissões, servidor, EasyPanel ou serviços existentes.
