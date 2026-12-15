# Verificação externa somente leitura · 2026-12-14

## Resultado observado

Em 2026-12-14 às 22:50–22:51 BRT (15 Dec 2026 01:50 UTC), foram feitas somente requisições HTTP `GET`/`HEAD` ao domínio público `https://doctorsale.com.br/` e `https://doctorsale.com.br/api/health/ready`.

- Ambos responderam HTTP 200 via Cloudflare; validação TLS do cliente passou (`ssl_verify_result=0`).
- A página serviu `text/html`, CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`. O cabeçalho `Last-Modified` indicou 2026-12-12; isso não identifica o commit servido.
- A API de readiness respondeu `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}` e `Cache-Control: no-store`.
- `origin/main` observado nesta revisão está no commit `d5cd61570f767356c6ba91e914e8f789c7cc897e`, cuja migration mais recente é `0058_dsp_campaign_permanent_gate.sql`. O candidato local/PR está em `ba975cf9b3490e2e680ef66a951197bb4f2caccb` e inclui migrations até `0092_revoke_public_dashboard_trigger_exec.sql`.

## Interpretação e limites

A resposta de readiness é coerente com o schema do `origin/main` observado e demonstra disponibilidade pontual do serviço público. Ela **não** identifica o SHA ou imagem em execução, não comprova autenticação/login, dados de cliente, provedores, domínio de e-mail ou aceite funcional. A diferença para o candidato da branch é esperada porque o PR #1 segue aberto em draft e não foi integrado nem implantado.

Esta verificação não abriu sessão, enviou dados, usou credenciais, alterou configuração, executou escrita, migration ou ação administrativa. Nenhum servidor, EasyPanel, DNS, banco, volume ou serviço foi modificado. Não foram usados dados de paciente ou cliente.

## Estado

O endpoint público está acessível no momento da observação, mas isso não libera o primeiro cliente. A homologação de login/fluxo e os gates de produto, autorização semântica global, privacidade/base legal, provedores, aceite e go-live continuam abertos. Permanecem dispensados, conforme decisão do usuário, rotação de credenciais, backup externo e designação de responsável humano. Restrições atuais: não alterar o servidor e não fazer deploy.
