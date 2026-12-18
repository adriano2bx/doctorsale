# E2E de isolamento omitidos na regressão integrada · 2026-12-14

## Escopo e configuração segura

A rodada integrada `scripts/verify-local.sh` tinha 2 skips: `CTT-10 dados de Saúde não são servidos nem gravados em Negócios` e `perder a fila ou o canal remove a conversa atribuída do agente`. Ambos exigem `DOCTORSALE_TEST_DB_CONTAINER` e recusam banco com volume persistente; a stack integrada normal preserva `pgdata` e não satisfaz o requisito de `tmpfs`.

Para executá-los, foi criada a stack separada `doctorsale-test-firstclient-r2-20261214`: Compose override com `/var/lib/postgresql/data` em `tmpfs`, `com.doctorsale.test=true`, sem mount de volume no serviço `db`, rede QA própria e web publicado somente em `127.0.0.1:18497`. O container verificado foi `doctorsale-test-firstclient-r2-20261214-db-1`; as guardas dos próprios testes conferiram o ambiente. Não foi usada a porta principal nem qualquer instância EasyPanel.

## Resultado

- `contact-health.test.mjs` + `scope-loss.test.mjs`: **3/3**, zero falhas e zero skips.
- `scope-loss.test.mjs` foi repetido no mesmo banco: **1/1**, confirmando que o teste deixa a conversa encerrada, restaura as associações de fila/canal e pode ser executado novamente.
- O teste recebeu nome sintético único para o novo contato e passou a encerrar a conversa criada em `finally`; sem isso, contatos com o mesmo nome bloqueavam reexecuções e uma conversa aberta podia consumir a capacidade do agente.
- TAP, prova das guardas e SHA-256: `artifacts/qa/20261214T220852Z/`.

Os containers e redes das duas stacks temporárias foram removidos por nome de projeto, sem `-v`; os volumes de arquivos QA foram preservados. O banco estava somente em `tmpfs`. O resultado não muda o fato de que a execução integrada anterior registrou 2 skips; ele acrescenta prova focal independente desses dois casos.

## Limites

A execução cobre esses dois cenários sintéticos, não a revisão semântica das 247 rotas nem a liberação do primeiro cliente. Nenhum dado real, servidor, produção, EasyPanel ou outro serviço foi acessado.

CI oficial no commit que inclui a limpeza do teste `61a1a9a6a668feeb4ca845b99d65e6c0973c09e7` passou no run `49405594240` (5/5 jobs; backend 985/985 sem falhas/skips). A E2E focal de browser/PostgreSQL foi executada separadamente com Node e Docker locais; o job de CI não substitui essa prova específica.
