// LST-09: wiring básico de emissão e página pública; comportamento/API e navegação estão nos testes backend/E2E.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../../frontend/src/App.tsx', import.meta.url), 'utf8');
const dispatches = readFileSync(new URL('../../frontend/src/Dispatches.tsx', import.meta.url), 'utf8');

test('LST-09: rota pública ignora sessão, consome fragmento sem cookie e não cacheia', () => {
  assert.match(app, /appPathname\(\) === '\/oferta'/);
  assert.match(app, /history\.replaceState\(null, '', '\/oferta'\)/);
  assert.match(app, /credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'/);
  assert.match(app, /Authorization: `Bearer \$\{PUBLIC_OFFER_TOKEN\}`/);
  assert.match(app, /appPathname\(\) === '\/convite' \|\| appPathname\(\) === '\/oferta'/);
});

test('LST-09: gestão só emite para lista publicada e avisa que reemissão revoga o anterior', () => {
  assert.match(dispatches, /canPublish && detail\.status === 'published'.*Emitir\/renovar link público/s);
  assert.match(dispatches, /`\/api\/lst\/lists\/\$\{detail\.id\}\/public-link`/);
  assert.match(dispatches, /link anterior, se existia, foi revogado/);
  assert.match(dispatches, /\/oferta\/#\$\{r\.publicToken\}/);
});
