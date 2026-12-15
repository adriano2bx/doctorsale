# Revisão de autorização do módulo Flows · 2026-12-14

## Escopo revisado

Leitura estática dos handlers de `backend/src/flows.ts`, auxiliares de autorização/visibilidade e requisitos FLW/PRM nos documentos do produto. Não é revisão independente, teste de penetração ou homologação. Nenhum código, permissão ou dado foi alterado nesta revisão.

## Controles confirmados no código

- Rotas de configuração exigem `flow.config.manage`; operações de dados exigem sessão e a permissão nominal específica (`flow.view`, `flow.create`, `flow.task.manage`, entre outras). `need()` rejeita chaves indisponíveis no catálogo, inclusive grants legados.
- As permissões propostas `flow.view_global`, `flow.edit`, `flow.assign`, `flow.move`, `flow.close`, `flow.task.assign` e `flow.value.view` estão indisponíveis; as rotas chamam `need()` antes de executar a ação. A leitura global também é filtrada por `widestScope`/`requestedScope`, e resumos omitem valores sem a permissão correspondente.
- Consultas de Flows são filtradas por organização e escopo (`mine`, grupo Equipe ou global apenas se permitido). Vínculos de contato/empresa exigem `contact.read` e verificam visibilidade do registro antes de responder, evitando oráculo de existência.
- Alterações por ID usam `lockFlow()` com tenant e visibilidade. Tarefas vinculadas limitam leitura/mutação à atribuição ao ator e à visibilidade do Flow. Itens de checklist usam atribuição atual ao destinatário; notificações limitam a consulta e a baixa ao destinatário e mascaram título de Flow fora do escopo.
- Valores de oportunidade só são aceitos/expostos se `flow.value.view` estiver efetiva. Timeline só inclui ID de conversa quando o ator pode abrir essa conversa.

## Conflitos e pendências que impedem fechar esta família

1. A REC marca FLW-13 “Editar flow” como Validado, mas a matriz de permissões da PROP marca `flow.edit` como sugestão; o código mantém essa chave indisponível. Assim, o requisito aprovado não está disponível para um perfil de cliente. Não alterei o rótulo nem habilitei a sugestão.
2. O caminho manual de movimentação/encerramento depende de `flow.move`/`flow.close`, também sugestões indisponíveis. A regra automática por encerramento/tag não cobre a movimentação normal exigida pelo uso de Flows.
3. FLW-15 especifica conteúdo de tarefas com dados de contato/Flow; o endpoint atual de tarefas devolve tarefa e Flow visível, mas não demonstra todos os campos/ações do requisito. A revisão semântica de campos derivados continua parcial.
4. A lógica de escopo foi lida estaticamente nesta fatia. Não executei testes por perfil nesta rodada nem validei a matriz de uma empresa concreta; os relatórios anteriores de Flows cobrem cenários focais, não a matriz integral.

## Conclusão desta fatia

Não encontrei, nesta leitura, um bypass evidente dos gates implementados nas rotas examinadas. Isso não demonstra correção completa das autorizações. O módulo permanece **PARCIAL** e o checker global `semantic_authorization_reviewed` deve continuar `false`. Fechar os itens 1–3 requer decisão explícita sobre a divergência de requisito/permissão e validação dos campos/escopos do cliente; esta auditoria não converte sugestões em requisitos.

### Adendo 2026-12-15 · fluxo CONV-32

Uma leitura posterior de `GET /api/conversations/:id/close-flow-preview` e `POST /api/conversations/:id/close` encontrou bypass fora do escopo original: a prévia listava todas as etapas/usuários e o fechamento aceitava etapa/responsável arbitrários sem `flow.move`/`flow.assign`. Corrigido com valores fixos pela regra e HTTP 403 para overrides; regressões API 2/2 e Chrome 3/3. Detalhes em `docs/qa/CONV32-FLOW-ASSIGNMENT-AUTH-REVIEW-20261215.md`. A conclusão acima aplica-se somente às rotas e recortes então examinados; a revisão semântica global permanece incompleta.
