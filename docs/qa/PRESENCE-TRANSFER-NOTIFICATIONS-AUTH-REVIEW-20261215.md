# Revisão focal de autorização · presença e avisos de transferência · 2026-12-15

## Errata · corrida de revogação em presença · 2026-12-17

O escopo original explicitamente não examinou a corrida entre revogação de permissão e leitura. O follow-up `docs/readiness/2026-12-17-presence-auth-revalidation/` corrige GET/PUT sob lock e inclui teste focal de revogação após autenticação. A evidência usa pool mockado; não prova o interleaving PostgreSQL. As conclusões originais de status e escopo devem ser lidas com esta errata.

## Escopo e método

Leitura estática das rotas `GET/PUT /api/me/presence` e `GET /api/conversation-transfer-notifications`, `POST /api/conversation-transfer-notifications/:id/read` em `backend/src/app.ts`; tabela/política em `backend/migrations/0007_auto_distribution.sql` e `0088_conversation_transfer_observations.sql`; contrato CONV-02/11 e testes existentes. Nenhum teste foi executado nesta revisão.

## Presença do agente

- Ambas as rotas exigem sessão válida e `conv.message`. O ID do usuário vem do principal autenticado; cliente não escolhe o usuário alvo.
- O `GET` consulta somente a linha do ator. O `PUT` aceita apenas `available` ou `paused`, com razão entre 3 e 80 caracteres para pausa; os campos de razão e horário são anulados ao voltar a `available`.
- Leituras e mutações ocorrem dentro de `withTenant`; `agent_presence` tem chave composta `(organization_id,user_id)`, FK composta para `users` e RLS com `organization_id = app_current_org()`.
- Logout marca `offline` somente quando não resta outra sessão válida; login põe o próprio usuário como `available`. Ações registram apenas o status na auditoria, sem incluir o texto livre do motivo.
- A semântica está alinhada ao permitido por C-02/D-06: o próprio usuário pode solicitar pausa; motivos configuráveis, limite de duração e aprovação de supervisor permanecem fora da implementação conforme decisão técnica local.

## Notificações de transferência

- A listagem exige sessão + `conv.view`, filtra simultaneamente tenant, `recipient_user_id = p.userId` e visibilidade efetiva da conversa (`visibility()`); limita a 50 linhas.
- A ação de leitura atualiza apenas a notificação cujo tenant, destinatário e conversa visível coincidem; usuários diferentes ou perda de acesso resultam em 404. A atualização é auditada por contagem/ID, sem copiar a observação.
- A notificação expõe nome do contato e observação de transferência somente ao destinatário que ainda vê a conversa. Isso acompanha CONV-11, que declara a observação visível a quem recebe. Texto livre pode conter dado pessoal; não deve ser usado para informação clínica ou conteúdo que o agente não possa registrar no histórico da conversa.
- Migration 0088 acrescenta RLS tenant-scoped e FKs compostas para conversa, evento e destinatário. Teste existente `backend/test/conv-transfer-default-grants.test.ts` verifica recebimento pelo destinatário, ausência na caixa do remetente e 404 na tentativa do remetente de marcar como lida; não foi executado nesta revisão.

## Resultado e limites

Não identifiquei bypass de usuário, tenant ou destinatário nestas quatro rotas. Esta leitura não cobre exaustivamente a semântica da permissão `conv.message` para presença, o conteúdo que usuários inserem em observações nem a corrida entre revogação de permissão e leitura. Não executou testes nem revisão independente. A revisão global requisito → rota → campo → estado → tenant/visão → concorrência continua incompleta (`semantic_authorization_reviewed:false`); este parecer não libera o primeiro cliente.
