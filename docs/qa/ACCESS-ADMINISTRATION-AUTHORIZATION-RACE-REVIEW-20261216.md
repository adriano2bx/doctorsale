# Administração de acesso · autorização sob revogação concorrente · 2026-12-16

## Escopo revisto

Rotas de criação/edição/exclusão de perfis, criação/revogação de convites, criação/edição de grupos, alteração de usuários e revogação de sessões, em `backend/src/app.ts`.

## Resultado

Antes, alguns handlers validavam `access.manage` e autoridade de concessão no principal carregado antes da transação, e só depois aguardavam o lock administrativo. Se outra transação revogasse a permissão primeiro, o handler antigo podia prosseguir com a gravação.

Agora, as mutações adquirem o lock advisory exclusivo `doctorsale:access-users:<organizationId>`, recarregam o acesso efetivo do ator e revalidam `access.manage` dentro da transação. Criação/edição de perfis recalcula autoridade para conceder grants e visões; edição de grupo/usuário usa grants e escopos atuais; convite valida o perfil-alvo contra grants/visões atuais; revogação de sessão revalida se o ator pode agir sobre Master.

As leituras de perfis, convites, grupos, usuários, prévia de visibilidade e recursos de acesso também revalidam `access.view` sob lock compartilhado. `/api/access/resources` monta a resposta com grants e escopos atuais.

As alterações preservam as regras e os grants existentes. Nenhuma permissão foi criada, habilitada ou concedida por este trabalho.

## Evidência e limites

Revisão estática e `git diff --check`. Nenhum teste local foi adicionado ou executado. CI das mutações `30c6197` passou 5/5 jobs nos eventos push/PR `49768209667`/`49768218840`, incluindo Node 22/PostgreSQL 16, builds, SBOM/scan, guards Compose e secret scan. As alterações de leitura estão no commit subsequente e aguardam CI. A suíte existente não prova especificamente a interleaving de revogação.

O escopo não cobre a revisão semântica de todos os 262 handlers nem demonstra autorização para cada requisito, estado ou perfil. `semantic_authorization_reviewed:false` permanece. Sem merge, deploy ou mudança no servidor, EasyPanel, DNS, banco ou volumes.
