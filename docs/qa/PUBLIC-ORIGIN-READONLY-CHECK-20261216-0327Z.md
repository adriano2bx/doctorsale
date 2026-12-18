# Read-back público somente leitura · 2026-12-16 03:27 UTC

## Método

- Requisições anônimas `GET` via HTTPS com `curl -sS --max-time 15`; nenhuma sessão, credencial, query de escrita ou acesso SSH foi usado.
- Origem consultada: `https://doctorsale.com.br/` e `https://doctorsale.com.br/api/health/ready`.
- Cloudflare Ray IDs: raiz `a6aa98511e0e8fcb-GRU`; readiness `a6aa9854cc51566f-GRU`.

## Resultado observado

- Ambos os endpoints responderam HTTP/2 200 e o TLS foi validado pelo cliente `curl`.
- A raiz ainda declara `<meta name="robots" content="noindex">` e título `DoctorSale · MVP local (dados fictícios)`; asset JavaScript observado: `/assets/index-C_yuRTFh.js`.
- Readiness retorna `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`. Isso não identifica imagem/SHA e não corresponde à candidata documentada com schema até 0092.
- `Strict-Transport-Security` não aparece em nenhuma resposta. CSP pública não corresponde à política atual em `frontend/nginx.conf` (faltam, entre outros, `media-src` e `blob:` em `img-src`). `Cache-Control: no-store` aparece na readiness.

## Conclusão e limites

O 502 reportado anteriormente não se reproduziu neste read-back: as respostas atuais são 200. O host público segue servindo a aplicação de avaliação antiga, sem prova de que a candidata do PR esteja implantada; o primeiro cliente permanece **NÃO LIBERADO**. Este registro é apenas observação de respostas públicas e não autoriza nem executa alteração no servidor, EasyPanel, DNS, banco, volumes ou serviços existentes.
