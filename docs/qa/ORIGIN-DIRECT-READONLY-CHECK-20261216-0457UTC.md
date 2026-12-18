# DoctorSale origin IP — anonymous direct read-only check (2026-12-16 04:57 UTC)

## Method

The server IP supplied earlier by the user (`2.25.146.62`) was queried directly with one GET to `https://doctorsale.com.br/api/health/ready`, pinning DNS with `curl --resolve` so the request did not pass through Cloudflare. No cookies, credentials, login, SSH, scans or writes. A second GET used HTTP on port 80 without following redirects.

## Result

- Direct HTTPS to `2.25.146.62:443` returned HTTP 200 from `nginx`, with `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`. Response had CSP, `nosniff`, `DENY`, `no-referrer`, `Cache-Control: no-store`; HSTS was absent.
- Direct HTTP to `2.25.146.62:80` returned 301 to the matching HTTPS URL.
- Thus the supplied IP directly serves the DoctorSale domain's readiness endpoint. A Cloudflare-only rate-limit/WAF rule can be bypassed by reaching this IP directly; GATE-03 requires origin access control or another verified mechanism at the origin, in addition to an edge rule. This check does not identify the active image digest or authorize a host change.

## Limits

Only these two GET requests were made. No port scan, authenticated request, login attempt or write occurred. No firewall, Nginx, EasyPanel, DNS, database, volume or service was changed. The existing prohibition on server changes remains in effect; first-client release remains blocked.
