# CTT-02 · visualização Lista / Cards

**Status:** fatia implementada; QA API e inspeção visual aprovados. Requisito CTT-02 continua parcial porque foto e selo Telegram ainda não têm fonte de dados confirmada na busca.
**Data:** 2026-12-07 (America/Sao_Paulo).
**Orca:** implementação Task `task_f8408eb9f9c6` / Dispatch `ctx_b0fbed82840b`; API E2E Task `task_bcab6d414018` / Dispatch `ctx_15e4afcd6eb7`.

## Resultado

- Contatos alterna entre tabela e cards responsivos; os dois modos usam a mesma busca e abrem o cadastro completo. Campos exibidos: nome, celular mascarado, status, origem, relacionamento, gerente, empresa e convênio sob Saúde + `contact.sensitive.read`.
- A inspeção de capturas desktop (1440×900) e mobile (390×844) confirmou alternância e ausência de overflow horizontal nesses viewports. Capturas de origem: `artifacts/qa/2026-12-07-ctt02-contact-views/`.
- `tests/e2e/contact-search-views-api.test.mjs`: **2/2 aprovados**, 0 falhas, 0 skips, contra API e PostgreSQL descartáveis. O convênio só aparece para Saúde com permissão sensível; a chave/valor não aparece sem permissão nem em Negócios.
- Migrations 0001–0030 + seed sintético no DB descartável, backend atualizado compilado com `tsc` local, API em `127.0.0.1:18381`. Containers/rede/secrets temporários removidos. Compose principal e porta 18080 permaneceram inalterados.
- Evidência da execução: [manifesto](../../artifacts/qa/2026-12-07-ctt02-contact-search-run-8c06d8510992/manifest.md), [saída focal](../../artifacts/qa/2026-12-07-ctt02-contact-search-run-8c06d8510992/reports/e2e.txt) e [aplicação de migrations/seed](../../artifacts/qa/2026-12-07-ctt02-contact-search-run-8c06d8510992/reports/migrate.txt).

## Limites e lacunas

- O cartão usa iniciais, pois a busca ainda não oferece imagem; o selo Telegram não é mostrado porque não há campo/fonte confirmado no payload. Não inventar fonte nem copiar dados do HTML de demonstração para contatos reais.
- O app mantém o cadastro completo em um painel lateral dividido e persistente; o HTML abre um drawer de 840 px sobre a lista, com fechar/Cancelar/Salvar/Escape. Nas capturas desktop, o campo Relacionamento fica visualmente comprimido e colado ao valor; o detalhe mobile não foi capturado porque a navegação atual não abre o card em overlay. A direção anterior do usuário pediu explicitamente seguir o HTML; isso será tratado em uma fatia visual após a paginação que está em andamento. Revisão estática independente: `/tmp/claude-1000/s/488380469627/scratchpad/ctt-contact-visual-review.md`.
- CTT-01 ainda pede foto e selo Telegram, coluna de ações diretas e ícone de card completo, além de ordenação e paginação/rolagem para bases maiores. O toggle Lista/Cards não fecha essas lacunas.
- Escopo por gerente/grupo para Contatos está descrito em proposta e não tem semântica aprovada. Busca/card continuam tenant-scoped com `contact.read`; não foi implementada uma restrição inferida.
- Teste da API não valida todos os filtros/variantes nem capacidade/performance para bases grandes. As capturas são inspeção visual local, não aceite visual final de produto.

## Atualização visual e funcional · 2026-12-08

A descrição acima sobre painel persistente e drawer ainda a implementar era uma observação do estado anterior e foi supersedida. A UI atual abre um drawer de 840 px sobre a lista, sem véu; a lista permanece interativa e selecionar outro contato troca o cadastro aberto. O fluxo de Cancelar/Escape/X, edição, PATCH positivo, refetch dos resultados após renomear e filtro que remove um nome que já não corresponde foram cobertos por UI sintética. Capturas revisadas em `artifacts/qa/2026-12-08-ctt02-contact-drawer-run-8c06d8510992-r2/` e `...-r3/`; testes 6/6, resiliência 10/10, views 2/2; typecheck/build aprovados e hashes conferidos.

O drawer permanece parcial: as ações Iniciar conversa, Ligar e Criar Flow continuam desabilitadas até haver fluxos funcionais; foto e selo Telegram não têm fonte de dados aprovada. As capturas não equivalem a aceite visual final/pixel a pixel; não houve leitor de tela nem captura do formulário móvel em edição.
