# Revisão focal · respostas rápidas pessoais e compartilhadas · 2026-12-14

## Escopo lido

`backend/src/company-quick-replies.ts`, `backend/src/personal-quick-replies.ts`, migrations `0016`/`0017`, contratos de CONV-24/25 e os testes `tests/e2e/company-quick-replies.test.mjs` e `tests/e2e/personal-quick-replies.test.mjs`. Leitura estática; nenhum teste foi executado nesta revisão.

## Resultado

- Respostas compartilhadas: a leitura para uma conversa exige sessão + `conv.message` e aplica `visibility()` à conversa antes de consultar respostas da fila atual. A consulta limita organização/fila e somente linhas ativas. O nome usado por `{nome}` vem da conversa já visível. As rotas administrativas exigem `access.manage`; listagem e edição ficam limitadas às filas em `p.queueIds`, salvo `queues.view_all`. Criação também valida UUID/escopo e a FK composta protege a organização. Registro de auditoria não copia corpo/nome da resposta.
- Respostas pessoais: todas as operações exigem a permissão aprovada `conv.personal_quick_replies.manage`; `organization_id` e `owner_user_id` são incluídos em cada SELECT/UPDATE/DELETE, e em cada INSERT o owner é o ator autenticado. A FK composta e RLS reforçam o tenant. Auditoria não copia o texto.
- Não encontrei bypass de autorização, leitura de outro tenant/usuário ou fila fora do escopo nesses handlers. Os testes existentes incluem negação por perfil e tenant, fila/organização correta, ownership pessoal, CRUD e ausência de concessão implícita de `conv.message`.

## Limites

Esta revisão cobre somente as rotas de armazenamento/leitura. Não certifica a inserção no editor, envio por canal, janela/consentimento ou comportamento de provedor; mensagens externas seguem gated. A resposta empresarial usa `access.manage` por convenção atual; isso não resolve decisões de permissionamento que estejam rotuladas como pendentes nas fontes. `semantic_authorization_reviewed:false` permanece até cobrir as demais rotas e dimensões de campo/escopo/estado.
