# Manifesto de evidência

Data: 2026-12-09. Host local; fuso dos metadados Docker explícito. Sem dados reais.

## Runtime/configuração Docker

- `docker ps -a --filter label=com.docker.compose.project=doctorsale-mvp --format '{{.Names}} {{.Status}} {{.Ports}}'` — exit 0, saída vazia.
- `docker volume inspect --format '{{.Name}} created={{.CreatedAt}} driver={{.Driver}} labels={{json .Labels}}' doctorsale-mvp-pgdata` — exit 0; metadata reproduzida no relatório. Sem mount/read do conteúdo.
- `docker volume ls --filter name=doctorsale-mvp --format '{{.Name}}'` — exit 0; identificou `doctorsale-mvp-pgdata`.
- `docker compose ls --all --format json`, filtrado localmente pelo nome exato — exit 0; lista vazia para `doctorsale-mvp`.
- O Compose foi validado com `--env-file /dev/null config --quiet`: valores obrigatórios ausentes foram recusados, inclusive com `-p`; projeto, porta, volume e imagens QA explícitos foram aceitos. Não foi executado `up`.
- `sh -n scripts/verify-local.sh scripts/local-secrets.sh` e `git diff --check` — exit 0.
- SHA-256 do mockup `docs/references/DoctorSale_v2.6.1.html`: `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de`.

## Evidência técnica referenciada

- Limite de login: `artifacts/qa/login-throttle-distributed-local-20261209/REPORT.md`, `backend-tests-final.tap`, `SHA256SUMS`; análise e decisão do coordenador em `artifacts/coordination/production-loop-20261209/reviews/login-throttle-coordinator-acceptance.md`.
- Origem HTTPS em produção: `artifacts/qa/production-origin-config-local-20261209/report.md` e `SHA256SUMS.txt`.
- Auditoria de gates inicial: `artifacts/qa/2026-12-08-production-gates/production-gates-report.md` (mantida como snapshot histórico, não tratada como status atual).

Nenhum segredo, cookie, paciente, cliente ou valor real incluído.
