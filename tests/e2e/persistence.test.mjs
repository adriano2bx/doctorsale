// Executado após reiniciar db e api: os dados gravados na jornada continuam disponíveis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { call, login, EMAIL, ORG_A } from './helpers.mjs';

const MARKER = process.env.MARKER_FILE ?? '';

test('dados persistem após reinício de db e api', async () => {
  const m = JSON.parse(readFileSync(MARKER, 'utf8'));
  // A conversa criada pelo inbound pode ficar sem gerente de conta; o Master
  // evita confundir escopo de visibilidade de Contatos com persistência do registro.
  const s = await login(ORG_A, EMAIL.master);
  const found = await call('POST', '/api/contacts/search', { cookie: s.cookie, body: { by: 'phone', q: m.phone } });
  assert.equal(found.data.items.length, 1, 'contato encontrado após reinício');
  if (m.contactId && m.observations) {
    const card = await call('GET', `/api/contacts/${m.contactId}`, { cookie: s.cookie });
    assert.equal(card.status, 200);
    assert.equal(card.data.observations, m.observations, 'observações sensíveis preservadas após reinício');
  }
  const req = await call('GET', `/api/conversations/${m.conversationId}/requisition`, { cookie: s.cookie });
  assert.equal(req.status, 200);
  assert.equal(req.data.version, m.version, 'versão da requisição preservada');
});
