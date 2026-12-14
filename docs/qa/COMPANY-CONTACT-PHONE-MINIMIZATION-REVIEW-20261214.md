# Revisão focal · minimização de telefone no card da empresa · 2026-12-14

## Achado e correção

O card de empresa (`GET /api/companies/:id`) retornava `phone_digits` completo para cada contato vinculado visível a quem tinha `contact.read`. As listas de contatos e o card individual, porém, usam telefone mascarado; `backend/src/security.ts` documenta que listas nunca mostram o número completo. Não encontrei requisito aprovado que justificasse a exceção no resumo da empresa.

O endpoint agora transforma o valor com `maskPhone` e publica apenas `phoneMasked`, alinhando API, contrato e interface. O teste focal verifica máscara, ausência da propriedade `phone` e ausência do número sintético na resposta JSON. O E2E de paginação foi atualizado para a nova forma.

## Evidência

- `backend/test/company-contacts-permissions.test.ts`: 8/8 passaram em Node 22, incluindo o teste novo.
- `frontend` `npm run typecheck`: concluiu com código 0.
- `git diff --check`: sem erros.
- O E2E de paginação foi atualizado, mas não executado: não faz parte do workflow CI atual e uma stack QA isolada não foi criada para esta alteração.
- CI oficial push `49414710669` e PR `49414700839`: ambos passaram 5/5 jobs. Backend Node 22 + PostgreSQL 16: 987/987, 0 falhas/0 skips; frontend build/wiring, secret scan, guardas Compose e imagens OCI/SBOM passaram.

## Limites

Revisão e alteração focais; não substituem auditoria semântica global de autorização, validação por cliente nem prontidão de produção. Nenhum requisito ou proposta foi promovido. Nenhuma alteração de servidor, EasyPanel, produção ou serviços existentes.
