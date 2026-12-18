# Encerramento, tags e regras de Flow — revisão semântica focal (2026-12-16)

## Escopo e método

Leitura estática focal das rotas de `backend/src/app.ts` para catálogo de motivos/tags, aplicação de tags a conversas, administração de motivos e regras de Flow, prévia e encerramento na fila. Conferidas as migrations `0082`, `0083` e `0084`, os registros focais `CLOSE-REASONS-SETTINGS-QA-20261212.md`, `CONV38-CONVERSION-TAG-QA-20261212.md`, `CONV39-CLOSE-IN-QUEUE-QA-20261212.md` e `TAGS-AUTHORIZATION-REVIEW-20261214.md`, além dos rótulos em REC/PROP.

Não foram executados testes nesta revisão. Os resultados de teste citados abaixo pertencem aos relatórios anteriores, não a uma execução em 2026-12-16.

## Resultado da leitura

- Rotas operacionais de motivos e tags exigem autenticação e permissões de conversa; leitura de configuração de motivos exige `access.view`, escrita exige `access.manage`, e configuração de regras de Flow exige também `flow.config.manage`.
- Mutação manual de tags exige `conv.view` e `conv.tag.apply`, aplica `visibility(...)` à conversa, confirma estado aberto e versão sob bloqueio da linha e limita tags ativas ao tenant e tipo `conversation`. A migration 0082 mantém RLS, FK composta e validação no banco.
- Configurações e regras consultam entidades com `organization_id`; regras de Flow usam revisão esperada, destinos ativos e compatíveis e auditoria. Migrations 0083/0084 mantêm RLS e bloqueiam exclusão direta das regras.
- Prévia de Flow e encerramento em fila verificam visibilidade/escopo da conversa e validam os recursos do mesmo tenant. Encerramento em fila usa permissão própria `conv.close_in_queue`, exige versão e bloqueia a conversa durante a alteração.
- Não foi identificado, nesta leitura focal, um bypass óbvio de autorização ou isolamento de tenant. Isso **não** é aceite semântico global: nomes e grants ainda precisam ser reconciliados com a matriz aprovada e os cenários de produto.

## Divergência de requisito preservada

REC classifica CONV-36/38/39/40 como `Validado`. PROP mantém a gestão de tags de conversão sob condição de master/admin com permissão; associação de motivos por canal, resposta rápida e pesquisa de satisfação aparecem como propostas/escopo pendente. Não promover essas propostas a requisitos aprovados nem inferir que a implementação local satisfaz os fluxos omitidos. A aplicação de tags por agentes e sua separação da tag de conversão no encerramento precisam continuar explicitamente documentadas na reconciliação da matriz.

## Limites e conclusão

Esta revisão cobre apenas a família de encerramento/tags/Flow e a leitura do código no candidato atual. Não comprova comportamento em produção, autorização para todas as 262 rotas, aceite de cliente, controles operacionais, configuração real do proxy nem prontidão para o primeiro cliente. Relatórios focais anteriores incluem testes locais, mas não foram reexecutados nesta revisão. Nenhum código de produto, permissão, servidor ou configuração externa foi alterado.

## Errata · revogação concorrente

Após a leitura estática, as rotas cobertas receberam revalidação transacional dos grants e escopos atuais sob lock compartilhado. Detalhes em `CLOSE-TAG-FLOW-AUTHORIZATION-REVOCATION-RACE-REVIEW-20261216.md`. Esta errata não altera a conclusão de que a auditoria semântica global e os gates do primeiro cliente permanecem abertos.
