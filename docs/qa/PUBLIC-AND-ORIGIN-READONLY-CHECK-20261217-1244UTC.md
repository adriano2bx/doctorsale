# Readiness público e origem direta · 2026-12-17 12:44 UTC

## Método

Dois GETs anônimos para `https://doctorsale.com.br/api/health/ready`: um via Cloudflare e outro mantendo Host/SNI do domínio, com conexão TCP fixada em `2.25.146.62`. Sem cookies, credenciais, autenticação, varredura ou escrita.

## Resultado

As duas respostas foram HTTP 200 com `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`. No edge, `server: cloudflare`; na conexão direta, `server: nginx`. A origem continua diretamente acessível. Ambas apresentaram CSP, `nosniff`, `DENY`, `no-referrer` e `Cache-Control: no-store`; `Strict-Transport-Security` não apareceu.

O candidato local contém migrations até `0093_customer_mode_evaluation_guard.sql`, enquanto a readiness servida ainda informa `0058_dsp_campaign_permanent_gate`. Isso confirma divergência do schema reportado, mas não identifica o digest da imagem nem prova qual código está ativo.

## Efeito e limites

- GATE-03 permanece aberto: uma regra aplicada somente na Cloudflare pode ser contornada pela origem direta.
- GATE-04 permanece aberto: schema público `0058` contra candidato `0093`, HSTS ausente e digest/build ativo não identificado.
- Foram consultados apenas estes endpoints GET. Nenhuma alteração foi feita em servidor, Nginx, EasyPanel, DNS, banco, volume ou serviços.

## Confirmação adicional · 2026-12-17 12:55 UTC

Repeti os mesmos GETs anônimos via edge e com conexão fixada em `2.25.146.62`. Ambos responderam HTTP 200 com o mesmo schema `0058`; os dois continuam sem HSTS e a resposta direta identifica `server: nginx`. Ray ID do edge: `a6b6153a98011cf9-GRU`. Nenhuma sessão ou escrita remota.
