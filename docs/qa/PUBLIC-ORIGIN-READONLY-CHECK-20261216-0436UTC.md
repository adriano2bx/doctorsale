# DoctorSale public origin — anonymous read-only check (2026-12-16 04:36 UTC)

## Method

Two unauthenticated HTTPS GET requests via Cloudflare to `/` and `/api/health/ready`, without cookies, credentials, SSH, login, or writes. Both `Date` response headers were on 2026-12-16 at 04:36:56–04:36:57 UTC.

## Read-back

- `/`: HTTP 200, title `DoctorSale · MVP local (dados fictícios)`, `noindex` present.
- `/api/health/ready`: HTTP 200, `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`.
- Both responses included CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`. `Strict-Transport-Security` was absent on both.
- Ray IDs: `a6aafd69b80f6252-GRU` (`/`) and `a6aafd6deb21808f-GRU` (readiness).

## Conclusion and limits

The public origin remains reachable but serves the evaluation/fictitious-data page and old readiness schema. The active image digest is not identified; this does not prove the current candidate is running. GATE-04 remains open and the first client is NOT RELEASED. No server, EasyPanel, DNS, database, volume, or existing service was changed.
