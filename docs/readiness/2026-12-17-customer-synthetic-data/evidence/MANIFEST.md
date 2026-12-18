# Evidence manifest

- Captured: 2026-12-17 16:06 UTC (2026-12-17 13:06 America/Sao_Paulo).
- Checkout: `/home/adriano/orca/workspaces/Doctorsale/prod-readiness-local`.
- Source revision reviewed: `182a608aed0d7e71d7fe49519b442479532042b5`; audit record commit: `d1d612349b019b6318f3ed63b1ac92ead5f1282d`.
- Commands: `git grep` searches documented in `../reports/STATIC-AUDIT.md`; direct read-only inspection of configuration, seed/bootstrap, simulation route guards, Compose and migrations.
- Artifact SHA-256: `../reports/STATIC-AUDIT.md` — `643a1140178ad2c7fa115c58bf16f8c26625508e96557e21c627f5e8850ff2da`.
- Evidence files: no raw logs, screenshots, customer data or secrets were retained. Git objects and CI run IDs below are the source evidence.
- CI for audit commit `d1d612349b019b6318f3ed63b1ac92ead5f1282d`: push `50095362767` and PR `50095375896`, both successful, 5/5 jobs.
- CI for documentation reconciliation `cb9577295eef97807fca605b2d7a4ac16666bdcb`: push `50095856364` and PR `50095860407`, both successful, 5/5 jobs.
- Scope limits: no database/volume reads, authenticated UI session, live artifact fingerprint, server changes or deployment.
