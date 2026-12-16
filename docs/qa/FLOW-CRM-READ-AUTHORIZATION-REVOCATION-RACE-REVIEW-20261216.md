# Revalidação de acesso CRM nas leituras de Flows · 2026-12-16

## Escopo

Revisão estática de `GET /api/flows` e `GET /api/flows/:id`, que retornam cartões com nome de contato/empresa sob `contact.read`. Não cobre as demais leituras e mutações de Flows nem constitui revisão semântica global.

## Alteração

- As duas rotas agora tomam o lock compartilhado e recarregam usuário, perfil, `flow.view`, `contact.read`, `contact_view` e escopos de canais/filas dentro da transação.
- Lista, filtros por contato/empresa, montagem de cartão e detalhe usam o Principal recarregado. Filtros CRM exigem `contact.read` atual e ocultam registros fora da visão atual.
- Não houve mudança de grants, tenant, permissões declaradas ou rótulos REC/PROP.

## Evidência e limites

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado ou executado localmente. CI do código `981f958` passou 5/5 no push/PR `49752636905`/`49752648058`; isto valida a suíte e builds existentes, não uma interleaving específica. `semantic_authorization_reviewed:false` permanece.

CTT-19 mantém seu status atual. PR #1 permanece OPEN/DRAFT. Primeiro cliente continua **NÃO LIBERADO**; nenhuma alteração foi feita em servidor, EasyPanel, DNS, banco ou volumes.
