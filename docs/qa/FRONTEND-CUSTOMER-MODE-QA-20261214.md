# Modo de interface para avaliação e cliente · 2026-12-14

## Achado e correção

A interface apresentava permanentemente “Ambiente de avaliação · dados fictícios” no login e no cabeçalho, e o rodapé dizia “Navegação demonstrativa · dados fictícios”. Isso também aparecia no build usado para cliente. A página pública ainda tinha no título “MVP local (dados fictícios)”.

O frontend agora tem um modo de build explícito `DOCTORSALE_WEB_MODE`:

- `evaluation` é o padrão, inclusive quando a variável está vazia ou ausente; preserva os avisos de uso apenas com dados fictícios.
- `customer` remove só esses avisos gerais. `Dispatches` continua exibindo os próprios limites de simulação quando aplicável.
- Outros valores são recusados pelo Dockerfile. Compose transmite o valor ao build do frontend, e o guia documenta o limite da opção.
- O título da aba passa a ser neutro (`DoctorSale`) nos dois modos; `noindex` permanece.
- CI compila e verifica os bundles de avaliação e cliente; a imagem OCI web usa o modo `customer`. O runtime smoke de cabeçalhos ainda constrói a imagem em modo padrão `evaluation`.

## Evidências locais

- `tsc -p frontend/tsconfig.json --noEmit`: passou.
- `sh deploy/easypanel/validate-compose.sh`: todas as verificações passaram, incluindo modo padrão `evaluation` e propagação explícita de `customer`.
- Vite 6.4.6 build + teste de conteúdo: evaluation 1/1; customer 1/1. O build foi escrito em `/tmp`; usei `--configLoader runner` porque o cache `.vite-temp` local em `node_modules` não permite escrita ao usuário atual. Nenhuma permissão foi alterada e nenhuma dependência foi instalada.
- Regressão frontend local: 18/18 após renomear o verificador de build para fora do glob de wiring. Uma primeira execução contou o verificador sem suas variáveis de modo e falhou; correção aplicada antes do novo CI.
- `git diff --check`: passou.
- CI do commit inicial `601b19e` encontrou que o teste de build entrou acidentalmente no glob de wiring, sem receber o modo por variável. O arquivo foi renomeado; no commit `06014ad`, CI push `49450587239` e PR `49450593146` passaram 5/5 jobs cada. Evidência no log: bundles evaluation 1/1 e customer 1/1; wiring frontend 18/18; backend PostgreSQL 16: 991/991; guards Compose e Docker build da imagem web em modo customer passaram.
- CI confirma o código candidato, não uma imagem implantada nem a configuração em produção. O primeiro cliente permanece **NÃO LIBERADO**.

## Limites

Este modo só muda a apresentação do ambiente; não habilita integração, dados de cliente ou comportamento ausente, não é prova de autorização de uso de dados reais e não certifica prontidão. O Compose continua em `evaluation` por padrão. Não alterei o servidor, EasyPanel, domínio, banco ou serviços. A página pública observada e o runtime seguem sem mudança até publicação autorizada. Primeiro cliente continua **NÃO LIBERADO**.

## Aditivo · padrão seguro para build direto · 2026-12-17

Auditoria posterior encontrou que builds Docker diretos sem `--build-arg DOCTORSALE_WEB_MODE=...` ainda usavam `evaluation`, apesar do Compose EasyPanel propagar `customer`. O `ARG` agora assume `customer`; `evaluation` continua disponível somente como escolha explícita. Isso reduz a chance de criar uma imagem customer com avisos/conteúdo de avaliação por omissão. CI push `50079548030` e PR `50079558961` passaram 5/5 jobs cada; incluem build/scan OCI e smoke de cabeçalhos, além das compilações e verificações de bundles de evaluation/customer. Nenhum servidor foi alterado.
