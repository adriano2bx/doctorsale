import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Diretório de migrações: ../migrations em relação a dist/ ou src/. */
export const MIGRATIONS_DIR = join(here, '..', 'migrations');

export interface MigrationFile {
  version: string;
  path: string;
  sql: string;
}

export function listMigrations(dir: string = MIGRATIONS_DIR): MigrationFile[] {
  return readdirSync(dir)
    .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((f) => ({ version: f.replace(/\.sql$/, ''), path: join(dir, f), sql: readFileSync(join(dir, f), 'utf8') }));
}

export function latestMigrationVersion(dir: string = MIGRATIONS_DIR): string {
  const all = listMigrations(dir);
  if (all.length === 0) throw new Error('Nenhuma migração encontrada');
  return all[all.length - 1].version;
}
