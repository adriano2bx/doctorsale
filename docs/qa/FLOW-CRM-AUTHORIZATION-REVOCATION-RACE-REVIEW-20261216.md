# Revalidação de autorização CRM em Flows · 2026-12-16

## Escopo

Revisão estática das rotas de leitura e escrita de Flows, configuração, automações, execuções, notificações e tarefas. Abrange `GET /api/flows*`, `GET /api/flow-automations*`, notificações e tarefas, além de mutações de flows, checklist, configuração, automações e tarefas. Não é uma revisão semântica global nem demonstra uma interleaving concorrente específica.

## Alterações

- Leituras de Flow e CRM recarregam usuário, perfil, grants, `contact_view` e escopos atuais sob lock compartilhado. Filtros CRM exigem `contact.read` efetivo; detalhes e títulos respeitam visibilidade atual.
- Resumo verifica `flow.value.view` atual; timeline só inclui ID de conversa com `conv.view` atual. Configuração, opções de criação, automações e execuções revalidam seus grants específicos.
- Notificações e tarefas recarregam usuário/perfil. Títulos ficam genéricos sem `flow.view`; tarefas mantêm escopo pessoal e de Flow.
- Criação e edição revalidam `flow.create`/`flow.edit`, `contact.read`, `conv.view` e `flow.value.view` conforme os campos enviados, antes das gravações e dentro da transação. A resposta da criação só traz detalhes se `flow.view` ainda estiver ativo.
- Atribuição, tags e mudança de etapa revalidam `flow.assign`, `flow.edit`, `flow.move` e `flow.close` quando aplicável antes de bloquear/gravar o Flow.
- Checklist valida usuário/perfil atuais e a atribuição individual vigente do item antes de concluir ou reabrir.
- Configuração de funis/etapas/checklists/motivos, automações e tarefas revalidam o grant específico dentro da transação. A criação de tarefa também revalida `flow.task.assign` quando atribui a outra pessoa; leitura/atualização de notificação confirma o usuário ativo atual.
- Nenhum grant foi ampliado, nenhuma proposta virou requisito e nenhum status de produto foi promovido.

## Evidência e limites

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado ou executado localmente. Commits de leitura `981f958`, `72cfb36`, `fdf742d` e `06d169a` passaram 5/5 em push/PR (`49752636905`/`49752648058`, `49753951251`/`49753963410`, `49755039184`/`49755051661`, `49755528281`/`49755538203`). Criação `f45cb4a` passou 5/5 nos runs `49756671417`/`49756683852`; mutações `2b0810c` passaram 5/5 nos runs `49757017905`/`49757027339`. CI valida suites e builds existentes, não uma corrida de revogação específica. `semantic_authorization_reviewed:false` permanece.

CTT-19 mantém seu status atual. PR #1 permanece OPEN/DRAFT. Primeiro cliente continua **NÃO LIBERADO**; nenhuma alteração foi feita em servidor, EasyPanel, DNS, banco ou volumes.
