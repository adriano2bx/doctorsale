# DoctorSale · validação integrada local

Data: 2026-12-07  
Escopo: código atual em ambiente descartável, dados sintéticos, sem publicar nem conectar provedores.

## Evidências

- PostgreSQL 16 descartável aplicou migrations `0001`–`0020` e seed sintético; API atual iniciou em porta isolada. O frontend compilado foi servido pelo `frontend/nginx.conf`, preservando o proxy same-origin e a CSP; só o upstream foi apontado à API local isolada.
- Suíte serial de 21 arquivos E2E, incluindo jornada, autenticação, Canais, empresa, tags, contatos, dados sensíveis, perda de escopo, permissões e respostas: **70/70 testes passaram, 0 falhas, 0 ignorados**.
- A suíte foi seguida por nova execução de `journey.test.mjs` sobre o mesmo banco já populado: **14/14 passaram**. A repetição inicialmente encontrou dois nomes de contato fixos que colidiam com a proteção de similaridade. `tests/e2e/journey.test.mjs` agora inclui sufixo sintético derivado do telefone nesses nomes; a nova execução repetida passou.
- Persistência em container reiniciado foi conferida separadamente usando volume nomeado exclusivo da execução: jornada **14/14**, restart do Postgres e reinício da API, depois `persistence.test.mjs` **1/1 passou**. O volume foi removido ao terminar.
- Backend `npm test`: **17/17**; build backend e build/typecheck frontend passaram.
- Compose principal não foi alterado nem reiniciado: após a validação continuava saudável, `RestartCount=0` nos serviços API/DB/web e readiness `200`, schema `0003_supervisao_role`. O container temporário e seu volume foram removidos; dados de teste persistentes da verificação foram descartados.

## Limites

Esta execução cobre o subset E2E local listado no `scripts/verify-local.sh` e módulos adicionados posteriormente; não equivale ao script inteiro, que reinicia/migra o Compose principal e testa readiness indisponível/scan de logs. Não comprova operação em produção, provedores reais, uso de dados reais, decisões de identidade/retention, nem aceite visual do produto. Os gates permanecem no roadmap e no `TRACKING.md`.

## Complemento · migration 0023 e persistência · 2026-12-07

- Em execução descartável separada, migrations `0001`–`0023` e seed sintético foram aplicados no PostgreSQL 16; API Node 22 foi servida por proxy same-origin isolado.
- Jornada E2E **14/14**. Um contato sintético foi criado com gerente atribuído; após reiniciar PostgreSQL e API, `persistence.test.mjs` passou **1/1** e o GET do cartão confirmou que o gerente atribuído permaneceu associado.
- Volume nomeado, containers, rede, credenciais sintéticas e marcadores temporários foram removidos. O Compose principal permaneceu saudável e intocado.
- Essa checagem de persistência complementa a suíte integrada **73/73 em 24 arquivos** e a verificação focal CTT-06/08/18 de `docs/qa/CONTACT-ACCOUNT-MANAGER-QA.md`.
