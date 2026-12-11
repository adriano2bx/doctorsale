# Canais e Atendimento — evidência de implementação

## Escopo

Implementação local/provider-neutral de Canais e Filas (REC §9 itens 3–4), alinhada a C-01, C-09, C-10, C-14 e C-16 e a PRM-R1/R2. Migração `0006_channels_queues.sql` é aditiva. Nenhum provedor foi contatado e nenhum container, volume, serviço ou segredo local foi acessado ou alterado.

## Verificações locais executadas pelo worker

- `backend`: `npm run build` — aprovado.
- `backend`: `npm test` — 17/17 passaram na última execução. Uma execução anterior teve falha transitória no teste preexistente de hash de senha, que passou na reexecução.
- `frontend`: `npm run build` — aprovado após o alinhamento de C-09.
- `git diff --check` e `node --check tests/e2e/canais-atendimento.test.mjs` — aprovados.

## Revisão e validação independente do coordenador (2026-12-05)

- Revisão encontrou campos previstos para fila que faltavam na UI: edição do nome e exibição do ID imutável. A UI agora permite renomear (3–80 caracteres) e mostra o ID. O E2E verifica renomeação e estabilidade do ID.
- Revisão confirmou que o contrato HTTP registra `GET /api/settings/channels` com `channels.manage` ou `queues.manage`; permissões de escrita permanecem separadas. E2E cobre acesso de um perfil apenas com `queues.manage` e nega escrita em canal.
- Backend `npm run build`; `npm test` 17/17; frontend `npm run build` (inclui typecheck), E2E `node --check` e `git diff --check`: aprovados.
- Postgres `postgres:16-alpine` temporário, com dados em tmpfs, rótulo de teste, somente secrets sintéticos em bind somente leitura e sem volume persistente: migrações 0001–0006 e seed aplicados; API isolada em porta dinâmica; `canais-atendimento.test.mjs` passou 1/1 (inclui escopos R1/R2, persistência, concorrência, renomeação e autorização).
- Uma tentativa do conjunto integrado reportou 52/56 com falhas ao compartilhar organizações sintéticas entre arquivos: CSP/rota raiz requer o proxy web, ausente no harness API-only; o teste de concorrência Master não restaurou o perfil após executar junto com outros testes; a suíte Sobre a Empresa também falhou na execução combinada. Esse conjunto não foi aceito como evidência. O E2E focal de Canais passou isoladamente; os demais testes precisam de bases isoladas ou limpeza confiável antes de nova rodada conjunta.
- A migração e o teste focal foram executados apenas no ambiente descartável. O Compose e seu volume não foram reiniciados ou alterados pelo coordenador.

## Cobertura adicionada pelo worker

`tests/e2e/canais-atendimento.test.mjs` cobre autorização no servidor, estados externos, concorrência de criação de filas, persistência de configurações/capacidade, renomeação, ID imutável e bloqueio de leitura/escrita quando se perde escopo de canal/fila (R1/R2). **Não executar contra o runtime/volume atual.**

## Limites

Horários são persistidos e a resolução efetiva usa canal → fila → geral; ainda não controlam abertura/fechamento automático. A distribuição automática local cobre a regra básica descrita no follow-up abaixo. Estados de provedores são explicitamente desconectados; não comprovam integrações reais. A fatia local está validada, mas não conclui P2 nem o produto.

## Follow-up CONV-08 e presença (2026-12-05)

- Implementação local: migração `0007_auto_distribution.sql`, elegibilidade de grupos, presença `available/paused/offline`, seleção por menor quantidade aberta e desempate pelo maior tempo sem atribuição. Um inbound novo é atribuído sem aceite se canal, fila, perfil, grupo, escopo e capacidade permitem; caso contrário fica na fila. Login define disponível; logout da última sessão define offline.
- A timeline registra `distribuida`, sem representar o despacho como aceite manual do agente.
- Interface: controle de disponibilidade na topbar com motivo de pausa, e controles de grupos habilitados para distribuição em Canais e Atendimento. Provedores e tráfego externo não são chamados.
- Verificação independente em ambiente descartável PostgreSQL 16 com tmpfs e senha gerada para a execução: migrações `0001`–`0007` e seed passaram; API isolada; fluxo sintético confirmou atribuição imediata e estado `em_atendimento`, pausa impediu uma atribuição seguinte e manteve a conversa em `fila` sem agente. Nenhum dado real foi utilizado.
- Backend `npm run build` e `npm test` (17/17); frontend `npm run build` (inclui typecheck): aprovados.
- O Compose e volume local em `127.0.0.1:18080` permaneceram intocados; a checagem de estado confirmou serviços já saudáveis antes da validação descartável.
- Limites: nenhuma revisão visual foi feita nesta rodada. Regras configuráveis de prioridade previstas em CONV-08 e configuração de motivos, duração máxima e aprovação de pausa em CONV-02 não foram implementadas; dependem de decisões/configuração ainda ausentes. Este follow-up não conclui P2 nem prontidão de produção.

## Revisão visual (2026-12-07)

- Orca headless, API isolada e PostgreSQL descartável: login de Master, Configurações → Canais, controle de disponibilidade e conteúdo provider-neutral revisados a 1600×900 e 760×800. Configurações, sessão e presença responderam 200; logout 204; console sem erros (somente logs debug de HMR).
- Achado: a classe global `.wip` aplicada aos indicadores internos de configuração expandia quatro pontos de progresso para 44×44 px e sobrepunha seus rótulos. Renomeada para `.cfg-dot.in-progress`; após HMR a leitura de estilos confirmou 8×8 px nos quatro itens em andamento.
- Capturas e manifesto: `artifacts/qa/2026-12-07-config-distribution-visual/`; exceção específica em `.gitignore` mantém este pacote visível ao Git para revisão. A revisão cobre a fatia visual local, não constitui aceite do produto completo.
- `frontend npm run build` após a correção: aprovado. O Compose e o volume compartilhado não foram tocados.
