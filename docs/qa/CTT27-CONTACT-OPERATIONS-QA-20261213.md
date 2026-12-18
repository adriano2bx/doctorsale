# CTT-27 · operações de contato · 2026-12-13

## Escopo exercitado

- Importação CSV com prévia sem escrita, validação integral/atômica, confirmação, rejeição de arquivo duplicado e permissões negadas para perfil de consulta.
- Exportação autenticada com filtro, `no-store`, CSV seguro contra fórmulas e sem colunas sensíveis ou de Saúde.
- Ações em lote para gerente ativo, tag de Contato ativa, associação e remoção de contatos em lista rascunho; confirma contagem, associação persistida e incremento de revisão no PostgreSQL.
- Dados são sintéticos e identificadores únicos por execução. Sem dados reais.

## Resultado

- `tests/e2e/contact-operations.test.mjs`: **1/1**; executado isoladamente e na suíte integrada.
- `tests/e2e/contact-operations-ui.test.mjs`: **1/1** em Chrome headless contra API real: prévia/cancelamento/confirmação, seleção, atribuição de gerente, aplicação de tag, incluir/remover da lista e download CSV; zero exceções JavaScript.
- Integração final `scripts/verify-local.sh`: PostgreSQL 16, migrations 0001–0076, DB checks **96/96**, E2E **111/113 aprovados, 0 falhas e 2 skips declarados**, D-31 1/1, CONV-39 UI 7/7, BL-01 5/5, importação de Produtos 1/1, CONV-12 1/1, logout 10 cenários, persistência 1/1, readiness **503→200**, log scan **0**.
- Evidência da rodada integrada final, com API e UI: `artifacts/qa/20261213T134203Z/`. A rodada anterior API-only está em `artifacts/qa/20261213T132801Z/`.

## Limites

CTT-27 tem evidência local de API, persistência e UI desktop. O smoke não cobre viewport móvel nem substitui aceite de produto/cliente. A classificação do requisito passa a PRONTO no sentido de implementação local com QA; isso não significa aceite do cliente, produção, EasyPanel, provedores ou autorização de go-live.

O projeto Compose exclusivo foi parado após a execução, sem remover volumes. Nenhum servidor, serviço preexistente ou GitHub foi alterado; sem commit, push ou deploy.
