# DSB backend QA — local runtime evidence

**Escopo:** DSB-01/02/03/04, Atendimento e novos leads. This QA does not accept the full DSB product or gated modules.

## Original run — Node 20

The original QA on 2026-12-09 used Node v20.19.2 although `backend/package.json` declares `>=22`. Its focal suite passed 36/36; backend suite retry passed 382/389 (7 skipped); typecheck/build and DB checks passed. The original evidence and that runtime limitation are preserved under [`artifacts/qa/dashboards-attendance-local-20261209/`](../../artifacts/qa/dashboards-attendance-local-20261209/).

## Follow-up — declared Node 22 runtime

On 2026-12-09, the local `node:22-alpine` image ran Node v22.23.5. It used an internal-only Docker network and a dedicated PostgreSQL 16.16 container with tmpfs data storage, no host port, no named volume and real `doctorsale_app` grants/RLS. Fresh migrations 0001–0042 applied successfully. The focal suite passed **40/40**, and typecheck/build both exited 0. Exact commands and full outputs are recorded under [`artifacts/qa/dashboards-runtime-followup-20261209/`](../../artifacts/qa/dashboards-runtime-followup-20261209/).

New cases prove that a user-specific `conversation_hidden` row for an `em_atendimento` conversation is excluded from attendance counts and series while a visible control returns the expected counts; queue, channel and agent filters intersect exactly in attendance and in both the main and comparison series; partial UTC day/month buckets count only events in `[from,to)`; and the SQL response remains UTC while the connection timezone is `America/Sao_Paulo`. These tests found no defect requiring a change to `dashboards.ts`.

## NOT RUN and remaining scope

- Full backend suite under Node 22: **NOT RUN** (the requested follow-up ran the focal suite, build and typecheck).
- `db-checks` under Node 22: **NOT RUN** (fresh migrations and focal tests used the runtime DB role and RLS/grants).
- Migration upgrade from 0041 to 0042 was established in the original Node 20 QA; this follow-up proved fresh 0001–0042 only.

This follow-up closes the named runtime, hidden-conversation, combined-filter and partial day/month gaps. It does not by itself confer global DSB acceptance; keep prior out-of-scope gates and decisions in effect. No dependencies were installed, no Compose service or external network was used, and only this task's PostgreSQL container and internal network were removed. Mockup SHA256 remained `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.
