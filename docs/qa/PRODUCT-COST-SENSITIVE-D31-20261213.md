# PRM-R10 · custo e margem com permissão própria (D-31)

**Data:** 2026-12-13 · **escopo:** implementação e verificação local, somente dados sintéticos.

## Decisão e comportamento

REC §11.3 PRM-R10 e REC §11.4 aprovam a separação de dados financeiros sensíveis. `cost_cents` opcional foi adicionado a produtos e serviços; não há backfill. `products.cost.view` tornou-se concedível. Leitura de custo/margem exige `products.view` e `products.cost.view`; escrita também exige `products.create` ou `products.edit`. Sem a permissão, a API omite esses campos e rejeita escrita; a UI omite o campo e colunas. Margem bruta usa preço padrão menos custo, em centavos; custo ausente gera margens nulas e preço zero gera percentual nulo. Auditoria registra somente a mudança do campo, nunca valores financeiros.

D-31 supersede D-24 exclusivamente para `products.cost.view`. `products.export` e `dsp.approve_volume` continuam indisponíveis. Rótulos REC/PROP foram preservados.

## Verificação

Execução integrada do verificador local em Compose isolado, Node 22.23.4, projeto `doctorsale-prm-cost-d31-20261213`, porta loopback 18494 e volumes/imagens exclusivos:

- migrações e seed controlado executados; `db-checks` **80/80**;
- E2E geral **106 aprovados, 0 falhas, 2 skips declarados**;
- teste focado API PRM-R10 **1/1**: omissão sem grant, escrita negada sem grant, concessão explícita, margens positiva/negativa e preço zero;
- UI de grantabilidade/permissões **3/3**, incluindo seleção explícita de `products.cost.view`;
- CONV-39 UI **7/7**, BL-01 UI **3/3**, CONV-12 **1/1**, logout **10/10**;
- seed recusado em produção, persistência **1/1**, readiness **503** com DB indisponível e **200** após recuperação, scan de logs sensíveis **0**.

Evidência bruta: [`artifacts/qa/20261213T053816Z/`](../../artifacts/qa/20261213T053816Z/). Os recursos exatos desse projeto foram removidos e lidos de volta como ausentes. A pilha pré-existente `doctorsale-verify` permaneceu saudável. Não houve deploy, conexão ao servidor, publicação ou uso de dados reais. `git diff --check`, typecheck/backend e testes unitários focais foram verificados separadamente.

## Limites

PRM-R10 continua **PARCIAL**: proteção de documentos CTT-22 não está implementada e os demais módulos ainda não foram revisados integralmente. Esta verificação não valida margem/custo por aceite de cliente nem muda o estado de prontidão global.
