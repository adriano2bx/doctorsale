import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const mode = process.env.DOCTORSALE_EXPECT_MODE;
assert.ok(mode === 'evaluation' || mode === 'customer', 'pass evaluation or customer');
const dist = resolve(process.env.DOCTORSALE_TEST_DIST || 'dist');
const assets = readdirSync(resolve(dist, 'assets'))
  .filter((name) => name.endsWith('.js'))
  .map((name) => readFileSync(resolve(dist, 'assets', name), 'utf8'))
  .join('\n');

test(`frontend ${mode} build shows only the appropriate environment guidance`, () => {
  const evaluationOnlyCopy = [
    'AMBIENTE DE AVALIAÇÃO · DADOS FICTÍCIOS',
    'Use somente dados fictícios nesta avaliação.',
    'Navegação demonstrativa · dados fictícios',
  ];
  for (const copy of evaluationOnlyCopy) {
    if (mode === 'evaluation') assert.ok(assets.includes(copy), `evaluation bundle is missing: ${copy}`);
    else assert.ok(!assets.includes(copy), `customer bundle still contains: ${copy}`);
  }
});
