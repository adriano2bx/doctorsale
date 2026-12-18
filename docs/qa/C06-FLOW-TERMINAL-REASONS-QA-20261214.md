# C-06 · transições Perdido/Cancelado · 2026-12-14

## Resultado

Executei o teste original `backend/test/flows.test.ts` contra a árvore atual, em Node 22 e PostgreSQL 16 descartável, com migrations 0001–0085. Resultado: **27/27 aprovados, zero falhas e zero skips**.

O teste Fastify/PostgreSQL cobre:

- oportunidade em `lost` e `cancelled`, e processo em `lost` e `cancelled`;
- recusa de transição sem motivo, com motivo de outro tipo ou motivo inativo;
- persistência do motivo e evento `closed` na timeline;
- checklist: bypass aprovado para oportunidade perdida, sem bypass para oportunidade cancelada ou processo perdido, e restrições aplicáveis ao processo cancelado.

TAP: `artifacts/qa/c06-flow-20261214/flows-postgres.tap`
SHA-256: `d9a47e58a21d2efbab6f4e56c7b21032f5c75b2e25575f831c53df48041fc0c2`

## Limite de acesso e classificação

O teste usa a substituição de permissões de implementação própria da fixture para habilitar `flow.move`/`flow.close`. Portanto, ele prova as regras de negócio e a persistência do endpoint, mas não prova que os perfis do primeiro cliente possam executar essas transições. A matriz de permissões mantém ações de Flow gated; não alterei o status de nenhuma proposta. C-06 fica **PARCIAL** até haver configuração/aceite de acesso compatível com os rótulos aprovados.

## Isolamento

Build e teste usaram o projeto Compose local exclusivo `doctorsale-c06-flow-review-20261214`, dados sintéticos e credenciais QA existentes montadas como somente leitura. O projeto foi encerrado sem remover seus volumes. A primeira escolha de sub-redes foi recusada por sobreposição e não iniciou serviços; usei outro par isolado. Nenhum outro container, serviço, EasyPanel ou servidor foi alterado.
