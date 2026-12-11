import { HttpError } from './db.js';

// Entrada de POST /api/contacts/search. Termos, CPF e filtros vêm só no corpo JSON; a URL não pode carregar nenhum
// parâmetro. Esta camada confere formato e tipos. Regras de permissão, ordenação e faixa de tamanho ficam em app.ts.
// Mensagens são fixas: nunca ecoam o valor recebido nem o nome de um campo desconhecido.

export const CONTACT_SEARCH_BY = ['phone', 'cpf', 'name', 'email', 'term'] as const;
export type ContactSearchBy = (typeof CONTACT_SEARCH_BY)[number];

export interface ContactSearchInput {
  by: ContactSearchBy;
  q: string;
  status: string;
  origin: string;
  relationship: string;
  category: string;
  convenio: string;
  firstContact: boolean;
  sort: string;
  dir: 'asc' | 'desc';
  cursor: string;
}

const STRING_FIELDS = ['q', 'status', 'origin', 'relationship', 'category', 'convenio', 'sort', 'cursor'] as const;
const ALLOWED_FIELDS: ReadonlySet<string> = new Set<string>([
  'by', 'firstContact', 'dir', ...STRING_FIELDS,
]);

const invalid = (message: string): never => {
  throw new HttpError(400, 'validation_error', message);
};

/** Rejeita qualquer parâmetro na URL: a busca não usa query string, nem repetida nem desconhecida. */
export function assertNoSearchQuery(rawUrl: string): void {
  const url = new URL(rawUrl, 'http://localhost');
  if (url.search.length > 0) invalid('Busca não aceita parâmetros na URL');
}

export function parseContactSearchBody(body: unknown): ContactSearchInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) invalid('Corpo da busca inválido');
  const b = body as Record<string, unknown>;
  for (const key of Object.keys(b)) {
    if (!ALLOWED_FIELDS.has(key)) invalid('Campo não permitido na busca');
  }
  const by = b.by;
  if (typeof by !== 'string' || !(CONTACT_SEARCH_BY as readonly string[]).includes(by)) invalid('Modo de busca inválido (by)');

  const strings: Record<string, string> = {};
  for (const key of STRING_FIELDS) {
    const v = b[key];
    if (v === undefined) { strings[key] = ''; continue; }
    if (typeof v !== 'string') invalid(`Parâmetro inválido (${key})`);
    strings[key] = (v as string).trim();
  }

  const firstContactRaw = b.firstContact;
  if (firstContactRaw !== undefined && typeof firstContactRaw !== 'boolean') invalid('Filtro firstContact inválido');

  const dirRaw = b.dir;
  if (dirRaw !== undefined && dirRaw !== 'asc' && dirRaw !== 'desc') invalid('Direção de ordenação inválida (dir)');

  return {
    by: by as ContactSearchBy,
    q: strings.q,
    status: strings.status,
    origin: strings.origin,
    relationship: strings.relationship,
    category: strings.category,
    convenio: strings.convenio,
    firstContact: firstContactRaw === true,
    sort: strings.sort || 'name',
    dir: dirRaw === 'desc' ? 'desc' : 'asc',
    cursor: strings.cursor,
  };
}
