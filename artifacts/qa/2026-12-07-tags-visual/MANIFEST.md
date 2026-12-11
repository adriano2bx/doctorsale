# Evidência visual · Configurações › Tags

- Captura: 2026-12-07, America/Sao_Paulo
- Código: HEAD `df75e95962545d382905c2c448c2264950f9cf36`; alterações locais sem commit
- Viewports: 1600×900 e 760×800 CSS px
- Ambiente: Vite local + API local + PostgreSQL 16 descartável em tmpfs; migration 0008 aplicada somente no banco descartável
- Conta/dados: seed demonstrativo fictício `clinica-demo`; criada a tag sintética “Tag visual QA” pela interface para validar persistência/renderização
- Resultado: criação 201, listagem 200; network sem falha e console vazio. Runtime principal saudável, schema 0003, sem alteração
- Limite: tags de Flow e de conversão não foram criadas; aplicação de tags por tipo continua pendente; a barra de módulos permite rolagem horizontal em viewport estreito

## Capturas

| Arquivo | SHA-256 |
|---|---|
| `screenshots/tags-1600x900.png` | `1487966c5caa82f3edc5eb8d717e6cdf651850e385f26ca4df395d4bb7c00a41` |
| `screenshots/tags-760x800.png` | `f068ee51c672026b3f365af450c5f19eea9c374f4fd6b1eccf9cf968dc38d575` |
