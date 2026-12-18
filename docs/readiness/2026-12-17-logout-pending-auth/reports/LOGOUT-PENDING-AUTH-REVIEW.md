# Revisão focal: autorização de Pendentes durante logout

## Achado

`POST /api/auth/logout` verificava `conv.transfer` no principal carregado por `requireAuth`, antes da transação. A opção `pendentes` então alterava conversas, criava pendências e revogava a sessão sem serializar a autorização com alterações concorrentes de perfil/grants. Uma revogação concorrente podia, portanto, passar usando acesso obsoleto.

## Correção

A opção `pendentes` agora chama `lockAndLoadCurrentAccess` dentro da transação tenant-scoped, exigindo o grant atual sob o lock compartilhado de administração de acesso, que é mantido até o commit. A sessão continua ativa e a conversa permanece intacta quando a revalidação nega o grant. As opções `manter` e `devolver_fila` não requerem `conv.transfer` e não ganharam essa dependência.

## Evidência e limites

- Código e regressão em `2cc2da478ffb9a97f60b9cf02dccf13bf90fbacd`.
- CI push `50126721220` e PR `50126736696`: 5/5 jobs cada, incluindo typecheck/build, regressão completa backend/PostgreSQL, frontend, guards Compose, secret scan, builds/scans OCI/SBOM e proxy smoke.
- No log do job backend/PostgreSQL, o subteste `revalida conv.transfer se o grant for revogado depois do principal autenticado` consta como `ok 11`.
- `git diff --check` passou antes do commit; nenhum teste foi executado localmente.
- O caso exercita revogação do grant entre autenticação e handler usando dados sintéticos no banco descartável do CI. Não prova toda interleaving de logout concorrente com transações de sessão/conversa.
- Nenhum grant, regra REC/PROP ou requisito foi alterado. Servidor, EasyPanel, DNS, banco e volumes de produção não foram acessados ou modificados.
