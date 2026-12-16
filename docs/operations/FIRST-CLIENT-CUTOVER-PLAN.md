# Plano de validação isolada e corte do primeiro cliente

**Estado:** plano local para revisão; nenhuma alteração remota autorizada ou executada.  
**Candidato verificado:** PR #1, branch `codex/prod-readiness-local`; HEAD documental `3820bb8`, última mudança de código `c515c3d`. CI do código `c515c3d`: push `49695115861` e PR `49695123334`, ambos passaram 5/5 jobs: backend Node 22/PostgreSQL 16, frontend, secret scan, Compose guards e build/scan OCI/SBOM. O commit documental `3820bb8` registra essas evidências e não altera código/imagens. O PR continua OPEN/DRAFT.
**Trabalho local subsequente:** o commit `7ffa7e3` corrige a corrida entre associação de categoria e inativação de design; CI push `49696645736` e PR `49696652846` passaram 5/5 jobs cada, incluindo backend PostgreSQL 16. Isso não muda os gates comerciais/operacionais, não atualiza o serviço público e não autoriza corte.
**Última leitura pública:** às 01:57 UTC de 2026-12-16, raiz ainda servia página de avaliação `noindex` e readiness `0058`, HSTS ausente; candidato local segue `0092`. Ver `docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md`. Nenhum acesso autenticado ou escrita.
**Regra de proteção:** não modificar o projeto EasyPanel atual, seus containers, volumes, rotas, banco ou serviços de terceiros.

## Objetivo

Validar um candidato em um projeto EasyPanel independente, sem compartilhar banco ou arquivos com a instalação existente. Só considerar a rota pública do cliente após aceite dos gates funcionais, de segurança e privacidade. A rechecagem de 2026-12-16 confirmou que a URL pública ainda serve a página de avaliação e schema `0058`; o candidato local tem migrations até `0092`. O domínio não é evidência do candidato.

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
- Revisão semântica de autorização dos 260 registros, requisitos de privacidade/base legal/retenção e gaps de produto aprovados continuam gates antes de declarar 100% pronto.

## Corte e reversão

O corte do domínio do cliente será uma mudança separada, restrita ao serviço DoctorSale, após a homologação. Antes dela, fazer leitura de volta do alvo e das rotas no EasyPanel para identificar precisamente o serviço DoctorSale; confirmar que nenhum destino de outro projeto será alterado. A reversão consiste em restaurar somente a rota do domínio DoctorSale ao destino anterior. Não excluir o projeto, containers nem volumes anteriores durante ou após o corte.

## Bloqueios atuais

- A instrução expressa do usuário de não alterar o servidor continua vigente; portanto, criação do projeto candidato, bootstrap, mudança de rota ou deploy não foram executados.
- Não há domínio de validação, organização do primeiro cliente, tipo Saúde/Negócios, conta Master ou critérios de aceite identificados neste workspace.
- A revisão semântica global, a base legal/retention, fornecedores/storage comercial, provedores reais e gaps aprovados permanecem incompletos.
- PR #1 ainda está OPEN/DRAFT; sem merge, release ou deploy.

## Rechecagem pública de 2026-12-16

`docs/qa/PUBLIC-ORIGIN-READONLY-CHECK-20261216.md` registra HTTP/2 200, TLS validado, título de avaliação, `noindex`, ausência de HSTS e readiness `0058`. Não houve sessão nem escrita remota. A comprovação externa da imagem/commit ativo e a homologação do GATE-04 continuam pendentes.

## Mudança local feita para viabilizar isolamento

O alias da rede overlay foi parametrizado com padrão compatível com o serviço atual; a variável `DOCTORSALE_EASYPANEL_WEB_ALIAS` aceita um alias exclusivo para um projeto paralelo. `sh deploy/easypanel/validate-compose.sh` e `git diff --check` passaram. A validação só renderiza a configuração e não cria recursos Docker.
