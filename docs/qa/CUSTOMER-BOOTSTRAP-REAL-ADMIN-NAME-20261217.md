# Nome real no bootstrap de customer

Data: 2026-12-17  
Status: alteração na branch; CI aprovado. Sem deploy ou alteração em contas existentes.

## Achado

O bootstrap criava a conta inicial com `full_name = 'Master'` também em modo `customer`. Esse nome descreve o perfil de acesso, não a pessoa autorizada; aparecia como se fosse o nome do usuário em telas de usuários e autoria.

## Correção

- Em `customer`, o bootstrap agora exige `DOCTORSALE_BOOTSTRAP_ADMIN_NAME`, valida tamanho e caracteres de controle e recusa rótulos genéricos como `Master`, `Admin` e `Administrador`.
- O valor é lido somente depois das verificações do banco vazio, junto com as outras informações iniciais. Reruns com usuário existente continuam sem ler o campo.
- Em `evaluation`, permanece o nome sintético `Master` no tenant isolado de avaliação.
- Compose, `.env.example` e guia EasyPanel documentam o novo campo e sua remoção após o bootstrap.
- Testes de bootstrap cobrem nome persistido, recusa do valor genérico e não leitura em rerun.

CI push `50083456644` e PR `50083479379` passaram 5/5 jobs cada: backend/PostgreSQL, frontend, Compose, secret scan e builds/scans OCI com smoke do proxy.

## Limite

Contas existentes não são renomeadas por esta mudança. Ela evita criar novas contas customer com nome genérico, mas não altera o banco nem o usuário já criado. Nenhum nome real foi incluído neste repositório.
