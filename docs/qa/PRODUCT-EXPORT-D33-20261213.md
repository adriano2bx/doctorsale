# D-33 · exportação local do catálogo de Produtos · 2026-12-13

## Escopo

Exportação CSV autenticada para o catálogo de Produtos e Serviços, com filtros por tipo, categoria, família, busca e status. A rota exige `products.view` e `products.export`, aplica tenant da sessão, audita somente quantidade e nomes de filtros, neutraliza fórmulas, responde `no-store` e limita a exportação a 50.000 registros. Custo depende também de `products.cost.view`; estoque/vagas dependem de `products.stock.view` e da configuração correspondente.

Foi incluído botão de exportação na tela de Produtos, com download pelo endpoint e permissão controlada. `products.export` volta a aceitar concessões; `dsp.approve_volume` continua indisponível.

## Verificações locais

- Backend focal com PostgreSQL descartável e migrations 0001–0072: 76/76 testes, sem falhas ou skips. A suíte isolada de Produtos passou 25/25.
- E2E de acesso financeiro/exportação: 1/1; verifica que perfil sem permissão de custo recebe CSV sem custo e perfil autorizado pode exportá-lo. O E2E geral da rodada passou 109/111, com 2 skips declarados e nenhuma falha; `db-checks` passou 96/96.
- Typecheck backend passou. O teste integrado isolado terminou depois em `conv39-ui` porque o harness usava `WebSocket` global indisponível no Node 20 do host. O fallback via undici foi adicionado e a suíte focal CONV-39 passou 7/7. Uma segunda execução integrada foi interrompida com código 143 durante o E2E geral; não há evidência completa pós-correção de todos os passos do verificador.
- Rodadas em projetos Compose exclusivos `doctorsale-d33-export-20261213`, `doctorsale-d33-final-20261213` e `doctorsale-d33-final2-20261213`, com portas e volumes próprios. Os três projetos foram parados por nome exato; volumes de QA foram preservados. Nenhum outro serviço foi alterado.

## Estado e limites

D-33 fecha a indisponibilidade técnica da permissão de exportação de Produtos e Serviços. Não implementa importação, exportação de contatos, campanhas ou dashboards; não fecha a matriz de permissões por cliente, a aceitação integral de PRD nem a prontidão global para primeiro cliente. Os resultados são sintéticos e locais. Não houve deploy, commit ou push; o servidor de produção permaneceu intocado.

Evidências brutas locais: `artifacts/qa/20261213T100812Z/` e `artifacts/qa/20261213T101108Z/` (execução integrada pós-correção interrompida).
