# Verificação externa somente leitura · 2026-12-14

## Observação

Às 23:39 BRT de 2026-12-14 (2026-12-15 02:39 UTC), fiz requisições públicas sem sessão, credenciais ou dados a `https://doctorsale.com.br/` e `https://doctorsale.com.br/api/health/ready`.

- Ambos responderam HTTP 200 via Cloudflare, com TLS válido.
- A página servida identifica-se no título como `DoctorSale · MVP local (dados fictícios)` e contém `noindex`. `noindex` controla indexação por mecanismos de busca; não restringe acesso público.
- A página e a readiness enviam CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`.
- Nenhuma das respostas inclui `Strict-Transport-Security`.
- Readiness: `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}` com `Cache-Control: no-store`.
- O candidato local contém migration até `0092`; a resposta pública continua reportando schema `0058`. Readiness não prova o SHA nem a imagem servida.

## Avaliação para primeiro cliente

O domínio está publicamente acessível, mas a página anuncia MVP local com dados fictícios. Isso não constitui uma interface homologada para o primeiro cliente e `noindex` não é controle de acesso. A versão pública também não demonstra as alterações do candidato: falta HSTS, e o schema informado é anterior às migrations do candidato. Portanto, **primeiro cliente NÃO LIBERADO**.

A CI atual fixa as Actions por SHA e limita `GITHUB_TOKEN` a `contents: read`; não encontrei permissão ampla óbvia no workflow. Ela audita dependências npm e gera SBOM/proveniência das imagens, mas não executa análise de vulnerabilidade nas imagens OCI. Essa cobertura deve ser decidida e demonstrada antes do aceite de produção, sem introduzir scanner ou fornecedor sem a autorização de arquitetura exigida pelo projeto.

## Limites e proteção operacional

Esta verificação não abriu sessão nem executou mutações. Nenhum servidor, EasyPanel, DNS, proxy, banco, volume, segredo, configuração ou outro serviço foi alterado. Não tentei acessar conteúdo autenticado nem coletar dados de usuários. O impedimento explícito para qualquer mudança continua sendo a instrução do usuário para não alterar o servidor; não há autorização para substituir a página pública ou implantar o candidato.

Permanecem dispensados pelo usuário: rotação de credenciais, backup externo e designação de responsável humano. Revisão semântica global, lacunas aprovadas, privacidade/base legal/retenção, provedores, aceite do cliente e autorização de go-live também seguem abertos.
