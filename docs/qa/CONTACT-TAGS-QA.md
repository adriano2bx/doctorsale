# QA local · Tags permanentes de Contato

**Data:** 2026-12-07 (America/Sao_Paulo)  
**Escopo:** migration `0009_contact_tags.sql`, API e UI para CTT-17/29.  
**Ambiente:** PostgreSQL 16 descartável em tmpfs, API/Vite locais, migrations `0001–0009` e seed fictício `clinica-demo`/`clinica-qa`.  
**Dados:** somente organizações, usuários e contatos sintéticos; tag de QA sem informação pessoal.  
**Mockup:** `docs/references/DoctorSale_v2.6.1.html`, SHA-256 `beaf9f87514b13b221b534886a4855c9add21095c18bf81a8abf5027dc0351de` (inalterado).

## Resultado

- Migration cria associação tenant-scoped, RLS, permissões mínimas e FK composta que restringe o vínculo a tags `contact`.
- E2E focal `tests/e2e/contact-tags.test.mjs`: 1/1 aprovado na revalidação de 2026-12-07. Testa catálogo por tipo, `contact.write` + `contact.sensitive.read`, leitura negada/ocultada para Consulta, rejeição de outro tipo, isolamento entre organizações, persistência no card, preservação de vínculo após inativação e IDs repetidos.
- UI: lista de tags permanentes no card, botão de inclusão à esquerda dos chips, seleção e salvamento. Criação/associação feita no browser; mensagem pós-salvamento “Tags do contato atualizadas.”
- Viewports: 1600×900 e 760×800; console sem erros. Capturas em `artifacts/qa/2026-12-07-contact-tags-visual/`.
- Backend build + suite unitária 17/17 e frontend build aprovados; a revalidação final aplicou `0001–0009` em PostgreSQL descartável e repetiu o E2E 1/1 após o gate de `contact.sensitive.read`. Stack temporário encerrado e segredos de QA removidos. Compose principal saudável, schema 0003 e sem migração 0009 aplicada.

## Capturas

| Arquivo | SHA-256 |
|---|---|
| `screenshots/contact-tags-1600x900.png` | `6c91a79211e6164856ab670e30400497a315b072859a8a55416725d5b50f2ab7` |
| `screenshots/contact-tags-760x800.png` | `8a89bbc21b1e6c92750ba573479955c55586983881a3ef044907dc8f1d329413` |

## Limites

- Permissão por tipo de aplicação continua marcada como proposta; não foi criada uma permissão nova. A escrita usa as permissões existentes `contact.write` e `contact.sensitive.read`.
- Os rótulos podem codificar convênio (exemplo expresso em CTT-17); leitura do catálogo, leitura no card e alteração de vínculo também exigem `contact.sensitive.read` para não expor esse dado a Consulta.
- Tags profissionais (CTT-28) e associação no cabeçalho de Conversas não foram incluídas nesta fatia; permanecem no roadmap.
