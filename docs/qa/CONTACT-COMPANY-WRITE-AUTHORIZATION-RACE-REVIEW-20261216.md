# Revisão focal de concorrência em gravações de Contatos e Empresas · 2026-12-16

## Escopo

Leitura estática e correção dos handlers `POST /api/contacts`, `PATCH /api/contacts/:id`, `PATCH /api/contacts/:id/account-manager`, `POST /api/companies`, `PATCH /api/companies/:id/account-manager`, `PATCH /api/companies/:id` e `DELETE /api/companies/:id`.

## Achado e correção

Essas rotas autenticavam e checavam grants/`contact_view` antes de iniciar a transação que gravava. Uma revogação concorrente de usuário, perfil ou grupo podia ocorrer entre a checagem e a mutação. Agora, cada gravação adquire o lock compartilhado de acesso no início da transação e o mantém até o commit, serializando com as mutações administrativas exclusivas. A maioria recarrega usuário/perfil/grants e exige os grants usados pela operação. `PATCH /api/companies/:id/account-manager` mantém o contrato de `contact.manager.edit` sem exigir `contact.write`: seu `UPDATE` final confere no próprio SQL usuário ativo, perfil ativo, grant e visão atual.

Nas rotas de contato, a revalidação cobre `contact.write`, `contact.manager.edit` quando o campo de gerente é enviado e `contact.sensitive.read` quando campos sensíveis são escritos. Nas rotas de empresa, cobre `contact.write` e `contact.manager.edit` quando aplicável. A comparação da visão recarregada com a visão do principal evita usar uma visão obsoleta. Nenhuma permissão, regra de atribuição, payload, decisão REC/PROP ou dado foi alterado.

## Evidência e limites

- Revisão estática; nenhum teste foi adicionado ou executado localmente nesta rodada.
- `git diff --check` é a única verificação local executada; nenhum teste foi adicionado/executado localmente. CI inicial de `937d098` falhou no typecheck (lista inferida como `string[]`); ajuste de tipo em `ae15c0b` passou typecheck/build, mas a regressão expôs que o endpoint dedicado deve continuar permitindo `contact.manager.edit` sem `contact.write`. `c6efc83` preserva isso e faz a checagem final no `UPDATE`. CI Node 22/PostgreSQL do código `c6efc83` passou 5/5 no push `49731410125` e PR `49731416034`.
- Escopo limitado aos handlers listados. Não conclui a revisão semântica global nem prova todas as corridas do produto. `semantic_authorization_reviewed:false` permanece.
- CTT-18 e CTT-23 continuam PARCIAIS; primeiro cliente NÃO LIBERADO. Nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes, sem merge/deploy.
