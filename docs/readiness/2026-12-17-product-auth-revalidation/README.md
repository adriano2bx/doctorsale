# Revalidação de autorização em Produtos · 2026-12-17

Status: correção de revogação concorrente implementada; CI do código passou; revisão semântica global continua aberta.

## Conteúdo

- [`reports/PRODUCT-AUTH-REVALIDATION.md`](reports/PRODUCT-AUTH-REVALIDATION.md): escopo, alteração, evidência e limites.
- [`evidence/MANIFEST.md`](evidence/MANIFEST.md): proveniência e CI associado.

As rotas transacionais do catálogo de Produtos e Serviços revalidam grants sob o lock de acesso dentro da mesma transação. Rotas de arquivos preservam seu controle específico. O pacote não certifica os demais módulos, o banco publicado ou o primeiro cliente.
