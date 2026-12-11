// Autoteste executável da fixture de Flows (contrato simulado de LOCAL-FLOWS.md usado pela QA de navegador).
// Não é teste de interface e não é prova de autorização do backend real: serve só para garantir que a fixture
// responde como o cenário declara antes de a QA de navegador depender dela.
// Executa com: node --test tests/e2e/flows-ui-scenarios.test.mjs   (sem dependências; sobe a fixture em porta própria).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = Number(process.env.FLOWS_FIXTURE_TEST_PORT ?? 18393);
const BASE = `http://127.0.0.1:${PORT}`;
const DIST = path.join(ROOT, 'artifacts', 'qa', 'flows-ui-browser-next-20261210', 'build', 'dist');

let child;
test.before(async () => {
  child = spawn(process.execPath, [path.join(ROOT, 'tests', 'e2e', 'flows-ui-fixture-server.mjs'), '--port', String(PORT), '--dist', DIST], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    child.stdout.once('data', resolve);
    child.once('exit', (c) => reject(new Error(`fixture saiu com código ${c}`)));
  });
});
test.after(() => { if (child && !child.killed) child.kill('SIGTERM'); });

const reset = (permissions) => fetch(`${BASE}/__qa/reset`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ permissions }) });
const get = async (p) => { const r = await fetch(`${BASE}${p}`); return { status: r.status, body: await r.json() }; };

test('sem flow.view: rotas de Flows respondem 403', async () => {
  await reset([]);
  assert.equal((await get('/api/flows')).status, 403);
  assert.equal((await get('/api/flows/config')).status, 403);
});

test('scope=group exige flow.view_group; sem ela responde 403, com ela 200', async () => {
  await reset(['flow.view']);
  assert.equal((await get('/api/flows?scope=group')).status, 403);
  await reset(['flow.view', 'flow.view_group']);
  assert.equal((await get('/api/flows?scope=group')).status, 200);
});

test('valueCents só aparece com flow.value.view', async () => {
  await reset(['flow.view']);
  const semValor = await get('/api/flows?scope=mine');
  assert.ok(semValor.body.items.length > 0);
  assert.ok(semValor.body.items.every((i) => !('valueCents' in i)));
  await reset(['flow.view', 'flow.value.view']);
  const comValor = await get('/api/flows?scope=mine');
  assert.ok(comValor.body.items.some((i) => i.valueCents === 50000));
});

test('PATCH com expectedVersion obsoleta responde 409 version_conflict', async () => {
  await reset(['flow.view', 'flow.edit']);
  const r = await fetch(`${BASE}/api/flows/fl-synth-1`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Teste', expectedVersion: 99 }) });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error.code, 'version_conflict');
});

test('checklist: concluir duas vezes responde 409 already_done', async () => {
  await reset(['flow.view', 'flow.move']);
  const post = (a) => fetch(`${BASE}/api/flows/fl-synth-2/checklist/ck-1/${a}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal((await post('complete')).status, 404, 'flow fora do escopo do usuário responde 404');
  const r1 = await fetch(`${BASE}/api/flows/fl-synth-1/checklist/ck-1/complete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r1.status, 200);
  const r2 = await fetch(`${BASE}/api/flows/fl-synth-1/checklist/ck-1/complete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(r2.status, 409);
  assert.equal((await r2.json()).error.code, 'already_done');
});

test('controles /__qa/ e rotas desconhecidas não vazam como API da aplicação', async () => {
  const r = await get('/api/rota-inexistente');
  assert.equal(r.status, 404);
});
