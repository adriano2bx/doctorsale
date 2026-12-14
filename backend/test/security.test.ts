import { randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkMutationOrigin, escapeLike, hashPassword, hashToken, maskCpf, maskPhone, verifyPassword,
} from '../src/security.ts';
import { sanitizeDetail } from '../src/audit.ts';
const SENHA_TESTE_1 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_TESTE_2 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const legacyScrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number }) => Promise<Buffer>;
import { PERMISSIONS, isConversationView, isPermission, PERMISSION_CATALOG } from '../src/permissions.ts';

const ORIGIN = 'http://127.0.0.1:18080';

test('senha: escreve Argon2id, verifica e rejeita senha errada', async () => {
  const h = await hashPassword(SENHA_TESTE_1);
  assert.ok(h.startsWith('$argon2id$v=19$m=19456,t=2,p=1$'));
  assert.equal(await verifyPassword(SENHA_TESTE_1, h), true);
  assert.equal(await verifyPassword('outra-senha', h), false);
  assert.equal(await verifyPassword('x', 'formato-invalido'), false);
});

test('senha: verifica hashes scrypt legados sem os aceitar para novas gravações', async () => {
  const salt = randomBytes(16);
  const hash = await legacyScrypt(SENHA_TESTE_2, salt, 32, { N: 16384, r: 8, p: 1 });
  const legacy = `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
  assert.equal(await verifyPassword(SENHA_TESTE_2, legacy), true);
  assert.equal(await verifyPassword('outra-senha', legacy), false);
  assert.ok((await hashPassword(SENHA_TESTE_2)).startsWith('$argon2id$'));
});

test('senha: rejeita parâmetros de custo Argon2 e codificações fora do formato gerado', async () => {
  const h = await hashPassword(SENHA_TESTE_2);
  assert.equal(await verifyPassword(SENHA_TESTE_2, h.replace('m=19456', 'm=2147483647')), false);
  assert.equal(await verifyPassword(SENHA_TESTE_2, h.replace(/\$[A-Za-z0-9+/]{22}\$/, '$!!!!$')), false);
  assert.equal(await verifyPassword(SENHA_TESTE_2, `${h}x`), false);
});

test('senha: rejeita parâmetros de custo scrypt legados e base64 inválido', async () => {
  const salt = randomBytes(16);
  const hash = await legacyScrypt(SENHA_TESTE_2, salt, 32, { N: 16384, r: 8, p: 1 });
  const parts = [`scrypt`, '16384', '8', '1', salt.toString('base64'), hash.toString('base64')];
  assert.equal(await verifyPassword(SENHA_TESTE_2, [parts[0], '2147483647', parts[2], parts[3], parts[4], parts[5]].join('$')), false);
  assert.equal(await verifyPassword(SENHA_TESTE_2, [parts[0], parts[1], parts[2], parts[3], '!!!!', parts[5]].join('$')), false);
  assert.equal(await verifyPassword(SENHA_TESTE_2, [parts[0], parts[1], parts[2], parts[3], parts[4], 'AA=='].join('$')), false);
});

test('token: SHA-256 hex determinístico e sem o token em claro', () => {
  const t = 'token-exemplo';
  assert.equal(hashToken(t), hashToken(t));
  assert.match(hashToken(t), /^[0-9a-f]{64}$/);
  assert.notEqual(hashToken(t), t);
});

test('origem: aceita a origem pública e navegação same-origin', () => {
  assert.equal(checkMutationOrigin({ origin: ORIGIN, 'sec-fetch-site': 'same-origin' }, ORIGIN), null);
  assert.equal(checkMutationOrigin({}, ORIGIN), null);
});

test('origem: bloqueia origem diferente e cross-site', () => {
  assert.equal(checkMutationOrigin({ origin: 'http://evil.example.test' }, ORIGIN), 'origin_denied');
  assert.equal(checkMutationOrigin({ 'sec-fetch-site': 'cross-site' }, ORIGIN), 'origin_denied');
});

test('mascaramento: telefone e CPF mostram só os dois últimos dígitos', () => {
  assert.equal(maskPhone('00900000011'), '*********11');
  assert.equal(maskCpf('00000000001'), '***.***.***-01');
});

test('busca: curingas do LIKE são escapados', () => {
  assert.equal(escapeLike('100%_x\\'), '100\\%\\_x\\\\');
});

test('auditoria: só chaves permitidas e valores curtos', () => {
  const out = sanitizeDetail({ count: 2, by: 'name', channel: 'whatsapp', behavior: 'Ligação', revokedSessions: 3,
    body: 'texto de mensagem', cpf: '00000000001', reasonId: 'abc' });
  assert.deepEqual(out, { count: 2, by: 'name', channel: 'whatsapp', behavior: 'Ligação', revokedSessions: 3, reasonId: 'abc' });
  const long = sanitizeDetail({ by: 'x'.repeat(200) });
  assert.equal((long.by as string).length, 64);
});

test('catálogo: chaves únicas, todas com rótulo, e valores desconhecidos rejeitados', () => {
  assert.equal(new Set(PERMISSIONS).size, PERMISSIONS.length);
  for (const key of PERMISSIONS) assert.ok(PERMISSION_CATALOG[key].label.length > 0);
  assert.equal(isPermission('conv.view'), true);
  assert.equal(isPermission('conv.delete_all'), false);
  assert.equal(isPermission('__proto__'), false);
});

test('visão: só os cinco níveis aprovados em REC §11.1 são aceitos', () => {
  for (const v of ['none', 'mine', 'group', 'scope', 'all']) assert.equal(isConversationView(v), true);
  assert.equal(isConversationView('org'), false);
  assert.equal(isConversationView(undefined), false);
});
