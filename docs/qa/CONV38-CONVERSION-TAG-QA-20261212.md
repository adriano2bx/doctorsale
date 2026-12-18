# CONV-38 · Tag de conversão no encerramento · 2026-12-13

## Escopo

Implementa localmente a seleção opcional de uma tag do tipo `conversation` ao encerrar uma conversa. Só tags ativas desse tipo e da própria organização podem ser usadas. A tag aparece no retorno de encerramento, no detalhe do protocolo e no evento de timeline; a auditoria registra IDs, sem texto livre. Tags de protocolos encerrados ficam imutáveis. **Interpretação técnica D-15:** não criar um sétimo tipo global. A conversão é um atributo explícito associado à tag ativa `conversation` selecionada no encerramento, separado do motivo livre. A fonte mantém seus rótulos; o aceite funcional da primeira empresa continua pendente.

## Implementação

- Migration `0066_conversation_conversion_tags.sql`: coluna tenant-scoped com FK composta; trigger verifica categoria, tenant e atividade e impede alteração após encerramento.
- `GET /api/conversation-conversion-tags` exige `conv.close` e lista somente tags de conversa ativas da organização.
- `POST /api/conversations/:id/close` aceita `conversionTagId` opcional, valida o catálogo, persiste com o motivo e cria evento/auditoria na mesma transação.
- Modal de encerramento permite escolher a tag; o detalhe mostra motivo e tag aplicados.

## Verificação

- Backend `npm run typecheck`: passou.
- Frontend `npm run build`: passou, com as dependências já presentes de lockfile idêntico; nenhuma instalação.
- Fastify inject de permissões: `access-routes.test.ts` 30/30.
- Stack Compose/PostgreSQL descartável e exclusivo: jornada E2E `journey.test.mjs` passou com criação da tag, leitura por agente, encerramento com tag, persistência no detalhe/timeline e rejeição da tag inexistente sem fechar a conversa. Regressão E2E 81 pass/0 fail/2 skips; DB checks 75/75; persistência 1/1; readiness 503/200; log scan 0.
- Trigger testado diretamente: tag de conversa encerrada não pode ser apagada do protocolo por UPDATE; transação sintética revertida.
- Smoke visual isolado em Chrome headless com fixture sem dados pessoais: modal de encerramento exibiu motivo obrigatório e tag opcional, sem overflow horizontal nem exceções JS. Captura: `artifacts/qa/20261213-conv38-visual/close-modal-desktop.png`. O detalhe lateral da fixture não forneceu o payload completo de contato; este smoke atesta somente o modal.
- Evidência principal: `artifacts/qa/20261213T000048Z/`; relatório de follow-up registra a checagem do trigger.
- Stacks, volumes e redes de QA removidos pelos nomes exclusivos; nenhum serviço de produção ou stack local preexistente foi tocado.

## Limites

CONV-38 continua PARCIAL: também faltam associação de motivos por canal, observação, pesquisa de satisfação, resposta rápida pós-encerramento e prévia/regra de Flow. Não houve commit, push, publicação ou deploy.
