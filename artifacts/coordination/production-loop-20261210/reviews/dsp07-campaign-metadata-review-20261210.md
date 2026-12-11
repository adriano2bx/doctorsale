# Revisão independente · DSP-07 · tipo de campanha · 2026-12-10

Task revisada: `task_6f6ec0a3576b` / dispatch `ctx_74fabc3ac624`. Pacote revisado: `artifacts/qa/dsp07-campaign-metadata-20261210/REPORT.md`.
Revisão somente leitura. Não editei código, testes, contratos, REC, PROP, mapa, `PROJECT_STATE.md` ou `TRACKING.md`. Não reexecutei testes, não iniciei Docker e não alterei banco.

## Veredito

**ACCEPT WITH GAPS** para a fatia local de DSP-07 restrita ao **tipo de campanha** (campo Tipo, recorrência semanal/quinzenal/mensal, `permanente` recusado na API).

- A fatia pode ser aceita localmente. O código lê como o REC/PROP e os invariantes pedidos estão implementados e cobertos por evidência PostgreSQL/API real.
- **DSP-07 não está concluído.** Categoria e validade seguem ausentes por lacuna documental (LOCAL-DSP-LST §10.5). Não há valor de PROP promovido a requisito.
- **DSP e prontidão de produção global permanecem parciais.** Nada aqui autoriza deploy, envio ou aceite de módulo.
- Antes do aceite formal, o código precisa estar versionado (achado 1). Hoje não há diff git verificável.

## 1. Integridade dos artefatos

| Verificação | Resultado |
|---|---|
| `sha256sum -c MANIFEST.sha256` executado em `artifacts/qa/dsp07-campaign-metadata-20261210/` | 18/18 SUCESSO, exit 0 (inclui `REPORT.md` `6f6ce3fa…d356b`, `source/SOURCE-SHA256.txt` `4a10329b…fce2ac3`) |
| `source/SOURCE-SHA256.txt` contra os bytes atuais (10 arquivos) | 10/10 idênticos (lista abaixo) |
| `evidence/logs/backend-full-suite.exit` | `suite_exit=0` |
| Suite global (`backend-full-suite.txt`) | `# tests 788 · # pass 788 · # fail 0 · # cancelled 0 · # skipped 0`, bate com o REPORT §3 |
| Focais (`fresh-dsp07-campaign-schedule`, `…-migration`, `fresh-dsp-lst`, `baseline-dsp-lst`) | 17/17, 5/5, 131/131, 131/131 |
| UI de navegador (`ui-run2.txt`) | 4/4 (fixtures sintéticos) |
| Upgrade (`upgrade/upgrade-check.json`) | `pass: true`; 56 migrações anteriores; 0057 aplicada; legado = `pontual`; segunda execução sem reaplicar |
| Container de teste (consulta somente leitura `docker ps -a --filter label=owner=task_6f6ec0a3576b`) | Nenhum container com esse label ficou no host. Não inspecionei volumes. |

SHA-256 dos arquivos atuais (conferidos contra `source/SOURCE-SHA256.txt`):

```
e315f5ef…13c8  backend/migrations/0057_dsp_campaign_schedule_type.sql
15603e22…9325  backend/src/dsp-lst.ts
c60dec25…5ee3  backend/src/audit.ts
0471dd69…0398  frontend/src/Dispatches.tsx
121a770e…1912  docs/contracts/LOCAL-DSP-LST.md
4165e784…f2e4  docs/qa/PRODUCTION-READINESS-GAP-MAP.md
f4d7a891…1808  backend/test/dsp07-campaign-schedule.test.ts
8360c12f…4330  backend/test/dsp07-campaign-schedule-migration.test.ts
158e8ba9…56cdf backend/scripts/dsp07-upgrade-check.mjs
88f75d90…3a77f  tests/e2e/dispatches-campaign-type-ui.test.mjs
```

## 2. Migração 0057 (`backend/migrations/0057_dsp_campaign_schedule_type.sql`)

- **Aditiva e com defaults seguros.** `schedule_type NOT NULL DEFAULT 'pontual'` com check para os três valores (L8–10). `recurrence_frequency` anulável com check de catálogo (L11–12). Check de combinação (L13–16): recorrente exige frequência; os demais não têm frequência.
- **Legado = pontual.** O `ADD COLUMN … DEFAULT 'pontual'` cobre linhas existentes. O upgrade confirma (`legacyAfterUpgrade`, `backfillPontual: true`).
- **Gatilho.** `CREATE OR REPLACE` de `dsp_campaigns_guard`. Comparei com a versão de `0037_dsp_campaign_cycle.sql` L57–77: o corpo antigo está inteiro preservado, e a única adição é o bloco L38–42, que bloqueia mudança de `schedule_type` ou `recurrence_frequency` quando `OLD.status <> 'draft'`. O `REVOKE ALL … FROM PUBLIC` da 0037 não é repetido, mas `CREATE OR REPLACE` mantém a ACL existente. Não considero isso achado.
- **Grants e RLS inalterados.** `GRANT SELECT, INSERT, UPDATE ON public.dsp_campaigns TO doctorsale_app` (`0036_dsp_lst.sql:216`) é de tabela, então cobre as colunas novas. RLS `tenant_isolation` em `dsp_campaigns` vem de `0036_dsp_lst.sql:204–209`.
- **Sem envio.** Nenhuma tabela, worker, cron ou trigger de execução novo.

Limite: a migração não tem script de reversão. Há só o caminho de avanço, o que é consistente com o padrão do repositório.

## 3. API e serialização (`backend/src/dsp-lst.ts`)

| Pedido na revisão | Onde está | Avaliação |
|---|---|---|
| Default seguro (sem tipo = pontual) | `resolveSchedule` L1147 `?? 'pontual'`; `insertDraft` aceita o valor resolvido | OK |
| Catálogo validado no parse | `parseCampaignBody` L1112–1138 (`SCHEDULE_TYPES`, `RECURRENCE_FREQUENCIES`) | OK. `''` e valores fora do catálogo viram 400. |
| Permanente recusado | `resolveSchedule` L1148: 409 `schedule_type_unavailable`, antes de qualquer escrita | OK em POST (L818), PUT (L852) e duplicate (que copia o tipo de origem) |
| Recorrente exige frequência | L1149–1152 | OK |
| Frequência em não recorrente recusada | L1154 (`if (input.recurrenceFrequency) invalid`) | OK. `null` é aceito e zera a frequência. |
| POST: default e invariantes | L808–823; audit `scheduleType` L820 | OK |
| PUT: só rascunho, revisão, lock | L848–852: `loadCampaign … FOR UPDATE`; 409 `campaign_not_draft` (L850) antes da revisão (L851) e da resolução (L852) | OK |
| PUT: update do tipo fora de rascunho negado também no banco | API L850; gatilho `0057` L38–42 | OK. Coberto por `dsp07-campaign-schedule.test.ts:244` (API) e `:277` (banco, sem passar pela API). |
| PUT: preserva tipo quando omitido | `resolveSchedule` usa `current.schedule_type` e `current.recurrence_frequency` (L1147, L1150) | OK. Coberto por `:218`. |
| Duplicate copia tipo e frequência | L883–886 | OK. Coberto por `:291`. |
| Simulate não altera tipo | `simulateCampaign` L1214–1221 atualiza status, snapshot e contagens, não o tipo | OK. A simulação é um único disparo local, não recorrência. |
| Lançamento cria pontual | L974 `scheduleType: 'pontual'` | OK. Coberto por `:300`. |
| Schedule (agendar) não altera tipo | L893–916 | OK. Metadado, sem disparo (`AGENDA_MESSAGE`). |
| Campos de contato fora da resposta | `mapCampaign` L1246–1265 | OK. Coberto por `CONTACT_KEYS` em `:146`. |

Pontos de atenção (não bloqueiam):

- **P-1 (baixo): simulação de campanha recorrente.** Uma campanha `recorrente` pode ser simulada (L921–933). Ela vira `simulated`, que é estado final, mas o rótulo na tela continua "Recorrente · Semanal" (`Dispatches.tsx:95–97`, detalhe em L1392). Não há envio, mas a leitura pode sugerir recorrência ativa. Sugestão: rótulo de estado ou texto explícito para campanhas simuladas.
- **P-2 (baixo): `permanente` é aceito pelo banco.** O check da 0057 aceita `permanente` (usado para uso futuro com integração). A recusa é só na API, então SQL direto consegue gravar `permanente` sem origem de integração. Não há efeito de execução, mas o invariante "sem origem, sem permanente" fica só na aplicação.
- **P-3 (nit): auditoria da duplicação sem tipo.** `dsp_campaign_duplicated` (L887) não registra `scheduleType`, enquanto criação e edição registram. Não há vazamento, só inconsistência de detalhe.

## 4. Auditoria (`backend/src/audit.ts`)

- `scheduleType` entrou na allowlist (L13–14) como enumeração curta, com o mesmo comentário das demais chaves.
- `sanitizeDetail` (L28–35) continua descartando chaves fora da allowlist e cortando strings em 64 caracteres.
- Teste `dsp07-campaign-schedule.test.ts:337` confirma o tipo na criação e na edição e que o detalhe não contém `@`. A verificação `includes('@')` é fraca, mas o detalhe é só `channel`, `scheduleType`, `version` e `count`, todos enumerações ou números.

## 5. Interface (`frontend/src/Dispatches.tsx`)

- Bloco "Tipo de campanha" (L1349–1353): Pontual e Recorrente habilitados, Permanente desabilitado com texto "indisponível neste ambiente".
- Frequência (L1354–1361) aparece só com recorrente. Validação antes do POST/PUT (L1121–1124). Envio de `recurrenceFrequency: null` quando não recorrente (L1126–1127).
- Aviso (L1364): "O tipo é um dado do rascunho. Não agenda, não dispara e não envia nada automaticamente."
- Detalhe mostra "Tipo" (L1392). A campanha simulada não oferece edição (`tests/e2e/dispatches-campaign-type-ui.test.mjs:163`).

Limite: os quatro casos de navegador usam **fixtures sintéticos com respostas fixas por rota**. Provam a UI e o corpo das requisições, não a persistência (`dispatches-campaign-type-ui.test.mjs:2` declara isso). A combinação API real com UI real não foi executada.

## 6. Contrato, mapa e fidelidade a REC/PROP

- REC DSP-07 (`docs/product/recursos-e-configuracoes.md:1105–1107`): "Tipo **Pontual**, **Recorrente** (semanal, quinzenal, mensal) ou **Permanente** (só cobrança por integração)". A implementação segue exatamente essa lista e não promove recorrência a agendamento ou envio.
- REC DSP-07 também cita **categoria** e **validade** no mesmo passo. Ficaram ausentes com justificativa documentada:
  - Categoria: `LOCAL-DSP-LST.md` §10.5 (L321) mostra que PROP §13 (L94) está marcado ➕, não é requisito. O mockup não é fonte normativa (AGENTS.md).
  - Validade: §10.5 (L322) mostra que DSP-11 usa "encerramento", que é outro conceito, e LST-02 trata validade como prazo da oferta. Não há regra aprovada para campanha.
  - Conclusão: a ausência é correta. Nenhum valor de PROP foi promovido.
- `LOCAL-DSP-LST.md` §3.2 (L113), §3.2.1 (L128–130), §10.3 (L305), §10.5 (L315–324) e §11.6 (L397–399) descrevem a fatia e as limitações sem declarar DSP-07 concluído.
- `docs/qa/PRODUCTION-READINESS-GAP-MAP.md:243` marca DSP-07 como PARCIAL, com categoria e validade ausentes e permanente recusado. Coerente com o contrato.
- `PROJECT_STATE.md` e `TRACKING.md` não mencionam DSP-07 nem 0057. A reconciliação continua pendente para a coordenação, como o REPORT §6 diz.

## 7. Achados priorizados

1. **Médio · rastreabilidade do código.** `git status` lista `backend/`, `frontend/`, `docs/contracts/LOCAL-DSP-LST.md`, `docs/qa/` e `tests/` como não rastreados (`??`). Não há commit-base contra o qual o diff possa ser reproduzido. A prova de "bytes atuais" é só o SHA-256 do pacote. Antes do aceite formal: commitar ou congelar a árvore e registrar o commit.
2. **Baixo · P-1.** Rótulo "Recorrente" em campanha já simulada (ver §3).
3. **Baixo · P-2.** `permanente` aceito pelo banco sem origem de integração (ver §3). Aceitável enquanto não houver integração; registrar como invariante a reforçar quando a origem existir.
4. **Baixo · cobertura.** Não há teste de PUT com `scheduleType: 'permanente'` (o caso existe só para POST, `dsp07-campaign-schedule.test.ts:193`). A mesma função `resolveSchedule` é usada, então o risco é baixo.
5. **Nit · P-3.** Auditoria de duplicação sem `scheduleType`.
6. **Informativo · evidência de navegador com fixtures.** Já declarada no REPORT §5. Não há prova combinada API real + UI real.
7. **Informativo · categoria e validade.** Lacuna normativa mantida. Depende de decisão da direção (LOCAL-DSP-LST §10.5).
8. **Informativo · DSP e produção.** Parciais. Sem deploy, carga, teste de servidor real ou revisão de segurança do DSP.

## 8. Limites desta revisão

- Não reexecutei testes. Julguei pelos logs, pelos hashes e pela leitura do código. O código e os logs são consistentes entre si.
- Não verifiquei o estado real dos bancos `doctorsale`, `dsp07_fresh` e `dsp07_upgrade`. Confiei nos JSON e logs do pacote.
- A consulta Docker foi só de leitura, filtrada pelo label da task. Não inspecionei volumes nem containers de outras tarefas.
- Não avaliei a suite de UI de outras telas além do que o REPORT lista.

## 9. Recomendação de aceite

- **Aceitar a fatia local de DSP-07 para tipo de campanha, com as lacunas acima.** A aceitação exige, antes de fechar: commit ou congelamento da árvore (achado 1), e a reconciliação de `PROJECT_STATE.md`, `TRACKING.md`, GitHub e Orca, feita pela coordenação.
- **Não marcar DSP-07 como concluído.** Categoria e validade seguem como lacuna normativa.
- **Não marcar DSP nem produção global como prontos.**
