# QA local — respostas rápidas da empresa (CONV-24)

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** biblioteca compartilhada por fila, busca e atalho no compositor, inserção revisável, administração e isolamento de autorização/tenant.  
**Ambiente:** PostgreSQL 16 descartável em tmpfs; migrations 0001–0017 e seed sintético; API isolada em `127.0.0.1:15433`. O Compose principal não foi conectado, migrado ou reiniciado.

## Resultado

- Migration 0017 e seed sintético aplicados em banco limpo.
- Backend e frontend builds passaram; unitários do backend: **17/17**.
- E2E focal `company-quick-replies.test.mjs`: **1/1**. Comprovou criar e inativar; listagem só retorna itens da fila da conversa visível; agente sem `access.manage` recebe 403; Consulta sem `conv.message` recebe 403; outro tenant não acessa a conversa e recebe 404; conteúdo mantém `{nome}` e `{protocolo}` no retorno da API.
- Revisão Chrome headless em 1600×1000 e 760×900. O popover é ancorado, reposiciona acima do compositor quando não cabe abaixo e permanece dentro do viewport compacto; sem overflow horizontal.
- Fluxo visual: clique no ⚡ abre a lista; digitar `/protocolo` abre a busca com o termo preenchido; selecionar a resposta troca `{nome}` pelo contato e mantém `{protocolo}` literal no campo. A quantidade de mensagens não aumentou: nenhum envio automático.
- Capturas e hashes em `artifacts/qa/2026-12-07-conv24-visual/manifest.md`.

## Segurança e limites

- RLS por organização e FK composta para a fila; toda leitura administrativa é limitada às filas no escopo, salvo `queues.view_all`. A leitura de uso deriva a fila da conversa e aplica o filtro de visibilidade existente.
- Permissões já aprovadas reutilizadas: `conv.message` para listar/usar e `access.manage` para administrar. Sem nova permissão.
- `{nome}` recebe o nome do contato após a listagem autorizada. `{protocolo}` fica literal para revisão: o modelo local tem UUID de conversa, mas não um protocolo numérico/formatado definido.
- Não houve envio automático, conexão a provedor, dado real, deploy, publicação ou alteração do Compose principal.
