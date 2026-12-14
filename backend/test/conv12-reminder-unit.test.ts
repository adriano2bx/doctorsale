import { it } from 'node:test';
import assert from 'node:assert/strict';
import { parseReminderTime } from '../src/pending-reminder-time.js';

it('CONV-12 reminder: accepts absent reminder and future ISO instants', () => {
  assert.equal(parseReminderTime(undefined), null);
  const future = new Date(Date.now() + 60_000).toISOString();
  assert.equal(parseReminderTime(future)?.toISOString(), future);
});

it('CONV-12 reminder: rejects malformed, timezone-less, and past instants', () => {
  for (const invalid of ['amanhã', '2030-01-01T12:00:00', '2030-01-01', '2030-02-31T12:00:00Z']) {
    assert.throws(() => parseReminderTime(invalid), RangeError);
  }
  assert.equal(parseReminderTime(''), null);
  assert.throws(() => parseReminderTime('2000-01-01T12:00:00Z'), /past/);
});
