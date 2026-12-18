# Revisão de exemplos fictícios na interface de cliente · 2026-12-17

## Escopo

Busca estática em `frontend/src` e `backend/src` por conteúdo de demonstração exibível ao cliente. Nenhum dado real foi acessado e nenhum teste foi executado nesta revisão.

## Achado e correção

O download de modelo CSV de Produtos gerava uma linha de produto inventada (`SKU-001`, “Exemplo”, categorias fictícias e preço de exemplo). A linha não era persistida automaticamente, mas aparecia em arquivo oferecido pela interface customer, em conflito com a orientação do proprietário de não mostrar dados fictícios.

O CSV agora contém somente o cabeçalho e as colunas reais aceitas pelo importador. O fluxo de validação/importação não foi alterado. O mockup de referência permanece intacto.

## Limites

A busca encontrou seed sintético em `backend/src/seed.ts`, que é destinado a QA local e já recusa `DOCTORSALE_DEPLOYMENT_MODE=customer` antes de ler segredo ou conectar ao banco (`docs/qa/SEED-CUSTOMER-MODE-GUARD-20261217.md`). Os rótulos de modo evaluation são condicionais ao build; este recorte não executou browser nem certifica que a versão implantada seja esta candidata.
