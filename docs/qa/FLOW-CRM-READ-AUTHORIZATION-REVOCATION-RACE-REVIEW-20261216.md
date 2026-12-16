# Revalidação de acesso CRM nas leituras de Flows · 2026-12-16

## Escopo

Revisão estática de `GET /api/flows`, `GET /api/flows/:id`, `GET /api/flows/summary` e `GET /api/flows/:id/timeline`. Não cobre as demais leituras e mutações de Flows nem constitui revisão semântica global.

## Alteração

- As duas rotas agora tomam o lock compartilhado e recarregam usuário, perfil, `flow.view`, `contact.read`, `contact_view` e escopos de canais/filas dentro da transação.
- Lista, filtros por contato/empresa, montagem de cartão e detalhe usam o Principal recarregado. Filtros CRM exigem `contact.read` atual e ocultam registros fora da visão atual.
- Resumo usa o escopo e `flow.value.view` atuais. Timeline usa o acesso atual e só inclui o identificador de conversa com `conv.view` atual.
- Não houve mudança de grants, tenant, permissões declaradas ou rótulos REC/PROP.

## Evidência e limites

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado ou executado localmente. CI de `981f958` passou 5/5 no push/PR `49752636905`/`49752648058`; ajuste do resumo/timeline `72cfb36` passou 5/5 em `49753951251`/`49753963410`. Isto valida a suíte e builds existentes, não uma interleaving específica. `semantic_authorization_reviewed:false` permanece.

CTT-19 mantém seu status atual. PR #1 permanece OPEN/DRAFT. Primeiro cliente continua **NÃO LIBERADO**; nenhuma alteração foi feita em servidor, EasyPanel, DNS, banco ou volumes.
