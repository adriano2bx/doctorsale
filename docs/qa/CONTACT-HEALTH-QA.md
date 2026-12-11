# QA · Contatos Saúde (CTT-10)

**Data:** 2026-12-07  
**Escopo:** fatia local autorizada do CTT-10, somente organização Saúde; dados sintéticos em ambiente QA isolado.

## Implementação e limites

- Migration `0028_contact_health_sex.sql` adiciona `sex` opcional à tabela sensível do contato, com limite de 80 caracteres.
- API e interface mostram `sexo` somente para Saúde, sob a permissão existente `contact.sensitive.read`. O campo é texto livre porque a fonte de produto não define vocabulário controlado.
- A idade é calculada no servidor a partir da data de nascimento e não é persistida nem editável. Sem nascimento válido ou se a data for futura, a idade é `null`.
- `convênio` e `plano` permanecem limitados a Saúde e protegidos pela permissão sensível existente. Em Negócios, os campos de Saúde não são retornados e tentativas de enviar esses campos são rejeitadas.
- Peso e altura permanecem pendentes (P-12); esta entrega não escolhe unidade nem representação. A divergência entre a tabela de CTT-10 e a retomada de variações Saúde na §7.3 permanece registrada.
- O mockup de referência não foi alterado. Nenhum dado real, provedor, integração ou publicação foi usado.

## Validação

- Backend `npm run build`: aprovado; unitários: 17/17.
- Frontend `npm run build`: aprovado.
- E2E focado `contact-health.test.mjs`: 2/2, cobrindo leitura/escrita Health, cálculo de idade, limpeza, limite, permissão, ocultação e rejeição em Business.
- Suíte E2E integrada em PostgreSQL QA descartável/tmpfs: 79/79, sem falhas. `persistence.test.mjs` foi excluído dessa rodada por depender do cenário com marcador e reinício dedicado.
- `db-checks`: 23/23; inclui privilégio runtime de leitura/inserção/atualização da coluna sensível.
- Gate Business conferido na API: `health` nulo e ausência de convênio/plano na resposta; POST/PATCH com campos Saúde rejeitados.
- Orca visual: desktop 1603×884 e iPhone 12 390×844. Formulário e cartão foram revistos; largura do documento e do corpo móvel permaneceu em 390 px, sem overflow horizontal.

## Ambiente e evidências

A validação funcional ocorreu em Compose QA isolado (`doctorsale-test-ctt10`), PostgreSQL descartável em tmpfs e dados sintéticos. O Compose principal não foi migrado nem reiniciado; permaneceu no schema 0003. Capturas nesta pasta: formulário desktop/móvel e cartão desktop/móvel.

Contrato local: `docs/contracts/MVP-LOCAL-HTTP.md`. Estado de decisão e próxima fatia: `TRACKING.md` e `PROJECT_STATE.md`. O resultado demonstra somente os fluxos exercitados; CTT-10 e o produto permanecem parciais.
