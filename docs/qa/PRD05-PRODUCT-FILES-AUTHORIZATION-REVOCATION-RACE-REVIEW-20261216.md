# PRD-05 · revogação concorrente no acesso a arquivos privados de produtos

Data: 2026-12-16  
Escopo: metadados de arquivos, upload, conteúdo e exclusão em `backend/src/products.ts`.

## Resultado

As rotas de arquivos agora adquirem o lock compartilhado de acesso, recarregam usuário/perfil/grants e revalidam `products.files.manage` dentro da transação. O upload repete a autorização na fase `preParsing`, após o parse e antes do scanner, na reserva S3 e na finalização após o storage; o caminho local revalida antes de inserir os metadados prontos e mantém compensação de arquivo em caso de falha. Leitura de conteúdo mantém lock durante a busca dos metadados e obtenção dos bytes; exclusão mantém lock durante quarentena ou inclusão na fila S3 e remoção da metadata. Tenant/ownership de produto continuam limitados pelas condições SQL. Nenhum grant foi alterado.

## Limites da evidência

Revisão estática; `git diff --check` passou. Nenhum teste foi adicionado nem executado localmente. Fixture existente de upload/leitura usa perfil/grant sintético. CI do código `4348618` passou 5/5 nos runs push `49743625291` e PR `49743633961`, incluindo regressão Node 22/PostgreSQL, mas não prova especificamente as interleavings de revogação. PRD-05 permanece sujeito aos gates de provider/storage/antimalware e primeiro cliente NÃO LIBERADO. Servidor/EasyPanel/DNS/banco/volumes intocados.
