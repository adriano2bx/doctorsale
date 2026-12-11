import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkMutationOrigin, escapeLike, hashPassword, hashToken, maskCpf, maskPhone, verifyPassword,
} from '../src/security.ts';
import { sanitizeDetail } from '../src/audit.ts';
const SENHA_TESTE_1 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
const SENHA_TESTE_2 = `senha-${randomBytes(12).toString('hex')}`; // gerada por execução; não armazenada como literal
import { PERMISSIONS, isConversationView, isPermission, PERMISSION_CATALOG } from '../src/permissions.ts';

const ORIGIN = 'http://127.0.0.1:18080';

test('senha: hash scrypt confere e rejeita senha errada', async () => {
  const h = await hashPassword(SENHA_TESTE_1);
  assert.ok(h.startsWith('scrypt$'));
  assert.equal(await verifyPassword(SENHA_TESTE_1, h), true);
  assert.equal(await verifyPassword('outra-senha', h), false);
  assert.equal(await verifyPassword('x', 'formato-invalido'), false);
});

test('senha: rejeita parâmetros de custo e codificações fora do formato gerado', async () => {
  const h = await hashPassword(SENHA_TESTE_2);
  const parts = h.split('$');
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
  const out = sanitizeDetail({ count: 2, by: 'name', channel: 'whatsapp', behavior: 'Ligação', body: 'texto de mensagem', cpf: '00000000001', reasonId: 'abc' });
  assert.deepEqual(out, { count: 2, by: 'name', channel: 'whatsapp', behavior: 'Ligação', reasonId: 'abc' });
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
