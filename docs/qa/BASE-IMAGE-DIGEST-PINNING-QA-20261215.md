# Imagens base fixadas por digest · 2026-12-15

## Alteração

- Fixado o frontend Dockerfile parser, Node `22-alpine` (frontend e backend), Nginx `alpine` e PostgreSQL `16.16-alpine` pelos digests observados nos builds verdes recentes do Buildx/CI.
- Fortalecido `deploy/easypanel/validate-compose.sh`: cada instrução `FROM` precisa ter digest SHA-256; a imagem Postgres exige o digest aprovado usado no candidato.
- Corrigido um erro lógico anterior no guard: a expressão com `! grep` e pipe não comprovava que todas as instruções `FROM` estavam fixadas.

## Evidência

- `sh deploy/easypanel/validate-compose.sh`: passou as verificações sintáticas, de topologia e dos digests com valores sintéticos; não cria containers, redes ou volumes.
- `git diff --check`: sem erros de whitespace.
- Digests vieram das imagens usadas no Buildx bem-sucedido do candidato, incluindo os logs CI push `49453544586` e serviço PostgreSQL 16.16.

## Limites

Fixar conteúdo de imagem torna a base reprodutível; não prova ausência de CVEs, atualização contínua, suporte do fornecedor ou segurança do artefato. O workflow ainda não faz varredura de vulnerabilidade das imagens. CI do novo commit precisa passar. Nada foi executado no servidor ou no EasyPanel; primeiro cliente continua NÃO LIBERADO.
