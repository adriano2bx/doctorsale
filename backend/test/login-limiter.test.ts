import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LoginLimiter, LOGIN_MAX_FAILURES, LOGIN_MAX_KEYS, LOGIN_WINDOW_MS } from '../src/login-limiter.ts';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

test('limite: cinco falhas bloqueiam a chave e a quarta ainda não', () => {
  const c = clock();
  const l = new LoginLimiter({ now: c.now });
  for (let i = 0; i < LOGIN_MAX_FAILURES - 1; i++) l.fail('org|a@x.test');
  assert.equal(l.blocked('org|a@x.test'), false);
  l.fail('org|a@x.test');
  assert.equal(l.blocked('org|a@x.test'), true);
});

test('limite: a chave só volta a ser aceita depois da janela de 15 minutos', () => {
  const c = clock();
  const l = new LoginLimiter({ now: c.now });
  for (let i = 0; i < LOGIN_MAX_FAILURES; i++) l.fail('k');
  c.advance(LOGIN_WINDOW_MS - 1);
  assert.equal(l.blocked('k'), true);
  c.advance(2);
  assert.equal(l.blocked('k'), false);
});

test('limite: sucesso (clear) zera o contador da chave', () => {
  const l = new LoginLimiter({ now: clock().now });
  for (let i = 0; i < LOGIN_MAX_FAILURES; i++) l.fail('k');
  l.clear('k');
  assert.equal(l.blocked('k'), false);
});

test('memória: chaves vencidas são removidas e não ocupam o mapa', () => {
  const c = clock();
  const l = new LoginLimiter({ now: c.now, maxKeys: 50 });
  for (let i = 0; i < 50; i++) l.fail(`org|conta-${i}@x.test`);
  assert.equal(l.size, 50, 'tabela cheia antes da janela vencer');
  c.advance(LOGIN_WINDOW_MS + 1);
  assert.equal(l.blocked('org|outra@x.test'), false, 'com as chaves vencidas podadas, há espaço para uma chave nova');
  assert.equal(l.size, 0);
});

test('memória: o teto de chaves é respeitado sob volume de chaves distintas', () => {
  const l = new LoginLimiter({ now: clock().now, maxKeys: 10 });
  for (let i = 0; i < 1_000; i++) {
    if (!l.blocked(`org|falso-${i}@x.test`)) l.fail(`org|falso-${i}@x.test`);
  }
  assert.ok(l.size <= 10, `mapa com ${l.size} chaves, teto 10`);
});

test('fail-closed: com tabela cheia, chave nova é recusada sem ser gravada', () => {
  const l = new LoginLimiter({ now: clock().now, maxKeys: 2 });
  l.fail('a');
  l.fail('b');
  assert.equal(l.blocked('nova'), true);
  l.fail('nova');
  assert.equal(l.size, 2);
});

test('fail-closed não altera chave já conhecida: contador continua valendo com tabela cheia', () => {
  const l = new LoginLimiter({ now: clock().now, maxKeys: 2 });
  l.fail('a');
  l.fail('b');
  for (let i = 0; i < LOGIN_MAX_FAILURES; i++) l.fail('a');
  assert.equal(l.blocked('a'), true, 'chave já conhecida deve continuar bloqueada');
  assert.equal(l.blocked('b'), false);
});

test('fail-closed: flood de chaves não zera o contador de uma conta-alvo', () => {
  const l = new LoginLimiter({ now: clock().now, maxKeys: 5 });
  for (let i = 0; i < LOGIN_MAX_FAILURES; i++) l.fail('vitima');
  assert.equal(l.blocked('vitima'), true);
  for (let i = 0; i < 100; i++) {
    const k = `falso-${i}`;
    if (!l.blocked(k)) l.fail(k);
  }
  assert.equal(l.blocked('vitima'), true, 'o flood não pode liberar a conta-alvo');
});

test('padrão: teto e janela iguais à regra aprovada', () => {
  assert.equal(LOGIN_MAX_FAILURES, 5);
  assert.equal(LOGIN_WINDOW_MS, 15 * 60_000);
  assert.ok(LOGIN_MAX_KEYS > 0);
});
