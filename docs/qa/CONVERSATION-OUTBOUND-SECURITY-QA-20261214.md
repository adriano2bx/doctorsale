# Revisão das rotas de mensagem e entrega de Conversas · 2026-12-14

## Escopo e resultado

Revisei `POST /api/conversations/:id/messages`, `simulated-reply`, `simulated-delivery` e `retry` em `backend/src/app.ts`, junto com `backend/test/outbound-channel-fail-closed.test.ts` e sua evidência Node 22 em `artifacts/qa/20261214T112453Z/backend-node22-batch-6.tap`.

- A saída exige `conv.message`; sem canal configurado, ou em produção mesmo com o marcador de canal simulado, responde 503 antes de gravar mensagem, evento, auditoria ou alterar a conversa.
- Com simulador de desenvolvimento, a saída exige conversa visível, estado `em_atendimento` e atribuição ao ator. Respostas citadas precisam pertencer à mesma conversa.
- Entrada simulada, atualização simulada de entrega e retry requerem `conv.simulate`; as mutações de entrega/retry também verificam visibilidade e atribuição atual. Com o canal simulado desativado, as rotas retornam 404.
- O teste cobre falta de sessão/permissão, conversa invisível, conversa inexistente, conversa em fila, tenant diferente, citação cruzada, ausência de efeitos em recusas e ausência de corpos sintéticos nos logs.

## Evidência

O TAP Node 22 da rodada completa registra aprovados os casos de saída bloqueada em produção, autorização e visibilidade, as recusas sem efeito e a regressão das rotas simuladas. A rodada backend correspondente foi contabilizada na regressão agrupada 903/0/7 skips declarados, na evidência `artifacts/qa/20261214T112453Z/`.

## Decisão de prontidão

Não foi encontrado bypass de autorização nesta família focal. **O serviço não está pronto para um cliente que precise enviar ou receber mensagens reais:** não há provedor conectado nem contrato operacional validado; o backend recusa saída real por desenho. Seleção/homologação do provedor e configuração segura são gates abertos. Não habilitei envio simulado em produção e não alterei servidor, EasyPanel, integrações externas ou GitHub remoto.

Esta revisão cobre somente as rotas de mensagem/entrega e os cenários indicados; não encerra a auditoria semântica global dos 247 handlers nem o aceite de cliente.
