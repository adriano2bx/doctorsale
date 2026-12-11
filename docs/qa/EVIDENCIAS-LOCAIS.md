# Evidências de QA locais

Os relatórios completos gerados em `artifacts/qa/` são evidências do workspace e, por padrão, não são versionados. Isso evita publicar logs operacionais, capturas não revisadas e artefatos temporários. A documentação versionada registra os resultados, datas, comandos, limitações e caminhos de origem conhecidos; os caminhos `artifacts/qa/...` citados nela só podem ser abertos no workspace onde foram produzidos.

Essa política resolve o gate de empacotamento B1 da auditoria Orca `task_01a9ad4f462b`: os relatórios completos continuam locais; os resumos sanitizados e os limites permanecem em `docs/qa/` e `docs/readiness/`. Os links de evidência bruta não são garantidos em um clone Git.

Para reproduzir as verificações disponíveis em uma cópia do repositório, consulte `docs/qa/VERIFY-LOCAL-QA.md` e execute `scripts/verify-local.sh` em um ambiente descartável. Não aponte esses comandos ao volume principal `doctorsale-mvp-pgdata`.

O harness legado `docker-compose.conv12-test.yml` também permanece somente no workspace: ele não é utilizado, não passa a fazer parte do pacote EasyPanel e está ignorado pelo Git.

Capturas que passaram por revisão de conteúdo sintético e cuja preservação foi deliberada permanecem na allowlist explícita de `.gitignore`. Relatórios brutos adicionais só devem ser versionados após revisão de conteúdo, utilidade de reprodução e ausência de dados pessoais ou segredos.
