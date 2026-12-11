# Revisão independente · CONV-01 · devolução à fila registrada na linha do tempo após logout

- Data: 2026-12-10 (horário de Brasília, UTC-3, nas evidências de contêiner)
- Task: `task_5b24962a0743` · Dispatch: `ctx_3ffee9efb914`
- Revisor: worker de revisão independente (sem edição de código, testes, documentos, estados ou catálogo)
- Alvo: pacote `artifacts/qa/conv01-logout-disposition-followup-20261210/` e as fontes `backend/migrations/0053_conversation_logout_return_event.sql`, `backend/src/app.ts` (rota `POST /api/auth/logout`, linhas 494–549, e timeline, linhas 945–958) e `backend/test/conv01-logout-disposition.test.ts`

## Veredito

**ACCEPT WITH GAPS** para o escopo focal: a alteração de código faz o que o REPORT afirma, e o registro de evento está na mesma transação da devolução. O pacote de evidência, porém, **não pode ser citado como verificado pelo manifesto** no estado atual: o `REPORT.md` não bate com o manifesto nem com o log de validação (ver G1), e há um contêiner de teste rotulado, criado depois do pacote, que não está explicado (ver G4). Essas duas pendências precisam ser resolvidas antes de o pacote ser usado como prova.

Este parecer não declara CONV-01 concluído, nem o módulo Conversas, nem a produção global.

## Distinção entre o que foi executado e o que foi apenas alegado

**Executado por mim nesta revisão (somente leitura e verificação de hash):**
- Leitura integral da migração 0053 (13 linhas), da rota de logout (`app.ts:494–549`), da rota de timeline (`app.ts:945–958`), de `db.ts:22–40`, de `migrate.ts:62–82`, de `0002_security.sql:15–33` e `:54`, e do teste focal inteiro (335 linhas).
- Recalculo de SHA-256 e tamanho de todos os 14 arquivos listados em `manifest.json`, mais `logs/12-manifest-validation.txt`, e comparação com os valores registrados.
- Recalculo de SHA-256 de `app.ts`, do teste, da migração 0053 e do mockup, comparado com `hashes-post.txt`; dos arquivos de referência (`AGENTS.md`, `PROJECT_STATE.md`, `TRACKING.md`, `README.md`, `compose.yaml`, dois docs de produto, `tests/e2e/conv01-logout-disposition-ui.test.mjs`), comparado com `hashes-pre.txt` e `hashes-post.txt`.
- Recalculo do hash da listagem de migrações (`ls backend/migrations | sha256sum`), que bate com o valor de `hashes-post.txt`.
- Busca por segredos e endpoints nos logs e no REPORT (`password`, `postgres://`, `DATABASE_URL`, `127.0.0.1:`): nenhuma ocorrência nos logs.
- Inspeção de contêineres, somente leitura (`docker ps -a --filter label=com.doctorsale.test=true`, `ss -ltn`).

**Não executado por mim (proibido pelo escopo ou fora de alcance):** nenhuma suíte de teste, nenhum `migrate`, nenhum acesso a banco, nenhum build. Os resultados de 9/9, 47/47, 52/52 migrations e exit 0 abaixo são **alegados pelo pacote**, com logs que os sustentam em parte (ver G2 e G3).

## Verificação do manifesto (independente)

| Arquivo | Resultado |
|---|---|
| 13 dos 14 entradas do `manifest.json` (logs 01–08, 10, 11, cleanup, hashes-pre, hashes-post) | Conferem em SHA-256 e bytes |
| `REPORT.md` | **Diverge.** Manifesto: 5212 bytes, `74ac2a1f…c9c2`. Atual: 5470 bytes, `7993223f…a3b6` (`ls -la` mostra o mesmo horário 12:40 do manifesto) |
| `logs/12-manifest-validation.txt` | Registra `REPORT.md: OK` e "14/14 OK". Esse resultado **não se reproduz** hoje; o log não é reexecutável com o estado atual do arquivo |
| `hashes-post.txt`, código e migração | Hashes atuais batem com `hashes-post.txt`: `app.ts` `d59af677…`, teste `b6f4f4cf…`, migração `b6a64ee9…`, mockup `beaf9f87…` (inalterado) |
| `listagem-migrations` (`hashes-post.txt`) | Reproduzido: `bf06ef19…` |

## Revisão por eixo

### 1. Atomicidade — evidência sólida (código lido)
- A devolução, o evento por conversa, a auditoria por conversa, a revogação da sessão e a auditoria final de `logout` ficam no mesmo `withTenant` (`app.ts:503–545`). `withTenant` faz `BEGIN`, `set_config` do tenant, `COMMIT`, e `ROLLBACK` em erro (`db.ts:27–38`). Portanto o evento não sobrevive a uma falha posterior.
- A migração roda dentro de `BEGIN`/`COMMIT` por migração, com `ROLLBACK` em erro (`migrate.ts:70–77`). O `DROP` e o `ADD` da constraint são atômicos.
- Caso de falha testado: o trigger que falha em `audit_events` com `action='logout'` (teste, linhas 295–320) força rollback depois dos eventos já inseridos. Esse trigger é efetivo: o `logout` é a última escrita antes do commit. Evidência executada: log 05 e 06, teste 8 passou.

### 2. RLS e tenant — evidência sólida, com uma ressalva
- `conversation_events` tem RLS com `tenant_isolation` (`0002_security.sql:25–33`) e o papel `doctorsale_app` tem apenas `SELECT, INSERT` (`0002:54`). A alteração não cria grant nem altera política (confirmado pelo texto da migração, que só troca a constraint de `kind`).
- O `INSERT` usa `p.orgId` derivado da sessão, dentro de `withTenant` (`app.ts:527–528`). A timeline é lida com `conv.view` e `visibility(...)` antes do `SELECT` (`app.ts:945–958`), e cross-tenant retorna 404 (teste, linha 226).
- Ressalva: a timeline faz `LEFT JOIN users` e expõe `actorName` (`app.ts:955–958`). Para o novo evento, supervisores com `conv.view` passam a ver o nome completo de quem devolveu a conversa. É dado de funcionário, não de paciente, e o padrão já existia para outros kinds; mas é exposição nova a ser registrada como decisão, não como efeito neutro.

### 3. Idempotência e concorrência — evidência parcial
- Há lock de usuário com `pg_advisory_xact_lock(hashtext('logout:'+userId))` (`app.ts:503`) e revalidação da sessão sob lock (`app.ts:504`). Repetição sequencial (teste 231–247) e concorrência com a mesma sessão (teste 249–268) cobrem o caso de 401 para o segundo pedido e nenhum evento duplicado.
- Limites concretos:
  - O teste de concorrência usa apenas **uma sessão** contra ela mesma. Não há teste concorrente entre **duas sessões diferentes** do mesmo usuário, nem entre logout e uma transferência/aceite concorrente de conversa. O `FOR UPDATE` das linhas de conversa (`app.ts:509`, e os demais `FOR UPDATE` de conversa em `app.ts:754–919`) indica serialização com outras rotas, mas isso foi lido no código, não testado.
  - `INSERT` de evento usa a lista `open` lida antes do `UPDATE`, e não o conjunto efetivamente atualizado. Hoje o `FOR UPDATE` impede divergência, mas não há asserção de `rowCount` do `UPDATE` igual a `open.length`.
  - `hashtext` é de 32 bits: colisões serializam logouts não relacionados. É efeito de desempenho, não de corretude.

### 4. Migration check preservation — evidência sólida
- Comparação textual: os kinds de 0052 (`0052_flow_conversation_start.sql:10`) são exatamente os de 0053 (`0053:13`) menos `logout_returned_to_queue`. Nenhum kind removido.
- Log 04 mostra a mesma constraint nos dois bancos (fresh e upgrade), e log 08 mostra 53 versões em ambos.
- Limite: o runner não guarda checksum de migração aplicada (`migrate.ts:62–82` só compara versão). Uma edição futura de migração já aplicada não é detectada. Isso é preexistente e fora do escopo, mas a regra "append-only" do cabeçalho depende de disciplina, não de ferramenta.

### 5. Dados sensíveis — sem achado de dado de saúde
- O `label` é literal fixo ('Devolvida à fila ao sair') e a auditoria passa por `sanitizeDetail` com allowlist (`audit.ts:24–30`). Nenhum texto de mensagem, contato ou endereço entra no evento.
- Fixtures do teste: nomes sintéticos ("Contato Sintético N"), telefones gerados (`5511966…`) e senha de teste constante (`test-password-123-conv01`). Sem dado real.
- Logs: nenhuma ocorrência de senha, `postgres://`, `DATABASE_URL` ou `127.0.0.1:` nos logs do pacote. O REPORT também não traz endpoint.

### 6. Afirmações versus evidência
| Afirmação do REPORT | Situação |
|---|---|
| Fresh 0001–0053, exit 0 | Log 01 mostra `migrate_ok` com 53 versões. Exit code não está no log. Parcial |
| Upgrade 0052→0053 | Logs 02 e 03 confirmam. Passou |
| Constraint idêntica nos dois bancos | Log 04 confirma. Passou |
| Focal 9/9 fresh e upgrade | Logs 05 e 06: `# pass 9`, `# fail 0`, `# skipped 0`. Passou, mas o log não registra o banco-alvo (G3) |
| Regressões 47/47 | Log 07: `# pass 47`, `# skipped 0`. Passou |
| Typecheck e build exit 0 | Logs 10 e 11 têm **0 bytes**. O exit 0 não está no pacote. **Não verificado** (G2) |
| Banco descartável, sem Compose principal nem banco principal | Não há log de conexão. **Não verificado** (G3) |
| Contêiner e porta removidos (cleanup) | Ver G4: há contêiner rotulado **em execução** com nome parecido e porta diferente |
| Manifesto 14/14 OK | **Falso hoje** para `REPORT.md` (G1) |
| Mockup, AGENTS, PROJECT_STATE, TRACKING, README, compose e docs de produto sem alteração | Hashes pós conferem com o atual e com o pré, para os arquivos que não são untracked. **Verificado** para esses arquivos |
| Frontend e e2e não tocados | `frontend/` e `tests/` são untracked (git status), sem hash de base. **Não verificado** |
| Os 7 testes PostgreSQL ignorados anteriormente | Não reavaliado por mim. **Não verificado** |

## Gaps concretos

- **G1 (bloqueante para citar o pacote como verificado).** `REPORT.md` tem hash e tamanho diferentes do manifesto. O log 12 registra OK para um arquivo que hoje não bate. Ação: regenerar o manifesto a partir do REPORT final, reemitir o log 12 com comando e saída, e registrar o motivo da alteração posterior, se houve.
- **G2.** Logs 10 e 11 estão vazios. Não há exit code nem saída de `tsc`. Ação: reexecutar com `; echo exit=$?` e salvar a saída.
- **G3.** Os logs 05–07 não gravam o host/porta/nome do banco-alvo. O isolamento do banco principal depende só do REPORT. Ação: gravar a linha de conexão mascarada (sem senha) em cada log.
- **G4 (pendência de conciliação).** `cleanup.txt` afirma que o contêiner `doctorsale-test-conv01fu-20261210` na porta 32788 foi removido. No momento da revisão, `docker ps -a --filter label=com.doctorsale.test=true` lista **`doctorsale-test-conv01-followup-20261210`**, criado às 12:42:55 -03 (após o manifesto de 12:40), `Up`, em `127.0.0.1:32790->5432`. Não é o contêiner que o cleanup nomeia, e não consigo dizer quem o iniciou (outra rodada, reexecução ou outro worker). **Não o toquei.** Ação: o responsável pelo pacote deve identificar o processo dono, confirmar se é reexecução, e só então remover, com registro.
- **G5.** Hash de `app.ts` no estado pré-mudança (`16b1846d…`) não é verificável: `backend/` é untracked e não há baseline. A alegação de que só `app.ts` e o teste mudaram depende do relato do autor.
- **G6 (cobertura de teste).** No caso 409 sem escolha, o teste confere a linha da conversa (linha 166) mas não confere **zero eventos** de linha do tempo. Não há teste de timeline para perfil sem `conv.view`. O e2e de navegador (`tests/e2e/conv01-logout-disposition-ui.test.mjs`) não foi reexecutado, então a renderização do novo kind na interface não está verificada.
- **G7 (concorrência).** Falta teste entre duas sessões distintas do mesmo usuário com `devolver_fila` simultâneo, e entre logout e transferência concorrente (ver eixo 3).
- **G8 (escopo de evidência).** `manifest.json` não cobre o código-fonte nem a migração diretamente; eles entram só via `hashes-post.txt`. A cadeia está consistente hoje, mas um manifesto que cobrisse as fontes diretamente seria mais forte.

## Limites deste parecer

- Não avalio o REPORT anterior (`artifacts/qa/conv01-logout-disposition-20261210/`) citado como decisão 2, nem o frontend, nem o e2e de navegador.
- Não reexecutei testes, para não tocar o banco nem o Compose principal, e para não alterar fontes.
- Não declaro CONV-01, o módulo Conversas ou a produção global concluídos.
- Nenhum arquivo foi editado além deste parecer. Nenhum commit, push, deploy, permissão, segredo ou mensagem externa foi usado.
