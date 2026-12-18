# DoctorSale public origin — anonymous read-only check (2026-12-16 04:51 UTC)

## Method

Anonymous HTTPS GETs to `/` and `/api/health/ready`, no cookies, credentials, login, SSH or writes. Response `Date` headers: 2026-12-16 04:51:13–14 GMT.

## Read-back

- `/`: HTTP 200.
- `/api/health/ready`: HTTP 200, `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`.
- Both responses include CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- `Strict-Transport-Security` is absent on both. Public CSP is `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`.
- Root response body/title was not read in this check; the prior 04:36 UTC anonymous check recorded the evaluation/fictitious-data/noindex page.

## Candidate comparison and conclusion

The current candidate `frontend/nginx.conf` emits `Strict-Transport-Security: max-age=31536000` at the server and API locations (including specialized private-upload locations). `tests/e2e/nginx-proxy-header-smoke.test.mjs` asserts HSTS on root/API errors and specialized upload errors; CI for candidate commit `e190728` passed the runtime smoke. Candidate CSP also permits `blob:` images/media, unlike the public response. The public response therefore does not match the candidate configuration proven by CI. The active image/build digest is not identified, so this does not prove which older version or intermediary configuration is serving it.

GATE-04 remains open; public version/configuration, HSTS and CSP are unhomologated. No production, EasyPanel, DNS, database, volume or other service was changed.
