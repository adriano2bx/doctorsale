# CTT-22 · concorrência de upload de documento privado · 2026-12-14

## Alteração

O upload de documentos de contatos e empresas mantém bloqueado o registro proprietário durante a finalização e confirma que o tipo de documento continua ativo. Uma mudança concorrente de gerente não pode retirar a visibilidade entre a autorização e a gravação. Se o upload em S3 falhar depois da criação do objeto ou do registro `pending`, o handler agenda a chave na fila durável de remoção e apaga somente o registro pendente; o sweeper existente continua cobrindo interrupções abruptas.

## Evidência local

- `scripts/verify-local.sh`, projeto isolado `doctorsale-ctt-document-owner-lock-20261214`, porta 18817, banco e dados sintéticos.
- DB checks: 102/102; E2E: 115 pass, 0 fail, 2 skips declarados; build/health passaram.
- O E2E concorrente usa duas conexões PostgreSQL: um trigger sintético pausa a finalização do upload; uma troca de gerente fica aguardando o row lock; upload termina com HTTP 201 e a alteração de gerente confirma em seguida.
- Seed guard recusou execução em produção; readiness retornou 503 com DB parado e 200 após retorno; varredura de logs sensíveis: 0 ocorrências.
- CI oficial run 49296533641 passou os cinco jobs no commit `3bb9c1466fa473b9de845093d483fc86bce48378`: backend 944/944, frontend 14/14, secret scan, OCI/SBOM e Compose guards.
- `git diff --check` passou. Nenhum dado real foi usado. QA Compose exclusivo foi encerrado; volumes sintéticos foram preservados.

## Limites

O caminho S3 e a falha/limpeza do objeto não foram executados contra um provedor local nesta rodada; essa parte foi revisada no código e precisa de validação de integração antes de habilitar storage externo no cliente. O teste concorrente cobre um interleaving determinístico, não stress exaustivo. Isto não substitui revisão semântica global de autorização, homologação, ou aprovação de produção.

CTT-22 permanece **PARCIAL** e o primeiro cliente **NÃO LIBERADO**. Não houve deploy nem alteração no servidor, EasyPanel ou outros serviços.
