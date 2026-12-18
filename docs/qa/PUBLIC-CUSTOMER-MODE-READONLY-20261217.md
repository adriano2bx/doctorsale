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

## Bundle comparison · 2026-12-17 19:07 UTC

- The public `index.html` still has title `DoctorSale · MVP local (dados fictícios)` and references `/assets/index-C_yuRTFh.js` and `/assets/index-O742RKLi.css`; its `Last-Modified` was `2026-12-17 12:34:14 GMT`.
- SHA-256 of the public JavaScript: `4f534d806583a2d192295697f873142256c2ec081a68cc5ad7b2ac2489e7bf16`. It contains `AMBIENTE DE AVALIAÇÃO · DADOS FICTÍCIOS` and `Use somente dados fictícios nesta avaliação.`
- I built the current candidate `d8f7d98` locally with already installed dependencies, without tests or installation: Customer build has title `DoctorSale` and omits the warning; Evaluation build includes it. Entry bundle SHA-256: Customer `f84cb476d43fab5e61af6ce8b57df65266eeb53667deb1c9cf1b4393f710daa2`; Evaluation `e7b8a9df8228a27cd2d0573443e6e26df4dfbbb20c9fd30348744e6fe730aa9e`.
- The public bundle includes Evaluation UI and differs from both current candidate bundles. This confirms an Evaluation/old/different artifact; it does not identify source commit or image digest.
- The public response also omitted `Strict-Transport-Security`. HSTS and origin protection remain external gates.

## Required operator action

The current branch has hardened `deploy/easypanel/compose.yaml` to pin API, bootstrap, and web build to Customer and renamed the local images `:customer`; an Environment-only `DOCTORSALE_DEPLOYMENT_MODE=evaluation` value no longer changes the versioned Compose. An explicit panel-generated Compose override can still replace service values, so inspect the merged configuration before deployment. After the candidate is integrated and the operator deploys it, verify the web image was rebuilt from that commit and read the served HTML/bundle back. Also verify deployed digest, commit, and schema. This source change has not been deployed; no server changes were made in this audit.

## Correlação com a base do PR · 2026-12-17

- O `frontend/index.html` público traz exatamente o título que existe no `main` base do PR (`d5cd615`): `DoctorSale · MVP local (dados fictícios)`. O candidato Customer atual troca o título para `DoctorSale`.
- Essa coincidência reforça que o domínio provavelmente serve a base `main` anterior ao candidato Customer, ou um artefato derivado dela. Ainda não prova o commit implantado; o digest/metadata servidos não expõem essa identidade.
- O commit documental de comparação `f33454e` passou os workflows GitHub push `50134997690` e PR `50135006750`, ambos com 5/5 jobs. Isso comprova checks do commit, não uma publicação.

## Atualização read-only pública · 2026-12-17 19:37 UTC

- Repeti GETs anônimos do domínio público, sem autenticação ou envio de formulário. `/` e `/healthz` responderam HTTP 200; `/api/health/ready` respondeu `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}`.
- O HTML ainda tem o título `DoctorSale · MVP local (dados fictícios)` e referencia `/assets/index-C_yuRTFh.js`; SHA-256 do JS permanece `4f534d806583a2d192295697f873142256c2ec081a68cc5ad7b2ac2489e7bf16`. O bundle contém as strings de aviso Evaluation/dados fictícios.
- `Strict-Transport-Security` continua ausente nas respostas públicas. Uma requisição HTTPS direta ao endereço de origem, contornando o proxy Cloudflare, também respondeu HTTP 200 e não tinha HSTS. Assim, a origem permanece publicamente alcançável.
- O schema servido (`0058_dsp_campaign_permanent_gate`) está atrás das migrações do candidato. A leitura não inspecionou nem prova o conteúdo de banco/volume, e não identifica commit/digest da imagem em execução.
- Evidência limitada a GET público anônimo e hashes de artefato público. Nenhuma alteração, login, escrita, comando de controle, acesso ao painel, DNS, banco, volume ou serviço foi realizada.

## Pré-condição para comparação visual autenticada · 2026-12-17

- No Orca, a única aba pública do DoctorSale permanece na tela anônima de avaliação; a segunda aba é o mockup local preservado. Não há sessão autenticada da aplicação disponível no navegador atual.
- O snapshot da página confirma o aviso Evaluation/dados fictícios. Não submeti credenciais de produção a essa tela. As tentativas do Orca de capturar pixels do mockup e da página pública falharam porque o navegador não desenhou um frame; não há captura visual anexada.
- Portanto, esta rodada não conclui a auditoria visual autenticada. Para retomá-la com segurança, a origem precisa servir o candidato Customer e uma sessão autenticada deve estar aberta no Orca. O mockup segue intacto; nenhuma alteração foi feita no servidor.

## Releitura edge/origin e comparação de cabeçalhos · 2026-12-17 20:08 UTC

- GET anônimo `/` via Cloudflare e HTTPS direto ao IP `2.25.146.62` retornaram HTTP 200 e o mesmo título `DoctorSale · MVP local (dados fictícios)`. Não havia `Strict-Transport-Security` em nenhuma resposta; a origem continua publicamente alcançável sem passar pelo Cloudflare.
- A CSP servida nos dois caminhos é `img-src 'self' data:`; o `frontend/nginx.conf` deste candidato usa `img-src 'self' data: blob:` e define HSTS com `max-age=31536000` no bloco principal e nas rotas de API/upload. O código candidato também configura `customer` no Compose EasyPanel. Isso comprova diferença entre os cabeçalhos versionados e os observados; não identifica a imagem, commit, regra Traefik/Cloudflare ou serviço que produziu a resposta. Causa precisa ser localizada no read-back pós-deploy/override.
- Relatório estático `CUSTOMER-SYNTHETIC-DATA-STATIC-REVIEW-20261217.md` descreve os guardas no candidate `5cc6346`; isso não muda a conclusão sobre o runtime público.
- Somente GET e leitura de arquivos versionados; sem login, formulário, banco/volume, controle do host ou alteração de serviço.

## Read-back público e sessão Orca · 2026-12-17 20:19–20:20 UTC

- Repeti GET anônimo `/` via edge e `/api/health/ready` via edge e origem `2.25.146.62`. Root retornou HTTP 200, título `DoctorSale · MVP local (dados fictícios)`, CSP `img-src 'self' data:` e sem HSTS. Readiness retornou `{"status":"ready","schema":"0058_dsp_campaign_permanent_gate"}` nos dois caminhos.
- A aba pública antiga do Orca carregou o login com os avisos Evaluation; os campos de organização, e-mail e senha estavam vazios. Não há sessão autenticada e nenhuma credencial/formulário foi usada. A auditoria visual autenticada segue sem pré-condição; mockup e host não alterados.
- Evidência somente leitura, commit candidato local `521fe94`; não identifica a imagem nem os dados do banco servidos.

## Guard de CSP no CI · 2026-12-17

- A leitura pública encontrou CSP sem `blob:` enquanto a aplicação usa `URL.createObjectURL` para prévias/downloads e a política candidata permite `blob:`.
- O smoke runtime existente em `tests/e2e/nginx-proxy-header-smoke.test.mjs` verificava HSTS e apenas duas diretivas CSP. Agora exige todas as diretivas versionadas, incluindo `img-src ... blob:` e `media-src ... blob:`, em root, `/api/` e rotas especiais de upload.
- Nenhum teste foi executado localmente nesta alteração; a CI automática do commit validará o guard. Isso verifica o container candidato, não substitui leitura da resposta após o deploy no edge/origin.
