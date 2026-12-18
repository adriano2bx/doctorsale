# Minimização de leitura sensível em Requisição · 2026-12-14

## Achado e correção

A rota `GET /api/conversations/:id/requisition` já ocultava convênio, plano e itens TUSS no JSON sem `contact.sensitive.read`, mas selecionava `convenio` e `plano` do banco antes de aplicar a máscara. Agora a consulta escolhe esses campos somente com o grant; sem ele, seleciona `NULL::text` tipado. O endpoint continua sem consultar `requisition_items` quando o grant está ausente.

## Verificação

- Regressão `backend/test/requisition-sensitive-read.test.ts`: 2/2 em Node 22, usando pool sintético e dados fictícios.
- Cenário sem grant: verifica SQL sem leitura das colunas, ausência de leitura de itens, valores mascarados e metadados não sensíveis preservados.
- Cenário com grant: verifica seleção e resposta de convênio, plano e item TUSS autorizados.
- Backend typecheck: passou com Node 22 em container sem rede e workspace somente leitura.

Sem DB real, integração cliente, criação de artefatos de execução ou teste concorrente nesta validação. A alteração não remove os outros critérios PARCIAIS de CONV-35 (cópia de dados, agenda, documentos/OCR, indicadores e integrações); primeiro cliente segue não liberado.
