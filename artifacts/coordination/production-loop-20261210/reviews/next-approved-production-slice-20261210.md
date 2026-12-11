# Próxima fatia aprovada de prontidão local · DoctorSale · 2026-12-10

> Revisão read-only (task `task_5a2d4ce39f1a`). Nenhum produto, código, teste, estado, tracking ou catálogo foi alterado. Não houve execução de testes, instalação, deploy, commit ou integração. Rótulos REC (`docs/product/recursos-e-configuracoes.md`) e PROP (`docs/product/proposta-configuracoes-e-permissoes.md`) são preservados como estão na fonte.

## 1. Decisão

**Recomendação única: CONV-12 · "Transferir conversa para pendente" (aba Pendentes), em implementação local sintética, sem envio externo.**

- Status na fonte: **Validado** (REC §1, `recursos-e-configuracoes.md:71-78`; detalhe em `:479-484`).
- Classificação no mapa de lacunas: **AUSENTE** (`docs/qa/PRODUCTION-READINESS-GAP-MAP.md:78`).
- Evidência de ausência, confirmada nesta revisão:
  - `backend/migrations/0001_schema.sql:111`: `status IN ('fila', 'em_atendimento', 'encerrada')`; nenhuma migration posterior adiciona `pendente`.
  - `frontend/src/App.tsx:27`: comentário "Não há opção de envio para pendentes (CONV-12 ainda não existe)".
  - `frontend/src/Atendimento.tsx:5-6`: abas só `entrada`, `minhas`, `encerrados`.
  - Nenhuma tarefa ativa no TRACKING cobre CONV-12 (busca por "CONV-12" e "pendentes" no TRACKING).
- Não é proposta: o comportamento vem integralmente do bloco validado de REC. Nenhum item ➕ de PROP é promovido.

### Por que esta fatia e não as outras candidatas

| Candidata | Situação | Motivo de não escolher |
|---|---|---|
| **CONV-12 Pendentes** | Validado, AUSENTE, sem gate externo | **Escolhida.** Único estado operacional do atendimento que falta no modelo; destrava CONV-06/07 (Inativos), CONV-13 e a fila de pendências. |
| CONV-06/07 Inativos e agente inativo | Validado, AUSENTE | Prazo de inatividade e tempo de alerta são valores de configuração ainda não fixados (REC `:1310-1311`, "Configurações"). Implementar sem o valor é inventar regra. |
| CONV-40 Encerrar em lote | Validado, AUSENTE | Depende de permissão ausente (BL-01); a fonte também deixa "confirmação de Encerrar selecionadas" a conferir na tela (REC `:1547`). |
| LST / DSP (`LST-01..15`, `DSP-01..12`) | Mapa diz AUSENTE, **mas está desatualizado** | Já há código local: migrations `0036`, `0037`, `0039`, `0044`; `backend/src/dsp-lst.ts`; aceites em TRACKING (LST paginação, LST-05, DSP-03). Reclassificar antes de priorizar. |
| Templates (REC §9 item 5, `:1606`) | Validado, AUSENTE | Aprovação de template por número é BL-08 (externo). Catálogo local seria útil, mas um campo de "status de aprovação" local corre risco de parecer aprovação real. Fica para decisão posterior. |
| PRD-05 arquivos de produto | Em andamento | Já há task `task_bcc7222f3d21` (TRACKING `:245`, `:769`). Não duplicar. |
| Agenda de Serviços (AGD-01..14) | Em validação (mockup) / Saúde "a definir" | Proibida pela próxima ação do PROJECT_STATE ("não iniciar Agenda (em validação)"). |
| EML / Meus E-mails | Validado, GATED (BL-10) | Já em fatia provider-neutral local (`task_a73b1d28a02b`). |

## 2. Escopo proposto (somente o que está em REC)

Requisito de REC §1 CONV-12 (`recursos-e-configuracoes.md:479-484`):

1. Botão **Enviar para pendentes** em conversa aberta, para quem tem a permissão de transferir/pendenciar.
2. Pergunta "A pendência é de quem?": **Do agente** (só o agente que enviou retoma) ou **Pública** (qualquer agente com acesso à fila retoma), mais observação opcional.
3. Aba **Pendentes** com filtro Todas / Do agente / Públicas e escopo Todos / Meus.
4. **Retomada** pelo ✓ verde: a conversa volta a `em_atendimento` com o retomador como responsável, e o evento entra na linha do tempo.
5. Se a janela de 24 h estiver fechada, a retomada exigiria template. **Fora deste slice**: a retomada nesse caso fica bloqueada e marcada como gated (BL-08, CONV-03). Nada é enviado.

**Fora deste slice (mantidos como estão):**
- Campo **Lembrar em** e alerta no sino. Depende de notificações (parcial) e de confirmação na tela (REC `:1547`). Deixar explicitamente ausente, sem placeholder.
- Pendência disparada pelo logout (REC `:403`, "enviar para pendentes"). Não verificado nesta revisão se já existe no fluxo do CONV-01 (migration `0053`). Se não existir, fica como item separado.
- Qualquer template, canal real, reenvio ou mensagem automática.

## 3. Arquivos prováveis (estimativa, sem leitura completa de cada um)

- **Nova migration** `backend/migrations/0054_conversation_pending.sql` (próximo número livre, após `0053`). Estende o `CHECK` de `conversations.status` (originalmente em `0001_schema.sql:111`, reforçado por `0046` e `0053`) para incluir `pendente`. Adiciona colunas de pendência (tipo `agente`/`publica`, observação com limite de tamanho, quem enviou, quando, retomada) com `CHECK` coerente com o responsável. Índice parcial para a aba.
- `backend/src/app.ts`: novas rotas, p. ex. `POST /api/conversations/:id/pending` e `POST /api/conversations/:id/resume`; filtro de `GET /api/conversations` (hoje em `:612`) para a aba; interação com `accept` (`:723`), `close` (`:869`), `close-in-queue` (`:902`) e `transfer` (`:2014`).
- `backend/src/permissions.ts`: chave de permissão para pendenciar (ver §6, decisão 1).
- `backend/src/access-scope.ts`: visibilidade "Do agente" (só o enviador) e "Pública" (qualquer agente com acesso à fila).
- `backend/src/dashboards.ts:358`: ver risco de conflito de nome em §6.
- `frontend/src/Atendimento.tsx`: nova aba (`VIEW_LABEL`, linhas 5-6), controle "Enviar para pendentes" perto de `TransferControl` (`:351`, `:509`), ação de retomada e filtros.
- `frontend/src/App.tsx:27`: atualizar o comentário quando o botão existir.
- Testes novos, no padrão de `tests/e2e/conv37-history-search*.test.mjs` e `conversation-transfer-availability.test.mjs`: `tests/e2e/conv12-pending-conversations.test.mjs` e um teste de migration fresh/upgrade.
- Documentação de QA: `docs/qa/CONV-12-PENDENTES-QA.md` (novo). Atualizar `docs/contracts/MVP-LOCAL-HTTP.md` com as rotas novas.

## 4. Dependências

- Modelo de estados: a migration precisa ser aditiva (sem reescrever `0001`–`0053`) e validada em PostgreSQL descartável.
- Permissões existentes: `conv.view`, `conv.accept`, `conv.message`, `conv.transfer` (`permissions.ts:8, 33-40`).
- Regra de visibilidade após transferência (C-12 opção A, PROP `:210`; PRM-R11 marcado ➕ em PROP `:131`): o remetente perde visão após transferir, e o mesmo princípio deve valer para pendência.
- Contadores do Dashboard (DSB-01) não podem mudar silenciosamente (ver §6).
- Sem dependência de canal real, provedor, IA ou arquivo.

## 5. Critérios de aceite

1. Enviar para pendentes com "Do agente" e com "Pública" funciona só para quem tem a permissão. Quem não tem recebe 403 e nenhuma mudança é feita.
2. "Do agente": só o enviador vê e retoma na aba. Outro agente da mesma fila não vê nem retoma (404 ou 403 conforme padrão de `conv.view`).
3. "Pública": qualquer agente com acesso à fila vê e retoma.
4. Retomada coloca a conversa em `em_atendimento`, com responsável e `accepted_at` preenchidos, e cria evento na linha do tempo sem conteúdo de mensagem.
5. Corrida: duas retomadas simultâneas produzem um 200 e um 409, no mesmo padrão do aceite (`tests/e2e/journey.test.mjs:81`).
6. Conversa pendente não aparece em Entrada nem em Minhas Conversas como ativa, e não entra em contadores de "em atendimento".
7. Janela 24 h fechada: retomada bloqueada com mensagem explícita de gate; nenhuma mensagem é criada.
8. A auditoria registra ator, ação e objeto, sem texto de mensagem e sem a observação em texto claro.
9. DSB-01 mantém os números atuais (ver §6).
10. Migration `0054` aplicada em banco limpo e por upgrade a partir de `0053`.

## 6. Riscos de segurança e privacidade, e decisões que precisam ser tomadas

1. **Permissão.** Recomendação: nova chave `conv.pending` (negada por padrão; Master recebe), pela regra de menor privilégio de `DECISIONS-DELEGATED-2026-12-08.md`. Não verifiquei nesta revisão se REC §11.4 já lista uma chave para pendentes. Antes de implementar, confirmar contra REC §11.4 e registrar a decisão, porque é BL-01.
2. **Conflito de nome "Pendentes".** A decisão delegada de Dashboards (`DECISIONS-DELEGATED-2026-12-08.md:155`) define "pendentes" como o estado atual `fila`, e `backend/src/dashboards.ts:358` implementa isso. Com CONV-12 existe outro conceito "Pendentes". O slice precisa manter o contador de DSB-01 como está, ou a decisão de Dashboards é revista por escrito. Não mudar o número em silêncio.
3. **Conteúdo livre.** A observação e o motivo são texto livre e podem conter dados de saúde, se o atendente copiar algo do paciente. Limitar tamanho, não logar, não expor em listagens sem `conv.view`, e não copiar para campos de Saúde. Dados sintéticos apenas.
4. **Visibilidade.** Erro de escopo aqui vaza conversa entre agentes. Testar isolamento por tenant e por fila, não só por ID.
5. **Concorrência.** O estado é alterado por transferência, logout (corrida documentada em CONV-01) e retomada. Usar `UPDATE ... WHERE status = ...` condicional, como o aceite já faz.
6. **Nenhum envio.** Retomar ou pendenciar não envia mensagem, e a interface não deve sugerir que enviou.

## 7. Testes evidenciários

- Migração: fresh 0001–0054 e upgrade 0053→0054 em PostgreSQL descartável; `db-checks` atualizado.
- API focal: permissões (403/404), visibilidade "Do agente"/"Pública", retomada, 409 em corrida, tenant e ausência de texto em auditoria.
- Regressão: `conversation-transfer-availability`, `conversation-close-in-queue`, `journey`, `conv37-history-search`, e DSB-01 com contadores iguais aos atuais.
- Browser (desktop 1440×900 e mobile 390×844), com dados sintéticos e dois perfis: aba, filtros, envio, retomada e estado de gate da janela 24 h.
- Pacote com manifesto SHA-256 e relatório em `artifacts/qa/conv12-pending-local-20261210/`, sem captura com dados reais.
- Suíte backend completa: o mapa registra, na linha 681, uma execução de 719 com `not ok 104` no hook CONV-10, e, na linha 686 (aditivo posterior), 719/719 limpo após a correção de limpeza do CONV-10. A reexecução limpa não foi conferida nesta revisão. O aceite exige suíte limpa registrada, não só focal.

## 8. Gates que continuam externos ou abertos

- **BL-08 / CONV-03:** retomada fora da janela 24 h precisa de template aprovado. Permanece gated.
- **BL-01:** matriz completa de permissões (inclui a chave de pendência).
- **BL-02:** 2FA e identidade de supervisor, não usados aqui.
- **Lembrar em / alerta no sino:** confirmação na tela (REC `:1547`) e notificações; fora deste slice.
- **Operação real:** retenção, backup, hosting, IdP e uso de dados reais continuam bloqueados (`DECISIONS-DELEGATED-2026-12-08.md`, "Decisões operacionais não delegáveis").
- **Proposta:** nada de PROP ➕ entra como requisito. A regra de "Do agente" e "Pública" vem de REC; a regra de visibilidade após transferir (C-12) já é decisão de PROP marcada como opção A.

## 9. Observações de reconciliação (não alteradas aqui)

- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md` foi lido em base de 2026-12-07. Classifica LST/DSP como AUSENTE e cita "nenhuma tabela ou rota" para DSP. Está defasado diante das migrations e aceites listados acima. Recomendo atualizar esse mapa antes de a próxima priorização.
- Não li `PROP` integralmente nesta revisão. Usei as linhas citadas acima e busquei termos de pendência, transferência e permissão. Se houver item de PROP sobre "Pendentes" que mude a regra, a revisão precisa ser refeita.
- Não verifiquei `docs/architecture/PRODUCTION-READINESS-ROADMAP.md` e `MVP-LOCAL-PLAN.md` em detalhe.

## 10. Decisão final

**Próximo slice: CONV-12 (Enviar para pendentes, Pendentes e retomada), local e sintético, sem envio, com chave `conv.pending` negada por padrão, e com o contador de DSB-01 preservado.** Antes de abrir a task, o coordenador deve confirmar (a) a chave de permissão, (b) a manutenção de DSB-01 como `fila`, e (c) se a opção "enviar para pendentes" do logout entra neste slice ou fica separada.
