-- 0041: limite compartilhado de tentativas de login (aditivo local "limite compartilhado de login", 2026-12-09).
-- Contrato: 5 falhas confirmadas por (organização, e-mail) em 900 s, com no máximo 1 verificação de senha ativa por chave.
-- A persistência guarda somente digest HMAC-SHA256 de 32 bytes (chave dedicada fora do banco), attempt_id UUID e timestamps.
-- Sem e-mail, slug, IP, senha, user-agent ou identificador de usuário.
--
-- Ordem fixa de travas (evita deadlock entre reserve, fail, clear e sweep):
--   1. meta antes de linha de chave, somente na criação de chave nova (a chave ainda não existe, nada mais é travado);
--   2. linha de chave antes de linhas de falha (reserve, fail e clear travam a chave primeiro);
--   3. sweep nunca espera: usa SKIP LOCKED sobre as chaves e um advisory lock de transação para um único varredor.
-- Runtime (doctorsale_app): sem SELECT, INSERT, UPDATE ou DELETE nas tabelas; somente EXECUTE nas funções abaixo.
-- Tabelas com RLS habilitado e nenhuma política: o acesso direto do runtime é negado, e as funções (dono = migrator) o contornam.

CREATE TABLE public.login_throttle_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_failures int NOT NULL CHECK (max_failures BETWEEN 1 AND 20),
  window_ms int NOT NULL CHECK (window_ms BETWEEN 60000 AND 3600000),
  lease_ms int NOT NULL CHECK (lease_ms BETWEEN 1000 AND 60000),
  renew_ms int NOT NULL CHECK (renew_ms BETWEEN 500 AND 30000),
  grace_ms int NOT NULL CHECK (grace_ms BETWEEN 0 AND 60000),
  max_keys int NOT NULL CHECK (max_keys BETWEEN 1 AND 1000000),
  CHECK (renew_ms < lease_ms)
);
-- Valores locais aprovados: 5 falhas, 900 s, lease 60 s, renovação 5 s, tolerância 5 s, 10.000 chaves.
INSERT INTO public.login_throttle_config (id, max_failures, window_ms, lease_ms, renew_ms, grace_ms, max_keys)
VALUES (1, 5, 900000, 60000, 5000, 5000, 10000);

CREATE TABLE public.login_throttle_meta (
  id int PRIMARY KEY CHECK (id = 1),
  key_count int NOT NULL CHECK (key_count >= 0)
);
INSERT INTO public.login_throttle_meta (id, key_count) VALUES (1, 0);

CREATE TABLE public.login_throttle_keys (
  key_digest bytea PRIMARY KEY CHECK (octet_length(key_digest) = 32),
  lease_attempt uuid,
  lease_until timestamptz,
  last_touch timestamptz NOT NULL,
  CHECK ((lease_attempt IS NULL) = (lease_until IS NULL))
);
CREATE INDEX login_throttle_keys_last_touch_idx ON public.login_throttle_keys (last_touch);

CREATE TABLE public.login_throttle_failures (
  key_digest bytea NOT NULL REFERENCES public.login_throttle_keys (key_digest) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  failed_at timestamptz NOT NULL,
  PRIMARY KEY (key_digest, attempt_id)
);
CREATE INDEX login_throttle_failures_key_time_idx ON public.login_throttle_failures (key_digest, failed_at);

ALTER TABLE public.login_throttle_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_throttle_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_throttle_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_throttle_failures ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.login_throttle_config, public.login_throttle_meta, public.login_throttle_keys, public.login_throttle_failures
  FROM PUBLIC, doctorsale_app;

-- Validação de argumentos compartilhada. Só é chamada pelas funções SECURITY DEFINER (dono = migrator).
CREATE FUNCTION public.login_throttle_check_args(p_key bytea, p_attempt uuid) RETURNS void
  LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_key IS NULL OR octet_length(p_key) <> 32 THEN
    RAISE EXCEPTION 'chave de limite invalida' USING ERRCODE = '22023';
  END IF;
  IF p_attempt IS NULL THEN
    RAISE EXCEPTION 'tentativa de limite invalida' USING ERRCODE = '22023';
  END IF;
END $$;

CREATE FUNCTION public.login_throttle_settings()
  RETURNS TABLE (max_failures int, window_ms int, lease_ms int, renew_ms int, grace_ms int, max_keys int)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
  SELECT c.max_failures, c.window_ms, c.lease_ms, c.renew_ms, c.grace_ms, c.max_keys
  FROM public.login_throttle_config c WHERE c.id = 1
$$;

-- Reserva P=1 por chave. Não grava falha. Retorna allowed (com início da tentativa), busy, blocked ou saturated.
-- busy e blocked são respostas genéricas iguais na API; saturated é 503 na API.
CREATE FUNCTION public.login_throttle_reserve(p_key bytea, p_attempt uuid)
  RETURNS TABLE (r_outcome text, r_started_at text, r_retry_after_ms bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  cfg public.login_throttle_config%ROWTYPE;
  k public.login_throttle_keys%ROWTYPE;
  now_ts timestamptz;
  window_start timestamptz;
  live_count int;
  oldest_to_free timestamptz;
BEGIN
  PERFORM public.login_throttle_check_args(p_key, p_attempt);
  SELECT * INTO cfg FROM public.login_throttle_config WHERE id = 1;
  now_ts := clock_timestamp();
  window_start := now_ts - cfg.window_ms * INTERVAL '1 millisecond';

  SELECT * INTO k FROM public.login_throttle_keys WHERE key_digest = p_key FOR UPDATE;
  IF NOT FOUND THEN
    -- Criação de chave nova: trava meta, confere de novo (outra transação pode ter criado a chave) e só então conta.
    PERFORM 1 FROM public.login_throttle_meta WHERE id = 1 FOR UPDATE;
    SELECT * INTO k FROM public.login_throttle_keys WHERE key_digest = p_key FOR UPDATE;
    IF NOT FOUND THEN
      IF (SELECT key_count FROM public.login_throttle_meta WHERE id = 1) >= cfg.max_keys THEN
        RETURN QUERY SELECT 'saturated'::text, NULL::text, 0::bigint;
        RETURN;
      END IF;
      INSERT INTO public.login_throttle_keys (key_digest, last_touch) VALUES (p_key, now_ts);
      UPDATE public.login_throttle_meta SET key_count = key_count + 1 WHERE id = 1;
      SELECT * INTO k FROM public.login_throttle_keys WHERE key_digest = p_key;
    END IF;
  END IF;

  -- Falhas fora da janela saem; só falhas confirmadas dentro da janela contam.
  DELETE FROM public.login_throttle_failures WHERE key_digest = p_key AND failed_at <= window_start;

  IF k.lease_until IS NOT NULL AND k.lease_until > now_ts THEN
    RETURN QUERY SELECT 'busy'::text, NULL::text,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (k.lease_until - now_ts)) * 1000))::bigint;
    RETURN;
  END IF;

  SELECT count(*)::int INTO live_count FROM public.login_throttle_failures
   WHERE key_digest = p_key AND failed_at > window_start;
  IF live_count >= cfg.max_failures THEN
    -- A chave libera quando sair a falha que deixa a contagem abaixo do máximo (a mais antiga, para o caso de excesso).
    SELECT f.failed_at INTO oldest_to_free FROM public.login_throttle_failures f
     WHERE f.key_digest = p_key AND f.failed_at > window_start
     ORDER BY f.failed_at LIMIT 1 OFFSET (live_count - cfg.max_failures);
    RETURN QUERY SELECT 'blocked'::text, NULL::text,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (oldest_to_free + cfg.window_ms * INTERVAL '1 millisecond' - now_ts)) * 1000))::bigint;
    RETURN;
  END IF;

  UPDATE public.login_throttle_keys
     SET lease_attempt = p_attempt,
         lease_until = now_ts + cfg.lease_ms * INTERVAL '1 millisecond',
         last_touch = now_ts
   WHERE key_digest = p_key;
  RETURN QUERY SELECT 'allowed'::text, now_ts::text, 0::bigint;
END $$;

-- Renovação: só estende o lease desta tentativa enquanto ele estiver ativo. Retorna false se o lease foi perdido.
CREATE FUNCTION public.login_throttle_renew(p_key bytea, p_attempt uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  cfg public.login_throttle_config%ROWTYPE;
  now_ts timestamptz;
BEGIN
  PERFORM public.login_throttle_check_args(p_key, p_attempt);
  SELECT * INTO cfg FROM public.login_throttle_config WHERE id = 1;
  now_ts := clock_timestamp();
  UPDATE public.login_throttle_keys
     SET lease_until = now_ts + cfg.lease_ms * INTERVAL '1 millisecond', last_touch = now_ts
   WHERE key_digest = p_key AND lease_attempt = p_attempt AND lease_until > now_ts;
  RETURN FOUND;
END $$;

-- Falha confirmada: grava a falha desta tentativa e libera o próprio lease. Grava mesmo se o lease já foi perdido,
-- porque uma falha confirmada não pode ser descartada. Chave ausente (sweep após lease perdido) é recriada aqui.
CREATE FUNCTION public.login_throttle_fail(p_key bytea, p_attempt uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  now_ts timestamptz;
  cfg public.login_throttle_config%ROWTYPE;
BEGIN
  PERFORM public.login_throttle_check_args(p_key, p_attempt);
  SELECT * INTO cfg FROM public.login_throttle_config WHERE id = 1;
  now_ts := clock_timestamp();
  PERFORM 1 FROM public.login_throttle_keys WHERE key_digest = p_key FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM 1 FROM public.login_throttle_meta WHERE id = 1 FOR UPDATE;
    PERFORM 1 FROM public.login_throttle_keys WHERE key_digest = p_key FOR UPDATE;
    IF NOT FOUND THEN
      IF (SELECT key_count FROM public.login_throttle_meta WHERE id = 1) >= cfg.max_keys THEN
        RAISE EXCEPTION 'limite de chaves de login saturado' USING ERRCODE = '54000';
      END IF;
      INSERT INTO public.login_throttle_keys (key_digest, last_touch) VALUES (p_key, now_ts);
      UPDATE public.login_throttle_meta SET key_count = key_count + 1 WHERE id = 1;
    END IF;
  END IF;
  INSERT INTO public.login_throttle_failures (key_digest, attempt_id, failed_at)
  VALUES (p_key, p_attempt, now_ts)
  ON CONFLICT (key_digest, attempt_id) DO NOTHING;
  UPDATE public.login_throttle_keys
     SET last_touch = now_ts, lease_attempt = NULL, lease_until = NULL
   WHERE key_digest = p_key AND lease_attempt = p_attempt;
END $$;

-- Sucesso: apaga só falhas anteriores ao início desta tentativa e libera só o próprio lease.
-- Falhas confirmadas depois do início (de outra tentativa com lease perdido) sobrevivem.
CREATE FUNCTION public.login_throttle_clear(p_key bytea, p_attempt uuid, p_started timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  cfg public.login_throttle_config%ROWTYPE;
  now_ts timestamptz;
BEGIN
  PERFORM public.login_throttle_check_args(p_key, p_attempt);
  SELECT * INTO cfg FROM public.login_throttle_config WHERE id = 1;
  now_ts := clock_timestamp();
  -- Início de tentativa precisa vir de uma reserva recente deste banco (não de cliente).
  IF p_started IS NULL OR p_started > now_ts
     OR p_started < now_ts - (cfg.window_ms + cfg.lease_ms) * INTERVAL '1 millisecond' THEN
    RAISE EXCEPTION 'inicio de tentativa invalido' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.login_throttle_keys WHERE key_digest = p_key FOR UPDATE;
  DELETE FROM public.login_throttle_failures WHERE key_digest = p_key AND failed_at < p_started;
  UPDATE public.login_throttle_keys
     SET lease_attempt = NULL, lease_until = NULL, last_touch = now_ts
   WHERE key_digest = p_key AND lease_attempt = p_attempt;
END $$;

-- Varredura em lotes. Remove chave sem lease ativo (com tolerância), sem falha na janela e sem toque recente.
-- Um único varredor por vez (advisory de transação). Nunca espera por linhas travadas (SKIP LOCKED).
CREATE FUNCTION public.login_throttle_sweep(p_batch int) RETURNS int
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  cfg public.login_throttle_config%ROWTYPE;
  now_ts timestamptz;
  window_start timestamptz;
  removed int;
BEGIN
  IF p_batch IS NULL OR p_batch < 1 OR p_batch > 1000 THEN
    RAISE EXCEPTION 'lote de varredura invalido' USING ERRCODE = '22023';
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('login-throttle-sweep', 0)) THEN
    RETURN 0;
  END IF;
  SELECT * INTO cfg FROM public.login_throttle_config WHERE id = 1;
  now_ts := clock_timestamp();
  window_start := now_ts - cfg.window_ms * INTERVAL '1 millisecond';
  PERFORM 1 FROM public.login_throttle_meta WHERE id = 1 FOR UPDATE;
  WITH victims AS (
    SELECT k.key_digest FROM public.login_throttle_keys k
     WHERE k.last_touch < now_ts - (cfg.window_ms + cfg.grace_ms) * INTERVAL '1 millisecond'
       AND (k.lease_until IS NULL OR k.lease_until < now_ts - cfg.grace_ms * INTERVAL '1 millisecond')
       AND NOT EXISTS (
         SELECT 1 FROM public.login_throttle_failures f
          WHERE f.key_digest = k.key_digest AND f.failed_at > window_start)
     ORDER BY k.key_digest
     LIMIT p_batch
     FOR UPDATE OF k SKIP LOCKED
  ), gone AS (
    DELETE FROM public.login_throttle_keys k USING victims v
     WHERE k.key_digest = v.key_digest
    RETURNING 1
  )
  SELECT count(*)::int INTO removed FROM gone;
  UPDATE public.login_throttle_meta SET key_count = key_count - removed WHERE id = 1;
  RETURN removed;
END $$;

REVOKE ALL ON FUNCTION public.login_throttle_check_args(bytea, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_settings() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_reserve(bytea, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_renew(bytea, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_fail(bytea, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_clear(bytea, uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_sweep(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.login_throttle_settings() TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_reserve(bytea, uuid) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_renew(bytea, uuid) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_fail(bytea, uuid) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_clear(bytea, uuid, timestamptz) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_sweep(int) TO doctorsale_app;

COMMENT ON TABLE public.login_throttle_keys IS 'Limite de login: digest HMAC de (organização, e-mail). Sem acesso direto do runtime.';
COMMENT ON TABLE public.login_throttle_failures IS 'Falhas confirmadas pseudonimizadas por tentativa. Sem acesso direto do runtime.';
