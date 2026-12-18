# QA · arquivos de Produtos nas quatro categorias · 2026-12-12

## Escopo

Exercitar localmente o gerenciamento privado de Fotos, Vídeos, Manuais técnicos e Apresentação comercial, contagens sob permissão, validação de extensão/assinatura, limites HTTP, visualização, download, remoção e isolamento por organização. Somente tenant e arquivos sintéticos.

## Verificações

- Stack Compose exclusiva `doctorsale-prd05-node22-20261212`, porta 18989 e volumes nomeados próprios. API, PostgreSQL e Nginx ficaram saudáveis; migrations/seed idempotentes; `db-checks` 75/75. Evidência bruta final: `artifacts/qa/20261212T231645Z/`.
- `tests/e2e/products-files.test.mjs` + `tests/e2e/products-files-browser.test.mjs`: 2/2 em Node 22.23.4; CRUD para os quatro tipos, tipos incompatíveis recusados, contagens de lista, permissões, isolamento tenant, download, remoção, 40 KiB e 20 MiB aceitos, 20 MiB+1 recusado e rota comum acima de 32 KiB recusada pelo Nginx. Chrome headless desktop e viewport mobile validaram erro de MIME/retry, anexar, renderizar preview, baixar e remover. Capturas em `artifacts/qa/products-files-browser-20261212-node22/screenshots/`.
- `backend/test/products-files.test.ts`: 5/5; cobre assinaturas PNG, PDF, JPEG, WebP, MP4, WebM e PPTX, divergência, tamanho e nome.
- Regressão integrada em Node 22.23.4: 83 casos, 81 aprovados, 0 falhas e 2 skips declarados. A primeira passagem detectou um conflito de telefone sintético no teste simultâneo de inbound; aumentar de 6 para 8 dígitos aleatórios no fixture eliminou a colisão. A repetição limpa está em `artifacts/qa/20261212T231645Z/e2e-1.txt`; `journey.test.mjs` isolada passou 14/14.
- Typecheck frontend e build Vite aprovados usando dependências preexistentes com lockfile idêntico ligado temporariamente; nenhuma instalação. Build web OCI foi reconstruído para verificar a política CSP atualizada.
- A inspeção visual encontrou que URLs `blob:` eram bloqueadas pela CSP do Nginx. A política foi ajustada para permitir `blob:` apenas em `img-src` e `media-src`; o browser E2E passou após a correção.

## Limites e cleanup

- O reconhecimento de formatos valida assinatura inicial, não o conteúdo integral de contêiner Office/vídeo nem antimalware. O recurso não integra envio em Conversas ou publicação em landpages.
- Armazenamento de produção/retensão e publicação permanecem gated. Backup foi dispensado como gate pela direção. PRD-05 permanece PARCIAL e esta evidência não aprova uso com arquivos reais.
- `scripts/verify-local.sh` passou persistência 1/1, readiness 503/200 e scan de logs 0. Compose foi encerrado pelo nome exclusivo; apenas seus quatro containers, duas redes e volumes `doctorsale-prd05-node22-*` foram removidos. Outros serviços/volumes Docker permaneceram intactos. O servidor de produção não foi acessado.
- `git diff --check` e reconciliação GitHub foram realizados no fechamento deste marco. Sem commit, push, merge ou deploy.
