# Revisão focal de concorrência em gravações de Contatos e Empresas · 2026-12-16

## Escopo

Leitura estática e correção dos handlers `POST /api/contacts`, `PATCH /api/contacts/:id`, `PATCH /api/contacts/:id/account-manager`, `POST /api/companies`, `PATCH /api/companies/:id/account-manager`, `PATCH /api/companies/:id` e `DELETE /api/companies/:id`.

## Achado e correção

Essas rotas autenticavam e checavam grants/`contact_view` antes de iniciar a transação que gravava. Uma revogação concorrente de usuário, perfil ou grupo podia ocorrer entre a checagem e a mutação. Agora, cada gravação adquire o lock compartilhado de acesso no início da transação, recarrega usuário/perfil/grants e exige os grants usados pela operação. Se o usuário foi inativado, a operação falha como sessão inválida; perfil inativo, grant removido ou visão alterada resultam em negação. O lock é mantido até o commit e serializa com as mutações administrativas exclusivas.

Nas rotas de contato, a revalidação cobre `contact.write`, `contact.manager.edit` quando o campo de gerente é enviado e `contact.sensitive.read` quando campos sensíveis são escritos. Nas rotas de empresa, cobre `contact.write` e `contact.manager.edit` quando aplicável. A comparação da visão recarregada com a visão do principal evita usar uma visão obsoleta. Nenhuma permissão, regra de atribuição, payload, decisão REC/PROP ou dado foi alterado.

## Evidência e limites

- Revisão estática; nenhum teste foi adicionado ou executado localmente nesta rodada.
- `git diff --check` é a única verificação local executada. CI oficial do novo candidato ainda precisa confirmar typecheck, build e regressão.
- Escopo limitado aos handlers listados. Não conclui a revisão semântica global nem prova todas as corridas do produto. `semantic_authorization_reviewed:false` permanece.
- CTT-18 e CTT-23 continuam PARCIAIS; primeiro cliente NÃO LIBERADO. Nenhuma alteração no servidor/EasyPanel/DNS/banco/volumes, sem merge/deploy.
