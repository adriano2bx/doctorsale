import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortTimelineItems } from '../src/contact-timeline.js';

test('timeline ordena timestamps do mesmo segundo pela precisão de milissegundos', () => {
  const items = [
    { id: 'z-evento-mais-antigo', occurredAt: new Date('2026-12-08T12:00:00.100Z') },
    { id: 'a-evento-mais-recente', occurredAt: new Date('2026-12-08T12:00:00.900Z') },
  ];

  assert.deepEqual(sortTimelineItems(items).map((item) => item.id), [
    'a-evento-mais-recente',
    'z-evento-mais-antigo',
  ]);
});

test('timeline desempata por id ascendente apenas quando os timestamps são iguais', () => {
  const occurredAt = new Date('2026-12-08T12:00:00.500Z');
  const items = [
    { id: 'z-evento', occurredAt },
    { id: 'a-evento', occurredAt },
  ];

  assert.deepEqual(sortTimelineItems(items).map((item) => item.id), ['a-evento', 'z-evento']);
});
