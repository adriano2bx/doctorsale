# Verificação pública somente leitura · 2026-12-15

## Observação

Às 20:19 BRT de 2026-12-15 (23:19 UTC), fiz somente `HEAD`/`GET` públicos, sem sessão, credenciais ou dados, em `https://doctorsale.com.br/` e `https://doctorsale.com.br/api/health/ready`.

- A página respondeu HTTP 200 via Cloudflare; `curl` validou TLS com a verificação padrão habilitada. Os cabeçalhos incluíram CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`.
- Não foi enviado `Strict-Transport-Security`.
- A página contém título `DoctorSale · MVP local (dados fictícios)` e `noindex`. `noindex` não restringe acesso público.
- Readiness respondeu HTTP 200 e `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`.
- A página continua com `Last-Modified: Sat, 12 Dec 2026 14:55:24 GMT`; isso não identifica o SHA ou digest em execução.

## Interpretação e limites

O domínio público continua servindo a página de avaliação. O schema observado `0058` é anterior à migration `0092` do candidato; readiness 200 comprova somente disponibilidade pontual e versão de schema reportada, não login, cliente, migração correta do candidato nem aceite funcional. A resposta não expõe o SHA/digest ativo.

Não abri sessão, não enviei dados e não fiz alterações. Nenhum servidor, EasyPanel, DNS, banco, volume, configuração ou serviço foi modificado. A instrução expressa para manter o servidor intocado continua vigente. O primeiro cliente segue **NÃO LIBERADO**.
