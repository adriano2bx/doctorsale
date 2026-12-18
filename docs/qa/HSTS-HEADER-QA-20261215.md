# HSTS no proxy web · hardening local · 2026-12-15

## Achado

A verificação pública somente leitura de 2026-12-14 encontrou HTTPS válido em `doctorsale.com.br`, mas a resposta da página e `/api/health/ready` não incluíam `Strict-Transport-Security`. O TLS está terminado fora do Nginx da aplicação, então a resposta do proxy interno precisa levar o cabeçalho ao navegador pela conexão HTTPS pública.

## Alteração

`frontend/nginx.conf` agora emite `Strict-Transport-Security: max-age=31536000` no bloco principal e o repete nos quatro `location` que definem seus próprios `add_header` (três rotas de upload e `/api/`). Não habilita `includeSubDomains` nem `preload`. Em conexões HTTP, os navegadores ignoram HSTS; a produção pública observada usa HTTPS válido.

`tests/e2e/proxy-security-headers.test.mjs` exige o valor exato no login, `/api/me`, 401s e interface estática, além dos cabeçalhos existentes. A CI cria containers efêmeros da imagem web e de um upstream sem listener na porta da API, depois executa `tests/e2e/nginx-proxy-header-smoke.test.mjs` contra a página, a API indisponível e as três rotas especiais de upload. O smoke verifica `no-store`, HSTS e os cabeçalhos existentes em 502, sem banco ou dados de cliente. Resultado: 3/3 testes. CI push `49445049364` e PR `49445053797` passaram 5/5 jobs cada no commit `495278e`; a construção OCI/SBOM e o runtime smoke estão verdes.

## Limites

Esta alteração está somente no candidato da branch. A resposta do domínio ainda não pode demonstrar o novo cabeçalho até uma publicação autorizada. TLS válido foi observado, mas o caminho de proxy e a política de cabeçalhos da hospedagem permanecem sem homologação ponta a ponta; GATE-04 continua aberto. Nenhum servidor, EasyPanel, serviço existente, configuração remota, domínio ou certificado foi alterado.
