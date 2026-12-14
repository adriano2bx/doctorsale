# CONV-39 · Encerramento na Entrada sem aceitar · 2026-12-12

## Escopo e resultado

O agente autorizado pode encerrar uma conversa que ainda está na fila Entrada sem aceitá-la ou atribuí-la a si. O fluxo usa somente os quatro motivos fixos de MK-29: Spam, Contato por engano, Mensagem duplicada e Resolvido em outro canal. Não envia resposta, não inicia Flow e não usa o catálogo CONV-38.

**Resultado focal: PRONTO localmente.** O gate `conv.close_in_queue` é separado de `conv.close`; usuário Master recebe o grant inicial, enquanto perfis padrão não ganham a ação implicitamente. Um Master pode conceder a permissão a outro perfil conforme a configuração da organização.

## Verificação

- PostgreSQL descartável em container exclusivo, filesystem de dados em tmpfs, migrations `0001`–`0066`; teste de integração `backend/test/conversation-close-in-queue.test.ts`: **21/21**, zero falhas ou skips. Cobre os quatro motivos, recusa de motivo CONV-38/arbitrário, permissão, ator separado, responsável nulo, versão/concorrência, estado e fila, tenant/canal/escopo, visões `scope`/`mine`/`all`, Encerrados, detalhe/timeline, constraints e ausência de efeitos externos.
- UI Chrome headless com fixtures sintéticas: **7/7**, zero falhas. Cobre ausência/presença do botão pelo grant, motivo obrigatório, Escape, contenção de foco, sucesso sem atribuição nem envio, conflito, erro de servidor e layout desktop/mobile sem overflow horizontal. O teste foi integrado a `scripts/verify-local.sh` e executado contra o frontend recém-compilado, ainda com todas as chamadas API interceptadas por fixtures.
- Capturas desktop/mobile inspecionadas em `artifacts/qa/20261213-conv39-ui/`; manifestos SHA-256 dos pacotes de API/UI verificados. Reexecução integrada: `artifacts/qa/20261213T002545Z/`, incluindo 7/7 UI, regressão geral 81/0/2 skips, `db-checks` 75/75, persistência 1/1, readiness 503/200 e scan de logs 0; hashes das capturas em `conversation-close-in-queue-ui/SHA256SUMS`.
- Saída TAP e migrações aplicadas em `artifacts/qa/20261213-conv39-db/`. Container temporário removido após o teste; nenhum serviço ou volume preexistente foi usado.

## Limites

O módulo de conversas continua parcial: este aceite cobre apenas o encerramento sem aceite na Entrada. Canais reais e mensagens externas continuam gated por BL-08. Não houve commit, push, PR, deploy ou alteração do servidor.
