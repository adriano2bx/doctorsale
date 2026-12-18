# D-34 · Importação inicial do catálogo · 2026-12-13

## Escopo

Importação inicial CSV de Produtos e Serviços, somente criação. A API exige `products.create` e `products.import`, limita o arquivo a 1 MiB/500 itens, valida estrutura e todos os dados antes de escrever, resolve categorias/famílias ativas dentro do tenant e insere em transação única. Preço permanece em centavos inteiros. Colunas de custo, estoque e capacidade exportadas são ignoradas. Duplicidades recusam o arquivo inteiro. A UI oferece modelo, prévia e confirmação.

A implementação foi definida em D-34 (`docs/readiness/2026-12-12-full-production-plan/coordinator-decisions.md`). O mesmo trabalho corrigiu o envio de respostas das rotas de criação/edição de categoria e família: a resposta agora ocorre após o commit, evitando que a criação imediata de família veja uma categoria ainda não confirmada.

## Verificações executadas

- Migration 0073 aplicada em PostgreSQL 16 descartável, após migrations 0001–0072.
- Backend typecheck: passou.
- Build de produção do frontend em Node 22 (`npm ci` no container e `npm run build`): passou, TypeScript e Vite.
- Teste focal `PRD-Import`: 2/2 passaram (permissão negada; prévia sem escrita; criação após confirmação; campos de custo/estoque ignorados; duplicidade atômica).
- Suíte `backend/test/products.test.ts`: 27/27 passaram, incluindo a criação sequencial de categoria/família que havia falhado por corrida de commit.
- `git diff --check`: passou.
- `scripts/verify-local.sh` em projeto Compose exclusivo com redes dedicadas: migrations/seed ok; `db-checks` 96/96; E2E 109 pass/0 fail/2 skips; custo D-31 1/1; CONV-39 7/7; grantability BL-01 5/5; importação browser 1/1 (prévia, cancelar e confirmar); CONV-12 1/1; logout desktop/mobile 10 cenários; persistência 1/1; readiness 503→200; scan de logs 0. Artefatos `artifacts/qa/20261213T105901Z/`; SHA256SUMS verificado.

Os testes focais usaram o contêiner PostgreSQL descartável `doctorsale-d34-import-db` na porta loopback 18337; ele foi encerrado. A integração usou projeto, redes, porta e volumes QA exclusivos; stack encerrada, volumes preservados. Nenhum dado real ou servidor de produção foi usado. A integração limpa com migration 0073 passou. O fluxo específico de importação foi exercitado no Chrome headless com arquivo sintético; API e build também foram verificados. Este relatório não representa homologação EasyPanel nem liberação do primeiro cliente.


A stack integrada final `doctorsale-qa-d34-integrated-20261213` e suas redes foram encerradas/removidas por nome exato; volumes de QA foram preservados. A primeira tentativa foi bloqueada pela exaustão do pool de redes Docker; a execução seguinte usou duas redes externas com sub-redes isoladas. Tentativa intermediária sobre o mesmo volume preservado encontrou registro sintético residual de uma tentativa anterior; a rodada limpa final usou volumes novos e passou.

O cenário visual D-34 foi incorporado a `scripts/verify-local.sh` em “UI/API sintética D-34”.
