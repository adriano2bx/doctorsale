# Busca de contatos semelhantes · revalidação de acesso · 2026-12-17

## Escopo

Revisão focal de `POST /api/contacts/similar`, `findSimilarContacts` em `backend/src/app.ts` e os testes em `backend/test/contact-search.test.ts`. O endpoint compara nome, telefone, e-mail e, quando submetido, CPF para retornar possíveis correspondências durante o cadastro.

## Achado e correção

A rota exigia `contact.write`, `contact.read` e condicionalmente `contact.sensitive.read` a partir da principal criada por `requireAuth`, mas executava a busca na transação usando essa mesma fotografia anterior. Uma revogação concorrente do grant sensível entre autenticação e transação podia manter a consulta e o motivo de correspondência por CPF autorizados pelo estado antigo.

O commit `ac16728a205a9ab684b8e91f0e9e0a5111ba2620` agora chama `lockAndVerifyContactWrite` dentro da transação tenant-scoped antes da consulta. Revalida `contact.write` e `contact.read` e, se algum campo sensível foi submetido, também `contact.sensitive.read`. A busca, minimização da auditoria e resposta usam a principal atual, incluindo `contact_view` e perfil atualizados. Sem o grant atual a transação falha antes de consultar candidatos ou `contact_sensitive`.

## Regressão focal

O novo caso em `backend/test/contact-search.test.ts` usa o pool mockado do teste: a sessão inicial tem `contact.sensitive.read`, mas a leitura de grants depois do lock não tem. Espera HTTP 403, verifica que o lock ocorreu e garante que a busca de candidatos, a tabela `contact_sensitive` e a coluna `cpf_digits` não são consultadas.

Nenhum teste local foi executado. CI push `50109148761` e PR `50109167238` passou 5/5 jobs cada, incluindo a regressão backend/PostgreSQL com o novo caso. Ambos os runs usam o commit `ac16728a205a9ab684b8e91f0e9e0a5111ba2620`.

## Limites

O teste demonstra que a rota revalida grants atuais no limite entre autenticação e transação. O pool mockado não prova bloqueio temporal entre duas transações PostgreSQL reais. A análise cobre uma rota e não fecha PRM-R10/CTT-27 globalmente nem a revisão semântica de 262 handlers. Não houve alteração de permissões, regras de similaridade, requisitos REC/PROP, dados persistentes, servidor, EasyPanel, banco, volumes ou deploy.
