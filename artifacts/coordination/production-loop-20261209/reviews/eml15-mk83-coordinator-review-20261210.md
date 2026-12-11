# Revisão coordenada · EML-15 / MK-83

**Task:** `task_a34e8522922d` · **Dispatch:** `ctx_8bb635678f40` · **data:** 2026-12-09 21:54-03  
**Resultado:** aceite focal do comportamento de busca MK-83, com gates do módulo e incidente de evidência mantidos explícitos. Não é aceite de Meus E-mails completo nem de produção.

## Evidência examinada

- Relatório: `artifacts/qa/email-queue-search-mk83-20261210/report.md`.
- Manifesto local conferido de dentro do pacote: todos os 29 hashes listados passam.
- Manifesto de raiz `MANIFEST-ROOT.sha256`: todos os hashes passam, incluindo migrations, código, testes, contrato e mockup.
- Logs inspecionados: foco backend 31/31; regressão backend 525/525, zero skips; build/typechecks; browser E2E 14/14; regressão visual/layout/foco 12/12; migrations fresh 0001–0047 e upgrade 0046→0047.
- Inspeção de código: migration `0047_eml_search_thread_messages.sql` cria tabela tenant-scoped com FK composta, RLS, mensagens imutáveis e runtime somente `SELECT`; `searchClause()` só consulta contato com `contact.read`, escapa `%`, `_` e `\`, e combina os seis campos dentro da caixa própria; endereço duplicado não revela qual contato corresponde.
- Inspecionadas capturas desktop 1440×900 e mobile 390×844. Hint omite nome do contato quando a sessão não tem `contact.read`, conforme esperado.
- Mockup: SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`; inalterado.

## Decisões técnicas da revisão

1. **Contato com endereço duplicado:** manter sem correspondência de nome. É um resultado determinístico que evita confirmar identidade ambígua; não muda a fonte normativa.
2. **Escopo de contato:** `contact.read` dá leitura dentro da organização e as rotas atuais de card/detalhe também são tenant-scoped, sem filtro adicional por fila/responsável. A consulta da busca permanece explicitamente na mesma organização e somente na caixa individual do usuário. Se o produto aprovar no futuro uma restrição mais granular, esta busca deverá herdar a mesma política.
3. **Respostas:** tabela e busca ficam prontas, mas a população permanece ausente até EML-09; não simular replies em runtime.

## Incidente de evidência

O harness sobrescreveu sete arquivos da pasta histórica `artifacts/qa/email-queue-search-20261210/run-1/`. Cinco foram recuperados byte a byte; duas PNGs mobile foram recuperadas visualmente, mas não byte a byte. O manifesto histórico apresenta duas falhas e não é mais evidência íntegra. Ele foi preservado sem reescrever hashes ou relatório. A execução final usa pasta separada e manifestos íntegros acima. O incidente não invalida os artefatos finais, mas reduz confiança na comparação visual histórica; manter a ocorrência registrada.

## Gaps que permanecem

- Respostas ainda não são populadas (EML-09 não implementado); provedores, envio/recebimento real e caixas coletivas fora do escopo autorizado.
- Busca sem índice textual; desempenho para volume real não medido. Criar follow-up de benchmark/índices antes de cargas de produção.
- Retenção/eliminação de corpos e respostas não definida; gate para dados reais.
- `LOCAL-EMAIL-QUEUE.md` e o relatório classificam estas limitações; não declarar módulo completo.

**Decisão do coordenador:** aceitar somente a busca local nos seis campos do MK-83, com teste sintético e limites acima. O relatório histórico com duas falhas não foi aceito como evidência válida.
