# Parecer · limitador distribuído de login (DoctorSale)

- Data: 2026-12-09
- Task: `task_6ee394807ad0` (Orca), Dispatch `ctx_72f0a507564d`
- Tipo: recomendação técnica **revisável**, não aprovada. Não altera decisão de produto, requisito, gate ou estado do projeto.
- Escopo de execução: somente leitura do código e da documentação. Nenhum teste foi executado contra banco, nenhum container foi iniciado, nenhuma migração foi criada ou aplicada, nenhuma dependência foi instalada.
- Declaração: este parecer **não afirma prontidão de produção**. Os resultados abaixo são estáticos (leitura de código). Comportamento de concorrência e de tempo de verificação de senha precisam ser medidos na implementação futura.

---

## 0. Resumo

1. **O contrato aprovado** é 5 falhas por `(organização, e-mail)` em 15 minutos, com resposta `429 too_many_attempts` (`docs/contracts/MVP-LOCAL-HTTP.md:46`).
2. **O limitador atual** (`backend/src/login-limiter.ts`) é um `Map` em memória por processo. Com `N` instâncias sem afinidade por chave, o teto efetivo vira até **5·N falhas por chave por janela**.
3. **Há uma corrida real** no fluxo atual (`backend/src/app.ts:357` checa, `app.ts:370` registra a falha depois de `await` no banco e no scrypt). Requisições concorrentes à mesma chave passam todas pela checagem antes de qualquer falha ser registrada, então o limite pode ser ultrapassado por um número proporcional à concorrência.
4. **Flood de identidades novas**: a tabela em memória é limitada a 10.000 chaves por processo. Ao encher, o limitador recusa **qualquer chave nova** (fail-closed). Isso protege a conta-alvo, mas cria negação de serviço de login de chaves novas, por instância, enquanto a tabela estiver cheia.
5. **Recomendação**: contador compartilhado em PostgreSQL (o runtime já existente), chave `HMAC-SHA256` com segredo dedicado, reserva da tentativa **antes** da verificação de senha, janela deslizante com `clock_timestamp()` do banco, `SELECT … FOR UPDATE` por chave, limpeza por varredor em lotes, teto de chaves ativas com recusa genérica, e falha do armazenamento tratada como `503` (sem verificação de senha).
6. **Não resolve** nesta etapa: limite por IP ou origem (depende de proxy confiável, GATE-03/GATE-04), escolha do algoritmo de hash (GATE-02, scrypt é provisório), bloqueio de conta como negação de serviço direcionada (DEF-04, DEC), e auditoria sem limite para organização desconhecida (DEF-02).

---

## 1. Fontes lidas

| Fonte | O que confirma |
|---|---|
| `backend/src/login-limiter.ts` | Constantes `LOGIN_MAX_FAILURES=5`, `LOGIN_WINDOW_MS=15 min`, `LOGIN_MAX_KEYS=10_000`; `blocked`, `fail`, `clear`, `sweep` (só quando cheio), fail-closed com tabela cheia. |
| `backend/src/app.ts:229` | `new LoginLimiter()` criado uma vez por processo. |
| `backend/src/app.ts:350–380` | Rota `POST /api/auth/login`: validação de slug e e-mail (400), `limiter.blocked(key)` (429, antes de qualquer consulta), `auth_find_user`, `verifyPassword` com `dummyHash` para conta inexistente, `limiter.fail` (370), `audit login_fail` só para conta conhecida, `limiter.clear` (378). |
| `backend/src/app.ts:177` | `trustProxy: false`. |
| `backend/test/login-limiter.test.ts` | Testes unitários do limitador com relógio injetado (cinco falhas, janela, `clear`, poda, teto, fail-closed, flood). Como a classe não é exportada para o E2E, eles testam só o processo. |
| `backend/test/auth-hardening.test.ts:172` | Regressão de rota: sexta tentativa recusada sem `auth_find_user`. Usa pool falso; não exercita concorrência nem banco. |
| `tests/e2e/security.test.mjs:63` | Bloqueio após 5 falhas com um e-mail único. Não cobre concorrência, janela, multi-instância nem reset. |
| `backend/src/db.ts` | Pool `max: 10`, `connectionTimeoutMillis: 3000`; `withTenant` com `set_config(..., true)`. |
| `backend/src/migrate.ts` | Migrações aplicadas uma vez, sob `pg_advisory_lock(70110001)`. **Não há migração de reversão (down).** |
| `backend/src/config.ts:21` | `readSecretFile` (padrão de segredo em arquivo, já usado por migração e seed). |
| `backend/src/contact-status-automation.ts:27` | Padrão de varredor com `pg_try_advisory_xact_lock(hashtextextended(...))` e lotes. |
| `backend/migrations/0002_security.sql:73–110` | Padrão de funções `SECURITY DEFINER` para autenticação antes do contexto de organização (`auth_find_user`, `session_resolve`). |
| `backend/migrations/0030_least_privilege_users_sessions.sql` | Papel `doctorsale_app` sem leitura de hashes e sem `UPDATE` direto de sessões. |
| `backend/migrations/` | Última migração existente: `0040_flows_core.sql`. |
| `backend/src/security.ts:49` | `normalizeEmail` = `trim().toLowerCase()`. |
| `docs/architecture/MVP-LOCAL-DECISIONS.md:35` | "Limite de login em memória por processo. Produção precisa de limite compartilhado." |
| `docs/architecture/PRODUCTION-READINESS-ROADMAP.md:63` | P0 exige hash apropriado e "limitação de login compartilhada entre instâncias". |
| `docs/qa/AUTH-SESSION-SECURITY-REVIEW.md:51–97, 159–178` | DEF-01 (crescimento do mapa), DEF-02 (auditoria sem limite), DEF-04 (bloqueio por conta, DEC), GATE-03 (limite compartilhado, gate de produção), GATE-04 (hosting e proxy). |

Não foram lidos conteúdos de `secrets/` nem de `.env`. Não foi lido nenhum dado de paciente ou cliente.

---

## 2. Comportamento atual e risco quantificado

| # | Cenário | Estado atual (estático) | Efeito quantificado | Classificação |
|---|---|---|---|---|
| R1 | Multi-instância sem afinidade | Cada processo mantém seu próprio contador (`app.ts:229`). | Teto efetivo por chave e janela: **5·N**. Com N=2, 10 falhas; com N=3, 15. Hipótese de N: a topologia de produção não foi aprovada. | Gate de produção (GATE-03). Não é defeito local, mas é o que o contrato proíbe. |
| R2 | Concorrência na mesma chave | `blocked` em `app.ts:357` ocorre antes de `await`; `fail` em `app.ts:370` ocorre depois de `await` no banco e no scrypt. Toda requisição que chega durante a janela de verificação passa. | Tentativas admitidas por chave ≈ 5 + λ·T, onde λ é a taxa de chegada à chave e T é o tempo entre a checagem e o registro da falha. **Ilustrativo** (não medido): λ=10/s e T=0,2 s dão ≈ 2 extras; λ=100/s e T=0,5 s dão ≈ 55. | Defeito local, corrigível no código. |
| R3 | Flood de chaves novas (cardinalidade) | Teto de 10.000 chaves por processo. Com tabela cheia, `blocked` retorna `true` para qualquer chave sem histórico (`login-limiter.ts:blocked`). | Para manter a tabela cheia, o atacante precisa de ≈ **11 chaves falhas novas por segundo por instância** (10.000 / 900 s). Enquanto isso durar, logins de chaves sem histórico são recusados naquela instância. Chaves já conhecidas não são liberadas (teste `flood não zera vítima`). | Negação de serviço de login por instância. Não libera conta-alvo. |
| R4 | Memória | Teto de 10.000 chaves. Estimativa (não medida): ~250–300 bytes por chave (string + até 5 timestamps). | Ordem de **2–4 MB por instância** no teto. A limpeza só roda quando a tabela enche (`sweep` em `isFull`). | Corrigido localmente; resíduo aceitável. |
| R5 | Bloqueio direcionado à vítima | Cinco senhas erradas bloqueiam o par `(org, e-mail)` por 15 min, antes de consultar o banco (`app.ts:357`). | Negação de serviço de baixo custo, reexecutável. Por contrato, ocorre em cada instância. | DEF-04, **DEC**. Não muda com este parecer. |
| R6 | Vazamento em memória | A chave do mapa contém `slug|e-mail` em texto plano. | Quem tiver acesso ao processo lê e-mails. Não há persistência. | Corrigido pelo design proposto (seção 7). |
| R7 | Enumeração de contas | Bloqueio ocorre antes da consulta, então a resposta de bloqueio é igual para conta existente e inexistente. Conta inexistente usa `dummyHash`. | Sem oráculo pelo bloqueio. Deve ser preservado. | Invariante a manter (AC-09). |
| R8 | Chave com variações do mesmo e-mail | `normalizeEmail` faz `trim` e `toLowerCase` (JS). A busca no banco usa `lower(p_email)`. Normalização Unicode não é aplicada. | Variações Unicode (NFC/NFD) geram chaves diferentes e não casam com a conta no banco, então não aumentam a cota de uma conta real. Divergência entre `toLowerCase` do JS e `lower()` do PostgreSQL é possível em casos raros. | Baixo. Coberto pelo teste AC-12. |

**Conclusão de risco.** O contrato de 5 falhas em 15 minutos **não é cumprido** com mais de uma instância (R1), e a checagem não é atômica com a contagem (R2). O risco de flood (R3) afeta disponibilidade, não a conta-alvo. A correção de R1 e R2 exige estado compartilhado e reserva atômica.

---

## 3. Opções técnicas

| Opção | Descrição | Prós | Contras | Decisão |
|---|---|---|---|---|
| A | Manter em memória e fixar afinidade por chave no balanceador | Sem mudança de código | Não funciona para failover; contador some ao reiniciar ou trocar de instância; depende de balanceador ainda não aprovado. | Rejeitada |
| B | Redis ou outro armazenamento novo | Latência baixa; operações atômicas prontas | Nova dependência e nova infraestrutura, sem aprovação. Viola "não instalar dependências sem ordem de trabalho". | Rejeitada nesta fase; reavaliar só com aprovação de arquitetura |
| C | Limite no proxy (`limit_req`) por IP | Barato; absorve volume bruto | Não é por conta; depende de `trustProxy` e de hosting (GATE-04); IP em claro na configuração e em logs de borda. Não substitui o contrato por `(org, e-mail)`. | Complementar, decisão separada (DEC) |
| D | **PostgreSQL existente**: tabela pseudonimizada + funções `SECURITY DEFINER` com `SELECT … FOR UPDATE` | Usa o banco já aprovado e as funções de autenticação já existentes; atomicidade e concorrência testáveis em PostgreSQL descartável; sem dependência nova. | Uma escrita por tentativa de login; contagem exata de cardinalidade exige cuidado (seção 5). | **Recomendada** |
| E | Bloqueio em transação longa (`pg_advisory_xact_lock` por chave) cobrindo o scrypt | Serialização perfeita por chave | Segura uma conexão do pool (`max 10`) durante o scrypt; um flood numa chave esgota o pool e derruba o login de outras contas. | Rejeitada |

---

## 4. Recomendação para o runtime PostgreSQL

### 4.1 Chave derivada

- Chave = `HMAC-SHA256(LOGIN_THROTTLE_KEY, canonical(orgSlug, emailNormalizado))`.
- `canonical` usa codificação sem ambiguidade (por exemplo, JSON de array `[orgSlug, email]`), não concatenação com separador.
- `LOGIN_THROTTLE_KEY`: 32 bytes aleatórios, em arquivo fora do repositório, lido com `readSecretFile` (padrão de `config.ts`). Validar tamanho na inicialização e recusar iniciar sem ele. Não reutilizar segredo de banco, de sessão nem de seed.
- Por que HMAC e não SHA-256 simples: o espaço de e-mails é enumerável offline. Sem o segredo, um dump do banco não permite testar e-mails contra a tabela.
- Rotação: trocar o segredo zera contadores em aberto. Aceitável como operação planejada; registrar no runbook. Não é controlado pelo atacante.
- Canonicalização: aplicar a mesma normalização antes do HMAC e da busca. Decisão pendente se `normalizeEmail` deve usar NFKC (AC-12).

### 4.2 Tabela e funções (esboço, não é migração)

```sql
-- Esboço para revisão. Não é migração e não foi aplicado.
CREATE TABLE public.login_throttle (
  key_digest     bytea PRIMARY KEY CHECK (octet_length(key_digest) = 32),
  failed_at      timestamptz[] NOT NULL DEFAULT '{}',   -- no máximo LOGIN_MAX_FAILURES entradas
  last_failed_at timestamptz                              -- para varredura e contagem de cardinalidade
);
CREATE INDEX login_throttle_last_idx ON public.login_throttle (last_failed_at);
REVOKE ALL ON public.login_throttle FROM PUBLIC;
-- doctorsale_app não recebe acesso direto à tabela; apenas às funções abaixo.

-- Reserva: conta a tentativa ANTES da verificação de senha.
-- Retorna 'allowed' | 'blocked' (com segundos até liberar) | 'saturated'.
CREATE FUNCTION public.login_throttle_reserve(p_key bytea, p_max int, p_window interval, p_max_keys int)
  RETURNS TABLE (outcome text, retry_after_s int)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  now_ts timestamptz := clock_timestamp();
  recent timestamptz[];
  r      public.login_throttle%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.login_throttle WHERE key_digest = p_key) THEN
    -- Cardinalidade: ver seção 5 (contagem limitada e aproximação aceita).
    IF (SELECT count(*) FROM (SELECT 1 FROM public.login_throttle
          WHERE last_failed_at > now_ts - p_window LIMIT p_max_keys) s) >= p_max_keys THEN
      RETURN QUERY SELECT 'saturated'::text, 0; RETURN;
    END IF;
    INSERT INTO public.login_throttle (key_digest) VALUES (p_key) ON CONFLICT DO NOTHING;
  END IF;

  SELECT * INTO r FROM public.login_throttle WHERE key_digest = p_key FOR UPDATE;
  recent := ARRAY(SELECT t FROM unnest(r.failed_at) t WHERE t > now_ts - p_window);

  IF cardinality(recent) >= p_max THEN
    UPDATE public.login_throttle SET failed_at = recent WHERE key_digest = p_key;
    RETURN QUERY SELECT 'blocked'::text,
      ceil(extract(epoch FROM (
        (SELECT min(t) FROM unnest(recent) t) + p_window - now_ts)))::int;
    RETURN;
  END IF;

  recent := recent || now_ts;
  UPDATE public.login_throttle
     SET failed_at = ARRAY(SELECT t FROM unnest(recent) t ORDER BY t DESC LIMIT p_max),
         last_failed_at = now_ts
   WHERE key_digest = p_key;
  RETURN QUERY SELECT 'allowed'::text, 0;
END $$;

-- Sucesso: zera o contador da chave (equivale ao clear atual).
CREATE FUNCTION public.login_throttle_clear(p_key bytea) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  UPDATE public.login_throttle SET failed_at = '{}', last_failed_at = NULL WHERE key_digest = p_key
$$;

-- Varredura: remove só chaves cuja última falha saiu da janela, em lotes.
CREATE FUNCTION public.login_throttle_sweep(p_window interval, p_batch int) RETURNS int
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  WITH d AS (
    DELETE FROM public.login_throttle WHERE key_digest IN (
      SELECT key_digest FROM public.login_throttle
       WHERE last_failed_at < clock_timestamp() - p_window
       LIMIT p_batch FOR UPDATE SKIP LOCKED)
    RETURNING 1)
  SELECT count(*)::int FROM d
$$;

REVOKE ALL ON FUNCTION public.login_throttle_reserve(bytea, int, interval, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_clear(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_sweep(interval, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.login_throttle_reserve(bytea, int, interval, int) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_clear(bytea) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_sweep(interval, int) TO doctorsale_app;
```

Pontos a revisar no esboço:
- Em `reserve`, a tentativa bloqueada **não** é acrescentada ao array (igual ao código atual, em que `blocked` não chama `fail`).
- A 5ª tentativa é admitida e conta; se falhar, a 6ª é bloqueada. Isso reproduz "5 falhas bloqueiam, 4 não" (`login-limiter.test.ts`, primeiro teste).
- A janela usa `clock_timestamp()` do banco: um único relógio para todas as instâncias. Testes ajustam `failed_at` com `UPDATE` do dono, não por função de runtime.
- A função nunca recebe e-mail, slug ou IP; recebe só o digest.
- `SECURITY DEFINER` com `search_path` fixo segue o padrão de `0002_security.sql`.
- O `ORDER BY ... LIMIT` em `reserve` garante no máximo `p_max` timestamps.

### 4.3 Fluxo do login proposto

```
chave = HMAC(segredo, canonical(orgSlug, email))
resultado = login_throttle_reserve(chave, 5, '15 minutes', TETO_CHAVES)   -- autocommit, uma instrução
se 'blocked'   -> 429 too_many_attempts + Retry-After          (sem consulta a usuários)
se 'saturated' -> 429 too_many_attempts (mesmo corpo)          (sem consulta a usuários)
se erro        -> 503 unavailable                              (sem verificação de senha)
achado = auth_find_user(slug, email)                           (inalterado)
ok     = verifyPassword(...)                                   (fora de qualquer transação)
se !ok ou inativo -> audit login_fail (se conta conhecida) + 401 (falha já contada na reserva)
se ok  -> login_throttle_clear(chave); se falhar, 503 sem sessão; senão cria sessão (inalterado)
```

Observação: a falha é contada **na reserva**. Isso dispensa `fail()` pós-verificação e elimina a corrida R2. Um erro de banco depois da reserva e antes do `clear` mantém a contagem, o que é conservador (fail-closed).

---

## 5. Transação, concorrência, expiração e limpeza

- **Atomicidade por chave**: `SELECT … FOR UPDATE` na linha da chave serializa reservas da mesma chave em todas as instâncias. A transação dura uma instrução, então o scrypt não segura conexão do pool (evita a opção E da seção 3).
- **Inserção de chave nova**: `INSERT … ON CONFLICT DO NOTHING` seguido do `SELECT … FOR UPDATE` cobre a corrida de duas instâncias criando a mesma chave.
- **Sem transação longa**: `reserve` e `clear` são instruções independentes. O pool (`max 10`) recebe uma instrução curta por login além da consulta existente.
- **Relógio**: `clock_timestamp()` do banco. Não usar `Date.now()` do processo para a janela (desvio entre instâncias).
- **Expiração**: janela deslizante sobre o array de até 5 timestamps. Entradas antigas são descartadas em cada reserva da própria chave.
- **Limpeza**: `login_throttle_sweep` em lotes, `FOR UPDATE SKIP LOCKED`, executado periodicamente por cada instância sob `pg_try_advisory_xact_lock(hashtextextended('login-throttle-sweep', 0))`, o mesmo padrão de `contact-status-automation.ts`. Remove apenas chaves cuja última falha saiu da janela; nunca remove chave ativa, o que impede reset por flood.
- **Cardinalidade (teto)**: contagem com `LIMIT p_max_keys` é O(teto) por chave nova no pior caso. Com saturação sustentada (≈11 chaves/s), isso pode pesar. Alternativas a medir na implementação: contador aproximado mantido pelo varredor, ou `pg_class.reltuples`. A escolha depende de medição, não de preferência.
- **Teto aproximado**: entre checagem e inserção há uma janela de corrida. O teto pode ser excedido em até o número de inserções concorrentes (no máximo instâncias × 10 conexões). Documentar como tolerância, ou serializar a checagem com advisory lock global, se a decisão for exata.
- **Valor do teto**: 10.000 por instalação é o valor atual por processo, usado como ponto de partida. Não aprovado; calibrar com a carga medida.

---

## 6. Limites e respostas HTTP

| Situação | HTTP | Corpo | Cabeçalho | Observação |
|---|---|---|---|---|
| Entrada inválida (slug, e-mail, senha) | 400 | inalterado | — | Antes do limitador: não consome cota. |
| Permitida, senha errada | 401 `invalid_credentials` | inalterado | — | Falha já contada na reserva. |
| Chave bloqueada (5 em 15 min) | 429 `too_many_attempts` | inalterado | `Retry-After` = segundos até a falha mais antiga sair da janela | Igual para conta existente e inexistente (AC-09). `Retry-After` é novo: **decisão a aprovar**. |
| Teto de chaves atingido, chave nova | 429 `too_many_attempts` | **mesmo corpo** | `Retry-After` fixo (valor a definir, ex.: 60 s) | Não revelar saturação, para não criar oráculo. Sinal operacional por métrica agregada, sem chave. |
| Falha do armazenamento de limite | 503 `unavailable` | mensagem genérica existente | — | Fail-closed: nenhuma verificação de senha. |
| Sucesso | 200 + cookie | inalterado | — | `clear` após verificação. |

Limites de tamanho e de origem existentes (`bodyLimit: 16 KiB`, validação de origem) não mudam.

---

## 7. Privacidade

- **Não persistir e-mail, slug, IP, identificador de usuário ou user-agent** na tabela. Só `key_digest` (32 bytes) e timestamps.
- **Não logar** chave, e-mail ou slug em erros de limitador. Métricas por resultado (`allowed`, `blocked`, `saturated`, `error`) sem identificador.
- **Remover o texto plano em memória**: o estado atual guarda `slug|e-mail` no mapa do processo (R6). O design proposto elimina isso.
- **Auditoria**: mantém `login_fail` apenas para conta conhecida, com identificador de usuário, sem e-mail. DEF-02 (auditoria para organização desconhecida) **continua aberto** e não é resolvido aqui.
- **Retenção**: digests vivem no máximo a janela de 15 min mais o atraso do varredor. Porém, backups guardam esses digests pelo prazo de retenção de backup. Digest de e-mail é **dado pessoal pseudonimizado**. O prazo depende de P-05 (retenção), gate pendente.
- **IP**: não entra neste desenho. Um limite por origem exige decisão de proxy confiável (GATE-04) e deve usar digest com segredo separado e tabela com teto próprio. Não é aprovado por este parecer.

---

## 8. Estratégia de teste multi-instância

Execução futura, somente em projeto QA isolado (rede, volume, porta e label próprios; `doctorsale-mvp-pgdata` fora de alcance). Não executar contra o Compose principal.

| ID | Tipo | Cenário | Critério |
|---|---|---|---|
| LT-T01 | Reprodução (antes da correção) | 40 logins concorrentes com senha errada, mesma chave, duas instâncias `buildApp` com pools separados no mesmo banco | Registrar quantas chegam à verificação no código atual (esperado >5). Serve de linha de base. |
| LT-T02 | Concorrência | Mesmo cenário após a correção | Exatamente 5 chegam à verificação; 35 recebem 429. |
| LT-T03 | Janela | 5 falhas, avançar `failed_at` no banco (dono), 6ª tentativa | 6ª recusada enquanto a janela não vence; aceita depois. |
| LT-T04 | Compartilhamento | 4 falhas na instância A, sucesso na instância B, 5 falhas na A | Contador zerado pelo sucesso; comportamento idêntico ao de uma instância. |
| LT-T05 | Flood | 10.001 chaves distintas falhas; depois chave da vítima e chave nova | Vítima continua bloqueada; chave nova recebe 429 genérico; linhas ≤ teto + concorrência. |
| LT-T06 | Limpeza | Varredor com chaves expiradas e ativas | Só expiradas são removidas; lote respeitado; sem remoção de chave ativa. |
| LT-T07 | Falha do armazenamento | Revogar `EXECUTE` da função do papel de runtime | 503 `unavailable`; `auth_find_user` e `verifyPassword` não são chamados (spy). |
| LT-T08 | Privacidade | Depois do fluxo, buscar o e-mail de teste e o slug em toda a tabela e nos logs | Zero ocorrências. |
| LT-T09 | Grants | `db-checks` como papel de runtime | Sem `SELECT`/`INSERT`/`UPDATE`/`DELETE` direto na tabela; funções executáveis. |
| LT-T10 | Configuração | Inicializar sem segredo, com segredo curto, e com `NODE_ENV=production` e modo memória | Recusa de inicialização nos três casos. |
| LT-T11 | Unitário | Porte dos testes atuais (`login-limiter.test.ts`) para o novo armazenamento com relógio do banco | Mesmos resultados de contrato. |
| LT-T12 | Canonicalização | Variações Unicode e caixa do mesmo e-mail | Mesma chave ou regra explícita documentada. |
| LT-T13 | Multi-container (opcional, depois) | Duas réplicas da API atrás do proxy no projeto QA | Mesmo contrato da LT-T02 pela borda HTTP. |

Medições necessárias antes de fixar o teto e a estratégia de contagem: tempo de `verifyPassword` (scrypt, N=16384, em hardware do ambiente de destino) e custo da contagem com `LIMIT` no teto cheio.

---

## 9. Disponibilidade e falha do banco

- Se o banco cair, `auth_find_user` já falha hoje. A nova dependência não piora a disponibilidade de login **quando o banco inteiro cai**.
- Se só a função de limite falhar (permissão errada, função ausente, saturação de conexões), o login responde `503`. Não há bypass para a verificação. É uma escolha consciente: fail-closed prefere indisponibilidade a aceitar tentativas sem contagem.
- Pool: uma instrução extra por login, curta. Com `max 10`, a carga de login de alto volume precisa ser medida antes de produção.
- Saturação de cardinalidade: nega chaves novas com 429 genérico, mas não afeta chaves já contadas nem outras rotas.
- Probabilidade de rejeição indevida: legítimo com erro de digitação cai no mesmo limite de hoje. Não há mudança de contrato.

---

## 10. Migração e rollback

Não há migração de reversão no padrão atual (`migrate.ts` aplica cada versão uma vez). Portanto:

1. **Migração `0041_login_throttle.sql`** (número provisório): cria tabela, índice, funções e grants (seção 4.2). Aditiva, sem backfill. O código antigo não lê a tabela. **Verificar colisão de número** com migrações em trabalho paralelo (0038–0040 aparecem em trabalho recente) antes de implementar.
2. **Código**: novo módulo de armazenamento de limite com a mesma interface do limitador atual; `app.ts` passa a usá-lo. Em `NODE_ENV=production`, o modo em memória é recusado na inicialização (AC-11).
3. **Ordem de implantação** (quando autorizada): aplicar migração → implantar API nova → validar `readiness` e LT-T02 em ambiente de QA.
4. **Rollback do código**: reimplantar a imagem anterior. Isso **reabre R1 e R2** (limite por processo). Só deve ser aceito como medida temporária, registrada como decisão com prazo, e nunca em produção sem aprovação.
5. **Rollback do dado**: a tabela é descartável (só guarda janelas de 15 min). Remover com script de reversão **a escrever e testar** no projeto QA. Não há perda de dado de negócio.
6. **Segredo**: criar `LOGIN_THROTTLE_KEY` antes da implantação. Sem ele, a API não sobe (LT-T10).
7. Nenhum passo deve tocar `doctorsale-mvp-pgdata`. Nenhum passo é executado por este parecer.

---

## 11. Garantia local, implantação e pendências

| Afirmação | Tipo | Estado |
|---|---|---|
| Contagem exata de 5 falhas com janela deslizante, em um banco | **Local/testável** (LT-T02, LT-T03) | Não implementado; desenho validado por leitura |
| Atomicidade entre instâncias com a mesma base | **Local/testável** com PostgreSQL e duas instâncias (LT-T02, LT-T04) | Não implementado |
| Flood não libera conta-alvo | **Local/testável** (LT-T05) | Comportamento já coberto em memória; repetir no novo armazenamento |
| Teto de memória e de linhas | **Local/testável** (LT-T05, LT-T06) | Não implementado |
| Multi-instância real atrás de balanceador sem afinidade | **Implantação**, depende de topologia | Não aprovada |
| Limite por IP ou origem | **Segurança de borda**, depende de proxy confiável e hosting | GATE-03/GATE-04, pendente |
| Algoritmo de hash de senha | **Configuração/arquitetura** | GATE-02, scrypt provisório |
| Valor do teto, `Retry-After` do saturado, política de rotação do segredo, prazo de retenção de digests em backup | **Não aprovados** | Decisões pendentes |
| Bloqueio de conta como negação de serviço direcionada | **DEC** (DEF-04) | Não alterado por este parecer |

**Este parecer não afirma prontidão de produção.** O aceite local da futura implementação não fecha o gate P0 de limite compartilhado: ele depende de topologia, de segredo em produção e de decisão de owner técnico.

---

## 12. Dependências e gates pendentes

- **Owner técnico**: pendente (TRACKING: "Confirmar empresa e owner técnico"). Sem ele, não há aprovação do desenho.
- **GATE-03** (limite compartilhado e por origem): resolvido em parte por este desenho (contagem compartilhada). Limite por origem continua pendente.
- **GATE-02** (hash de senha): afeta custo de verificação, portanto o teto e as medições. Pendente.
- **GATE-04** (hosting, proxy, `trustProxy`, cookie `Secure`): afeta IP, `Retry-After` atrás de proxy e topologia.
- **P-05** (retenção, eliminação e backup): prazo dos digests em backup.
- **DEF-04** (DEC): bloqueio por conta como negação de serviço. Permanece como decisão de produto.
- **DEF-02** (auditoria sem limite para organização desconhecida): fora deste desenho, continua aberto.
- **Gestão de segredo** em produção: depende de hosting.
- **Numeração de migração**: coordenar com trabalho em andamento.

---

## 13. Matriz de aceite (para implementação futura)

| ID | Critério | Evidência esperada | Tipo |
|---|---|---|---|
| AC-01 | Cinco falhas bloqueiam; a quarta não (contrato) | LT-T02 e teste unitário portado | Local |
| AC-02 | Limite coordenado entre instâncias com a mesma base | LT-T02, LT-T04 | Local |
| AC-03 | Sob concorrência, no máximo 5 tentativas chegam à verificação por janela | LT-T01 (linha de base) e LT-T02 | Local |
| AC-04 | Janela deslizante com relógio do banco; expiração correta | LT-T03 | Local |
| AC-05 | Sucesso zera o contador em qualquer instância | LT-T04 | Local |
| AC-06 | Flood de chaves novas não libera conta-alvo nem remove chave ativa | LT-T05, LT-T06 | Local |
| AC-07 | Teto de linhas respeitado, com tolerância documentada | LT-T05 | Local |
| AC-08 | Falha do armazenamento gera 503 sem verificação de senha | LT-T07 | Local |
| AC-09 | Resposta de bloqueio igual para conta existente e inexistente | Teste de rota comparando corpo e cabeçalhos | Local |
| AC-10 | Sem e-mail, slug ou IP em claro na tabela, nos logs e em métricas | LT-T08 | Local |
| AC-11 | Produção recusa modo em memória e segredo ausente ou curto | LT-T10 | Local |
| AC-12 | Canonicalização de e-mail definida e testada | LT-T12 | Local |
| AC-13 | Grants: runtime sem acesso direto à tabela | LT-T09 (db-checks) | Local |
| AC-14 | Varredor remove só expiradas, em lotes | LT-T06 | Local |
| AC-15 | Multi-container real atrás da borda | LT-T13 | Implantação/QA |
| AC-16 | Medições de scrypt e do custo de contagem registradas | Relatório com ambiente, versão e hardware | Implantação/QA |
| AC-17 | Migração e rollback ensaiados em projeto QA isolado | Registro de execução com IDs de recurso | Implantação/QA |
| AC-18 | Nenhuma alteração em `doctorsale-mvp-pgdata` nem em volumes desconhecidos | Leitura de inventário Docker antes e depois | Operação |

---

## 14. Comandos e evidências para a implementação futura

Comandos já existentes no projeto (não executados por este parecer):

```sh
cd backend && npm run typecheck && npm run build && npm test
```

- `npm test` roda `node --import tsx --test test/*.test.ts` (`backend/package.json`).
- Testes E2E e isolamento de QA: seguir `scripts/verify-local.sh` e os relatórios de QA existentes (`docs/qa/VERIFY-LOCAL-QA.md`, `docs/qa/LEAST-PRIVILEGE-USERS-SESSIONS-QA.md`). Usar somente projeto, volume, porta e rede de QA próprios, com secrets sintéticos.
- Evidências esperadas: saída dos comandos com contagem, versões, hashes do HTML de referência (`docs/references/SHA256SUMS`), inventário Docker antes e depois, capturas de logs sem chave ou e-mail (ver DEF-03: o logger do Fastify está desligado, então a varredura de logs da API é fraca e deve ser complementada por teste dirigido).
- Nenhum comando deve tocar `doctorsale-mvp-pgdata` ou o Compose principal.

---

## 15. Achados adicionais

1. **R2 não aparece nos testes atuais.** `login-limiter.test.ts` testa o limitador isolado, e `auth-hardening.test.ts` usa pool falso. Nenhum teste reproduz concorrência com banco real. A linha de base LT-T01 deve ser feita antes de qualquer correção.
2. **O teste de rota de DEF-01 usa chamadas sequenciais.** Não detecta a corrida (R2).
3. **O log de bloqueio não existe.** Sem métrica, um flood é invisível. O desenho prevê métricas agregadas, mas o logger atual (DEF-03) precisa ser corrigido para isso.
4. **Clock e o teste de janela**: os testes atuais usam relógio injetado. No banco, o teste precisa ajustar `failed_at` com o dono, o que é diferente do padrão atual. Documentar.

---

## 16. Limites deste parecer

- Leitura estática. Nenhum teste foi executado. Os números de risco de R2, R3 e R4 são estimativas de raciocínio, não medições.
- Não foi lido nenhum segredo, credencial ou dado de paciente ou cliente.
- O esboço SQL da seção 4.2 não foi validado em PostgreSQL. A validação é parte de LT-T01 a LT-T11.
- Este parecer não decide produto, não altera requisito e não muda nenhum item marcado como pendente nos documentos de estado.
- Para aceitação, o coordenador deve revisar as seções 2, 4, 5, 10 e 11 e decidir os pontos listados na seção 12.

---

# Adendo · 2026-12-09 · correção de semântica concorrente

- Origem: follow-up da Task `task_00fc79ab3dde`. Revisa somente este parecer. Não altera código, produto, contratos, banco, migrações, containers, volumes nem estado do projeto.
- Escopo: corrige §4.2, §4.3, §5 (cardinalidade), §9 (erro após reserva) e AC-03/AC-05 do corpo original. Esses trechos ficam **superseded** por este adendo; não são mais recomendação.
- Convenção: todo número abaixo é **hipótese (H)** ou **especificação**. Nenhuma medição foi executada. A evidência futura está indicada por AC.

## A1. Problemas do desenho original

1. **Reserva conta login válido como falha.** No §4.2, a reserva acrescenta o timestamp antes do scrypt. Um login válido em andamento ocupa uma vaga do limite. Com 5 tentativas válidas concorrentes da mesma pessoa (ex.: duas abas, retry automático), a 6ª é recusada mesmo sem nenhuma falha. Isso contraria "5 falhas", que fala de falhas, não de tentativas.
2. **`clear` apaga o histórico inteiro.** O `login_throttle_clear` do §4.2 zera `failed_at` da chave. Se uma falha concorrente foi confirmada depois de o login válido começar, ela é apagada e a janela de 5 falhas é subcontada.
3. **§9 estava errado.** Dizia que erro após a reserva "mantém a contagem". Sem confirmação do resultado, não é possível saber se a senha estava certa; a regra precisa ser explícita (A6, DEC-LT-2).
4. **Teto de cardinalidade aproximado sem limite verificável.** O `count(*) … LIMIT` do §4.2 tem corrida entre checagem e inserção de tamanho não limitado (§5 original). Substituído por A5.
5. **Lease sem renovação.** Se o scrypt demorar mais que um tempo fixo, outra tentativa assume a chave e as duas verificam ao mesmo tempo. Isso gera superação não limitada.

## A2. Estratégias comparadas

Notação: **F** = falhas confirmadas na janela; **Q** = verificações admitidas e ainda sem resultado; **P** = máximo de verificações simultâneas por chave; **T_v** = tempo de verificação (scrypt + fila do threadpool), não medido.

| Estratégia | Regra de admissão | Falha confirmada | Verificações simultâneas por chave | Login válido concorrente | Pool durante scrypt | Multi-instância | Negação de serviço |
|---|---|---|---|---|---|---|---|
| **A · atual corrigida** (checar antes, contar depois) | F < 5 | conta depois | sem limite; ≈ λ·T_v extras (H) | nunca recusado por concorrência | nenhuma conexão retida | falha com N instâncias (5·N) e corrida entre instâncias | flood de chaves e bloqueio por conta inalterados |
| **B · pendente contada como falha** (reserva por ID, conta na reserva, libera só a própria no sucesso) | F + Q < 5 | já contada na reserva | até 5 − F | **pode ser recusado** sem falha (ex.: 5 abas válidas) | nenhuma | exata no banco | atacante com 5 requisições em voo bloqueia login legítimo enquanto durarem |
| **C · lease de P=1 por chave + falha confirmada + renovação** (recomendada) | F < 5 e nenhuma verificação ativa na chave | conta depois, com ID | **1** (salvo crash, ver A4) | **recusado temporariamente (busy)** por até T_v | nenhuma (lease é linha, não transação) | exata no banco | busy só enquanto F < 5; ao atingir 5, bloqueio de 15 min (DEC existente) |
| **D · lease de P>1** | F < 5 e Q < P | conta depois | até P | recusado busy com menos frequência | nenhuma | exata no banco | superação de até P−1 falhas por janela (H) |
| **E · transação com lock por chave durante scrypt** | lock exato | conta depois | 1 | recusado por espera | **uma conexão por verificação em espera**, pool máx. 10 | exata | rejeitada: k requisições à mesma chave retêm k conexões; outras contas recebem timeout (`connectionTimeoutMillis` 3 s) |

Leituras:
- **A** não preserva o contrato sob concorrência: a superação é λ·T_v (H; ex.: 10 req/s e T_v = 0,2 s dão ≈ 2 extras por janela na mesma chave).
- **B** preserva "5 falhas" sem superação, mas viola "falhas" ao recusar login válido concorrente. A recusa indevida é previsível e não é rara em clientes com retry.
- **C** preserva a contagem exata de falhas confirmadas. O custo é recusa temporária (busy) de logins concorrentes da **mesma conta**, por no máximo T_v por tentativa. Esse custo é decisão de produto (DEC-LT-1).
- **D** reduz busy e supera o contrato em até P−1 falhas. Só é aceitável se o contrato for lido como "aproximadamente 5"; não é a leitura literal.
- **E** é exata, mas multiplica o uso de conexões pelo número de requisições à mesma chave. Não é aceitável com pool máximo 10.

## A3. Recomendação: estratégia C

**Decisão de desenho recomendada: C com P=1.** Preserva a contagem literal de falhas confirmadas, mantém zero conexões retidas durante o scrypt e é exata entre instâncias, salvo o caso de crash tratado em A4. O custo que falta decidir é a recusa temporária de logins concorrentes válidos da mesma conta (DEC-LT-1).

**Não há desenho que preserve, sem custo, ao mesmo tempo: (i) concorrência, (ii) contagem exata de falhas e (iii) logins válidos concorrentes sem recusa.** Por isso o adendo não escolhe o terceiro item por inferência: ele fica como decisão pendente explícita.

## A4. Reservas com identificador e lease renovável

Modelo de dados (esboço para revisão, não é migração):

```sql
-- Esboço. Não aplicado.
CREATE TABLE public.login_throttle_config (
  id            int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_failures  int NOT NULL CHECK (max_failures BETWEEN 1 AND 20),          -- 5 aprovado
  window_ms     int NOT NULL CHECK (window_ms BETWEEN 60000 AND 3600000),   -- 900000 aprovado
  lease_ms      int NOT NULL CHECK (lease_ms BETWEEN 1000 AND 60000),       -- H: 10000
  renew_ms      int NOT NULL CHECK (renew_ms BETWEEN 500 AND 30000),        -- H: 3000
  grace_ms      int NOT NULL CHECK (grace_ms BETWEEN 0 AND 60000),          -- H: 2000
  max_keys      int NOT NULL CHECK (max_keys BETWEEN 1 AND 1000000)         -- decisão DEC-LT-3
);
CREATE TABLE public.login_throttle_meta (
  id        int PRIMARY KEY CHECK (id = 1),
  key_count int NOT NULL CHECK (key_count >= 0)
);
CREATE TABLE public.login_throttle_keys (
  key_digest    bytea PRIMARY KEY CHECK (octet_length(key_digest) = 32),
  lease_attempt uuid,
  lease_until   timestamptz,
  last_touch    timestamptz NOT NULL
);
CREATE TABLE public.login_throttle_failures (
  key_digest bytea NOT NULL REFERENCES public.login_throttle_keys(key_digest) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  failed_at  timestamptz NOT NULL,
  PRIMARY KEY (key_digest, attempt_id)
);
CREATE INDEX login_throttle_failures_idx ON public.login_throttle_failures (key_digest, failed_at);
```

Regras das funções (todas `SECURITY DEFINER`, `search_path` fixo, `REVOKE` de `PUBLIC`, `EXECUTE` só para o papel de runtime, sem SQL dinâmico):

- **Reserva** `login_throttle_reserve(p_key bytea, p_attempt uuid)` retorna `(outcome, started_at, retry_after_ms)` com `outcome` em `allowed`, `busy`, `blocked` ou `saturated`.
  1. Lê a configuração da tabela de configuração. O aplicativo **não** passa janela, limite nem teto como argumento.
  2. Trava a linha da chave (`FOR UPDATE`). Se não existe, a criação de chave nova segue A5.
  3. Se há lease ativo (`lease_until > clock_timestamp()`), retorna `busy` com o tempo restante. Não grava nada.
  4. Conta falhas confirmadas dentro da janela (contagem exata; ver limite em A7). Se F ≥ `max_failures`, retorna `blocked` com o tempo até sair a falha que libera a chave, sem gravar.
  5. Caso contrário, grava `lease_attempt = p_attempt`, `lease_until = now + lease_ms`, retorna `allowed` com `started_at = clock_timestamp()`.
- **Renovação** `login_throttle_renew(p_key, p_attempt)`: estende `lease_until` somente se `lease_attempt = p_attempt` e o lease ainda está ativo. A aplicação chama a cada `renew_ms` enquanto o scrypt roda (ver A4.1).
- **Falha confirmada** `login_throttle_fail(p_key, p_attempt)`: grava `failed_at = clock_timestamp()` com a própria `attempt_id` e libera o lease se for o dono. Não depende de o lease ainda ser do atacante: se o lease já tiver sido perdido, a falha **é gravada mesmo assim** (uma falha real não pode ser descartada).
- **Sucesso** `login_throttle_clear(p_key, p_attempt, p_started)`:
  - apaga apenas falhas com `failed_at < p_started`, ou seja, as falhas anteriores à própria reserva;
  - libera o lease somente se `lease_attempt = p_attempt`;
  - falhas confirmadas depois de `p_started` **sobrevivem**. Isto corrige o problema 2 de A1.
- **Varredura** `login_throttle_sweep(p_batch int)` com `p_batch` entre 1 e 1000, descrita em A6.

### A4.1 Por que renovação e não lease fixo

O scrypt não pode ser cancelado. Um lease fixo expira no meio da verificação quando há fila no threadpool, e outra tentativa passa a verificar em paralelo. Com renovação, o lease só expira se o processo morrer ou se a renovação falhar durante `lease_ms`. Assim a superação por takeover fica limitada a eventos de falha de banco, e não a latência do scrypt.

### A4.2 Crash

Um processo que morre depois da reserva e antes da falha deixa uma verificação sem resultado. Essa tentativa **não é contada**. Como o processo morreu, não há verificação concorrente, então a regra de P=1 se mantém. Esse é um resíduo explícito que precisa de decisão (DEC-LT-2).

### A4.3 Tentativa válida concorrente com falha (AC-19)

Sequência com F = 4 e duas tentativas na mesma chave:
1. Tentativa A (senha correta) recebe `allowed` com `started_at = t_A`.
2. Tentativa B (senha errada) chega e recebe `busy`. Não é gravada.
3. A autentica e chama `clear(p_key, A, t_A)`. Apaga as 4 falhas anteriores a `t_A` e libera o lease.
4. Nova tentativa de B recebe `allowed` e, com senha errada, grava F = 1.

Resultado: igual à execução sequencial. A única diferença é o `busy` de B, que é o custo de DEC-LT-1.

Caso de clear seletivo (AC-20): se uma falha `f` é confirmada depois de `t_A` (possível apenas com lease perdido, ver A4.2), `clear` de A **não** a apaga, porque `f.failed_at > t_A`.

## A5. Teto de cardinalidade: serialização exata

Decisão recomendada: **serialização exata** da criação de chaves novas, em vez de teto aproximado.

- Caminho rápido: se `key_count >= max_keys` lido sem trava, retorna `saturated` sem trava. Esta leitura pode estar desatualizada, mas só nega antes do tempo; nunca admite acima do teto.
- Caminho de criação: trava `login_throttle_meta` (`FOR UPDATE`), confere de novo que a chave não existe, confere `key_count < max_keys`, insere a chave e incrementa `key_count`. Na mesma transação.
- Varredura decrementa `key_count` pelo número de chaves removidas, na mesma transação.
- **Ordem de travas, fixa para evitar deadlock:** meta antes de linha de chave. A reserva de chave existente só trava a linha da chave. A criação trava meta e depois insere. A varredura trava meta e depois remove com `SKIP LOCKED`. A falha confirmada só trava meta se a chave não existe; se existe, não trava meta.
- Custo (H, não medido): a criação de chave nova passa por uma trava global de meta. Isso serializa criações de chave nova em todas as instâncias. Em flood, a taxa máxima de criação é o inverso da duração dessa transação, que precisa ser medida (AC-16).

**Limite superior verificável:** `key_count ≤ max_keys` sempre, exceto se `login_throttle_fail` recriar uma chave que a varredura removeu. Essa recriação só é possível se a renovação do lease falhou por mais de `grace_ms`. O excesso é no máximo o número de verificações nessa situação, que é limitado pela concorrência de verificação por instância (A7). Por isso o teto é exato sob operação normal e tem limite superior declarado no caso de falha de banco.

## A6. Varredor e reservas em andamento

A varredura remove uma chave somente quando **todas** as condições valem:
- `last_touch < now − window − grace`;
- `lease_until IS NULL OR lease_until < now − grace`;
- nenhuma falha dentro da janela.

Regras de interação:
- Ela trava meta primeiro (mesma ordem de A5) e remove chaves com `FOR UPDATE SKIP LOCKED`. Chave com reserva em curso fica travada e é pulada.
- Remoção de chave cascateia falhas, mas a condição garante que não há falha dentro da janela.
- A varredura roda sob `pg_try_advisory_xact_lock`, como em `contact-status-automation.ts:27`, para um único varredor ativo por vez.
- Chave com lease ativo ou renovação em andamento não é removida, porque o lease cobre o tempo de verificação.

## A7. Limites de argumentos SQL e verificações de contrato

- Chave: `octet_length = 32`, verificada dentro da função com erro `22023`. Tipo `bytea` impede texto.
- `attempt_id` é `uuid`, gerado pela aplicação. Não é reutilizado.
- `started_at` é devolvido pela própria reserva. A aplicação o repassa ao `clear`; não é aceito do cliente sem vir de uma reserva real. Esta restrição não é verificável pelo banco sem tabela de reservas. Para evitar `p_started` forjado, o `clear` deve confirmar que `(p_key, p_attempt)` tem lease registrado ou um registro de reserva de no máximo `lease_ms + window` de idade. **Decisão pendente** (DEC-LT-5): aceitar `p_started` como parâmetro confiável do runtime, ou gravar `started_at` no lease e exigir que coincida.
- Limites de janela, limite de falhas, lease, renovação, grace e teto vêm da tabela de configuração, com `CHECK` de faixa. O runtime não tem `UPDATE` nela.
- `LIMIT` em todas as consultas. A contagem de falhas por chave é limitada pela própria regra: só se grava falha quando F < max, então o número de falhas por chave é ≤ `max_failures` + falhas de lease perdido. A consulta conta sem `LIMIT` porque o deslocamento exige a contagem verdadeira; o custo é O(falhas da chave), limitado por essa regra.
- Lote da varredura: `p_batch` entre 1 e 1000, por `CHECK` dentro da função.
- Sem SQL dinâmico. Sem valores de configuração em texto. Sem `interval` vindo do cliente.

## A8. Efeito sobre negação de serviço

- **Flood de chaves distintas:** cada chave nova passa pela trava de meta. Após `max_keys` chaves, novas são `saturated` (429 genérico). Chaves já existentes não são afetadas, e a conta-alvo não é liberada.
- **Busy como negação de serviço:** o atacante pode manter lease ocupado por T_v por tentativa. Mas cada tentativa concluída conta como falha confirmada. Depois de 5 falhas, a chave passa a `blocked` (não `busy`). Logo, a janela de busy é limitada a cerca de `max_failures × T_v`, mais o tempo de renovação, antes do bloqueio de 15 min já existente (DEC de DEF-04). Não cria negação de serviço nova sustentada.
- **Verificações concorrentes por instância:** continuam sem limite pelo desenho de P=1 por chave, porque chaves diferentes podem verificar em paralelo. Um limite global por instância (K) é necessário para limitar a fila do threadpool e o tempo de lease (DEC-LT-3). O valor de K é hipótese (H: 4, igual ao threadpool padrão do libuv).

## A9. Decisões que faltam (não escolhidas por inferência)

- **DEC-LT-1 · Recusa temporária concorrente.** Aceitar que um login válido concorrente da mesma conta receba 429 com `Retry-After` de até `lease_ms` (ou a duração do scrypt)? Proposta: aceitar com `too_many_attempts` (mesmo código), para não criar código novo. Requer decisão de produto.
- **DEC-LT-2 · Definição de falha.** Confirmar que "falha" = credencial rejeitada, incluindo conta inativa (como hoje, `app.ts` trata `user_status !== 'ativo'` como falha). Confirmar também que resultado não confirmado (erro de banco depois do scrypt, crash) **não conta**. Alternativa conservadora: contar como falha; custo: erro de infraestrutura bloqueia usuário legítimo.
- **DEC-LT-3 · Parâmetros.** `max_keys`, `K` (verificações simultâneas por instância), `lease_ms`, `renew_ms` e `grace_ms`. Valores propostos são hipóteses (H) até medição (AC-16).
- **DEC-LT-4 · Resposta de teto e de busy.** Mesmo código `too_many_attempts` (proposto) ou código distinto. Código distinto cria oráculo de atividade concorrente da conta.
- **DEC-LT-5 · Confiança em `p_started`.** Ver A7.

## A10. Estratégia e custo: síntese

| Pergunta | Resposta |
|---|---|
| Qual semântica é compatível com "5 falhas em 15 minutos"? | **C**: conta exata de falhas confirmadas. A única exceção é o resíduo de crash (A4.2), sem superação. |
| O que custa? | Recusa temporária busy de logins válidos concorrentes da mesma conta, por no máximo T_v. Decisão DEC-LT-1. |
| Concorrência preservada? | Sim: uma verificação por chave, e chaves diferentes verificam em paralelo até K. |
| Pool durante scrypt? | Nenhuma conexão retida. Renovação usa conexão curta a cada `renew_ms`. |
| Multi-instância? | Exata, porque todo estado está no banco com relógio do banco. |
| Teto de cardinalidade? | Exato sob operação normal; limite superior `max_keys + N·K` no caso de falha de renovação (A5). |
| Efeito de DoS? | Sem nova negação de serviço sustentada além do bloqueio de conta já existente (A8). |

## A11. Matriz de aceite atualizada

Os critérios abaixo **substituem** AC-03 e AC-05 do corpo original, e acrescentam AC-19 a AC-26.

| ID | Critério (novo ou revisado) | Evidência futura | Tipo |
|---|---|---|---|
| AC-03 (revisado) | No máximo 5 falhas confirmadas por janela, e no máximo 1 verificação ativa por chave, salvo renovação perdida | LT-T02 com contadores de verificação e de falha no banco; linha de base LT-T01 | Local |
| AC-05 (revisado) | Sucesso libera só o próprio lease e só apaga falhas anteriores à própria reserva | LT-T04 e AC-20 | Local |
| AC-19 | Senha correta concorrente com falha: a tentativa errada recebe `busy`, não é gravada, e o resultado após o sucesso equivale ao sequencial | Teste com duas requisições concorrentes e lease ativo; comparação com execução sequencial | Local |
| AC-20 | Clear seletivo: falha confirmada depois de `started_at` sobrevive ao sucesso | Teste que força falha com `failed_at > started_at` e verifica sobrevivência | Local |
| AC-21 | Flood de chaves distintas não remove nem bloqueia chave existente; chave nova recebe `saturated` depois de `max_keys` | LT-T05 com verificação de contagem exata | Local |
| AC-22 | Teto exato: `key_count` igual ao número real de chaves e nunca acima de `max_keys`, em criações concorrentes entre duas instâncias | Teste com 2 instâncias e criações simultâneas de chaves distintas, comparando contagem e linhas | Local |
| AC-23 | Limites de argumento: chave de 32 bytes, lote 1..1000, configuração por `CHECK`, sem SQL dinâmico | Testes negativos de chave curta, lote fora da faixa e alteração de configuração pelo papel de runtime (negada) | Local |
| AC-24 | Varredor não remove chave com lease ou renovação ativa, nem chave com falha na janela | Teste com chaves em cada condição | Local |
| AC-25 | Renovação mantém o lease durante verificação longa; sem renovação, o lease expira e só então outra tentativa assume | Teste com verificação simulada mais longa que `lease_ms` | Local |
| AC-26 | Teto de verificações simultâneas por instância K respeitado | Medição de concorrência máxima com carga controlada, em projeto QA | Implantação/QA |
| AC-16 (ampliado) | Medir T_v (scrypt + fila), duração da transação de criação e custo da contagem por chave | Relatório com ambiente, versão e hardware | Implantação/QA |

## A12. Correções ao corpo original

- §4.2 (esquema e funções antigas) e §4.3 (fluxo com reserva contada e `clear` total): **superseded** por A4.
- §5 (teto aproximado com `LIMIT`): **superseded** por A5.
- §9, "erro depois da reserva mantém a contagem": **superseded**. Agora a tentativa sem confirmação não conta, sujeito a DEC-LT-2.
- §13, AC-03 e AC-05: **superseded** por A11.
- Os demais itens (§2 riscos R1 a R8, §3 opções, §6 respostas HTTP, §7 privacidade, §8 testes, §10 migração, §11 e §12 pendências) continuam válidos, com as seguintes ressalvas:
  - a resposta de busy (A9, DEC-LT-4) entra em §6 como caso novo;
  - o rollback de §10 continua reabrindo R1 e R2;
  - o gate P0 de limite compartilhado continua pendente, porque depende de topologia e das decisões DEC-LT-1 a DEC-LT-4.

## A13. Limites deste adendo

- Nenhum número deste adendo foi medido. T_v, K, `lease_ms`, `renew_ms`, `grace_ms`, `max_keys` e as durações de transação são hipóteses (H).
- O esboço SQL de A4 e A5 não foi validado em PostgreSQL. A validação está em LT-T01 a LT-T11 e AC-19 a AC-26.
- As decisões DEC-LT-1 a DEC-LT-5 não foram tomadas. Este adendo apenas as lista, com a recomendação de C e de serialização exata.
- Nenhum dado real, segredo, banco, container ou volume foi usado ou lido.
