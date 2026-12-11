# DoctorSale

> **Estado:** pacote de avaliação privado, publicado em `main`. **Não está liberado para produção.** A validação local usa dados sintéticos e não substitui a validação operacional, regulatória e de segurança do ambiente real.

DoctorSale é uma plataforma em desenvolvimento para vendas e atendimento em Saúde e Negócios. A especificação funcional e o mockup fornecidos são as referências de produto; propostas e pendências mantêm seus rótulos e não são tratadas como requisitos aprovados.

## Comece por aqui

1. [Estado verificado e próximos gates](PROJECT_STATE.md)
2. [Rastreamento do trabalho](TRACKING.md)
3. [Roadmap de prontidão](docs/architecture/PRODUCTION-READINESS-ROADMAP.md)
4. [Mapa de lacunas por módulo](docs/qa/PRODUCTION-READINESS-GAP-MAP.md)
5. [Guia do pacote de avaliação EasyPanel](deploy/easypanel/GUIA-EASYPANEL.md)
6. [Limites e resultados de verificação do pacote EasyPanel](docs/readiness/2026-12-10-easypanel-package.md)
7. [Validação do caminho GitHub → Docker → Compose](docs/readiness/2026-12-11-easypanel-github-validation.md)
8. [Índice das evidências locais de QA](docs/qa/EVIDENCIAS-LOCAIS.md)

Os documentos normativos de produto são [`recursos-e-configuracoes.md`](docs/product/recursos-e-configuracoes.md) e [`proposta-configuracoes-e-permissoes.md`](docs/product/proposta-configuracoes-e-permissoes.md). O arquivo [`DoctorSale_v2.6.1.html`](docs/references/DoctorSale_v2.6.1.html) é o mockup de referência preservado byte a byte; não é a aplicação implantada.

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `backend/` | API Fastify, migrations PostgreSQL, configuração e testes de unidade/integração |
| `frontend/` | SPA React/Vite, configuração de proxy e build Nginx |
| `deploy/easypanel/` | Compose e guia de instalação **para avaliação** |
| `scripts/` | Verificação QA isolada, geração de segredos sintéticos e guardas de release |
| `tests/e2e/` | Jornadas E2E, integração entre módulos, segurança e persistência |
| `docs/product/` | Requisitos e propostas de produto fornecidos |
| `docs/contracts/` | Contratos HTTP e contratos locais de módulos |
| `docs/qa/` | Resultados resumidos, cobertura e mapa de lacunas |
| `docs/readiness/` | Avaliações de release, gates e evidências associadas |
| `docs/architecture/` | Decisões e roadmap da arquitetura local e da prontidão |
| `artifacts/` | Evidências aprovadas e registros internos de coordenação; evidências QA brutas ficam locais |

## Verificação local segura

Ambiente principal depende de Node.js 22 e Docker Compose. Para repetir a suíte integrada, use somente os nomes, volumes e portas isolados que o script valida:

```bash
git status --short --branch
sha256sum -c docs/references/SHA256SUMS
bash scripts/test-release-guards.sh
bash scripts/verify-local.sh
```

`verify-local.sh` cria uma pilha de QA separada com banco e arquivos sintéticos. Ela pode permanecer em execução ao terminar; revise os nomes e os containers antes de limpar recursos. **Nunca use o Compose local ou a rotina de QA contra dados de pacientes, clientes ou o volume principal** `doctorsale-mvp-pgdata`. Consulte [`AGENTS.md`](AGENTS.md) antes de editar, delegar ou executar tarefas.

As evidências completas em `artifacts/qa/` são locais e não entram no Git por padrão. Os resumos sanitizados e limites estão em `docs/qa/` e `docs/readiness/`. Não inclua segredos, logs com valores de ambiente nem dados reais em commits ou issues.

## Pacote EasyPanel

O diretório `deploy/easypanel/` contém uma configuração separada do Compose local. Ela serve para revisão e avaliação com dados sintéticos. A instalação real no EasyPanel, domínio/TLS, backup/restauração, integrações, requisitos organizacionais de privacidade e operação com usuários reais **não foram certificados**. Não conecte dados reais nem trate este pacote como produção.

## Contribuir

Leia [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md) e `AGENTS.md`. Preserve o mockup e as decisões de produto; mantenha mudanças rastreáveis; não instale dependências nem altere arquitetura, APIs ou integrações sem uma ordem de trabalho específica.
