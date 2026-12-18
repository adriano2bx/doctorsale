# Revisão focal · minimização de telefone no card da empresa · 2026-12-14

## Achado e correção

O card de empresa (`GET /api/companies/:id`) retornava `phone_digits` completo para cada contato vinculado visível a quem tinha `contact.read`. As listas de contatos e o card individual, porém, usam telefone mascarado; `backend/src/security.ts` documenta que listas nunca mostram o número completo. Não encontrei requisito aprovado que justificasse a exceção no resumo da empresa.

O endpoint agora transforma o valor com `maskPhone` e publica apenas `phoneMasked`, alinhando API, contrato e interface. O teste focal verifica máscara, ausência da propriedade `phone` e ausência do número sintético na resposta JSON. O E2E de paginação foi atualizado para a nova forma.

## Evidência

- `backend/test/company-contacts-permissions.test.ts`: 8/8 passaram em Node 22, incluindo o teste novo.
- `frontend` `npm run typecheck`: concluiu com código 0.
- `git diff --check`: sem erros.
- E2E `tests/e2e/company-contacts-pagination.test.mjs` executado em Compose QA exclusivo: 3 passaram, 0 falharam, 1 skip declarado. O skip depende de usuário QA sem `contact.read`; não havia um provisionado e o teste proíbe alterar permissões.
- A execução expôs uma divergência preexistente entre o contrato/teste e o handler: sem cursor a rota devolve a primeira página. O E2E e o contrato foram ajustados para esse comportamento, também testando o telefone mascarado; cursor vazio/adulterado continua inválido.
- CI oficial push `49414710669` e PR `49414700839`: ambos passaram 5/5 jobs. Backend Node 22 + PostgreSQL 16: 987/987, 0 falhas/0 skips; frontend build/wiring, secret scan, guardas Compose e imagens OCI/SBOM passaram.
- Após alinhar o E2E e o contrato, CI no HEAD `42e7b31` também passou: push `49417247796` e PR `49417255520`, 5/5 jobs cada; backend 987/987, 0 falhas/0 skips. O arquivo `tests/e2e/company-contacts-pagination.test.mjs` permanece fora do workflow oficial e foi aprovado apenas na execução QA focal acima.
- A verificação integrada mais ampla foi interrompida com código 143 após o caso 44 da primeira fase E2E; não é contabilizada como regressão aprovada. O E2E CTT-23 focal foi executado separadamente após reset do banco descartável. Projeto, containers, redes e volumes QA exclusivos foram removidos; artefato TAP e SHA-256 permanecem em `artifacts/qa/ctt23-phone-mask-20261214/`.

## Limites

Revisão e alteração focais; não substituem auditoria semântica global de autorização, validação por cliente nem prontidão de produção. Nenhum requisito ou proposta foi promovido. Nenhuma alteração de servidor, EasyPanel, produção ou serviços existentes.
