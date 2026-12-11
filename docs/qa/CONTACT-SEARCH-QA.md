# QA local · Busca de contatos CTT-03

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Fonte:** CTT-03 validado; layout consultado em `docs/references/DoctorSale_v2.6.1.html` na tela de Contatos & Empresas. O HTML não foi alterado.  
**Escopo:** busca unificada de nome, CPF, celular e e-mail; autorização e isolamento por organização.  
**Dados:** somente seed sintético `clinica-demo`/`clinica-qa`; nenhuma fixture real.

## Resultado

- A tela usa um único campo com ícone e filtragem enquanto digita, como no mockup: “Buscar por nome, CPF, celular ou e-mail...”. A requisição tem debounce de 250 ms. O servidor recebe `by=term`; os modos explícitos anteriores continuam disponíveis para os clientes locais que os usam.
- `by=term` pesquisa substrings em nome/e-mail sem distinção de caixa e em dígitos do celular. CPF participa apenas quando o ator tem `contact.sensitive.read`.
- Respostas de busca contêm só ID, nome e telefone mascarado; não devolvem o e-mail nem dados sensíveis. O audit log registra modo e quantidade, nunca o termo pesquisado.
- Caracteres curinga SQL são escapados; consultas curtas/inválidas são rejeitadas. A organização B não encontra contato da A.
- E2E focal `tests/e2e/contact-search.test.mjs` passou 1/1 em PostgreSQL 16 descartável com migrations 0001–0009. Junto ao E2E de tags, 2/2 passaram.
- Backend build e 17/17 testes unitários passaram; frontend build passou.

## Limites

- A regra final de duplicidade entre telefone, CPF e e-mail continua pendente em CTT-06; esta busca não muda unicidade nem cadastro.
- CTT-03 para Empresas (nome, razão social e CNPJ), filtros da lista e visualização em lista/cards seguem fora desta fatia. Não foram inventados campos ou filtros.
- A estrutura e o comportamento de filtragem seguem a busca do HTML, e o frontend foi compilado. A regressão HTTP/API está comprovada; não houve nova captura visual de navegador nesta execução.
- O PostgreSQL descartável foi encerrado e os segredos de QA foram removidos; o Compose principal permaneceu saudável no schema 0003.
