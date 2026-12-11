# QA · busca de empresas por nome ou CNPJ

Data: 2026-12-07  
Task Orca: `task_2e4fe29a1a67` · Dispatch: `ctx_d54fcc5e4fb9`

## Escopo

Corrigir falso positivo no `GET /api/companies`: quando a consulta não tinha dígitos, a busca por CNPJ comparava com `LIKE '%%'` e retornava empresas sem relação com o nome consultado.

O servidor agora procura por CNPJ somente quando o termo contém apenas dígitos e pontuação de CNPJ. Texto misto ou sem dígitos não amplia resultados pelo CNPJ. Busca por nome, paginação, contagem e isolamento por organização permanecem cobertos.

## Evidência

- Antes da correção, o teste focal falhou: uma busca por nome retornou três empresas em vez de uma.
- Depois da correção: `tests/e2e/company-search.test.mjs` passou 1/1; `tests/e2e/company-professional.test.mjs` passou 1/1.
- Backend: `npm test` passou 17/17; `tsc --noEmit` passou.
- Ambiente de API/PostgreSQL descartável em tmpfs, dados sintéticos, API em `127.0.0.1:18181`. O Compose principal não foi usado.

## Limites

O teste valida correspondência por nome, texto comum, resultado sem correspondência, texto misto, CNPJ sem pontuação/com pontuação, contagem, paginação e isolamento entre duas organizações. Não valida integração externa. A consulta textual mista não busca substrings numéricas dentro do CNPJ; isso não foi especificado como requisito.
