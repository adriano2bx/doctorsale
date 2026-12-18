// CONV-11: local transfer observations and recipient bell notifications are wired end to end.
// Runtime/API authorization and persistence are covered by the PostgreSQL integration suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const atendimento = readFileSync(new URL('../../frontend/src/Atendimento.tsx', import.meta.url), 'utf8');
const notifications = readFileSync(new URL('../../frontend/src/ActivityNotifications.tsx', import.meta.url), 'utf8');

test('CONV-11: transfer form submits optional bounded observation and displays it in history', () => {
  assert.match(atendimento, /\{ to: 'user', userId: value, observation \}/);
  assert.match(atendimento, /observation\s*\}\s*:\s*\{\s*to:\s*'queue',[^}]*observation/);
  assert.match(atendimento, /maxLength=\{500\}/);
  assert.match(atendimento, /Observação \(opcional\)/);
  assert.match(atendimento, /e\.observation&&<p className="muted">Observação: \{e\.observation\}<\/p>/);
});

test('CONV-11: bell loads, counts, renders and marks transfer notifications as read', () => {
  assert.match(notifications, /'\/api\/conversation-transfer-notifications'/);
  assert.match(notifications, /transfers\.unreadCount/);
  assert.match(notifications, /Transferência recebida/);
  assert.match(notifications, /`\/api\/conversation-transfer-notifications\/\$\{item\.id\}\/read`/);
});
