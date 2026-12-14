# Simulação local do job de backend · 2026-12-14

## Proveniência

Reexecução documentada no checkout de implementação `prod-readiness-local`, branch `codex/prod-readiness-local`, HEAD `87c9186561e1e519e121c334cdd944566b8a8f1e`, com alterações locais não commitadas. O código-fonte foi montado read-only em container Node 22.23.5; `npm ci` ocorreu somente no filesystem efêmero do container. PostgreSQL 16.16 era descartável e acessível apenas em loopback. Nenhum serviço preexistente/produção foi usado.

## Resultado registrado

- `npm ci`, `npm audit --omit=dev --audit-level=high` (zero vulnerabilidades), typecheck, build e migrations 0001–0085 passaram.
- Testes focais CONV-36, DSP/LST, FLW-12 e Flows: 187/187.
- TAP geral: 888 testes; 881 pass, 0 fail, 0 cancelados, 7 skips declarados; exit 0.
- Artefatos brutos: `artifacts/qa/backend-auth-review-20261214/backend-final4.tap` (SHA-256 `cc89ff2dc64cb2721da5025126b1b03edbfa9ea82620f4bc05943f0895a39dbb`), `backend-targeted8.tap` (SHA-256 `c59c96efb74637c8217a7acb700712d8f5bc8fb52a81608608660d681eebf611`) e logs `backend-final5-{install,audit,typecheck,build}.log`. Relatório detalhado e limitações em `/home/adriano/orca/workspaces/Doctorsale/doctorsale-mvp-qa/docs/qa/BACKEND-CI-SIMULATION-20261214.md`.

## Limite de release

Isto reproduz localmente somente o job de backend; não é execução do GitHub Actions, não inclui todos os jobs frontend/browser/containers/release, e não prova autorização semântica completa ou prontidão de primeiro cliente. Read-back GitHub para `main` (`d5cd6157`) e branch (`87c9186`) encontrou zero workflow runs/status checks associados. A implementação permanece local e não integrada. Servidor/EasyPanel/produção intocados; sem commit/push/deploy.

## Inventário de referências de permissão

`node scripts/check-permission-references.mjs` encontrou 70 permissões declaradas, 54 grantable, 15 indisponíveis e 1 Master-only; não encontrou referências de backend inesperadas ausentes. O checker continua heurístico e emite `semantic_authorization_reviewed:false`; não substitui conferência requisito→rota→campo sensível→escopo→teste.

## Read-only do serviço público

Em 2026-12-14, GETs públicos para `/`, `/healthz`, `/api/health/live` e `/api/health/ready` retornaram HTTP 200. A resposta pública de readiness foi `{"schema":"0058_dsp_campaign_permanent_gate","status":"ready"}`. O `main` remoto contém migrations até 0058; o HEAD remoto da branch de implementação contém até 0060; o worktree local tem migrations 0001–0085, com 0061–0085 ainda sem commit. Isso evidencia serviço no schema do `main` e distância das alterações locais, mas não identifica digest da imagem nem commit exato do deploy. Health/readiness 200 não representa aceite funcional ou produção pronta. Somente consultas GET sem sessão foram feitas; nenhum acesso ao painel SSH/EasyPanel ou dado de cliente foi feito.

## Reconfirmação pública read-only · 2026-12-14

GET sem sessão para `/`, `/healthz`, `/api/health/live`, `/api/health/ready` retornou 200; `/api/me` retornou 401. A homepage mantém título `DoctorSale · MVP local (dados fictícios)` e `noindex`; readiness ainda informa schema `0058_dsp_campaign_permanent_gate`. Nenhum painel/SSH foi acessado e nada foi alterado no servidor. A versão publicada permanece anterior ao worktree `0085`.
