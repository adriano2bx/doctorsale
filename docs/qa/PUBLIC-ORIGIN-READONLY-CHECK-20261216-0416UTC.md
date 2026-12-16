# DoctorSale public origin — anonymous read-only check (2026-12-16 04:16 UTC)

## Method

Two unauthenticated HTTPS GET requests via Cloudflare to `/` and `/api/health/ready`; no cookies, credentials, SSH, login, writes, or requests to EasyPanel internals. Response `Date` header was `Wed, 16 Dec 2026 04:16:47 GMT` for both requests.

## Read-back

- `/`: HTTP 200; title `DoctorSale · MVP local (dados fictícios)`; `noindex` present.
- `/api/health/ready`: HTTP 200 with `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`.
- Security headers observed on both: CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`. `Strict-Transport-Security` absent on both responses.
- Cloudflare Ray IDs: `a6aadfe6be63a597-GRU` (`/`) and `a6aadfe80aa9a6a4-GRU` (readiness).

## Conclusion and limits

The public origin is reachable but still serves the evaluation/fictitious-data page and an old readiness schema. The active deployed image digest was not identified. This is not a candidate-production smoke test and does not show the candidate is running. GATE-04 remains open; first client NOT RELEASED. No server, EasyPanel, DNS, database, volume, or existing service was changed.
