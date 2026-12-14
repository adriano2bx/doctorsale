# PRM-R4 · rótulo do histórico de conversa iniciado por Flow · 2026-12-13

## Achado e correção local

`startConversation()` persistia o título livre do Flow no evento `conversation_events.label`. A timeline de conversa é autorizada por `conv.view`, que não exige `flow.view`; assim, um título com informação pessoal poderia aparecer a um usuário sem acesso ao Flow.

O evento agora grava apenas o texto fixo `Conversa iniciada a partir de um Flow`. O título continua disponível somente nas superfícies de Flow que já aplicam autorização de Flow. A regressão lê os eventos gravados no PostgreSQL e confirma o rótulo fixo e a ausência do título sintético.

A revisão também encontrou o caminho inverso: a timeline de Flow retornava `conversationId` sem verificar `conv.view` nem a visibilidade da conversa. O endpoint agora revela o UUID somente se a regra compartilhada de conversa permitir leitura; sem a permissão ou fora do escopo, retorna `null`. A rota recebe explicitamente essa função de visibilidade.

A fixture do teste FLW-12 também declara explicitamente `contact_view='all'` em seus perfis sintéticos. A migration 0076 tornou a visão de Contatos independente da visão de Conversas; sem isso, o teste não descrevia corretamente a autorização que seus cenários pretendem avaliar.

## Evidência

- Teste PostgreSQL `backend/test/flow-conversation-start.test.ts`: **26/26 aprovados, 0 falhas, 0 skips**. Como usuário sem `flow.view`, a regressão consulta a API da conversa e verifica que título/ID do Flow são omitidos. Como usuário sem `conv.view` ou fora do escopo da conversa, verifica que a timeline de Flow retorna `conversationId: null`.
- Verificação integrada isolada `artifacts/qa/20261213T150949Z/`, migrations 0001–0076 em PostgreSQL 16: DB **96/96**; E2E **111 aprovados, 0 falhas, 2 skips declarados**; CTT-19 **6/6**; D-31 **1/1**; CONV-39 **7/7**; BL-01 **5/5**; importação D-34 **1/1**; CONV-12 **1/1**; CTT-27 **1/1**; logout **10 cenários**; persistência **1/1**; readiness com DB parado/recuperado **503→200**; scanner de logs **0 ocorrências**. Focal TAP e manifesto estão no mesmo diretório.
- A imagem atual da API/web foi construída na execução válida usando redes QA externas previamente existentes, confirmadas sem containers conectados.
- O teste FLW-12 roda em runtime temporário fora do checkout porque o `backend/node_modules` deste worktree está incompleto. Reutilizei Node 22, `tsx` e dependências da imagem QA local; não instalei dependências. Toda fixture é sintética.

## Limites e classificação

PRM-R4 continua **PARCIAL**: os vínculos de timeline entre Flow e conversa estão cobertos, mas ainda falta inventário dos demais campos/eventos históricos de outros módulos e prova completa dos grants em cada caminho. PRM-R5 tem escopo mais amplo. A validação local não representa aceite de cliente, revisão completa de privacidade nem autorização de go-live.

Nenhum servidor/EasyPanel/serviço existente, GitHub remoto, credencial ou dado real foi alterado. Não houve commit, push ou deploy.
