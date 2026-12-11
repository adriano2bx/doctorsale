# Revisão do coordenador — limite distribuído de login

Data: 2026-12-09. Escopo: aceite técnico local da implementação e da evidência da Task `task_20468e7aba78` / Dispatch `ctx_f4a93e23a50e` no Run `run_8c06d8510992`.

## Decisão

**Aceito tecnicamente no ambiente local**, conforme o contrato e as decisões vigentes. Isso não equivale a prontidão de produção.

## Reconciliação do critério concorrente

O texto antigo de LT-T02/AC-03 no corpo inicial do review pedia que exatamente cinco requisições numa mesma rajada concorrente alcançassem a verificação de senha. Esse critério foi explicitamente substituído pelo aditivo A11 do mesmo documento; A12 também declara AC-03 original supersedido. A11 exige no máximo cinco falhas confirmadas por janela e no máximo uma verificação ativa por chave, salvo perda de renovação.

A decisão delegada `Aditivo local · limite compartilhado de login` define ainda que uma requisição concorrente com lease ativo pode receber `429 too_many_attempts` com `Retry-After` curto, sem registrar falha. Logo, a rajada não precisa iniciar cinco verificações. Na evidência final, a sonda em dois processos demonstra 1–2 respostas `401` e as demais `429 busy` nas rajadas de mesma chave; a prova multi-instância registra processo A com 5×401 e processo B com 5×429. Isso é compatível com P=1 e com a semântica aprovada.

Os testes PostgreSQL focais cobrem reserva concorrente em dois pools, cinco falhas confirmadas e bloqueio da sexta, dentre outros casos. O critério vigente é atendido; não se altera o texto histórico nem seus rótulos, registra-se apenas que a formulação anterior foi supersedida pelo aditivo.

## Evidência aceita

Pacote `artifacts/qa/login-throttle-distributed-local-20261209/`:

- `SHA256SUMS` validado integralmente pelo coordenador.
- `backend-tests-final.tap`: 313 testes, 313 aprovados, 0 falhas, 0 cancelamentos e 0 skips. Esta evidência final resolve a frase desatualizada no relatório do worker que dizia que a suíte completa permanecia pendente; a tentativa inicial incompleta está preservada separadamente e não é o resultado final.
- Relatório registra typecheck/build, testes focais PostgreSQL 8/8, migrations fresh e upgrade até 0041, db-checks 64/64, Compose config renderizado e ensaio com duas APIs/processos.
- Os hashes registrados para migrations 0036–0040 antes/depois coincidem. O relatório registra que nenhum volume foi criado/removido e o segredo local foi removido.

O coordenador não iniciou serviços nem acessou o volume `doctorsale-mvp-pgdata`.

## Limites restantes

Este aceite cobre apenas a fatia local de segurança de login. Permanecem sem validação hosting e operação real, limite por IP/origem confiável, rotação/gestão de segredo em produção, backup/retention e gates GATE-02/04 e P-05, owner técnico e decisões de identidade/política de senha. Não houve deploy, integração real, commit, push ou PR.
