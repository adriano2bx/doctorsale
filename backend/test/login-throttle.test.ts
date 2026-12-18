import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { loginThrottleDigest, parseLoginThrottleKey } from '../src/login-throttle.ts';

const url = process.env.LOGIN_THROTTLE_TEST_DATABASE_URL;
const adminUrl = process.env.LOGIN_THROTTLE_TEST_MIGRATOR_URL;
const app = url ? new pg.Pool({ connectionString: url, max: 20 }) : undefined;
const appSecond = url ? new pg.Pool({ connectionString: url, max: 20 }) : undefined;
const migrator = adminUrl ? new pg.Pool({ connectionString: adminUrl, max: 4 }) : undefined;
after(async () => { await app?.end(); await appSecond?.end(); await migrator?.end(); });

test('HMAC usa chave exata e canonicalização estável para e-mail normalizado', () => {
  const key = parseLoginThrottleKey('ab'.repeat(32));
  assert.equal(key.length, 32);
  assert.deepEqual(loginThrottleDigest(key, 'org-demo', '  User@Example.Test '), loginThrottleDigest(key, 'org-demo', 'user@example.test'));
  assert.throws(() => parseLoginThrottleKey('ab'.repeat(31)));
});

test('PostgreSQL 16: reserva distribuída serializa uma chave, cinco falhas e bloqueia a sexta', { skip: !app }, async () => {
  const key = Buffer.from(randomUUID().replaceAll('-', '').padEnd(64, '1').slice(0, 64), 'hex');
  const reserve = async (i: number) => (await (i % 2 ? appSecond! : app!).query<{ r_outcome: string; r_started_at: string }>(
    'SELECT * FROM public.login_throttle_reserve($1,$2)', [key, randomUUID()])).rows[0];
  const batch = await Promise.all(Array.from({ length: 20 }, (_, i) => reserve(i)));
  assert.equal(batch.filter(x => x.r_outcome === 'allowed').length, 1);
  assert.equal(batch.filter(x => x.r_outcome === 'busy').length, 19);
  const first = batch.find(x => x.r_outcome === 'allowed')!;
  const firstAttempt = await migrator!.query<{ attempt: string }>(
    'SELECT lease_attempt::text AS attempt FROM public.login_throttle_keys WHERE key_digest=$1', [key]);
  await app!.query('SELECT public.login_throttle_fail($1,$2)', [key, firstAttempt.rows[0].attempt]);
  for (let i = 1; i < 5; i++) {
    const r = await reserve(); assert.equal(r.r_outcome, 'allowed');
    const attempt = (await migrator!.query<{ attempt: string }>('SELECT lease_attempt::text AS attempt FROM public.login_throttle_keys WHERE key_digest=$1', [key])).rows[0].attempt;
    await app!.query('SELECT public.login_throttle_fail($1,$2)', [key, attempt]);
  }
  const blocked = await reserve(); assert.equal(blocked.r_outcome, 'blocked');
  assert.ok(first.r_started_at);
});

test('PostgreSQL: sucesso apaga falhas anteriores à reserva e mantém falha posterior', { skip: !app || !migrator }, async () => {
  const key = Buffer.from(randomUUID().replaceAll('-', '').padEnd(64, '2').slice(0, 64), 'hex'), attempt = randomUUID();
  const r = (await app!.query<{ r_started_at: string }>('SELECT * FROM public.login_throttle_reserve($1,$2)', [key, attempt])).rows[0];
  await migrator!.query('INSERT INTO public.login_throttle_failures(key_digest,attempt_id,failed_at) VALUES($1,$2,$3::timestamptz - interval \'1 second\'),($1,$4,$3::timestamptz + interval \'1 second\')', [key, randomUUID(), r.r_started_at, randomUUID()]);
  await app!.query('SELECT public.login_throttle_clear($1,$2,$3::timestamptz)', [key, attempt, r.r_started_at]);
  const count = await migrator!.query<{ n: number }>('SELECT count(*)::int n FROM public.login_throttle_failures WHERE key_digest=$1', [key]);
  assert.equal(count.rows[0].n, 1);
});

test('PostgreSQL: runtime grants negam acesso direto e alteração da configuração', { skip: !app }, async () => {
  await assert.rejects(app!.query('SELECT * FROM public.login_throttle_keys'), { code: '42501' });
  await assert.rejects(app!.query('UPDATE public.login_throttle_config SET max_failures=1'), { code: '42501' });
  assert.equal((await app!.query('SELECT * FROM public.login_throttle_settings()')).rows[0].max_failures, 5);
});

test('PostgreSQL: chave curta e lote inválido são recusados', { skip: !app }, async () => {
  await assert.rejects(app!.query('SELECT * FROM public.login_throttle_reserve($1,$2)', [Buffer.alloc(31), randomUUID()]), { code: '22023' });
  await assert.rejects(app!.query('SELECT public.login_throttle_mark_known($1,$2)', [Buffer.alloc(31), randomUUID()]), { code: '22023' });
  await assert.rejects(app!.query('SELECT public.login_throttle_sweep($1)', [1001]), { code: '22023' });
});

test('PostgreSQL: reserva sob concorrência e substituição de chave de conta não confirmada', { skip: !app || !appSecond || !migrator }, async () => {
  try {
    await migrator!.query('DELETE FROM public.login_throttle_keys');
    await migrator!.query('UPDATE public.login_throttle_meta SET key_count=0 WHERE id=1');
    await migrator!.query('UPDATE public.login_throttle_config SET max_keys=2 WHERE id=1');
    const outcomes = await Promise.all(Array.from({ length: 12 }, (_, i) => {
      const k = Buffer.alloc(32); k.writeInt32BE(i, 28);
      return (i % 2 ? appSecond! : app!).query<{ r_outcome: string }>(
        'SELECT r_outcome FROM public.login_throttle_reserve($1,$2)', [k, randomUUID()]).then(r => ({ key: k, outcome: r.rows[0].r_outcome }));
    }));
    assert.equal(outcomes.filter(x => x.outcome === 'allowed').length, 2);
    assert.equal(outcomes.filter(x => x.outcome === 'saturated').length, 10);
    const accepted = outcomes.filter(x => x.outcome === 'allowed');
    const known = accepted[0]; const unknown = accepted[1];
    const knownAttempt = randomUUID();
    // Substitui a lease concorrente por uma explícita para marcar a conta conhecida.
    await migrator!.query('UPDATE public.login_throttle_keys SET lease_attempt=$2,lease_until=clock_timestamp()+interval \'1 minute\' WHERE key_digest=$1', [known.key, knownAttempt]);
    assert.equal((await app!.query('SELECT public.login_throttle_mark_known($1,$2) AS known', [known.key, knownAttempt])).rows[0].known, true);
    await app!.query('SELECT public.login_throttle_fail($1,$2)', [known.key, knownAttempt]);
    const unknownAttempt = randomUUID();
    await migrator!.query('UPDATE public.login_throttle_keys SET lease_attempt=$2,lease_until=clock_timestamp()+interval \'1 minute\' WHERE key_digest=$1', [unknown.key, unknownAttempt]);
    await appSecond!.query('SELECT public.login_throttle_fail($1,$2)', [unknown.key, unknownAttempt]);

    const replacement = Buffer.alloc(32); replacement.writeInt32BE(100, 28);
    const replaced = await app!.query<{ r_outcome: string }>(
      'SELECT r_outcome FROM public.login_throttle_reserve($1,$2)', [replacement, randomUUID()]);
    assert.equal(replaced.rows[0].r_outcome, 'allowed', 'chave não confirmada pode ser substituída no teto');
    const meta = await migrator!.query<{ key_count: number }>('SELECT key_count FROM public.login_throttle_meta WHERE id=1');
    const lines = await migrator!.query<{ n: number }>('SELECT count(*)::int n FROM public.login_throttle_keys');
    const retainedKnown = await migrator!.query<{ known_account: boolean }>('SELECT known_account FROM public.login_throttle_keys WHERE key_digest=$1', [known.key]);
    const discardedUnknown = await migrator!.query('SELECT 1 FROM public.login_throttle_keys WHERE key_digest=$1', [unknown.key]);
    assert.equal(meta.rows[0].key_count, 2);
    assert.equal(lines.rows[0].n, 2);
    assert.equal(retainedKnown.rows[0]?.known_account, true, 'chave de conta existente não pode ser removida');
    assert.equal(discardedUnknown.rowCount, 0, 'chave de identidade não confirmada deve ser removida');
  } finally {
    await migrator!.query('UPDATE public.login_throttle_config SET max_keys=10000 WHERE id=1');
    await migrator!.query('DELETE FROM public.login_throttle_keys');
    await migrator!.query('UPDATE public.login_throttle_meta SET key_count=0 WHERE id=1');
  }
});

test('PostgreSQL: sweep preserva lease e falha ativa; renovação mantém lease', { skip: !app || !migrator }, async () => {
  const a=Buffer.alloc(32,11), b=Buffer.alloc(32,12), attempt=randomUUID();
  try {
    await migrator!.query('INSERT INTO public.login_throttle_keys(key_digest,lease_attempt,lease_until,last_touch) VALUES($1,$3,clock_timestamp()+interval \'1 minute\',clock_timestamp()-interval \'2 hours\'),($2,NULL,NULL,clock_timestamp()-interval \'2 hours\')',[a,b,attempt]);
    await migrator!.query('INSERT INTO public.login_throttle_failures(key_digest,attempt_id,failed_at) VALUES($1,$2,clock_timestamp())',[b,randomUUID()]);
    await migrator!.query('UPDATE public.login_throttle_meta SET key_count=(SELECT count(*) FROM public.login_throttle_keys) WHERE id=1');
    assert.equal((await app!.query('SELECT public.login_throttle_renew($1,$2) AS ok',[a,attempt])).rows[0].ok,true);
    assert.equal((await app!.query('SELECT public.login_throttle_sweep(1000) AS removed')).rows[0].removed,0);
    const n=(await migrator!.query('SELECT count(*)::int n FROM public.login_throttle_keys WHERE key_digest=ANY($1::bytea[])',[[a,b]])).rows[0].n;
    assert.equal(n,2);
  } finally {
    await migrator!.query('DELETE FROM public.login_throttle_keys WHERE key_digest=ANY($1::bytea[])',[[a,b]]);
    await migrator!.query('UPDATE public.login_throttle_meta SET key_count=(SELECT count(*) FROM public.login_throttle_keys) WHERE id=1');
  }
});

test('PostgreSQL: armazenamento contém somente digest, sem slug ou e-mail em claro', { skip: !app || !migrator }, async () => {
  const key=parseLoginThrottleKey('cd'.repeat(32));
  const slug='qa-slug-canario'; const email='canario.login@qa.example.test';
  const digest=loginThrottleDigest(key,slug,email); const attempt=randomUUID();
  try {
    const r=(await app!.query<{r_outcome:string}>('SELECT r_outcome FROM public.login_throttle_reserve($1,$2)',[digest,attempt])).rows[0];
    assert.equal(r.r_outcome,'allowed');
    await app!.query('SELECT public.login_throttle_fail($1,$2)',[digest,attempt]);
    const stored=(await migrator!.query<{data:string}>('SELECT encode(key_digest,\'hex\') AS data FROM public.login_throttle_keys WHERE key_digest=$1',[digest])).rows[0].data;
    assert.equal(stored.includes(slug),false); assert.equal(stored.includes(email),false);
  } finally { await migrator!.query('DELETE FROM public.login_throttle_keys WHERE key_digest=$1',[digest]); await migrator!.query('UPDATE public.login_throttle_meta SET key_count=(SELECT count(*) FROM public.login_throttle_keys) WHERE id=1'); }
});
