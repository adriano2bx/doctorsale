# Customer synthetic-data audit

Status: static source audit complete; database and published artifact remain unverified.

## Package contents

- [`reports/STATIC-AUDIT.md`](reports/STATIC-AUDIT.md): scope, findings, limits and reproducible searches.
- [`evidence/MANIFEST.md`](evidence/MANIFEST.md): provenance and hashes for the selected evidence.

The review found no hardcoded commercial demo records in Customer UI/runtime and confirmed that evaluation fixtures are guarded and excluded from the normal Customer Compose path. This package does not certify the live database or authorize release. The first customer remains **NOT RELEASED**.
