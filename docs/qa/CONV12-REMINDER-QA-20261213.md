# CONV-12 · lembrete interno para pendências · QA local

**Estado:** aceite focal local para “Lembrar em” e alerta no sino. CONV-12 continua PARCIAL no mapa do produto; a opção no logout está ausente. Template e envio real seguem GATED. A fonte REC mantém seu rótulo **Validado**; este relatório não altera a fonte.

## Escopo e limites

Somente dados sintéticos em stack Docker Compose exclusivo `doctorsale-reminder-20261213`, porta `127.0.0.1:18465`, banco/volumes com nomes exclusivos. Nenhum container preexistente, servidor de produção ou outro serviço foi reiniciado ou alterado. Nenhum canal externo foi configurado e nenhuma mensagem foi enviada. A UI não mostra dado do contato no alerta.

## Implementação verificada

- Migration `0067_conv_pending_reminders.sql`: timestamp com fuso, recibo de leitura e índice de busca de alertas ativos vencidos.
- Parser rejeita valor sem fuso, malformado, inválido ou passado.
- Campo “Lembrar em” no modal; alerta interno aparece no sino quando vence, para o criador. O próprio agente pode marcar como lido; lembrete resolvido deixa de aparecer.
- A lista do sino não expõe nome, telefone, observação nem ID da conversa. O outro agente não recebe o lembrete.
- Migration aplicada em banco novo pela inicialização oficial do Compose (`schema_migrations` confirma `0067`); `db-checks` 77/77, incluindo RLS e grants: leitura do recibo permitida; alteração do horário negada.
- Compatibilidade de upgrade focal: SQL da 0067 aplicado a uma tabela sintética no formato pré-0067 com linhas ativa e resolvida; ambas permaneceram válidas, colunas novas ficaram `NULL`, o índice foi criado, e grants ficaram restritos. Isso não substitui um ensaio do migrador oficial de 0001–0066 para 0067 num snapshot completo. Evidência auxiliar: `artifacts/qa/20261213T020917Z/conv12-migration-upgrade/`.

## Evidência

- Verificador integrado: `artifacts/qa/20261213T020917Z/summary.txt`; 82 E2E aprovados, 0 falhas, 2 skips; CONV-39 UI 7/7; BL-01 UI 1/1; persistência 1/1; readiness 503 com DB parado e 200 depois; varredura de logs sem ocorrências sensíveis.
- CONV-12 Chrome headless, desktop e viewport 390px: 12/12; inclui salvar hora futura, vencer o lembrete em fixture sintética, conferir o alerta sem conteúdo, marcar como lido e verificar que agente B não recebe o alerta. Resultados e capturas: `artifacts/qa/20261213T020917Z/conv12-reminder-ui-r8/`; manifesto SHA-256 ao lado.
- Backend typecheck passou; parser unitário 2/2; frontend TypeScript/build passou no build Docker; `sh -n scripts/verify-local.sh` e `git diff --check` passaram.

## Limites remanescentes

O migrador oficial não foi ensaiado contra snapshot completo 0066; a compatibilidade incremental da SQL 0067 foi conferida com fixture de tabela e linhas pré-existentes. Não foram testados navegadores/dispositivos reais. Pendência no logout não foi implementada. Integração externa, template e validação da empresa piloto continuam fora deste aceite focal. O verificador não constitui aceite de produção nem liberação de dados reais.
