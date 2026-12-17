# Read-only check: public customer mode

- Checked: 2026-12-17 19:02 UTC.
- Target: `https://doctorsale.com.br/`, unauthenticated GET through Orca headless browser. No forms submitted and no state-changing requests made.
- Observed document title: `DoctorSale · MVP local (dados fictícios)`.
- Visible login page text: `AMBIENTE DE AVALIAÇÃO · DADOS FICTÍCIOS` and `Use somente dados fictícios nesta avaliação.`

## Assessment

The currently served page identifies itself as evaluation and explicitly requests fictitious data. This is inconsistent with the Customer production objective. This browser observation proves what the public login page served at check time; it does not identify the bundle digest, source commit, backend deployment mode, or database contents.

The repository candidate checked at HEAD `2336ffd` configures the EasyPanel API/bootstrap and frontend build mode from `DOCTORSALE_DEPLOYMENT_MODE`, defaulting to `customer` when unset (`deploy/easypanel/compose.yaml`). `frontend/Dockerfile` also defaults its build argument to `customer`; `frontend/src/App.tsx` renders the evaluation warning only when `isEvaluationBuild` is true. The public page therefore could come from an explicit `evaluation` setting or a stale/different deployed artifact. Read-only evidence cannot distinguish these causes.

## Next verification after operator deployment

1. Confirm EasyPanel Environment has `DOCTORSALE_DEPLOYMENT_MODE=customer` and that the deployment rebuilds `web` from the intended Git commit.
2. Confirm the API is also customer mode and the reserved evaluation tenant is absent before exposing any real records.
3. Reload the public login page and verify the evaluation banner/instruction and evaluation-only controls are absent.
4. Identify the deployed image digest/commit and compare its migrations/readiness with the repository candidate.

No server, EasyPanel, DNS, database, volume, other service, or deployment was modified. First-client release remains **NOT APPROVED** pending GATE-03/04 and the remaining product/privacy/integration acceptance work.
