# Revalidação de autorização em Produtos · 2026-12-17

Status: correção de revogação concorrente implementada; CI do código e da branch após ajuste de build passaram; revisão semântica global continua aberta.

## Conteúdo

- [`reports/PRODUCT-AUTH-REVALIDATION.md`](reports/PRODUCT-AUTH-REVALIDATION.md): escopo, alteração, evidência e limites.
- [`evidence/MANIFEST.md`](evidence/MANIFEST.md): proveniência e CI associado.

As rotas transacionais do catálogo de Produtos e Serviços revalidam grants sob o lock de acesso dentro da mesma transação. Rotas de arquivos preservam seu controle específico. O pacote não certifica os demais módulos, o banco publicado ou o primeiro cliente.

A CI do HEAD `0ba0a58` passou em push/PR (`50100906018`/`50100927527`). Um build documental intermediário encontrou a atualização de pacotes Alpine para `r35`; o Dockerfile deixou de exigir a versão móvel `r34`, e o build/scan das imagens passou no follow-up.


O read-back documental `06dd97e` também passou CI push/PR `50101720689`/`50101743384`, 5/5 jobs cada.
