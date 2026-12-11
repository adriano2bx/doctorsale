OBJETIVO
Auditar independentemente segurança, isolamento multi-tenant, autorização, integridade/persistência e tratamento de falhas do backend DoctorSale para apontar defeitos locais reproduzíveis e gaps de prontidão.

ESCOPO DE LEITURA
backend/src/, backend/migrations/, backend/test/, docs/architecture/PRODUCTION-READINESS-ROADMAP.md, docs/architecture/PRODUCTION-READINESS-GAP-MAP.md, docs/qa/, compose.yaml e scripts/.

ENTREGÁVEL
Relatório na resposta da Task com achados P0/P1/P2, cada qual contendo caminho/linha, cenário, impacto, evidência estática existente, se é correção local sem gate ou decisão pendente e proposta de validação segura. Incluir superfícies revisadas e gaps que não são bugs.

ACEITE
Revisar auth/session, RBAC, RLS e tenant scoping, limites/transações, logs e erros, migrations/least privilege, health/readiness, configuração e dependências de runtime. Não atribuir severidade sem caminho de exploração plausível; não presumir arquitetura/identidade/retention aprovadas.

PROIBIÇÕES
Somente leitura: não editar arquivos, não instalar dependências, não executar testes ou SQL, não iniciar/parar/recriar Docker/Compose, não acessar/inspecionar o volume `doctorsale-mvp-pgdata`, não usar dados reais ou integrações externas, não fazer deploy/commit/push/PR. Dados sensíveis devem ser omitidos.
