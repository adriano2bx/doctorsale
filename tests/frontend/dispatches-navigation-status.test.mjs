// Central de Disparos: o módulo do menu principal é implementado (shell.tsx) e o item de
// Configurações não pode dizer "Em construção" enquanto a tela existe. Verificação por leitura
// do código-fonte, sem dependências novas e sem rede.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = (rel) => readFileSync(fileURLToPath(new URL(`../../frontend/src/${rel}`, import.meta.url)), 'utf8');
const app = src('App.tsx');
const shell = src('shell.tsx');

const line = (text, needle) => text.split('\n').find((l) => l.includes(needle));

test('menu principal marca Central de Disparos como implementada', () => {
  const l = line(shell, "key: 'disparos'");
  assert.ok(l, 'entrada disparos ausente em shell.tsx');
  assert.match(l, /implemented: true/);
  assert.match(l, /requires: 'dsp\.view'/);
});

test('item de Configurações de Disparos não usa o rótulo Em construção', () => {
  const l = line(app, "id: 'disparos'");
  assert.ok(l, 'entrada disparos ausente em App.tsx');
  assert.doesNotMatch(l, /Em construção/);
  assert.match(l, /stateLabel: '[^']*configurações de disparo pendentes'/);
  // O gate de progresso da configuração continua pendente: a seção de configuração ainda não existe.
  assert.match(l, /progress: 'pending'/);
});

test('renderização do módulo disparos aponta para CentralDisparos', () => {
  assert.match(app, /moduleKey === 'disparos'\) return <CentralDisparos me=\{me\} \/>/);
});
