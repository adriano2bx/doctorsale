# Revisão focal · distribuição e entrada simulada · 2026-12-14

## Escopo e método

Leitura estática de `distribution.ts`, `POST /api/channels/simulated/inbound` em `app.ts`, `channels.ts`, `config.ts`, migrations de canal/filas e guardas EasyPanel. E2E e testes PostgreSQL existentes foram consultados; nenhum teste foi executado nesta revisão.

## Controles observados

- O único callsite de `distributeInbound` é o caminho de entrada simulada dentro de `withTenant`. A rota exige `conv.simulate` e que a fila esteja no escopo efetivo do ator; consultas de distribuição ficam dentro do tenant/RLS.
- A função verifica flags de distribuição do canal/fila e atividade da fila; seleciona apenas usuários ativos com perfil ativo/visão diferente de `none`, `conv.view`, `conv.message`, presença `available`, grupo de distribuição ativo e acesso ao canal/fila; respeita capacidade e serializa por fila, bloqueando agente/presença com `FOR UPDATE ... SKIP LOCKED`. Persistência da conversa e escolha do agente ficam na transação do chamador.
- A precedência do gerente de contas e o comportamento offline/pausado seguem BL-03, com testes focais/E2E registrados em `CONV-10-ACCOUNT-MANAGER-ROUTING-QA.md` e `CONV09-PREFERRED-QUEUE-QA-20261213.md`. Configuração de entrada simulada é rejeitada em production pela validação de configuração e o Compose EasyPanel fixa `SIMULATED_CHANNEL=0`.

## Conclusão e limites

Não identifiquei bypass cross-tenant ou de fila na fatia lida. A rota simulada representa evento externo e, ao vincular `contactId`, não aplica `contact_view` ao contato; isso fica restrito a ambientes onde `conv.simulate` está habilitado, pois produção recusa a configuração. Manter a simulação em ambiente real fica bloqueado. Integrações inbound reais, aceite do roteamento e critérios restantes de CONV-08/BL-03 continuam pendentes; evidência da simulação não os fecha. Revisão semântica global permanece `false`.
