# DoctorSale

Plataforma de vendas e atendimento para clínicas e hospitais, além de empresas B2C e B2B. A definição funcional de referência está nos documentos importados abaixo; implementação e escolha de stack ainda não começaram.

## Mapa

- `PROJECT_STATE.md` — identidade, estado, riscos e handoff.
- `TRACKING.md` — reconciliação operacional e próximas decisões.
- `AGENTS.md` — limites e regras de execução do projeto.
- `docs/product/recursos-e-configuracoes.md` — inventário funcional por módulo (doc11).
- `docs/product/proposta-configuracoes-e-permissoes.md` — proposta/decisões de configuração e permissionamento.
- `docs/references/DoctorSale_v2.6.1.html` — mockup autônomo de referência, preservado byte a byte.
- `docs/references/manifest.json` — proveniência e SHA-256 dos arquivos de origem.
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
