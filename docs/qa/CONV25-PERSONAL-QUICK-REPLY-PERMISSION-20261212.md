# QA · permissão de Minhas Respostas Rápidas (CONV-25) · 2026-12-12

## Escopo e decisão

- Fonte: `docs/product/proposta-configuracoes-e-permissoes.md` §3.5; “Criar e editar Minhas Respostas Rápidas” está marcado ✔.
- `conv.personal_quick_replies.manage` separa gestão de respostas de `conv.message`. A gestão continua limitada ao próprio usuário e organização; inserir texto no composer exige `conv.message`.
- Migration `0063_personal_quick_reply_permission.sql` amplia o CHECK do catálogo, concede a nova chave somente aos perfis Master atuais e instala trigger para Masters criados futuramente. Nenhum perfil não-Master recebe a chave por nome ou por possuir `conv.message`; o Master concede-a explicitamente pelo editor de GAP.
- A interface oferece gestão mesmo sem `conv.message`, desde que o usuário possa visualizar a conversa. O botão “Inserir” fica oculto sem `conv.message`.
- O smoke visual inicial revelou uma rejeição não tratada quando o painel de contexto pedia `/api/contacts/:id` a um perfil sem `contact.read`. `ContatoResumo` agora apresenta estado neutro de indisponibilidade sem expor dados nem gerar rejeição JavaScript não tratada.

## Verificação

- Worktree `codex/prod-readiness-local`, HEAD base `87c9186561e1e519e121c334cdd944566b8a8f1e`, mudanças locais não commitadas. Node 22.23.4; migrations `0001`–`0063` em PostgreSQL 16 descartável.
- Build das imagens API e web concluído. `backend` typecheck passou com Node 22.23.4.
- `scripts/verify-local.sh` em projeto Compose exclusivo `doctorsale-prm63-20261212`, porta `18847`: migrate/seed idempotentes; DB checks 75/75; E2E 81 aprovados, 0 falhas e 2 skips; persistência 1/1; readiness 503 com banco parado e 200 após retorno; varredura de logs 0.
- E2E `tests/e2e/personal-quick-replies.test.mjs`: um usuário com `conv.view` + `conv.personal_quick_replies.manage`, sem `conv.message`, administra suas respostas; um usuário com `conv.message` e sem a chave recebe 403; o perfil Master recebe a chave; organizações diferentes não veem itens uma da outra. O teste restaura vínculo e remove o perfil temporário.
- Chrome headless com perfil sintético `conv.view` + gestão, sem `contact.read` nem `conv.message`: conversa abriu; o resumo de contato exibiu o estado neutro; botão de gestão e modal funcionaram; “Inserir” não apareceu; 0 exceções JavaScript.
- Stack/containers, dois volumes, duas redes, imagens, cópia de código, segredos e perfil Chrome temporários foram removidos por identificadores exclusivos. Servidor EasyPanel e demais projetos não foram tocados.

## Limites e efeito em contas existentes

Esta fatia não conclui o catálogo de permissões BL-01, a matriz de perfis PERM-02 ou PRM-R4 em todos os módulos. Contas não-Master existentes que hoje tenham `conv.message` não ganham automaticamente gestão de respostas na atualização: um Master deve conceder a nova permissão deliberadamente. Não foi executada regressão backend integral após a migration 0063, revisão independente, prova de acessibilidade WCAG, carga ou integração externa. Isso não declara produção pronta.
