# Revisão focal · prévia de similaridade de contatos · 2026-12-14

## Escopo e método

Leitura de `POST /api/contacts/similar`, `findSimilarContacts`, `presentSimilarContacts`, `profileInput`, `validatePermissionGrant`, dos testes em `backend/test/contact-search.test.ts` e do contrato `docs/contracts/MVP-LOCAL-HTTP.md` §4; depois foi aplicado hardening focal.

## Controles observados e correção

- Os grants `contact.read` e `contact.write` são independentes; um perfil write-only é tecnicamente possível.
- A consulta limita os candidatos por tenant e `contact_view`. CPF só entra no predicado/join quando foi fornecido e o ator possui `contact.sensitive.read`; e-mail coletivo não participa. Valores pesquisados nunca voltam no corpo.
- Antes da correção, sem `contact.read`, a resposta omitia ID, nome e telefone mascarado, mas retornava `reasons` por candidato, confirmando existência e tipo de semelhança.
- A rota agora exige `contact.write` e `contact.read` antes de validar/consultar candidatos. O contrato documenta `403` sem `contact.read` e ausência de consulta/indicação.
- Novo teste focal usa somente `contact.write`, confirma `403` antes da consulta e verifica que termo/telefone não são ecoados. Em Node 22, `backend/test/contact-search.test.ts` passou 32/32 e `npm run typecheck` passou. O Node 20 instalado no host deu `SIGSEGV` ao iniciar a suíte; a aprovação foi obtida no Node 22 isolado, compatível com o CI.

## Classificação e limites

Não encontrei bypass de tenant ou de `contact_view`; a divulgação a perfis sem leitura foi removida na rota. A restrição é hardening técnico local, não promoção da proposta PRM-R5 (`➕`) a requisito aprovado. Código, teste e contrato foram alinhados.

O alcance é uma única rota: não fecha PRM-R5 (relatórios, contadores, exportações e Copilot seguem ausentes/incompletos), nem a revisão semântica global. `semantic_authorization_reviewed:false` continua correto e o primeiro cliente segue não liberado. Nenhuma alteração de produção, EasyPanel ou servidor.
