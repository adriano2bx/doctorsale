-- 0094: chaves de identidades não confirmadas não podem ocupar permanentemente a capacidade
-- compartilhada do limitador. Contas encontradas são marcadas enquanto o lease da verificação
-- está ativo; ao saturar, a reserva pode substituir uma chave não confirmada sem lease ativo.
ALTER TABLE public.login_throttle_keys
  ADD COLUMN known_account boolean NOT NULL DEFAULT true;
ALTER TABLE public.login_throttle_keys ALTER COLUMN known_account SET DEFAULT false;

CREATE INDEX login_throttle_keys_unknown_touch_idx
  ON public.login_throttle_keys (last_touch, key_digest)
  WHERE NOT known_account;

CREATE OR REPLACE FUNCTION public.login_throttle_reserve(p_key bytea, p_attempt uuid)
  RETURNS TABLE (r_outcome text, r_started_at text, r_retry_after_ms bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  cfg public.login_throttle_config%ROWTYPE;
  k public.login_throttle_keys%ROWTYPE;
  victim_key bytea;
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
    -- Ordem de locks: meta antes da chave nova/substituta; reservas existentes só travam a chave.
    PERFORM 1 FROM public.login_throttle_meta WHERE id = 1 FOR UPDATE;
    SELECT * INTO k FROM public.login_throttle_keys WHERE key_digest = p_key FOR UPDATE;
    IF NOT FOUND THEN
      IF (SELECT key_count FROM public.login_throttle_meta WHERE id = 1) >= cfg.max_keys THEN
        -- Identidades nunca confirmadas não devem permitir DoS global do login. Lease ativo é
        -- preservado; falhas de identidade inválida podem ser descartadas junto com a chave.
        SELECT key_digest INTO victim_key
          FROM public.login_throttle_keys
         WHERE NOT known_account
           AND (lease_until IS NULL OR lease_until <= now_ts)
         ORDER BY last_touch, key_digest
         LIMIT 1
         FOR UPDATE SKIP LOCKED;
        IF FOUND THEN
          DELETE FROM public.login_throttle_keys WHERE key_digest = victim_key;
          UPDATE public.login_throttle_meta SET key_count = key_count - 1 WHERE id = 1;
        END IF;
        IF (SELECT key_count FROM public.login_throttle_meta WHERE id = 1) >= cfg.max_keys THEN
          RETURN QUERY SELECT 'saturated'::text, NULL::text, 0::bigint;
          RETURN;
        END IF;
      END IF;
      INSERT INTO public.login_throttle_keys (key_digest, last_touch) VALUES (p_key, now_ts);
      UPDATE public.login_throttle_meta SET key_count = key_count + 1 WHERE id = 1;
      SELECT * INTO k FROM public.login_throttle_keys WHERE key_digest = p_key;
    END IF;
  END IF;

  DELETE FROM public.login_throttle_failures WHERE key_digest = p_key AND failed_at <= window_start;

  IF k.lease_until IS NOT NULL AND k.lease_until > now_ts THEN
    RETURN QUERY SELECT 'busy'::text, NULL::text,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (k.lease_until - now_ts)) * 1000))::bigint;
    RETURN;
  END IF;

  SELECT count(*)::int INTO live_count FROM public.login_throttle_failures
   WHERE key_digest = p_key AND failed_at > window_start;
  IF live_count >= cfg.max_failures THEN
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

CREATE FUNCTION public.login_throttle_mark_known(p_key bytea, p_attempt uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  PERFORM public.login_throttle_check_args(p_key, p_attempt);
  UPDATE public.login_throttle_keys SET known_account = true
   WHERE key_digest = p_key AND lease_attempt = p_attempt;
  RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.login_throttle_reserve(bytea, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.login_throttle_mark_known(bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.login_throttle_reserve(bytea, uuid) TO doctorsale_app;
GRANT EXECUTE ON FUNCTION public.login_throttle_mark_known(bytea, uuid) TO doctorsale_app;
