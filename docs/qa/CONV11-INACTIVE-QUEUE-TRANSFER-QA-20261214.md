# CONV-11 · transferência para fila inativa · QA local · 2026-12-14

## Correção

`GET /api/conversations/:id/transfer-targets` agora omite filas inativas. `POST /api/conversations/:id/transfer` valida novamente que a fila existe, pertence ao mesmo canal e continua ativa, usando `FOR SHARE` para serializar a leitura com a atualização administrativa da fila. A recusa ocorre antes de alterar a conversa. O teste de logout foi atualizado para aceitar explicitamente o prefixo do projeto QA isolado usado nesta execução; a verificação de rótulo do projeto/container continua obrigatória.

## Evidência

- Backend `conv-transfer-default-grants.test.ts`: **13/13**, zero falhas/skips. Inclui destino inativo ausente da lista e rejeitado sem mudar status, responsável ou fila. TAP: `artifacts/qa/transfer-queue-ui-20261214/conv-transfer.tap`; SHA-256 `ec267961b4a2d04cc5908d2d4a49e72e1470cef3734797d77681395cc17f5280`.
- `conv01-logout-disposition-ui.test.mjs`: **10/10** após permitir o nome de projeto QA. Evidência em `artifacts/qa/transfer-queue-ui-20261214/` (resultados e screenshots sintéticos).
- TypeScript backend `tsc --noEmit`: passou no runner Docker Node 22; `git diff --check`: passou.
- Compose exclusivo `doctorsale-transfer-queue-20261214`: `db-checks` 102/102; API, web e DB saudáveis após build. A suíte integrada maior avançou pelas regressões até CONV-12, mas parou na prova Chrome de logout porque o identificador do projeto não constava na allowlist antiga. Após atualizar a allowlist, a prova focal passou; não rerodei a suíte integrada inteira nesta rodada, portanto não registro resultado global verde.
- Limpeza por nome exato: containers e redes exclusivos removidos, imagens QA removidas, volumes sintéticos `doctorsale-transfer-queue-20261214-pgdata` e `...-files` preservados; porta 18476 liberada. Nenhum outro serviço, servidor ou produção foi alterado.

## Limite

Esta correção impede novas transferências direcionadas a filas já inativas. Não impede que a administração desative depois uma fila que tenha conversas abertas — comportamento preexistente fora desta fatia. CONV-11 continua **PARCIAL** por observação/histórico da transferência, destinos de canal e notificação ainda ausentes ou pendentes.
