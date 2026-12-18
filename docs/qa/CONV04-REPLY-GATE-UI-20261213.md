# CONV-04 · bloqueio de resposta antes do aceite

## Resultado

A interface já condiciona o composer de resposta a `status === 'em_atendimento'`, atribuição ao usuário atual e `conv.message`. Acrescentei regressão visual com Chrome e fixture sintética: conversa na fila apresenta “Aceite a conversa para responder”, não renderiza o campo nem o botão Enviar; após clique explícito em Aceitar, a conversa passa para Minhas Conversas e o composer aparece. O aceite sozinho não envia mensagem.

Build TypeScript/Vite e teste focal passaram. Resultado: 1/1, 0 falhas. Comandos, ambiente e limites em `artifacts/qa/conv04-reply-gate-ui-20261213/MANIFEST.md` e `test.log`.

## Limites

O teste roda a interface compilada contra interceptador `/api` e dados sintéticos em memória; não valida a autorização backend/PostgreSQL neste cenário. As rotas de mensagem e aceite têm regressões backend separadas, mas este smoke não as executa. Nenhum serviço externo ou produção foi tocado.
