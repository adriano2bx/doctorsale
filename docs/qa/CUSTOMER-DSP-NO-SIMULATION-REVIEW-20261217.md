# Customer DSP sem gravações de simulação · 2026-12-17

## Escopo

Evitar que o modo `customer` apresente campanhas simuladas como atividade do cliente ou crie campanhas/eventos/candidatos fictícios por meio das rotas locais de simulação. O modo `evaluation` mantém seu fluxo de teste.

## Alterações

- A API habilita a simulação local somente quando `deploymentMode` é `evaluation`.
- No modo `customer`, `POST /api/dsp/launch` e `POST /api/dsp/campaigns/:id/simulate` retornam `409 simulation_unavailable` antes da escrita. Campanhas `simulated` são filtradas das listagens e ocultadas por `404` no detalhe, alterações, duplicação, agendamento, transições e leitura de destinatários.
- Métricas de envio ficam indisponíveis no modo `customer` (`409 provider_metrics_unavailable` para quem tem `dsp.report`; sem a permissão, a autorização continua respondendo `403`). A prévia não expõe cooldown nem contagem de simulação local.
- A UI `customer` oculta controles, estados e métricas de simulação e informa que o provedor não está conectado. Ajustes adicionais removeram textos de simulação da edição de ofertas nesse modo.
- Nenhuma campanha existente é apagada. A aplicação customer já recusa a organização sintética reservada, em vez de convertê-la em tenant de cliente.

## Verificação

- `git diff --check`: passou.
- Backend `npm run typecheck`: passou.
- Frontend `npm run typecheck`: passou.
- Frontend `npm run build`: não concluiu porque `frontend/node_modules/.vite-temp` pertence a `root:root` e não permite escrita ao usuário atual (`EACCES`). Não alterei permissões nem dependências.
- Teste focal PostgreSQL não foi executado localmente: `DATABASE_URL` e `DATABASE_APP_URL` não estão definidas. A regressão adicionada verifica bloqueio das duas rotas, ocultação da campanha simulada, ausência de dados simulados na prévia e ausência de novas linhas em campanhas/candidatos/eventos. CI fica como verificação de integração antes de aceitar a alteração.

## Limites

Revisão focal deste módulo e das rotas relacionadas, não auditoria global de dados fictícios no produto. Não prova comportamento da versão servida, integração de provedor, aceite de cliente ou prontidão geral. Sem deploy, merge, acesso ao servidor ou alteração nos serviços existentes.
