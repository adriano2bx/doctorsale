OBJETIVO
Auditar os scripts e evidências de operação local e produzir plano de reconciliação segura do estado do volume principal, sem acessar nem alterar seu conteúdo.

ESCOPO DE LEITURA
scripts/, compose.yaml, .dockerignore, .env.example, docs/architecture/, docs/qa/, artifacts/qa/ incidentes e estado documentado em PROJECT_STATE.md/TRACKING.md. É permitido consultar metadados Docker de nomes/labels/estado de containers e volumes, sem montar ou consultar conteúdo.

ENTREGÁVEL
Relatório na resposta da Task: (1) riscos concretos em comandos/scripts de QA/produção, (2) sequência de reconciliação read-only para estabelecer estado de containers, volumes, migrations e backups sem expor dados, (3) gaps operacionais de release/rollback/backup/observabilidade, (4) ações locais seguras sem autorização adicional e ações que exigem decisão/credencial externa.

ACEITE
O plano deve evitar novas migrações ou reinícios até o estado ser conhecido, separar metadados de conteúdo e nunca afirmar integridade do volume com base apenas em container healthy. Identificar comandos exatos e quais evidências seriam suficientes.

PROIBIÇÕES
Não acessar, montar, consultar, copiar, fazer backup, modificar ou remover o volume `doctorsale-mvp-pgdata`; não iniciar/parar/recriar containers/Compose; não rodar migrations/tests; não alterar arquivos; não usar segredos, pacientes/clientes reais ou integrações externas; sem deploy/commit/push/PR.
