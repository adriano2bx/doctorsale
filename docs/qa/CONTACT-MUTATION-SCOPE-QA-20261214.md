# Escopo de mutações de Contatos · consentimento e primeiro contato

**Data:** 2026-12-14 · **Classificação:** regressão local, PostgreSQL 16 e dados sintéticos.

## Falha encontrada e correção

Revisão de `backend/src/app.ts` encontrou duas rotas com `contact.write` e filtro de tenant/RLS, mas sem o `contact_view` do perfil:

- `PUT /api/contacts/:id/marketing-consent` podia registrar ou revogar o consentimento de contato de outro gerente se o ator conhecesse o UUID.
- `POST /api/contacts/:id/first-contact/remove` podia remover o selo de primeiro contato de registro fora da visão.

Ambas agora selecionam e bloqueiam a linha com `FOR UPDATE` usando `organization_id` e `contactVisibilitySql` antes de ler estado ou escrever. A ausência ou invisibilidade tem resposta uniforme 404; o update do selo também mantém o `organization_id` explícito.

## Verificação

- Teste integrado `tests/e2e/contact-module-view.test.mjs`, subteste PERM-04: ator com `contactView=mine` pode atualizar consentimento e remover o selo do contato próprio; para contato de colega recebe 404. A história de consentimento não ganha evento e o selo permanece ativo. Os casos também rodam na matriz de grupos, visão global e `none`.
- Verificador `scripts/verify-local.sh` terminou com código 0 no projeto isolado `doctorsale-verify-prodready-20261214`: PostgreSQL checks 102/102; E2E principal 115 aprovados/0 falhas/2 skips; CONV-40, CONV-36, CONV-32, CONV-09/10, CTT-19/27/28 e demais focais passaram; persistência 1/1; readiness 503/200; scan de logs sensíveis 0. O teste PERM-04 está incluído como subteste 33 do E2E principal.
- As imagens foram reconstruídas após a alteração. O build da API/TypeScript e o build Web passaram no verificador.
- Evidência: `artifacts/qa/20261214T114805Z/`, especialmente `e2e-1.txt`, `db-checks.json`, `e2e-2.txt`, `readiness.txt` e `log-scan.txt`.
- Os quatro containers do projeto QA foram parados por nome exato; volumes QA de banco e arquivos foram preservados. Nenhum outro projeto ou serviço foi alterado.

## Limites

Esta correção fecha os dois caminhos de mutação encontrados, não a auditoria semântica global dos 247 handlers. `semantic_authorization_reviewed:false` permanece. Não houve uso de dados reais, deploy, commit/push, alteração no servidor, EasyPanel ou GitHub remoto.
