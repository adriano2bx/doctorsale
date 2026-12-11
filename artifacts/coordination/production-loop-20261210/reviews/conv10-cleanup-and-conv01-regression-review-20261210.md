# Revisão independente · cleanup do teste CONV-10 e regressão backend global pós-CONV-01

- Data: 2026-12-10 (horário de Brasília, UTC-3)
- Task: `task_118539d20845` · Dispatch: `ctx_464c702a7b64`
- Revisor: worker de revisão, somente leitura. Não executei testes, migrações, nem toquei em banco, contêiner, fonte, teste, documento de produto, estado, tracking ou catálogo. Único arquivo criado: este parecer.
- Pareceres anteriores preservados sem edição: `conv01-timeline-independent-review-20261210.md` (inicial) e `conv01-final-independent-review-20261210.md` (final CONV-01).

## Veredito

**ACCEPT WITH GAPS.**

- **Cleanup e correção do teardown:** a correção remove a dependência de `session_replication_role` e o repro `not ok` anterior não aparece mais nos gates finais. O mecanismo é correto para o caso exercitado, mas tem falhas de desenho e de documentação que listo abaixo.
- **Regressão limpa:** a evidência sustenta **regressão limpa nesta execução única**: 719 testes, 719 pass, zero `not ok` no TAP, zero skip, exit 0, em banco descartável. Não sustenta estabilidade (uma só rodada) nem isolamento geral do banco de teste (50 organizações de outras suítes ficam lá).
- **CONV-01, módulos e produção:** continuam **PARCIAL / ACCEPT WITH GAPS**. Este parecer não os declara prontos.

## O que executei (somente leitura) e o que é alegado

**Executado por mim:**
- Validei `artifacts/qa/conv10-test-cleanup-followup-20261210/MANIFEST.sha256` **a partir da raiz do repositório** com `sha256sum -c`: **15 de 15 OK, exit 0**. Inclui `REPORT.md`, 7 arquivos de `evidence/` e 6 de `logs/`.
- Recalculei SHA-256 de `backend/test/conv10-account-manager-routing.test.ts` (`63cdaf86…d300`, igual ao REPORT e ao manifesto) e de `backend/src/distribution.ts` (`1bef740a…23c7`, igual ao REPORT).
- Contei `^\s*not ok` e `^# (tests|pass|fail|cancelled|skipped|todo)` em cada log. Li os marcadores `EXIT=` (`logs/01`, `02`, `05`, `06`).
- Li o `purgeSyntheticOrgs`, os hooks `before` e `after`, e os pontos de escrita do teste (`backend/test/conv10-account-manager-routing.test.ts:53–101`, `115–169`, `172–182`).
- Li as evidências `db-before-focal.txt`, `db-after-focal.txt`, `db-after-full-suite.txt`, `cleanup-containers-remaining.txt`, `cleanup-networks-remaining.txt`, `schema-migrations.txt`, `versions-and-target.txt`.
- Li o TAP anterior do CONV-01 (`artifacts/qa/conv01-backend-after-review-tests-20261210/logs/backend-test-optin.tap`) e comparei com o novo.
- Conferi migrações: ausência de `FORCE ROW LEVEL SECURITY` e lista de triggers `BEFORE UPDATE OR DELETE` (`backend/migrations/0036…0052`), e a nota de papel em `0002_security.sql:3`.
- Li os dois relatórios CONV-01 e o parecer final, sem alterá-los.

**Alegado e não reproduzido por mim:** que a limpeza manual de resíduo afetou só as duas organizações do run `7cb41311` (`logs/03`, `logs/04` mostram contagens de `DELETE`, mas não os slugs; ver limite 5), que o hash anterior do teste era `f335ac2d…d976` (não há baseline Git, então não verificável), e que o container e a rede foram removidos (ver seção de cleanup, com a evidência lida).

## Distinção entre repro `not ok` e execução corrigida

| Item | Repro anterior (`logs/01-focal-repro-migrator.log`) | Execuções corrigidas |
|---|---|---|
| Linha `not ok` no TAP | `logs/01:88`: `not ok 1 - CONV-10 …` | `logs/02`, `logs/05`: nenhuma; `logs/06`: nenhuma |
| Causa | `failureType: hookFailed`, `error: 'permission denied to set parameter "session_replication_role"'` (`logs/01`, linhas 88–100) | — |
| Ponto da falha | Stack aponta `…test.ts:52:7` na versão anterior, `purgeSyntheticOrgs` com `SET LOCAL session_replication_role`. No arquivo atual, a linha 52 é comentário; o código atual começa em `53` | — |
| Subtestes | 14 `ok` | 14 `ok` (`logs/02`, `logs/05`); no full, `ok 104` com 14 subtestes (`logs/06`, linhas 704–790) |
| Exit | `EXIT=0` (`logs/01:116`) | `EXIT=0` (`logs/02:102`, `logs/05:102`, `logs/06:6352`) |
| Resumo `# fail` | 0 | 0 |

Observação: o repro estava com `# fail 0` e exit 0 mas com `not ok` no TAP. O relatório tem razão ao dizer que o resumo sozinho não bastava. O gate correto é contar `not ok`. Isso também explica o `not ok 104` do parecer anterior de CONV-01 (`conv01-backend-after-review-tests-20261210/logs/backend-test-optin.tap:790`): ali o resumo também dizia "0 falhas" com o hook quebrado.

## Cleanup seguro

**O que está correto (lido no código):**
- Escopo por slug: `assert.ok(s.endsWith(TAG))` (`test:54`), e a busca usa `WHERE slug = ANY($1)` (`test:56–57`). O `TAG` é 8 caracteres de `randomUUID` (`test:39`), então não casa com slugs de outro processo na prática.
- Cada `DELETE` filtra por `organization_id = org.id` (`test:73`), e a organização só sai com `slug` conferido (`test:87`).
- Sem `session_replication_role`, sem `ALTER`, sem DDL. Passagens repetidas só para `23503` (`test:78`), com `SAVEPOINT` por tabela (`test:71–80`), e falha explícita quando não há progresso (`test:82–84`). Esse é o ponto que impede remoção em ordem arbitrária.
- Verificação final: contagem de organizações com os slugs deve ser zero (`test:97–99`).
- Todas as escritas da suíte acontecem dentro de transação revertida (`test:172–182`, usado em `275` e `351`, `369`). A fixture de `before` é a única escrita fora de transação.

**Falhas de desenho e de documentação:**
1. **"RLS respeitado" é nominal.** O `purgeSyntheticOrgs` define `app.org_id` (`test:66`), mas roda como `doctorsale_migrator`, que é dono das tabelas (`0002_security.sql:3`), e não há `FORCE ROW LEVEL SECURITY` em nenhuma migração. Dono sem `FORCE` não é afetado pela política. O isolamento real vem do `WHERE organization_id = $1` (`test:73`), não de RLS. O REPORT (seção "Cleanup seguro" e item "RLS respeitado") deve dizer isso.
2. **Comentários desatualizados.** O cabeçalho do arquivo diz "em sessão com session_replication_role=replica" (`test:9–10`), e que "o isolamento por RLS/papel de runtime é provado no E2E" (`test:14–15`). O primeiro é falso no código atual. O segundo é uma afirmação de cobertura que o próprio REPORT admite não ter sido reexecutada nesta rodada.
3. **Vazamento se `before` falhar depois de criar organização.** `after` usa `ids?.orgSlug` (`test:165`), mas `ids` só é atribuído no fim de `before` (`test:157–160`). Se `createOrg` ou um `createUser` falharem depois de criar a organização, o `after` não a encontra e a organização sobra. Os slugs são conhecidos pelo `TAG` antes de qualquer `INSERT` (`test:117–118`), então a correção é simples: purgar a partir dos slugs calculados, não de `ids`.
4. **Purge genérico contra triggers de imutabilidade.** Há `BEFORE UPDATE OR DELETE` em tabelas com `organization_id` (por exemplo `flow_timeline_events`, `email_item_events`, `internal_chat_messages`, `flow_conversation_starts`, `dsp_campaign_events`; ver `backend/migrations/0036`, `0037`, `0038`, `0039`, `0040`, `0043`, `0045`, `0047`, `0052`). Se alguma fixture futura gravar linhas nelas, o `DELETE` levanta erro que não é `23503` e a limpeza falha. Hoje o CONV-10 não escreve nessas tabelas, por isso passa. O REPORT deve dizer que a limpeza cobre as fixtures atuais, não todas as tabelas.

## Gate final: zero `not ok` e 719/719

- `logs/05-focal-final-migrator.log`: 14 pass, 0 fail, 0 cancelled, 0 skip, 0 todo, `not ok` = 0, `EXIT=0`.
- `logs/06-backend-full-optins.log`: `# tests 719`, `# suites 98`, `# pass 719`, `# fail 0`, `# cancelled 0`, `# skipped 0`, `# todo 0`, `not ok` = 0, `EXIT=0` (linha 6352). Não há `# SKIP` nem `# TODO` no log.
- Os 13 subtestes do CONV-01 aparecem como `ok` (`logs/06`, linhas 618–699, `ok 103`). O CONV-10 aparece como `ok 104` (linha 790), com 14 subtestes `ok`.
- Comparação com o TAP anterior de CONV-01: mesma contagem de 719 e mesmas 98 suítes; a diferença é só o `not ok 104` virar `ok 104`. Isso é consistente com a correção ser só no teste CONV-10.

**Conclusão sobre o gate:** a evidência sustenta regressão limpa **nesta execução única**, com `not ok` = 0 e exit 0, em banco tmpfs descartável. Não sustenta repetibilidade, porque não há segunda rodada.

## Cleanup e ausência do container

- `evidence/cleanup-containers-remaining.txt` e `cleanup-networks-remaining.txt` têm conteúdo `0` (2 bytes), com hash idêntico (`9a271f2a…`). Lidos.
- Verifiquei hoje com `docker ps -a` e `docker network ls` (somente leitura): nenhum contêiner nem rede com `conv10`, `cleanup` ou `doctorsale-test-cleanup` no nome aparece (grep sem resultado, exit 1 nos dois casos). Confirmado para nome; não verifiquei rótulo `task=task_fc7d3f3629e0` (o filtro por rótulo não foi executado).
- `evidence/db-after-focal.txt` e `db-before-focal.txt`: 0 organizações `conv10-%`, 0 organizações no total e 0 usuários antes e depois do focal final. Lidos.
- `evidence/db-after-full-suite.txt`: `orgs_conv10=0`, `orgs_total=50`. Ou seja, a suíte completa deixa 50 organizações de outras suítes, nenhuma do CONV-10.

**Limpeza manual (logs 03 e 04).** Antes da correção, o repro `7cb41311` deixou resíduo. A limpeza manual com superusuário rodou em transação (`BEGIN`, `SET`, `DELETE 2`, `COMMIT` em `logs/03`; contagens por tabela em `logs/04`). O log 03 não diz qual tabela teve as 2 linhas removidas. Isso é fora do teste, o relatório declara e a ação foi limitada aos UUIDs dessas organizações. Não consigo confirmar, só pelos logs, que os slugs filtrados eram exatamente os dois do run `7cb41311`; o log 04 não mostra os `WHERE`. Trato como alegado.

## Limitações (pedidas pelo escopo)

1. **50 organizações de outras suítes** ficam no banco descartável após a suíte completa (`db-after-full-suite.txt`). Não são do CONV-10, mas a suíte não é auto-limpante no conjunto. Não é bloqueante para este gate, porque o banco é descartável e o CONV-10 não depende delas.
2. **E2E ainda usa superuser.** `tests/e2e/conv10-account-manager-routing.test.mjs` usa `session_replication_role = replica` via `docker exec` como `postgres`, conforme o REPORT (item 2). Não li esse arquivo (fora do escopo). Não verificado se ele teria o mesmo problema com papel não superusuário.
3. **Corrida logout × transferência sem ordem forçada** (parecer final de CONV-01). Esta rodada não mudou isso.
4. **Fonte sem baseline Git.** `backend/test/` e `backend/src/` são untracked. O hash anterior do teste (`f335ac2d…d976`) é alegado. Não há como provar o diff entre antes e depois só com Git. A alegação de que `distribution.ts` não mudou é verificável só pelo hash atual.
5. **Uma só execução.** O gate final não foi repetido para estabilidade.
6. **Caminho `/work`.** Os logs mostram a suíte rodando em `/work/test/…` (montado somente leitura, `logs/01:88–92`), não em `backend/test/…`. O manifesto garante que o arquivo atual tem o hash registrado, mas a montagem não foi comparada com o repositório no momento da execução. Não verificado diretamente.
7. **Corrida sem `FOR UPDATE` forçado e `ERR_ABORTED` do parecer final** continuam como limitações de CONV-01, fora deste escopo.

## Status final

- **Teardown do CONV-10:** a correção fecha o `not ok` do hook e o gate final tem 0 `not ok`, com a ressalva de que o cleanup não é tão seguro quanto o REPORT sugere: o "RLS respeitado" é nominal, o `before` pode vazar organização, o comentário do cabeçalho está errado e a limpeza não cobre triggers de imutabilidade.
- **Regressão backend global:** 719/719 pass, 0 `not ok`, 0 skip, exit 0 nesta execução única. Limpa para este gate; não repetida.
- **Gaps abertos antes de declarar mais:** corrigir os comentários e o `before` do teste, reescrever a frase sobre RLS no REPORT, decidir o comportamento de triggers de imutabilidade, repetir o gate, e tratar as 50 organizações das outras suítes.
- **CONV-01, módulo Conversas e produção global:** continuam PARCIAL / ACCEPT WITH GAPS.

## Observação sobre documentos existentes (sem edição)

- O `conv01-backend-after-review-tests-20261210/REPORT.md` linha 5 ainda diz "0 falhas" com o `not ok 104` no TAP. Continua como histórico; este parecer é a referência atual.
- O `conv01-logout-disposition-review-gaps-20261210/REPORT.md` tem a linha G4 como "Aberto" na tabela (linha 16) e "Resolvido por evidência correlata" num adendo (linha 77). Vale reconciliar.
