# Revisão focal de autorização e concorrência · CTT-21 · 2026-12-16

## Escopo

Leitura estática das rotas `GET /api/contact-activity-types`, `GET/POST /api/contacts/:id/activities` e `POST /api/contacts/:id/activities/:activityId/complete`, do catálogo C-08, da visibilidade `contact_view`, do endpoint de responsáveis e das mutações de perfil/usuário/grupo que usam o advisory lock `doctorsale:access-users:<org>`. Nenhum dado real, servidor ou serviço externo foi usado.

## Achado e correção

A criação e a conclusão verificavam as permissões e `contactView` do `Principal` carregado antes da transação. As alterações administrativas de perfil, status de usuário e grupos serializam no advisory lock exclusivo, mas essas rotas não o compartilhavam; uma revogação concorrente podia deixar a decisão baseada no acesso antigo até a gravação ou resposta.

A rota de criação também validava o responsável por consulta direta ao perfil, sem exigir que o acesso efetivo ainda estivesse ativo ou que a visão atual desse usuário alcançasse o contato. Assim, poderia persistir uma atribuição que o responsável não conseguiria abrir nem ver na caixa de lembretes.

As rotas de gravação agora tomam o lock compartilhado antes de reler `loadUserAccess`, exigem que o ator ainda esteja ativo e tenha `contact.write` e `contact.sensitive.read`, e usam a visão recém-carregada nas consultas e na resposta. A criação valida o acesso efetivo do responsável, inclusive visão do contato, sob o mesmo lock que serializa as mudanças administrativas. Os locks do contato, atividade e tipo continuam protegendo mudanças concorrentes de gerente, conclusão e catálogo.

## Limites e gates mantidos

- Nenhuma permissão/grant ou requisito foi criado ou alterado. C-08 permanece aprovado e a classificação global permanece PARCIAL.
- CTT-21 permite lembrete interno; automação que envia mensagens por canal continua GATED por BL-08/BL-10. A permissão própria do catálogo de Atividades continua sem decisão; a configuração existente segue `access.manage`.
- Revisão focal não fecha `semantic_authorization_reviewed:false`, nem certifica todas as interleavings ou produção. Nenhum teste foi executado localmente nesta revisão; a regressão CI existente ainda precisa passar para o commit desta correção.
- Nenhuma mudança no servidor/EasyPanel/DNS/banco/volumes ou nos serviços existentes.
