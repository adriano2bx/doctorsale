# Proteção contra reutilização de estado no runner local de QA · 2026-12-15

## Achado

`scripts/verify-local.sh` documentava projeto/volumes de QA isolados, mas os defaults (`doctorsale-verify`, `doctorsale-verify-pgdata` e `doctorsale-verify-product-files`) já existiam no Docker local. Na leitura desta revisão havia containers ativos do projeto e o volume de banco correspondente. Uma nova execução poderia reutilizar o banco de outra rodada ao chamar `docker compose up`.

## Correção

O runner agora faz preflight read-only antes de criar diretórios de evidência ou segredos. Confirma o daemon e recusa se encontrar containers com o projeto escolhido, qualquer volume QA nomeado já existente ou as redes Compose `backend`/`edge` do projeto. A saída distingue essa recusa de validações estáticas que ocorrem antes de qualquer chamada Docker.

`scripts/test-release-guards.sh` ganhou dublês para colisão de projeto, volume e rede e confirma que não há chamada a `docker compose` nesses casos.

## Verificação

- `sh -n scripts/verify-local.sh scripts/test-release-guards.sh`: passou.
- `sh scripts/test-release-guards.sh`: todos os 21 casos passaram, incluindo as três colisões simuladas.
- Execução real sem overrides: recusada com código 2 ao detectar containers do projeto existente `doctorsale-verify`. O preflight não criou diretório de evidência/segredos nem executou Compose.
- A execução real fez somente consultas de leitura ao daemon (`docker info`, `docker ps`, `docker volume ls`); não parou nem alterou containers, redes ou volumes existentes.

## Limites

Isto protege contra reutilização acidental de nomes de projeto/volume/rede. Não executou a suíte completa, não valida disponibilidade de uma porta ocupada por processo que não seja container, nem substitui a homologação de produção. Nenhum servidor remoto, EasyPanel, domínio, serviço publicado ou dado real foi acessado.
