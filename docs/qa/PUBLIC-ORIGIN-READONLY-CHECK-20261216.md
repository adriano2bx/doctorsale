# Rechecagem pública somente leitura · 2026-12-16

Às 00:34 UTC de 2026-12-16, consultei somente `HEAD /`, `GET /` e `GET /api/health/ready` em `https://doctorsale.com.br`, sem sessão ou credenciais.

- HTTPS/TLS validado pelo cliente curl; `/` respondeu HTTP/2 200.
- O HTML continua com título `DoctorSale · MVP local (dados fictícios)` e meta `noindex`.
- Cabeçalhos observados: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` e `Referrer-Policy: no-referrer`; `Strict-Transport-Security` ausente.
- Readiness público responde `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`. O candidato local tem migrations até `0092_revoke_public_dashboard_trigger_exec.sql`.

Isso confirma que o domínio público permanece uma versão de avaliação anterior ao candidato; HTTP 200/TLS não significa release de cliente nem prova qual SHA/imagem está ativa. Não acessei login, dados, EasyPanel, servidor, DNS, banco ou volumes e não fiz mudanças remotas.

**Decisão:** primeiro cliente continua NÃO LIBERADO. GATE-04 de hosting segue aberto; a instrução expressa de não alterar o servidor permanece em vigor. O plano de corte atualizado está em `docs/operations/FIRST-CLIENT-CUTOVER-PLAN.md`.
