# Revalidação de autorização em leituras de contatos · 2026-12-16

## Escopo

Revisão estática das leituras de cartão, busca e históricos no `backend/src/app.ts`, com atenção à revogação concorrente de grants ou mudança de `contact_view`. Não foi feita revisão global de autorização nem ensaio de interleaving multi-transação.

## Alteração

- Foi criado `lockAndLoadContactRead`: dentro da transação, serializa com alterações de acesso, recarrega usuário/perfil/grants e escopos atuais, e exige `contact.read` ativo.
- `GET /api/contacts/:id` passa a montar o cartão com o acesso atual; dados sensíveis e auditoria `contact_viewed` seguem os grants atuais.
- `POST /api/contacts/search` agora usa `contact_view` e grants sensíveis atuais ao filtrar, ordenar, juntar dados de convênio/CPF e mascarar a resposta. Filtros/ordenação sensíveis são recusados se o grant efetivo já não existir.
- `GET /api/contacts/:id/status-history`, `/change-history`, `/first-contact-history` e `/marketing-consent/history` revalidam escopo e permissões antes de consultar eventos; motivo e campos sensíveis respeitam os grants atuais.
- `GET /api/contacts/:id/history` recarrega acesso/`contact_view`, exige também `conv.view` efetivo nos caminhos com e sem busca e constrói `visibility()` a partir do escopo atual.
- Grants, papéis, rótulos REC/PROP e tenant não foram alterados.

## Evidência e limites

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado ou executado localmente. CI do commit `07b2ca3` passou 5/5 no PR (`49750518167`); CI do ajuste adicional `3342960` passou 5/5 no push/PR (`49751244622`/`49751252438`). A suíte confirma regressão do repositório, não prova específica da corrida. `semantic_authorization_reviewed:false` permanece.

O PR #1 continua aberto/draft e não foi integrado. Primeiro cliente continua **NÃO LIBERADO**. Nenhuma alteração foi feita em servidor, EasyPanel, DNS, banco ou volumes.
