# Plano de validação isolada e corte do primeiro cliente

**Estado:** plano local para revisão; nenhuma alteração remota autorizada ou executada.  
**Candidato verificado:** PR #1 OPEN/DRAFT, branch `codex/prod-readiness-local`; HEAD documental `af760491eec3e48a0aa935e8c5b28d49987c9a52`; commit de código candidato `693e8e5ee4903cb32be97873dc77bb56e0525f05`. CI HEAD push `49724603610` e PR `49724614350` passaram 5/5 jobs cada: backend/PostgreSQL, frontend, guardas Compose, secret scan, builds/scans OCI/SBOM e proxy smoke. `main` segue em `d5cd61570f767356c6ba91e914e8f789c7cc897e`. Isso não libera o PR, não muda gates comerciais/operacionais, não atualiza o serviço público e não autoriza corte.
**Última leitura pública:** 2026-12-16 02:16 UTC, somente GET sem autenticação: raiz HTTP/2 200/TLS, título `DoctorSale · MVP local (dados fictícios)`, `noindex`, CSP/nosniff/DENY/no-referrer e sem HSTS; readiness HTTP/2 200 `0058_dsp_campaign_permanent_gate`. Cloudflare Ray IDs: `a6aa33f799298933-GRU` (raiz) e `a6aa33fb7d341927-GRU` (readiness). O candidato local está em migration `0092`; digest/commit público não identificado. Ver relatório `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md` para histórico. Nenhum login ou escrita remota.
**Regra de proteção:** não modificar o projeto EasyPanel atual, seus containers, volumes, rotas, banco ou serviços de terceiros.

## Objetivo

Validar um candidato em um projeto EasyPanel independente, sem compartilhar banco ou arquivos com a instalação existente. Só considerar a rota pública do cliente após aceite dos gates funcionais, de segurança e privacidade. A rechecagem de 2026-12-16 02:16 UTC confirmou que a URL pública ainda serve página de avaliação `noindex` e schema `0058`; o candidato local tem migrations até `0092`. O domínio não é evidência do candidato.

## Estratégia isolada

1. Criar um projeto EasyPanel separado para o DoctorSale candidato, usando o Compose versionado e nome de projeto exclusivo. Não reutilizar nem renomear o projeto atual.
2. Manter volumes automaticamente prefixados pelo novo projeto. O candidato precisa ter volumes próprios para `pgdata` e `product_files`; não montar, copiar, apagar ou migrar os volumes existentes.
3. Configurar `DOCTORSALE_EASYPANEL_WEB_ALIAS=doctorsale_candidate_web`. O alias padrão continua `hermes_doctorsale_web`; a nova variável permite à rede overlay compartilhada resolver o serviço candidato sem colisão de nome.
4. Usar domínio de validação autorizado e exclusivo, `PUBLIC_ORIGIN` correspondente e HTTPS. O domínio atual permanece apontando para o serviço atual durante homologação. Nenhuma mudança de DNS ou de domínio será presumida.
5. Manter `COMPOSE_PROFILES` vazio no deploy normal. Executar bootstrap de cliente uma única vez apenas após confirmar organização (slug, nome e tipo), e-mail Master autorizado e segredo inicial. Remover variáveis/perfil de bootstrap após sucesso.
6. Segredos de banco, throttling e bootstrap devem ser distintos dos do projeto atual; não copiar valores de configuração do EasyPanel existente.

## Verificações de homologação

- `db` saudável; `migrate` termina com sucesso; `/healthz`, `/api/health/live` e `/api/health/ready` respondem pela rota `web`; schema corresponde à última migration do candidato.
- HTTPS válido, HSTS, CSP, cookies seguros, proxy/origin confiáveis e rate limit verificados no domínio de validação. A validação estática do Compose não prova estes comportamentos.
- Login inicial, redefinição/recuperação autorizada, sessão e encerramento; nenhuma conta padrão ou segredo temporário permanece.
- Jornadas de aceite do cliente definidas e executadas com dados sintéticos; não usar dados reais de pacientes nos testes ou registros de QA.
- Storage privado e antimalware precisam de fornecedor/configuração comercial, tratamento de falha, retenção, alertas e aceite; o adapter sintético não prova isso.
- Provedores reais só entram no escopo após identificar quais canais o cliente usará, obter autorização/contratos/credenciais e homologar os fluxos de consentimento e entrega.
- Revisão semântica de autorização dos 262 handlers HTTP (260 chamadas com verbo + um `app.route` de dois métodos), requisitos de privacidade/base legal/retenção e gaps de produto aprovados continuam gates antes de declarar 100% pronto. O verificador local segue retornando `semantic_authorization_reviewed:false`; nova recontagem AST detectou 262 handlers HTTP, sem substituí-lo.

## Corte e reversão

O corte do domínio do cliente será uma mudança separada, restrita ao serviço DoctorSale, após a homologação. Antes dela, fazer leitura de volta do alvo e das rotas no EasyPanel para identificar precisamente o serviço DoctorSale; confirmar que nenhum destino de outro projeto será alterado. A reversão consiste em restaurar somente a rota do domínio DoctorSale ao destino anterior. Não excluir o projeto, containers nem volumes anteriores durante ou após o corte.

## Bloqueios atuais

- A instrução expressa do usuário de não alterar o servidor continua vigente; portanto, criação do projeto candidato, bootstrap, mudança de rota ou deploy não foram executados.
- Não há domínio de validação, organização do primeiro cliente, tipo Saúde/Negócios, conta Master ou critérios de aceite identificados neste workspace.
- A revisão semântica global, a base legal/retention, fornecedores/storage comercial, provedores reais e gaps aprovados permanecem incompletos.
- PR #1 ainda está OPEN/DRAFT; sem merge, release ou deploy.

## Rechecagem pública de 2026-12-16

GET sem autenticação às 02:16 UTC: HTTP/2 200, título de avaliação, `noindex`, ausência de HSTS e readiness `0058`. Ver headers, Ray IDs e schema acima. Não houve sessão nem escrita remota. A comprovação externa da imagem/commit ativo e a homologação do GATE-04 continuam pendentes.

## Mudança local feita para viabilizar isolamento

O alias da rede overlay foi parametrizado com padrão compatível com o serviço atual; a variável `DOCTORSALE_EASYPANEL_WEB_ALIAS` aceita um alias exclusivo para um projeto paralelo. `sh deploy/easypanel/validate-compose.sh` e `git diff --check` passaram. A validação só renderiza a configuração e não cria recursos Docker.

### Bloqueio adicional · GATE-03 de login · 2026-12-16

`docs/qa/LOGIN-THROTTLE-CAPACITY-REVIEW-20261216.md` identifica que 10.000 chaves aleatórias podem saturar o limitador compartilhado; a resposta é 503 fail-closed para todos até varredura. Homologar limitação por origem no proxy confiável, impedir bypass direto ao origin e configurar observabilidade/alerta antes de aceitar login de cliente. Não confiar em IP de cabeçalho arbitrário e não mudar o proxy/servidor, dada a instrução vigente.

Read-back direto em 2026-12-16 04:57 UTC confirmou que o IP do servidor fornecido pelo usuário responde ao Host/SNI `doctorsale.com.br` com readiness `0058`; porta 80 redireciona para HTTPS. Portanto, um rate limit só na Cloudflare é contornável. Evidência `docs/qa/ORIGIN-DIRECT-READONLY-CHECK-20261216-0457UTC.md`. GATE-03 exige uma proteção no origin; nenhuma ACL, Nginx, firewall, painel, DNS ou serviço foi modificado.


## Reconciliação atual · 2026-12-16

- GitHub: PR #1 segue OPEN/DRAFT no HEAD documental `af760491eec3e48a0aa935e8c5b28d49987c9a52`; CI push `49724603610` e PR `49724614350` concluídos 5/5. `main` segue em `d5cd61570f767356c6ba91e914e8f789c7cc897e`.
- Evidência somente leitura direta ao IP `2.25.146.62`: o domínio responde fora da Cloudflare e readiness informa schema 0058; limiter só no edge pode ser contornado. Relatório `docs/qa/ORIGIN-DIRECT-READONLY-CHECK-20261216-0457UTC.md`.
- Permanecem gates: proteção no origin e limite/alerta homologados, imagem/commit servidos identificados, candidata validada em ambiente isolado autorizado, auditoria semântica dos 262 handlers, requisitos e escopo do cliente aprovados, base legal/transparência/retenção/fornecedor resolvidos, critérios de aceite e operação confirmados.
- Sem SSH, painel ou escrita no servidor/EasyPanel/DNS/banco/volumes, sem merge e sem deploy. Portanto primeiro cliente continua **NÃO LIBERADO**.
