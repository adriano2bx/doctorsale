# QA: conv.transfer e Identificação Estável de Perfis (0055 + 0056)

**Data original:** 2026-12-10  
**Revisão (errata):** 2026-12-11, rodada 4 · evidência: `artifacts/qa/conv12-fix-round4-20261211/REPORT.md`  
**Escopo:** migrations 0055 e 0056 (arquivos reais), testes de integração em PostgreSQL descartável  
**Autorização:** decisão técnica delegada 2026-12-08 e aditivo de segurança 2026-12-10 (`docs/architecture/DECISIONS-DELEGATED-2026-12-08.md`)

## Errata (2026-12-11)

- **E1. Checklists de 2026-12-10 não eram evidência.** As seções 1 a 5 marcavam "✓ PASS" antes de qualquer execução. Esses itens são o comportamento *esperado*; o resultado verificado é o da rodada 4 (seção "Resultado verificado" abaixo).
- **E2. Arquivo removido: `backend/test/conv-transfer-integration-safe-migrations.test.ts`.** Duplicava cenários de fresh, upgrade, colisão e grant explícito, e reescrevia por conta própria o backfill e o grant (SQL copiado, não o arquivo da migration). Sua única cobertura exclusiva, idempotência, foi incorporada ao arquivo real (`conv-transfer-integration-real-migrations.test.ts`), que executa 0055 duas vezes.
- **E3. Procedimento manual corrigido.** A versão de 2026-12-10 citava `POST /api/access/profiles/{id}/permissions`, rota que **não existe**. A rota real é `PUT /api/access/profiles/{id}` com corpo `{ name, conversationView, active, permissions }`, em que `permissions` é a **lista completa** que substitui as permissões atuais. Ver "Concessão manual".
- **E4. Erratas do relatório da rodada 3.** Ver `artifacts/qa/conv12-final-validation-round3-20261210/REPORT.md`, seção "Errata (2026-12-11)": o agregado de 178/178 escondia três suítes `not ok` e 426 canceladas, e os logs são de versões anteriores dos testes. Os logs originais foram preservados.
- **E5. Testes de invariante global removidos.** As asserções sobre o banco inteiro ("todo canônico tem grant", "nenhum Agente (consulta) tem grant") foram restritas às organizações criadas pelo próprio teste. Um admin pode revogar `conv.transfer` (a rota PUT substitui a lista de permissões), e isso não é violação.
- **E6. (2026-12-11, rodada 4 final) E2E de acesso sem premissa de perfil legado.** `tests/e2e/acesso-usuarios.test.mjs` assumia que o perfil "Agente" padrão da organização de QA era legado (sem `conv.transfer`). Essa organização é criada pelo seed com a função de 0056, então o perfil recebe marcador e grant, e o subteste falhava (2 de 18). O subteste agora usa um perfil customizado sem `conv.transfer`: confirma fail-closed e que a concessão explícita aparece na sessão existente. O efeito de legado (Agente/Supervisão sem marcador e sem grant após upgrade) é coberto por `conv-transfer-integration-real-migrations.test.ts` sobre migrations reais e pelo upgrade do migrador oficial.

## Regras implementadas (confirmadas contra a decisão)

| Caso | Marcador `canonical_profile_kind` | `conv.transfer` | Origem da regra |
|---|---|---|---|
| Master (`is_master = true`), organização existente | `master` (backfill por `is_master`) | Sim | 0055 §1, 0056 §2 e §4 |
| Agente ou Supervisão legados, organização existente | `NULL` (fail-closed) | **Não** até concessão manual | 0056 cabeçalho, aditivo 2026-12-10 |
| Agente renomeado ou custom com nome canônico | `NULL` | **Não** | 0056 (sem heurística por nome ou posição) |
| Agente (consulta), qualquer organização | `NULL` | **Não**, nunca | Decisão 2026-12-08 |
| Organização nova (função de 0056): Master, Agente, Supervisão | `master`, `agent`, `supervision` | Sim | 0056 §5 |
| Custom com grant explícito | `NULL` | Preservado | `ON CONFLICT DO NOTHING`; nenhuma migration remove grant |

## Limitação: grants de perfis legados (opt-in manual)

Organizações criadas antes de 0055 **não recebem** `conv.transfer` em Agente nem em Supervisão. Isso é intencional (fail-closed): não há como provar, pelo nome ou pela ordem de criação, que um perfil é o canônico e não um custom homônimo. Consequências operacionais:

1. Master continua transferindo e pendenciando normalmente.
2. Agente e Supervisão legados recebem **403** em `transfer-targets` e em `transfer` até a concessão manual.
3. Não existe automação para isso; é uma decisão da organização.

**Concessão manual (procedimento):**

1. Confirmar que o perfil é de fato o canônico da organização (não um custom com o mesmo nome).
2. Como Master (ou com cada permissão que for conceder), ler a lista atual do perfil e enviar `PUT /api/access/profiles/{id}` com `name`, `conversationView`, `active` **e a lista completa de permissões atuais mais `conv.transfer`**. Enviar só `conv.transfer` remove as demais permissões.
3. A rota grava `access_profile_updated` na auditoria com contagens, sem nomes de perfil.
4. Não conceder a Agente (consulta).

## Estratégia implementada

### 0055: conv.transfer nos perfis padrão
- Backfill apenas para Master (`is_master = true`).
- Função `access_create_default_profiles` recriada: Master, Agente e Supervisão recebem `conv.transfer`; Agente (consulta) não.
- Não altera visões de conversa, canais, filas nem demais permissões.

### 0056: identificação estável
- Coluna `canonical_profile_kind` (`master`, `agent`, `supervision`, `NULL`).
- Backfill apenas `master`. Agente e Supervisão legados ficam `NULL`.
- Função marca os novos perfis no `INSERT`.
- Grants reexecutados por `canonical_profile_kind IS NOT NULL` (com `ON CONFLICT DO NOTHING`).

## Testes (estado após a rodada 4)

| Arquivo | Cobertura |
|---|---|
| `backend/test/conv-transfer-canonical-identifier.test.ts` | Função em organização nova: Master/Agente/Supervisão marcados com grant; Agente (consulta) sem marcador; custom com nome canônico sem marcador nem grant; grant explícito preservado. |
| `backend/test/conv-transfer-default-grants.test.ts` | Autorização HTTP (403/404), transferência real (Agente, Supervisão, Master), grants nas organizações do próprio teste, opt-in explícito passa. |
| `backend/test/conv-transfer-integration-real-migrations.test.ts` | Aplica **os arquivos reais** de 0055 e 0056 sobre dados pré-0056 dentro de uma transação revertida: legado fail-closed, colisão (Agente renomeado + custom "Agente"), grant explícito, idempotência de 0055 (reexecução), nova organização. Após o fim, verifica que nenhuma organização sintética persistiu e que a coluna foi restaurada. |

**Como a colisão é testada:** o teste remove a coluna dentro da transação para obter o estado pré-0056, insere as fixturas de dados, aplica o SQL de 0055 e o SQL de 0056 tal como estão nos arquivos, e verifica que o custom "Agente" criado por último não recebe marcador nem grant. Um teste de mutação (heurística por nome injetada numa cópia temporária) fez o teste falhar, como esperado.

**Limitação do teste:** o estado pré-0056 é reconstruído (remoção da coluna dentro da transação), não restaurado de um backup real de produção. Não há dados reais nem snapshot de cliente.

**Execução (variáveis de ambiente, sem valores):** `DATABASE_URL` (papel dono, banco descartável) e `DATABASE_APP_URL` (papel `doctorsale_app`). Os demais testes que dependem de banco usam `DOCTORSALE_BOOTSTRAP_TEST_PG_URL`, `LOGIN_THROTTLE_TEST_DATABASE_URL`, `LOGIN_THROTTLE_TEST_MIGRATOR_URL`, `RUNTIME_CONFIG_TEST_ADMIN_URL` e `RUNTIME_CONFIG_TEST_DISPOSABLE=1`, cada um em seu próprio cluster descartável.

## Resultado verificado (validação final, 2026-12-11)

Evidência desta validação: `artifacts/qa/conv12-final-validation-round4-20261211/` (REPORT, manifesto SHA-256, logs, exit codes). Substitui a rodada 3 de 2026-12-10, não aprovada (ver `artifacts/qa/conv12-final-validation-round3-20261210/ERRATA-2026-12-11.md`).

- Três focais conv-transfer, banco fresco 0001–0058: **23/23 pass**, 0 `not ok` de topo, exit 0.
- Três focais conv-transfer, upgrade 0001–0054 → migrador oficial 0055–0058: **23/23 pass**, exit 0.
- Suíte backend completa (`npm test`), fresco: **861 testes, 112 suítes, 861 pass, 0 fail, 0 cancelled, 0 skipped**, exit 0.
- Suíte backend completa (`npm test`), upgrade: **861 testes, 112 suítes, 861 pass, 0 fail, 0 cancelled, 0 skipped**, exit 0.
- Colisão no upgrade real (migrador oficial aplicando 0055–0058 sobre dados criados antes de 0055): Agente renomeado, Agente legado, Agente (consulta), Supervisão e custom "Agente" ficaram com marcador NULL e sem `conv.transfer`; Master recebeu marcador `master` e grant; grant manual de custom sobreviveu. Snapshots: `artifacts/qa/conv12-final-validation-round4-20261211/db/upgrade-profiles-before-0055.jsonl` e `…-after-0055-0058.jsonl`.
- Mutação controlada (heurística por nome injetada no backfill de 0056, em cópia temporária): o teste de integração falhou como esperado (exit 1, duas falhas de colisão e legado).
- db-checks: **68/68** em fresco e em upgrade.
- E2E (Chrome headless, API e PostgreSQL descartáveis): acesso 18/18, transferência 12/12, pendentes 11/11 (desktop e mobile).
- Rodada anterior (`conv12-fix-round4-20261211`): mesmos números de suíte completa, 861/861, em execução anterior às alterações de E2E desta validação. Mantida como histórico.

Detalhes, hashes e códigos de saída: `artifacts/qa/conv12-final-validation-round4-20261211/`.

## Operações manuais pós-migração

Listar organizações com Agente ou Supervisão sem identificador (somente leitura):

```sql
SELECT o.slug, ap.name
FROM access_profiles ap
JOIN organizations o ON o.id = ap.organization_id
WHERE ap.name IN ('Agente', 'Supervisão')
  AND ap.canonical_profile_kind IS NULL
  AND ap.is_master = false;
```

Cada linha exige a revisão descrita em "Concessão manual". Não conceder por script.

## Status

- Migrations 0055 e 0056: arquivos inalterados desde a rodada 3 (SHA-256 em `artifacts/qa/conv12-fix-round4-20261211/hashes/`, confirmados nesta validação em `artifacts/qa/conv12-final-validation-round4-20261211/hashes/`).
- Estratégia fail-closed mantida; nenhuma alteração de permissão de produção.
- Ambiente descartável (Postgres 16 em tmpfs, sem volume, contêineres removidos ao final); dados sintéticos; sem deploy, sem commit.
- Itens fora deste escopo: a concessão manual aos Agentes e Supervisões legados continua sendo decisão de cada organização; o `docs/contracts/LOCAL-CONV-PENDING.md` ainda cita a rota `/api/access/profiles/<id>/permissions` (inexistente) e está pendente de atualização autorizada.
