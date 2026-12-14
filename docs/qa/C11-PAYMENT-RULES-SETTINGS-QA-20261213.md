# C-11 / PRD-09 · Regras de pagamento em Configurações

## Mudanças locais

- Adicionado acesso **Configurações › Cadastros › Regras de pagamento**, protegido pela permissão existente `products.payment.manage`.
- A tela passa a criar e editar regra por forma de pagamento, categoria ou todas as categorias, faixa de valor, taxa, juros, número de parcelas sem juros e desconto por método.
- API agora grava categoria e método na edição e valida que a categoria pertença à organização autenticada. Nova rota de apoio lista somente categorias ativas e exige a mesma permissão de gestão.
- Corrigido erro preexistente no formulário de edição: o `PUT` exige `active`, mas o formulário não enviava nem permitia selecionar o estado.
- Contrato HTTP atualizado. Nenhuma integração/cobrança externa foi conectada; os valores são configuração e simulação locais.

## Verificação

Execução isolada em `artifacts/qa/20261213T204906Z/`, projeto `doctorsale-c11-qa-20261213`, porta `18446`, volumes dedicados de QA e redes `10.254.250.0/24` e `10.254.251.0/24`.

- Build OCI API e web passou; `db-checks` 100/100.
- Smoke Chrome/API C-11 1/1: criou regra categorizada via Configurações, confirmou categoria, desconto e parcelamento sem juros; editou a regra para outra forma e todas as categorias; API confirmou valores persistidos. Dados criados pelo teste foram removidos.
- Regressão integrada: E2E 113 aprovados, 0 falhas, 2 skips; CONV-09/10 9/9; CTT-19 7/7; FLW-19 UI 1/1; D-31 1/1; CONV-39 7/7; BL-01 5/5; D-34 1/1; CONV-12 1/1; logout 10 cenários; CTT-27 1/1; CTT-28 UI 12/12; persistência 1/1.
- Seed recusado em `NODE_ENV=production`; readiness 503 com DB parado e 200 após retorno; scan de logs 0.
- `git diff --check` e typecheck/build web no OCI passaram. Typecheck API do container inclui o novo SQL/TS.

## Limites

C-11 está PRONTO localmente. PRD-09 permanece PARCIAL: o runtime não persiste pedidos/orçamentos nem envia ou processa cobranças, e o uso das regras por fluxos reais precisa de aceitação funcional. Este avanço não aprova integração ou dados reais. Sem commit, push, deploy ou mudança em servidor/EasyPanel/serviços existentes.
