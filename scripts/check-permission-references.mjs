#!/usr/bin/env node
// Checagem de presença de referências literais às chaves do catálogo no backend.
// Não prova que cada rota ou fluxo aplica a autorização semanticamente correta.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../backend/src/', import.meta.url);
const permissionsFile = new URL('../backend/src/permissions.ts', import.meta.url);
const catalog = readFileSync(permissionsFile, 'utf8');
const declaredBlock = catalog.match(/export const PERMISSIONS\s*=\s*\[([\s\S]*?)\]\s*as const/);
if (!declaredBlock) throw new Error('não encontrei PERMISSIONS em backend/src/permissions.ts');
const keys = [...declaredBlock[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
if (new Set(keys).size !== keys.length) throw new Error('PERMISSIONS contém chave duplicada');

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : entry.isFile() && entry.name.endsWith('.ts') && path !== permissionsFile.pathname ? [path] : [];
  });
}
const files = sourceFiles(root.pathname);
const source = files.map((file) => readFileSync(file, 'utf8')).join('\n');
const referencePattern = (key) => new RegExp(`['\"]${key.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}['\"]`);
const missing = keys.filter((key) => !referencePattern(key).test(source));
const explicitlyUnavailable = keys.filter((key) => {
  const start = catalog.indexOf(`'${key}':`);
  if (start < 0) return false;
  const next = keys.map((candidate) => catalog.indexOf(`'${candidate}':`, start + key.length + 3)).filter((position) => position > start).sort((a, b) => a - b)[0] ?? catalog.length;
  return /grantable\s*:\s*false/.test(catalog.slice(start, next));
});
const masterOnly = keys.filter((key) => {
  const start = catalog.indexOf(`'${key}':`);
  if (start < 0) return false;
  const next = keys.map((candidate) => catalog.indexOf(`'${candidate}':`, start + key.length + 3)).filter((position) => position > start).sort((a, b) => a - b)[0] ?? catalog.length;
  return /masterOnly\s*:\s*true/.test(catalog.slice(start, next));
});
const unavailableWithoutReference = explicitlyUnavailable.filter((key) => !referencePattern(key).test(source));
const referencedButUnavailable = explicitlyUnavailable.filter((key) => referencePattern(key).test(source));
// These actions still have implementation code, but remain gated because their source permissions are proposals.
// Runtime enforcement is centralized in assertPermissionAvailable()/need(); this list only exempts them from the
// presence heuristic and is covered by access-policy tests.
const intentionallyGated = new Set([
  'conv.chat', 'lst.edit', 'dsp.pause', 'dsp.end', 'dsp.report', 'dsp.recipients.view',
  'flow.view_global', 'flow.edit', 'flow.assign', 'flow.move', 'flow.close', 'flow.task.assign', 'flow.value.view',
  'products.discount.approve',
]);
const unexpectedUnavailableReferences = referencedButUnavailable.filter((key) => !intentionallyGated.has(key));
const unexpectedMissing = missing.filter((key) => !explicitlyUnavailable.includes(key));
const result = {
  event: 'permission_reference_check',
  declared: keys.length,
  explicitly_unavailable: explicitlyUnavailable.length,
  generally_grantable: keys.length - explicitlyUnavailable.length - masterOnly.length,
  master_only: masterOnly.length,
  master_only_keys: masterOnly,
  unavailable_without_backend_reference: unavailableWithoutReference,
  unexpected_missing_backend_reference: unexpectedMissing,
  unavailable_with_backend_reference: referencedButUnavailable,
  unexpected_unavailable_references: unexpectedUnavailableReferences,
  source_files: files.length,
  semantic_authorization_reviewed: false,
};
console.log(JSON.stringify(result));
if (unexpectedMissing.length || unexpectedUnavailableReferences.length) process.exit(1);
