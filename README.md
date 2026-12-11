# DoctorSale

Plataforma de vendas e atendimento para clínicas e hospitais, além de empresas B2C e B2B. A definição funcional de referência está nos documentos importados abaixo.

**Estado atual:** existe um **MVP local de Saúde com dados sintéticos** (frontend React/Vite, API Fastify, PostgreSQL 16 e Docker Compose), que cobre um recorte do atendimento: fila, aceite, mensagens em canal simulado, contato, requisição manual e encerramento com motivo. Não é um produto de produção. A stack do MVP local é uma escolha de ambiente local, não uma decisão de produção aprovada; os requisitos cobertos e os pendentes estão na seção "MVP local" abaixo.

## Mapa

- `PROJECT_STATE.md` — identidade, estado, riscos e handoff.
- `TRACKING.md` — reconciliação operacional e próximas decisões.
- `AGENTS.md` — limites e regras de execução do projeto.
- `docs/product/recursos-e-configuracoes.md` — inventário funcional por módulo (doc11).
- `docs/product/proposta-configuracoes-e-permissoes.md` — proposta/decisões de configuração e permissionamento.
- `docs/references/DoctorSale_v2.6.1.html` — mockup autônomo de referência, preservado byte a byte.
- `docs/references/manifest.json` — proveniência e SHA-256 dos arquivos de origem.
- `compose.yaml`, `.env.example`, `.dockerignore` — runtime local sintético do MVP; projeto, porta e volume exigem valores explícitos.
- `backend/` — API Fastify, migrações SQL versionadas e seed sintético.
- `frontend/` — SPA React/Vite e configuração do nginx de mesma origem.
- `scripts/` — geração de segredos locais, verificação repetível de QA (`verify-local.sh`) e testes negativos dos guardas (`test-release-guards.sh`).
- `tests/e2e/` — testes de jornada, isolamento, concorrência e persistência contra a porta pública.
- `docs/architecture/` — plano histórico do MVP local (`MVP-LOCAL-PLAN.md`) e decisões locais (`MVP-LOCAL-DECISIONS.md`).
- `docs/contracts/MVP-LOCAL-HTTP.md` — contrato HTTP local da API.
- `docs/contracts/HANDOFF-EXTERNO.md` — contrato de handoff para execução delegada.

## Git e rastreamento

- GitHub: [adriano2bx/doctorsale](https://github.com/adriano2bx/doctorsale), privado.
- Orca: repo `6e58f124-6b7f-4d3d-8e1d-987796a676c4`.
- Jira: N/A por decisão da direção.
- Organização GitHub não tinha um repositório-template marcado como template; esta base segue o padrão de diretórios do portfólio e preserva as fontes fornecidas.

## Validação segura

```bash
git status --short --branch
git remote -v
sha256sum -c docs/references/SHA256SUMS
```

## MVP local (dados sintéticos)

Ambiente local de demonstração do atendimento de Saúde. **Todos os dados são fictícios**; domínio `.example.test`, telefones e CPF inventados (o CPF é inválido por desenho).

**Atenção: o volume principal `doctorsale-mvp-pgdata` existe, mas seu conteúdo, schema e histórico de migrations não foram verificados após o incidente Compose de 2026-12-09. Não execute `docker compose up`, `down`, `restart`, `migrate` ou `scripts/verify-local.sh` contra o stack principal até concluir reconciliação read-only e aprovar janela de manutenção.** O Compose foi alterado para falhar se projeto, porta ou volume não forem informados, reduzindo o risco de reutilização acidental.

Para QA local isolado, `scripts/verify-local.sh` escolhe projeto, volumes (banco e arquivos de Produtos), porta e imagens separados e executa migrations, seed sintética, E2E e reinícios apenas nesse QA. Ele não remove o volume de QA ao terminar; confirme que seus nomes não colidem com outro ambiente e que não há sessão ativa antes de executá-lo. Não use em produção ou com dados reais.

O formato para configurar um runtime local descartável (não produção) é:

```sh
cp .env.example .env
# Preencha DOCTORSALE_COMPOSE_PROJECT, DOCTORSALE_WEB_PORT, DOCTORSALE_PGDATA_VOLUME,
# DOCTORSALE_PRODUCT_FILES_VOLUME, DOCTORSALE_API_IMAGE e DOCTORSALE_WEB_IMAGE com valores exclusivos para um ambiente descartável.
# Os nomes de todas as variáveis estão na seção "Variáveis" abaixo.
# Não use o volume principal.
scripts/local-secrets.sh
docker compose up -d --build --wait
docker compose ps
```

O Compose é um MVP local com canal simulado, não um ambiente de produção. Não há valor de acesso ou senha de demonstração confirmado para esta retomada; consulte a configuração local sem revelar segredos.

### Variáveis

| Variável | Onde | Obrigatória | Uso |
|---|---|---|---|
| `DOCTORSALE_COMPOSE_PROJECT` | `.env` da raiz | Sim | Nome do projeto Compose local ou de QA; não pode ser o do stack principal. |
| `DOCTORSALE_WEB_PORT` | `.env` da raiz | Sim | Porta do `web` no host (no QA, somente loopback). |
| `DOCTORSALE_PGDATA_VOLUME` | `.env` da raiz | Sim | Volume do PostgreSQL; exclusivo, nunca `doctorsale-mvp-pgdata`. |
| `DOCTORSALE_PRODUCT_FILES_VOLUME` | `.env` da raiz | Sim | Volume dos bytes de arquivos de Produtos, montado só na API; exclusivo e distinto do volume de banco. |
| `DOCTORSALE_API_IMAGE`, `DOCTORSALE_WEB_IMAGE` | `.env` da raiz | Sim | Nomes das imagens locais da API e do `web`. |
| `DOCTORSALE_QA_PROJECT` | ambiente de `verify-local.sh` | Não (padrão `doctorsale-verify`) | Projeto Compose do QA. |
| `DOCTORSALE_QA_PGDATA_VOLUME` | ambiente de `verify-local.sh` | Não (padrão `doctorsale-verify-pgdata`) | Volume de banco do QA. |
| `DOCTORSALE_QA_PRODUCT_FILES_VOLUME` | ambiente de `verify-local.sh` | Não (padrão `doctorsale-verify-product-files`) | Volume de arquivos do QA; não pode ser igual ao de banco nem começar com `doctorsale-mvp`. |
| `DOCTORSALE_QA_PORT` | ambiente de `verify-local.sh` | Não (padrão `18280`) | Porta de loopback do QA; `18080` é recusada. |

O `verify-local.sh` passa ao Compose, por conta própria, as variáveis `DOCTORSALE_COMPOSE_PROJECT`, `DOCTORSALE_WEB_PORT`, `DOCTORSALE_PGDATA_VOLUME`, `DOCTORSALE_PRODUCT_FILES_VOLUME`, `DOCTORSALE_API_IMAGE` e `DOCTORSALE_WEB_IMAGE`. Não as preencha à mão para o QA. Os segredos são gerados em `secrets/` por `scripts/local-secrets.sh` (`postgres_password`, `db_migrator_password`, `db_app_password`, `seed_password`, `login_throttle_key`); os valores nunca são impressos.

Reset de banco de QA (`backend/scripts/init-qa-db.js`, fora do fluxo oficial): `QA_DB_HOST`, `QA_DB_PORT`, `QA_DB_NAME`, `QA_DB_ADMIN_USER`, `QA_DB_ADMIN_PASSWORD_FILE`, `QA_DB_CONFIRM` (texto exato `DROP:<banco>@<host>:<porta>`) e `QA_DB_DRY_RUN` (opcional, só mostra o plano). Sem todas as variáveis obrigatórias, o script recusa antes de conectar.

Pacote EasyPanel (somente nomes; valores ficam no painel, ver `deploy/easypanel/GUIA-EASYPANEL.md`): obrigatórias `PUBLIC_ORIGIN`, `DOCTORSALE_POSTGRES_PASSWORD`, `DOCTORSALE_DB_MIGRATOR_PASSWORD`, `DOCTORSALE_DB_APP_PASSWORD` e `DOCTORSALE_LOGIN_THROTTLE_KEY`; do bootstrap de avaliação, `DOCTORSALE_BOOTSTRAP_PASSWORD` (aba secreta), `DOCTORSALE_BOOTSTRAP_ADMIN_EMAIL`, `DOCTORSALE_BOOTSTRAP_CONFIRM` e `COMPOSE_PROFILES`, que devem ser removidas depois do sucesso. Não há variável de seed neste pacote.

Validações sem subir containers: `sh scripts/test-release-guards.sh` (guardas de QA) e `sh deploy/easypanel/validate-compose.sh` (Compose do EasyPanel; exige Docker Compose v2 local).

### Histórico do handoff da raiz canônica

O handoff de 2026-12-04 registrou um Compose compartilhado e o volume `doctorsale-mvp-pgdata`. Essa informação é histórica, não prova que o stack esteja ativo, que o conteúdo seja sintético ou que o schema esteja íntegro. Não iniciar ou parar recursos com base nesse handoff; a reconciliação do ambiente segue pendente.

Contrato HTTP: `docs/contracts/MVP-LOCAL-HTTP.md`. Decisões locais e desvios: `docs/architecture/MVP-LOCAL-DECISIONS.md`. Plano histórico: `docs/architecture/MVP-LOCAL-PLAN.md`.

### Cobertura parcial (preservar status da fonte)
| Requisito | Status na fonte | Neste MVP |
|---|---|---|
| CONV-01 Logar e deslogar | Validado | Parcial: sem ramal SIP e sem 2FA |
| CONV-04 Aceitar | Validado | Total |
| CONV-05 Protocolo aberto único por contato | Validado | Total (índice único e teste de corrida) |
| CONV-35 Requisição | Validado | Parcial: manual; sem OCR, sem validação TUSS/cobertura, sem preferências de agenda, sem Flow |
| CONV-37 Histórico | Validado | Parcial: timeline e índice, sem busca |
| CONV-38 Encerrar | Validado | Parcial: motivo obrigatório; sem tag de conversão |
| CONV-44 Editar e Salvar requisição | Aplicado (v2.1.0) | Aplicado no MVP com versão e prevenção de sobrescrita |
| CTT-03, 06, 08, 09, 10, 26 | Validado | Parcial: nascimento, gerente inicial, observações e histórico de alterações CTT-26 estão implementados; observações e campos sensíveis do histórico exigem `contact.sensitive.read`. CTT-26 registra somente nomes dos campos via PATCH, ator e horário, sem valores. CTT-10 tem subfatia Saúde; peso/altura continuam pendentes em P-12; demais seções CTT-08 continuam abertas |
| CTT-14 Consentimento promocional | Validado | Registro local manual, opt-in e revogável, com canal, ator e histórico append-only; captura automática e campanhas não implementadas |
| CTT-16 Status automático | Validado | Implementação local configurável por organização, sem default; atividade agendada ainda não integra o cálculo |
| CTT-20 Linha do tempo do contato | Validado | Parcial: conversas visíveis, status, primeiro contato e atividades com filtros; protocolo e fontes de E-mails/Flows/Agenda seguem pendentes; timeline de empresa CTT-23 agrega atividades locais dos contatos vinculados com paginação por cursor |
| CTT-21 Atividades no contato | Validado | Registro realizado e programação com lembrete interno persistente ao responsável; conclusão manual; automações por canal e integração com CTT-16 continuam fora desta fatia |
| CONV-24 Respostas rápidas da empresa | Validado | Compartilhadas e filtradas por fila; busca/atalho `/`; `{nome}` preenchido; `{protocolo}` mantido para revisão até definição do identificador |
| CONV-25 Minhas respostas rápidas | Validado | CRUD pessoal por usuário e inserção no rascunho; biblioteca separada da empresa |
| CONV-26 Responder um item marcado | Validado | Agente e contato do canal simulado podem citar mensagem anterior; citação persistida e limitada à mesma conversa; suporte real depende do provedor |
| CONV-27 Status de leitura e entrega | Validado | Status local persistente, progressivo, com horários e retry após falha; somente no canal simulado, sem confirmação real do provedor |
| PRM-R1, R2, R4 | ✔ pedido | Implementado |
| PRM-R10 | Aprovado (conceito, C-15) | Implementado com permissão própria |
| PRM-R5 a R9, R11 | ➕ proposta | Não implementado no MVP, exceto o efeito de R5 na busca e no histórico |
| REQ-SAÚDE triagem e indicadores | Conceito registrado; MK-21 pendente | Fora do MVP. Itens exibidos com "Não validado no MVP" |
| ORG-TIPO | Conceito registrado | Tipo `negocios` reconhecido no modelo; sem fluxo de Negócios |

### Limites conhecidos
- Sem Copilot, OCR, canais reais, PABX, Agenda, Flows, Listas, Disparos, Dashboards, Negócios.
- Sem 2FA nem recuperação de senha.
- O caminho `sensitiveHidden` é exercido pelo perfil Supervisão. Perfil `consulta` não enxerga atendimento alheio, então o 404 é o comportamento esperado.
- Limite de login em memória por processo.
- O perfil Supervisão é sugestão da proposta, não requisito aprovado.

## Pacote EasyPanel (avaliação)

Compose separado do MVP local, para instalar a versão atual como serviço Compose no EasyPanel, apenas com dados sintéticos. Não é produção. Guia: [`deploy/easypanel/GUIA-EASYPANEL.md`](deploy/easypanel/GUIA-EASYPANEL.md). Limites e bloqueios: [`docs/readiness/2026-12-10-easypanel-package.md`](docs/readiness/2026-12-10-easypanel-package.md).
