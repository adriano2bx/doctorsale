# Read-back público e direto de readiness · 2026-12-16 06:30 UTC

## Escopo e método

Duas requisições HTTP GET sem autenticação ao health/readiness, sem enviar credenciais, dados de usuário ou corpo de escrita:

- Edge: `curl https://doctorsale.com.br/api/health/ready`
- Origem direta preservando Host/SNI: `curl --resolve doctorsale.com.br:443:2.25.146.62 https://doctorsale.com.br/api/health/ready`

## Resultado observado

| Caminho | HTTP | Cabeçalho `server` | Corpo |
|---|---:|---|---|
| Domínio via Cloudflare | 200 | `cloudflare` | `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}` |
| IP de origem direto | 200 | `nginx` | `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}` |

Ambas as respostas não continham `Strict-Transport-Security`. A CSP foi a mesma nas duas respostas: `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`. A resposta direta confirma que a origem é acessível sem passar pela Cloudflare. A readiness pública serve schema `0058`; o digest/build ativo continua não identificado.

## Conclusão e limites

- GATE-03 permanece aberto: controles aplicados apenas na borda Cloudflare podem ser contornados pela origem direta.
- GATE-04 permanece aberto: a resposta publicada continua no schema `0058`, HSTS está ausente e não há digest para vincular a versão servida ao candidato.
- Esta é uma observação pontual de endpoint de health; não prova o comportamento de todos os caminhos, WAF/rate limits nem todos os hosts. Nenhuma configuração foi alterada; servidor e serviços existentes permaneceram intocados.
