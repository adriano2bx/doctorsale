import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { chmod, mkdir, open, readFile, realpath, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';
import { MalwareDetectedError, type MalwareScanner, type PrivateObjectStore } from './private-file-services.js';
import { loadUserAccess, lockUserAccessForWrite } from './access-scope.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  storageDir: string;
  objectStore?: PrivateObjectStore;
  malwareScanner?: MalwareScanner;
  /** Development only: local synthetic fixtures may use the private filesystem adapter. */
  allowLocalStorage: boolean;
}

const MAX_PRODUCT_FILE_BYTES = 20 * 1024 * 1024;
type ProductFileType = 'photo' | 'video' | 'manual' | 'presentation';
const FILE_TYPES = new Map<string, { mime: string; fileType: ProductFileType }>([
  ['.pdf', { mime: 'application/pdf', fileType: 'manual' }],
  ['.png', { mime: 'image/png', fileType: 'photo' }],
  ['.jpg', { mime: 'image/jpeg', fileType: 'photo' }],
  ['.jpeg', { mime: 'image/jpeg', fileType: 'photo' }],
  ['.webp', { mime: 'image/webp', fileType: 'photo' }],
  ['.mp4', { mime: 'video/mp4', fileType: 'video' }],
  ['.webm', { mime: 'video/webm', fileType: 'video' }],
  ['.pptx', { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', fileType: 'presentation' }],
]);

export function inspectProductFile(name: string, bytes: Buffer): { mime: string; fileType: ProductFileType; safeName: string } {
  const leaf = name.split(/[\\/]/).pop() ?? '';
  const safeName = leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!safeName || [...safeName].length > 255) throw new HttpError(400, 'validation_error', 'Nome de arquivo inválido');
  if (!bytes.length || bytes.length > MAX_PRODUCT_FILE_BYTES) throw new HttpError(413, 'validation_error', 'Arquivo deve ter até 20 MiB');
  const allowed = FILE_TYPES.get(path.extname(safeName).toLowerCase());
  if (!allowed) throw new HttpError(415, 'unsupported_file_type', 'Formato não suportado');
  const pdf = bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  const png = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  const mp4 = bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp';
  const webm = bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  // PPTX é um pacote OOXML ZIP. A checagem de assinatura evita renomear qualquer dado como apresentação;
  // não substitui validação integral do pacote nem varredura antimalware.
  const pptx = bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const detected = pdf ? 'application/pdf' : png ? 'image/png' : jpeg ? 'image/jpeg' : webp ? 'image/webp'
    : mp4 ? 'video/mp4' : webm ? 'video/webm' : pptx ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : null;
  if (detected !== allowed.mime) throw new HttpError(415, 'file_content_mismatch', 'Conteúdo não corresponde à extensão permitida');
  return { ...allowed, safeName };
}

function storedFilePath(root: string, storedName: string): string {
  if (!/^[a-f0-9]{32}$/.test(storedName)) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
  return path.join(root, storedName);
}

function invalid(field: string): never { throw new HttpError(400, 'validation_error', `Campo inválido: ${field}`); }
function text(v: unknown, field: string, min: number, max: number, optional = false): string | undefined {
  if (v === undefined || v === null || v === '') return optional ? undefined : invalid(field);
  if (typeof v !== 'string') invalid(field);
  const s = v.trim();
  if ([...s].length < min || [...s].length > max) invalid(field);
  return s;
}
function sku(v: unknown, optional = false): string | undefined {
  if (v === undefined || v === null || v === '') return optional ? undefined : invalid('sku');
  if (typeof v !== 'string') invalid('sku');
  if (!/^[A-Z0-9\-_.]+$/.test(v)) invalid('sku');
  if (v.length < 1 || v.length > 50) invalid('sku');
  return v;
}
function integer(v: unknown, field: string, min?: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v)) invalid(field);
  if (min !== undefined && v < min) invalid(field);
  return v;
}
function percent(v: unknown, field: string): number {
  if (typeof v !== 'number' || v < 0 || v > 100) invalid(field);
  return v;
}
function optionalTimestamp(v: unknown, field: string): Date | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !Number.isFinite(Date.parse(v))) invalid(field);
  return new Date(v);
}

function mapCategory(r: any): any {
  return { id: r.id, name: r.name, description: r.description, active: r.active, createdAt: r.created_at };
}

/** Configuração organizacional de estoque e vagas (PRD-07). Sem linha, valem os defaults. */
export interface StockSettings {
  useProductStock: boolean;
  useServiceCapacity: boolean;
  defaultLowThreshold: number;
  updatedAt: string | null;
}
export const DEFAULT_LOW_THRESHOLD = 10;
export const DEFAULT_STOCK_SETTINGS: StockSettings = { useProductStock: true, useServiceCapacity: true, defaultLowThreshold: DEFAULT_LOW_THRESHOLD, updatedAt: null };

function mapStockSettings(r: any): StockSettings {
  return {
    useProductStock: r.use_product_stock,
    useServiceCapacity: r.use_service_capacity,
    defaultLowThreshold: Number(r.default_low_threshold),
    updatedAt: r.updated_at ?? null,
  };
}

async function loadStockSettings(c: pg.PoolClient, orgId: string): Promise<StockSettings> {
  const row = (await c.query<any>(
    'SELECT use_product_stock, use_service_capacity, default_low_threshold, updated_at FROM public.product_stock_settings WHERE organization_id = $1',
    [orgId],
  )).rows[0];
  return row ? mapStockSettings(row) : { ...DEFAULT_STOCK_SETTINGS };
}

/** Campo de estoque/vagas só existe na resposta com a permissão de leitura e com a posição do tipo ligada. */
function stockFieldsVisible(type: string, canViewStock: boolean, settings: StockSettings): boolean {
  return canViewStock && (type === 'product' ? settings.useProductStock : settings.useServiceCapacity);
}

function mapProduct(r: any, opts: { canViewStock: boolean; canViewCost: boolean; settings: StockSettings }): any {
  const result: any = {
    id: r.id, type: r.type, name: r.name, sku: r.sku, description: r.description,
    categoryId: r.category_id, familyId: r.family_id,
    defaultValueCents: r.default_value_cents,
    active: r.active, createdAt: r.created_at,
    // Ausente conta como usado (fail-closed): a exclusão só é oferecida com ever_used=false confirmado.
    everUsed: r.ever_used !== false,
  };

  // Valores ocultos (permissão ausente ou posição desligada) não são serializados; nada aqui é nulo por ocultação.
  if (stockFieldsVisible(r.type, opts.canViewStock, opts.settings)) {
    const initialized = r.stock_initialized === true;
    const override: number | null = r.stock_low_threshold ?? null;
    const effective = override ?? opts.settings.defaultLowThreshold;
    const value: number | null = r.type === 'product' ? r.stock_units : r.capacity_units;
    result.stockInitialized = initialized;
    result.stockLowThreshold = override;
    result.stockLowThresholdEffective = effective;
    // Selo "Baixo": só com saldo/capacidade informados e limitado. Ilimitado (capacidade null) nunca é baixo.
    result.stockLow = initialized && value != null && value <= effective;
    if (r.type === 'product') result.stockUnits = initialized ? value : null;
    else result.capacityUnits = initialized ? value : null;
  }

  // Custo e margem só entram na resposta com a permissão financeira própria.
  if (opts.canViewCost) {
    const cost = r.cost_cents == null ? null : Number(r.cost_cents);
    const price = r.default_value_cents == null ? null : Number(r.default_value_cents);
    const grossMargin = cost == null || price == null ? null : price - cost;
    result.costCents = cost;
    result.grossMarginCents = grossMargin;
    result.grossMarginPercent = grossMargin == null || price == null || price === 0 ? null : Math.round((grossMargin / price) * 10000) / 100;
  }

  return result;
}

function mapPaymentRule(r: any): any {
  return {
    id: r.id, categoryId: r.category_id, name: r.name, method: r.method,
    minValueCents: Number(r.min_value_cents), maxValueCents: Number(r.max_value_cents),
    parcelsMin: Number(r.parcels_min), parcelsMax: Number(r.parcels_max),
    parcelMinValueCents: Number(r.parcel_min_value_cents),
    ratePercent: Number(r.rate_percent), monthlyInterestPercent: Number(r.monthly_interest_percent),
    methodDiscountPercent: Number(r.method_discount_percent || 0), interestFreeParcelsMax: Number(r.interest_free_parcels_max || 0),
    isDefault: r.is_default, active: r.active, createdAt: r.created_at,
  };
}

function mapDiscountPolicy(r: any): any {
  return {
    id: r.id, name: r.name, description: r.description, priority: Number(r.priority),
    criteria: r.criteria, minOrderValueCents: r.min_order_value_cents === null ? null : Number(r.min_order_value_cents),
    maxOrderValueCents: r.max_order_value_cents === null ? null : Number(r.max_order_value_cents), categoryId: r.category_id,
    familyId: r.family_id, discountType: r.discount_type, discountAmount: Number(r.discount_amount),
    applyRule: r.apply_rule, limitPerProfilePercent: r.limit_per_profile_percent === null ? null : Number(r.limit_per_profile_percent),
    requireApprovalAbovePercent: r.require_approval_above_percent === null ? null : Number(r.require_approval_above_percent), approvalRequired: r.approval_required || false,
    isDefault: r.is_default || false, active: r.active,
    validFrom: r.valid_from, validUntil: r.valid_until, createdAt: r.created_at,
  };
}

// Simulador Price: juros compostos com amortização
function calculatePaymentInstallments(
  totalCents: number,
  parcels: number,
  monthlyInterestPercent: number,
  ratePercent: number,
): Array<{ parcel: number; principal: number; interest: number; total: number }> {
  const baseAmount = totalCents + Math.round(totalCents * ratePercent / 100);
  const result: Array<{ parcel: number; principal: number; interest: number; total: number }> = [];

  if (monthlyInterestPercent === 0) {
    // Sem juros: divide entre parcelas, ajusta última
    const parcelValue = Math.floor(baseAmount / parcels);
    for (let i = 1; i <= parcels; i++) {
      const isLast = i === parcels;
      const value = isLast ? baseAmount - (parcelValue * (parcels - 1)) : parcelValue;
      result.push({ parcel: i, principal: value, interest: 0, total: value });
    }
  } else {
    // Com juros: usa fórmula Price de amortização com juros compostos
    const monthlyRate = monthlyInterestPercent / 100;
    const factor = (monthlyRate * Math.pow(1 + monthlyRate, parcels)) / (Math.pow(1 + monthlyRate, parcels) - 1);
    const baseParcelValue = Math.round(baseAmount * factor);

    let remaining = baseAmount;
    for (let i = 1; i <= parcels; i++) {
      const isLast = i === parcels;
      const interestValue = Math.round(remaining * monthlyRate);
      const principalValue = isLast ? remaining : Math.round(baseParcelValue - interestValue);
      const totalValue = principalValue + interestValue;

      result.push({ parcel: i, principal: principalValue, interest: interestValue, total: totalValue });
      remaining -= principalValue;
    }
  }
  return result;
}

export interface ProductWrite {
  type: 'product' | 'service';
  categoryId: string;
  familyId: string;
  name: string;
  sku: string | null;
  description?: string;
  defaultValueCents: number;
  /** Saldo em unidades (produto). Null quando a posição está desligada ou ainda não informada. */
  stockUnits: number | null;
  /** Limite de alerta do item. Null = herda o padrão da organização (PRD-07). */
  stockLowThreshold: number | null;
  /** Vagas (serviço). Null com saldo inicializado = ilimitado. */
  capacityUnits: number | null;
  /** Falso quando o cadastro não tem saldo/capacidade informados (posição desligada ou ainda sem valor). */
  stockInitialized: boolean;
}

export interface ProductStockState {
  sku?: string | null;
  stockUnits: number | null;
  stockLowThreshold: number | null;
  capacityUnits: number | null;
  /** Ausente = inicializado (migration 0051 mantém os itens anteriores inicializados). */
  stockInitialized?: boolean;
}

export interface StockEnabled { product: boolean; service: boolean }

function uuidField(v: unknown, field: string): string {
  return typeof v === 'string' && UUID.test(v) ? v : invalid(field);
}

/** Limite de alerta: ausente mantém o atual (ou herda, em criação); null herda o padrão da organização; inteiro é override. */
function thresholdField(v: unknown, ex?: ProductStockState): number | null {
  if (v === undefined) return ex?.stockLowThreshold ?? null;
  if (v === null) return null;
  return integer(v, 'stockLowThreshold', 0);
}

/**
 * Valida criação e edição de produto/serviço (PRD-03, PRD-04, PRD-07).
 * SKU é obrigatório e segue o formato do banco. Em edição (`opts.type` e `opts.existing` informados),
 * o tipo não pode mudar e campos de estoque/capacidade ausentes mantêm o valor atual.
 * Com a posição do tipo desligada (`opts.enabled`), campos de estoque/capacidade são recusados e o valor
 * armazenado é preservado (criação: sem saldo, não inicializado).
 * Função pura: não acessa banco, para ser testada sem Postgres.
 */
export function parseProductWrite(
  b: Record<string, unknown>,
  opts: { type?: 'product' | 'service'; existing?: ProductStockState; enabled?: StockEnabled } = {},
): ProductWrite {
  let type: 'product' | 'service';
  if (opts.type) {
    if (b.type !== undefined && b.type !== opts.type) invalid('type');
    type = opts.type;
  } else {
    type = b.type === 'product' || b.type === 'service' ? b.type : invalid('type');
  }
  const categoryId = uuidField(b.categoryId, 'categoryId');
  const familyId = uuidField(b.familyId, 'familyId');
  const name = text(b.name, 'name', 2, 200) ?? invalid('name');
  // PRD-03: SKU obrigatório para produto; opcional para serviço. Se preenchido, segue o formato e a unicidade por organização.
  let skuVal: string | null;
  if (type === 'product') {
    skuVal = sku(b.sku) ?? invalid('sku');
  } else if (b.sku === undefined && opts.existing) {
    skuVal = opts.existing.sku ?? null;
  } else {
    skuVal = sku(b.sku, true) ?? null;
  }
  const description = text(b.description, 'description', 0, 2000, true);
  const defaultValueCents = integer(b.defaultValueCents, 'defaultValueCents', 0);
  const ex = opts.existing;
  const stockOn = type === 'product' ? (opts.enabled?.product ?? true) : (opts.enabled?.service ?? true);
  // Estado existente sem marcação explícita é inicializado (migration 0051).
  const exInitialized = ex ? (ex.stockInitialized ?? true) : false;

  if (!stockOn) {
    const applicable = type === 'product' ? ['stockUnits', 'stockLowThreshold'] : ['capacityUnits', 'stockLowThreshold'];
    for (const f of applicable) {
      if (b[f] !== undefined) throw new HttpError(400, 'validation_error', 'Posição de estoque desativada nas configurações da organização');
    }
    return {
      type, categoryId, familyId, name, sku: skuVal, description, defaultValueCents,
      stockUnits: type === 'product' ? (ex?.stockUnits ?? null) : null,
      stockLowThreshold: ex?.stockLowThreshold ?? null,
      capacityUnits: type === 'service' ? (ex?.capacityUnits ?? null) : null,
      stockInitialized: exInitialized,
    };
  }

  let stockUnits: number | null = null;
  let capacityUnits: number | null = null;
  // Campo ausente ou vazio (null em produto) = não informado: não inicializa saldo (F-02, decisão do coordenador).
  // Só valor numérico explícito, inclusive zero, inicializa. Serviço: null explícito = Ilimitado conhecido.
  let stockInitialized = exInitialized;
  if (type === 'product') {
    if (b.stockUnits === undefined || b.stockUnits === null) {
      if (ex) {
        // Edição: ausente mantém o valor atual; vazio em saldo já informado é recusado (não apaga saldo em silêncio).
        if (b.stockUnits === null && exInitialized) invalid('stockUnits');
        stockUnits = ex.stockUnits ?? null;
      } else {
        stockUnits = null;
        stockInitialized = false;
      }
    } else {
      stockUnits = integer(b.stockUnits, 'stockUnits', 0);
      stockInitialized = true;
    }
  } else if (b.capacityUnits === undefined) {
    // Criação ou edição sem campo: criação fica não informada; edição mantém o valor atual.
    capacityUnits = ex ? (ex.capacityUnits ?? null) : null;
    if (!ex) stockInitialized = false;
  } else {
    // Serviço: null explícito = Ilimitado escolhido pelo usuário
    capacityUnits = b.capacityUnits === null ? null : integer(b.capacityUnits, 'capacityUnits', 0);
    stockInitialized = true;
  }
  const stockLowThreshold = thresholdField(b.stockLowThreshold, ex);
  return {
    type, categoryId, familyId, name, sku: skuVal, description, defaultValueCents,
    stockUnits, stockLowThreshold, capacityUnits, stockInitialized,
  };
}

/** Categoria e família do mesmo tenant, com família pertencente à categoria informada. Ativas quando `requireActive`. */
async function assertCategoryFamily(c: pg.PoolClient, orgId: string, categoryId: string, familyId: string, requireActive: boolean): Promise<void> {
  const fam = (await c.query<any>(
    'SELECT category_id, active FROM public.product_families WHERE id = $1 AND organization_id = $2',
    [familyId, orgId],
  )).rows[0];
  if (!fam) invalid('familyId');
  if (fam.category_id !== categoryId) throw new HttpError(400, 'validation_error', 'Família não pertence à categoria informada');
  const cat = (await c.query<any>(
    'SELECT active FROM public.product_categories WHERE id = $1 AND organization_id = $2',
    [categoryId, orgId],
  )).rows[0];
  if (!cat) invalid('categoryId');
  if (requireActive && (!cat.active || !fam.active)) throw new HttpError(400, 'validation_error', 'Categoria ou família inativa');
}

function isSkuConflict(e: any): boolean {
  return e?.code === '23505' && String(e?.constraint ?? '').includes('sku');
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Avoid spreadsheet formula execution for text beginning with a formula marker,
  // including values preceded by whitespace/control characters.
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function productCsv(rows: any[], opts: { canViewCost: boolean; canViewStock: boolean; settings: StockSettings }): string {
  const header = ['Tipo', 'SKU', 'Nome', 'Descrição', 'Categoria', 'Família', 'Valor padrão (centavos)', 'Ativo', 'Criado em'];
  if (opts.canViewCost) header.push('Custo (centavos)');
  if (opts.canViewStock && opts.settings.useProductStock) header.push('Estoque (unidades)');
  if (opts.canViewStock && opts.settings.useServiceCapacity) header.push('Capacidade (vagas)');
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows) {
    const values: unknown[] = [row.type, row.sku, row.name, row.description, row.category_name, row.family_name,
      row.default_value_cents, row.active ? 'Sim' : 'Não', row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at];
    if (opts.canViewCost) values.push(row.cost_cents);
    if (opts.canViewStock && opts.settings.useProductStock) values.push(row.type === 'product' ? row.stock_units : null);
    if (opts.canViewStock && opts.settings.useServiceCapacity) values.push(row.type === 'service' ? row.capacity_units : null);
    lines.push(values.map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const IMPORT_HEADERS = ['Tipo', 'SKU', 'Nome', 'Descrição', 'Categoria', 'Família', 'Valor padrão (centavos)'] as const;
const IMPORT_OPTIONAL_HEADERS = ['Ativo', 'Criado em', 'Custo (centavos)', 'Estoque (unidades)', 'Capacidade (vagas)'];
const MAX_PRODUCT_IMPORT_BYTES = 1024 * 1024;
const MAX_PRODUCT_IMPORT_ROWS = 500;
type ProductImportRow = { line: number; categoryName: string; familyName: string; input: ProductWrite };

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], value = '', quoted = false, afterQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (ch === '"') { quoted = false; afterQuote = true; }
      else value += ch;
      continue;
    }
    if (afterQuote && ch !== ',' && ch !== '\r' && ch !== '\n') throw new HttpError(400, 'invalid_csv_import', 'CSV inválido: conteúdo após aspas fechadas');
    if (ch === '"') {
      if (value.length) throw new HttpError(400, 'invalid_csv_import', 'CSV inválido: aspas fora de campo');
      quoted = true;
    } else if (ch === ',') {
      row.push(value); value = ''; afterQuote = false;
    } else if (ch === '\r' || ch === '\n') {
      row.push(value); value = ''; afterQuote = false;
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      if (ch === '\r' && text[i + 1] === '\n') i++;
    } else value += ch;
  }
  if (quoted) throw new HttpError(400, 'invalid_csv_import', 'CSV inválido: campo entre aspas não foi fechado');
  if (value.length || row.length || afterQuote) {
    row.push(value);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

function parseProductImportCsv(bytes: Buffer): ProductImportRow[] {
  if (!bytes.length || bytes.length > MAX_PRODUCT_IMPORT_BYTES) throw new HttpError(413, 'invalid_csv_import', 'Arquivo CSV vazio ou maior que 1 MiB');
  let csv: string;
  try { csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''); }
  catch { throw new HttpError(400, 'invalid_csv_import', 'CSV deve estar codificado em UTF-8'); }
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new HttpError(400, 'invalid_csv_import', 'CSV deve conter cabeçalho e ao menos um item');
  if (rows.length - 1 > MAX_PRODUCT_IMPORT_ROWS) throw new HttpError(413, 'invalid_csv_import', 'Importação limitada a 500 itens por arquivo');
  const headers = rows[0].map((header) => header.trim());
  const allowed = new Set<string>([...IMPORT_HEADERS, ...IMPORT_OPTIONAL_HEADERS]);
  const indexes = new Map<string, number>();
  headers.forEach((header, index) => {
    if (indexes.has(header)) throw new HttpError(400, 'invalid_csv_import', 'CSV contém coluna duplicada');
    if (!allowed.has(header)) throw new HttpError(400, 'invalid_csv_import', 'CSV contém coluna não reconhecida');
    indexes.set(header, index);
  });
  if (IMPORT_HEADERS.some((header) => !indexes.has(header))) throw new HttpError(400, 'invalid_csv_import', 'CSV não corresponde ao modelo de importação do DoctorSale');
  const parsedRows: ProductImportRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    if (cells.length !== headers.length) throw new HttpError(400, 'invalid_csv_import', `Linha ${i + 1}: quantidade de colunas diferente do cabeçalho`);
    const cell = (header: string) => cells[indexes.get(header)!].trim();
    const type = cell('Tipo');
    if (type !== 'product' && type !== 'service') throw new HttpError(400, 'invalid_csv_import', `Linha ${i + 1}: Tipo deve ser product ou service`);
    const price = cell('Valor padrão (centavos)');
    if (!/^(0|[1-9][0-9]*)$/.test(price) || Number(price) > 2_147_483_647) throw new HttpError(400, 'invalid_csv_import', `Linha ${i + 1}: valor padrão deve ser inteiro em centavos`);
    const categoryName = cell('Categoria'), familyName = cell('Família');
    if (!categoryName || !familyName) throw new HttpError(400, 'invalid_csv_import', `Linha ${i + 1}: categoria e família são obrigatórias`);
    const unescapeFormula = (v: string) => v.replace(/^'(?=[\s\u0000-\u001f]*[=+\-@])/, '');
    let input: ProductWrite;
    try {
      input = parseProductWrite({
        type, sku: cell('SKU') || undefined, name: unescapeFormula(cell('Nome')),
        description: unescapeFormula(cell('Descrição')), categoryId: '00000000-0000-4000-8000-000000000000',
        familyId: '00000000-0000-4000-8000-000000000000', defaultValueCents: Number(price),
      }, { enabled: { product: false, service: false } });
    } catch (error: any) {
      throw new HttpError(400, 'invalid_csv_import', `Linha ${i + 1}: dados inválidos (${error?.message ?? 'validação'})`);
    }
    parsedRows.push({ line: i + 1, categoryName, familyName, input });
  }
  return parsedRows;
}

/** Colunas de Produtos lidas pela API (prefixo `pr.` para consultas com alias). */
const PRODUCT_COLUMNS = 'pr.id, pr.type, pr.name, pr.sku, pr.description, pr.category_id, pr.family_id, pr.default_value_cents, pr.stock_units, pr.stock_low_threshold, pr.capacity_units, pr.stock_initialized, pr.active, pr.created_at, pr.ever_used';
const productColumns = (canViewCost: boolean, qualified = true) => `${qualified ? PRODUCT_COLUMNS : PRODUCT_COLUMNS.replaceAll('pr.', '')}${canViewCost ? ', ' + (qualified ? 'pr.' : '') + 'cost_cents' : ''}`;

function requestedCost(value: unknown): number | null {
  if (value === null) return null;
  const cents = integer(value, 'costCents', 0);
  if (cents > 2_147_483_647) invalid('costCents');
  return cents;
}
export function registerProductRoutes(app: FastifyInstance, { pool, requireAuth, need, storageDir, objectStore, malwareScanner, allowLocalStorage }: Deps): void {
  const privateDir = path.resolve(storageDir);
  const ensurePrivateDir = async () => {
    await mkdir(privateDir, { recursive: true, mode: 0o700 });
    if (await realpath(privateDir) !== privateDir) throw new Error('Diretório de arquivos deve ser caminho real, sem symlink');
    await chmod(privateDir, 0o700);
  };
  const lockAndReloadFileAccess = async (c: pg.PoolClient, principal: Principal): Promise<Principal> => {
    await lockUserAccessForWrite(c, principal.orgId);
    const access = await loadUserAccess(c, principal.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || !access.permissions.has('products.files.manage')) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    return { ...principal, profile: { ...principal.profile, isMaster: access.isMaster }, permissions: access.permissions };
  };

  /** Revalida o grant efetivo no mesmo lock/transação que protege a operação de produto. */
  const withProductAccess = <T>(principal: Principal, required: readonly Permission[], operation: (c: pg.PoolClient, current: Principal) => Promise<T>) =>
    withTenant(pool, principal.orgId, async (c) => {
      await lockUserAccessForWrite(c, principal.orgId);
      const access = await loadUserAccess(c, principal.userId);
      if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
      if (!access.profileActive) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
      const current: Principal = {
        ...principal,
        profile: { id: access.profileId, name: access.profileName, isMaster: access.isMaster },
        permissions: access.permissions,
        conversationView: access.conversationView,
        contactView: access.contactView,
        channelIds: access.channels.map((x) => x.id),
        queueIds: access.queues.map((x) => x.id),
        scope: { channels: access.channels, queues: access.queues },
      };
      for (const permission of required) need(current, permission);
      return operation(c, current);
    });

  app.get<{ Params: { productId: string } }>('/api/products/:productId/files', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    const productId = UUID.test(req.params.productId) ? req.params.productId : null;
    if (!productId) throw new HttpError(404, 'not_found', 'Produto não encontrado');
    const result = await withTenant(pool, p.orgId, async (c) => {
      await lockAndReloadFileAccess(c, p);
      const product = (await c.query('SELECT id FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId])).rows[0];
      if (!product) throw new HttpError(404, 'not_found', 'Produto não encontrado');
      const rows = (await c.query<any>(`SELECT id, original_name, mime_type, size_bytes, file_type, created_at
        FROM public.product_files WHERE organization_id = $1 AND product_id = $2 AND storage_status = 'ready' ORDER BY sort_order, created_at, id`, [p.orgId, productId])).rows;
      return { items: rows.map((r) => ({ id: r.id, name: r.original_name, mimeType: r.mime_type, sizeBytes: r.size_bytes, fileType: r.file_type, createdAt: r.created_at })) };
    });
    return reply.header('Cache-Control', 'no-store').send(result);
  });

  app.post<{ Params: { productId: string }; Body: Buffer }>('/api/products/:productId/files', {
    // Run authorization and tenant-scoped target checks before Fastify buffers up to 20 MiB.
    preParsing: async (req, _reply, payload) => {
      const p = await requireAuth(req); need(p, 'products.files.manage');
      const productId = UUID.test(req.params.productId) ? req.params.productId : null;
      if (!productId) throw new HttpError(404, 'not_found', 'Produto não encontrado');
      const exists = await withTenant(pool, p.orgId, async (c) => { await lockAndReloadFileAccess(c, p); return Boolean((await c.query(
        'SELECT 1 FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId],
      )).rowCount); });
      if (!exists) throw new HttpError(404, 'not_found', 'Produto não encontrado');
      return payload;
    },
  }, async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    const productId = UUID.test(req.params.productId) ? req.params.productId : null;
    if (!productId) throw new HttpError(404, 'not_found', 'Produto não encontrado');
    const encoded = req.headers['x-file-name'];
    if (typeof encoded !== 'string' || encoded.length > 1024) throw new HttpError(400, 'validation_error', 'Nome de arquivo obrigatório');
    let suppliedName: string;
    try { suppliedName = decodeURIComponent(encoded); } catch { throw new HttpError(400, 'validation_error', 'Nome de arquivo inválido'); }
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const inspected = inspectProductFile(suppliedName, bytes);
    const storedName = randomUUID().replaceAll('-', '');
    const localSyntheticMode = allowLocalStorage && !objectStore;
    if (!objectStore && !allowLocalStorage) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
    if (!malwareScanner && !localSyntheticMode) throw new HttpError(503, 'malware_scanner_unavailable', 'Varredura antimalware indisponível');
    // Recheck after parsing and before using scanner resources; visibility can be revoked meanwhile.
    const productExists = await withTenant(pool, p.orgId, async (c) => { await lockAndReloadFileAccess(c, p); return Boolean((await c.query(
      'SELECT 1 FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId],
    )).rowCount); });
    if (!productExists) throw new HttpError(404, 'not_found', 'Produto não encontrado');
    if (malwareScanner) {
      try { await malwareScanner.scan(bytes); }
      catch (err) {
        if (err instanceof MalwareDetectedError) throw new HttpError(422, 'malware_detected', 'Arquivo bloqueado pela verificação de segurança');
        throw new HttpError(503, 'malware_scan_unavailable', 'Varredura antimalware indisponível; tente novamente mais tarde');
      }
    }
    if (objectStore) {
      const pending = await withTenant(pool, p.orgId, async (c) => {
        await lockAndReloadFileAccess(c, p);
        const product = (await c.query('SELECT id FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId])).rows[0];
        if (!product) throw new HttpError(404, 'not_found', 'Produto não encontrado');
        return (await c.query<any>(`INSERT INTO public.product_files
          (organization_id, product_id, original_name, stored_name, mime_type, size_bytes, file_type, updated_by_id, storage_backend, storage_status)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,'s3','pending')
          RETURNING id, original_name, mime_type, size_bytes, file_type, created_at`,
        [p.orgId, productId, inspected.safeName, storedName, inspected.mime, bytes.length, inspected.fileType, p.userId])).rows[0];
      });
      let completedItem: { id: string; name: string; mimeType: string; sizeBytes: number; fileType: ProductFileType; createdAt: string };
      try {
        await objectStore.put(storedName, bytes, inspected.mime);
        completedItem = await withTenant(pool, p.orgId, async (c) => {
          await lockAndReloadFileAccess(c, p);
          const row = (await c.query<any>(`UPDATE public.product_files SET storage_status = 'ready'
            WHERE id = $1 AND organization_id = $2 AND storage_status = 'pending'
            RETURNING id, original_name, mime_type, size_bytes, file_type, created_at`, [pending.id, p.orgId])).rows[0];
          if (!row) throw new HttpError(503, 'file_upload_finalize_failed', 'Não foi possível finalizar o envio do arquivo');
          await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_file_uploaded', objectType: 'product_file', objectId: row.id });
          return { id: row.id, name: row.original_name, mimeType: row.mime_type, sizeBytes: row.size_bytes, fileType: row.file_type, createdAt: row.created_at };
        });
      } catch {
        // Keep the durable reservation pending. A timed-out PUT can still finish remotely;
        // the sweeper waits ten minutes before enqueuing deletion, preventing a late orphan.
        throw new HttpError(503, 'private_storage_unavailable', 'Arquivo não pôde ser armazenado com segurança');
      }
      return reply.code(201).send(completedItem);
    }

    let localPath: string | undefined;
    try {
      await ensurePrivateDir();
      localPath = storedFilePath(privateDir, storedName);
      const handle = await open(localPath, 'wx', 0o600);
      try { await handle.writeFile(bytes); } catch (err) { await unlink(localPath).catch(() => undefined); throw err; }
      finally { await handle.close(); }
      const item = await withTenant(pool, p.orgId, async (c) => {
        await lockAndReloadFileAccess(c, p);
        const product = (await c.query('SELECT id FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId])).rows[0];
        if (!product) throw new HttpError(404, 'not_found', 'Produto não encontrado');
        const row = (await c.query<any>(`INSERT INTO public.product_files
          (organization_id, product_id, original_name, stored_name, mime_type, size_bytes, file_type, updated_by_id, storage_backend, storage_status)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,'local','ready') RETURNING id, original_name, mime_type, size_bytes, file_type, created_at`,
        [p.orgId, productId, inspected.safeName, storedName, inspected.mime, bytes.length, inspected.fileType, p.userId])).rows[0];
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_file_uploaded', objectType: 'product_file', objectId: row.id });
        return { id: row.id, name: row.original_name, mimeType: row.mime_type, sizeBytes: row.size_bytes, fileType: row.file_type, createdAt: row.created_at };
      });
      return reply.code(201).send(item);
    } catch (err) {
      if (localPath) await unlink(localPath).catch(() => undefined);
      throw err;
    }
  });

  app.get<{ Params: { fileId: string } }>('/api/products/files/:fileId/content', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    if (!objectStore && !allowLocalStorage) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
    const fileId = UUID.test(req.params.fileId) ? req.params.fileId : null;
    if (!fileId) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
    const result = await withTenant(pool, p.orgId, async (c) => {
      await lockAndReloadFileAccess(c, p);
      const current = (await c.query<any>(`SELECT id, original_name, stored_name, mime_type, size_bytes, storage_backend
        FROM public.product_files WHERE id = $1 AND organization_id = $2 AND storage_status = 'ready'`, [fileId, p.orgId])).rows[0];
      if (!current) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
      if (current.storage_backend === 's3' && !objectStore) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
      if (current.storage_backend === 'local' && !allowLocalStorage) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
      let bytes: Buffer;
      try {
        bytes = current.storage_backend === 's3'
          ? await objectStore!.get(current.stored_name, Number(current.size_bytes))
          : await readFile(storedFilePath(privateDir, current.stored_name));
      } catch { throw new HttpError(404, 'file_bytes_missing', 'Bytes do arquivo não encontrados'); }
      return { row: current, bytes };
    });
    const { row, bytes } = result;
    if (row.storage_backend === 's3' && !objectStore) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
    if (row.storage_backend === 'local' && !allowLocalStorage) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
    if (bytes.length !== Number(row.size_bytes)) throw new HttpError(404, 'file_bytes_invalid', 'Bytes do arquivo não correspondem aos metadados');
    const asciiName = row.original_name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100) || 'arquivo';
    return reply.header('Cache-Control', 'no-store').type(row.mime_type).header('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(row.original_name)}`)
      .header('X-Content-Type-Options', 'nosniff').send(bytes);
  });

  app.delete<{ Params: { fileId: string } }>('/api/products/files/:fileId', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    if (!objectStore && !allowLocalStorage) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
    const fileId = UUID.test(req.params.fileId) ? req.params.fileId : null;
    if (!fileId) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
    const quarantineName = randomUUID().replaceAll('-', '');
    let moved: { from: string; to: string } | undefined;
    let objectKey: string | undefined;
    try {
      await withTenant(pool, p.orgId, async (c) => {
        await lockAndReloadFileAccess(c, p);
        const row = (await c.query<any>(`SELECT id, product_id, stored_name, storage_backend FROM public.product_files
          WHERE id = $1 AND organization_id = $2 AND storage_status = 'ready' FOR UPDATE`, [fileId, p.orgId])).rows[0];
        if (!row) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
        if (row.storage_backend === 's3') {
          if (!objectStore) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
          objectKey = row.stored_name;
          await c.query(`INSERT INTO public.private_object_deletion_queue (organization_id, object_key)
            VALUES ($1,$2) ON CONFLICT (organization_id, object_key) DO NOTHING`, [p.orgId, objectKey]);
        }
        else {
          if (!allowLocalStorage) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
          const from = storedFilePath(privateDir, row.stored_name);
          const to = storedFilePath(privateDir, quarantineName);
          try { await rename(from, to); moved = { from, to }; }
          catch (err: any) { if (err.code !== 'ENOENT') throw err; }
        }
        await c.query('DELETE FROM public.product_files WHERE id = $1 AND organization_id = $2', [fileId, p.orgId]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_file_deleted', objectType: 'product_file', objectId: fileId });
      });
    } catch (err) {
      if (moved) await rename(moved.to, moved.from).catch(() => undefined);
      throw err;
    }
    // S3 object cleanup is durable in private_object_deletion_queue and retried by the worker.
    if (moved) await unlink(moved.to).catch(() => undefined);
    return reply.code(204).send();
  });
  // Categories: list
  app.get<{ Querystring: { type?: string } }>('/api/products/categories', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    return withProductAccess(p, ['products.view'], async (c, p) => {
      const rows = (await c.query<any>(
        'SELECT id, name, description, active, created_at FROM public.product_categories WHERE organization_id = $1 ORDER BY sort_order, name',
        [p.orgId]
      )).rows;
      return { items: rows.map(mapCategory) };
    });
  });

  // Categories: create
  app.post<{ Body: any }>('/api/products/categories', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.categories.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100) ?? invalid('name');
    const description = text(b.description, 'description', 0, 500, true);
    const slug = name!.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

    const created = await withProductAccess(p, ['products.categories.manage'], async (c, p) => {
      try {
        const r = (await c.query<any>(
          'INSERT INTO public.product_categories(organization_id, name, slug, description) VALUES($1, $2, $3, $4) RETURNING id, name, description, active, created_at',
          [p.orgId, name, slug, description]
        )).rows[0];
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_category_created', objectType: 'product_category', objectId: r.id });
        return mapCategory(r);
      } catch (e: any) {
        if (e.code === '23505') throw new HttpError(409, 'duplicate_name', 'Categoria já existe');
        throw e;
      }
    });
    return reply.code(201).send(created);
  });

  // Categories: update
  app.put<{ Params: { id: string }; Body: any }>('/api/products/categories/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.categories.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Categoria não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100) ?? invalid('name');
    const description = text(b.description, 'description', 0, 500, true);
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');

    const updated = await withProductAccess(p, ['products.categories.manage'], async (c, p) => {
      const slug = name!.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      const r = (await c.query<any>(
        'UPDATE public.product_categories SET name = $2, slug = $3, description = $4, active = $5, updated_at = now() WHERE id = $1 AND organization_id = $6 RETURNING id, name, description, active, created_at',
        [id, name, slug, description, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Categoria não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_category_updated', objectType: 'product_category', objectId: id });
      return mapCategory(r);
    });
    return reply.send(updated);
  });

  // Families: list by category
  app.get<{ Querystring: { categoryId?: string } }>('/api/products/families', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const { categoryId } = req.query;
    const catId = categoryId && UUID.test(categoryId) ? categoryId : null;

    const result = await withProductAccess(p, ['products.view'], async (c, p) => {
      let where = 'WHERE pf.organization_id = $1';
      const params: any[] = [p.orgId];
      if (catId) {
        where += ` AND pf.category_id = $${params.length + 1}`;
        params.push(catId);
      }
      const sql = `SELECT pf.id, pf.category_id, pf.name, pf.description, pf.active, pf.created_at FROM public.product_families pf ${where} ORDER BY pf.sort_order, pf.name`;
      const rows = (await c.query<any>(sql, params)).rows;
      return { items: rows.map(r => ({ id: r.id, categoryId: r.category_id, name: r.name, description: r.description, active: r.active, createdAt: r.created_at })) };
    });
    return result;
  });

  // Families: create
  app.post<{ Body: any }>('/api/products/families', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.categories.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const categoryId = typeof b.categoryId === 'string' && UUID.test(b.categoryId) ? b.categoryId : invalid('categoryId');
    const name = text(b.name, 'name', 2, 100) ?? invalid('name');
    const description = text(b.description, 'description', 0, 500, true);
    const slug = name!.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

    const created = await withProductAccess(p, ['products.categories.manage'], async (c, p) => {
      try {
        const r = (await c.query<any>(
          'INSERT INTO public.product_families(organization_id, category_id, name, slug, description) VALUES($1, $2, $3, $4, $5) RETURNING id, category_id, name, description, active, created_at',
          [p.orgId, categoryId, name, slug, description]
        )).rows[0];
        if (!r) throw new HttpError(400, 'validation_error', 'Falha ao criar família');
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_family_created', objectType: 'product_family', objectId: r.id });
        return { id: r.id, categoryId: r.category_id, name: r.name, description: r.description, active: r.active, createdAt: r.created_at };
      } catch (e: any) {
        if (e.code === '23505') throw new HttpError(409, 'duplicate_name', 'Família já existe nesta categoria');
        throw e;
      }
    });
    return reply.code(201).send(created);
  });

  // Families: update
  app.put<{ Params: { id: string }; Body: any }>('/api/products/families/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.categories.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Família não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100) ?? invalid('name');
    const description = text(b.description, 'description', 0, 500, true);
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');

    const updated = await withProductAccess(p, ['products.categories.manage'], async (c, p) => {
      const slug = name!.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      const r = (await c.query<any>(
        'UPDATE public.product_families SET name = $2, slug = $3, description = $4, active = $5, updated_at = now() WHERE id = $1 AND organization_id = $6 RETURNING id, category_id, name, description, active, created_at',
        [id, name, slug, description, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Família não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_family_updated', objectType: 'product_family', objectId: id });
      return { id: r.id, categoryId: r.category_id, name: r.name, description: r.description, active: r.active, createdAt: r.created_at };
    });
    return reply.send(updated);
  });

  // PRD-07 · Configuração organizacional de estoque e vagas. Leitura: products.view. Alteração: products.stock.adjust.
  app.get('/api/products/stock-settings', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    return withProductAccess(p, ['products.view'], async (c, p) => loadStockSettings(c, p.orgId));
  });

  app.put<{ Body: any }>('/api/products/stock-settings', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.stock.adjust');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const keys = ['useProductStock', 'useServiceCapacity', 'defaultLowThreshold'] as const;
    if (!keys.some((k) => b[k] !== undefined)) throw new HttpError(400, 'validation_error', 'Informe ao menos uma configuração de estoque');
    for (const k of ['useProductStock', 'useServiceCapacity'] as const) {
      if (b[k] !== undefined && typeof b[k] !== 'boolean') invalid(k);
    }
    if (b.defaultLowThreshold !== undefined && (integer(b.defaultLowThreshold, 'defaultLowThreshold', 0) > 100000)) invalid('defaultLowThreshold');

    return withProductAccess(p, ['products.stock.adjust'], async (c, p) => {
      const before = await loadStockSettings(c, p.orgId);
      const next = {
        useProductStock: b.useProductStock === undefined ? before.useProductStock : b.useProductStock as boolean,
        useServiceCapacity: b.useServiceCapacity === undefined ? before.useServiceCapacity : b.useServiceCapacity as boolean,
        defaultLowThreshold: b.defaultLowThreshold === undefined ? before.defaultLowThreshold : b.defaultLowThreshold as number,
      };
      const row = (await c.query<any>(
        `INSERT INTO public.product_stock_settings (organization_id, use_product_stock, use_service_capacity, default_low_threshold, updated_by_id, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (organization_id) DO UPDATE SET use_product_stock = EXCLUDED.use_product_stock,
           use_service_capacity = EXCLUDED.use_service_capacity, default_low_threshold = EXCLUDED.default_low_threshold,
           updated_by_id = EXCLUDED.updated_by_id, updated_at = now()
         RETURNING use_product_stock, use_service_capacity, default_low_threshold, updated_at`,
        [p.orgId, next.useProductStock, next.useServiceCapacity, next.defaultLowThreshold, p.userId],
      )).rows[0];
      const changed = keys.filter((k) => before[k] !== next[k]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_stock_settings_updated', objectType: 'product_stock_settings', detail: { fields: changed.join(',') || 'none' } });
      return mapStockSettings(row);
    });
  });

  // Products: list with filters
  app.get<{ Querystring: { type?: string; categoryId?: string; search?: string; status?: string } }>('/api/products', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const { type, categoryId, search, status } = req.query;
    // Validate filters: reject invalid status or type
    if (type && !['product', 'service'].includes(type)) throw new HttpError(400, 'validation_error', 'Tipo inválido');
    if (status && !['active', 'inactive'].includes(status)) throw new HttpError(400, 'validation_error', 'Status inválido');
    const typeFilter = type && ['product', 'service'].includes(type) ? type : null;
    const statusActive = status === 'active' ? true : status === 'inactive' ? false : null;
    return withProductAccess(p, ['products.view'], async (c, p) => {
      const canViewStock = p.permissions.has('products.stock.view');
      const canViewCost = p.permissions.has('products.cost.view');
      const canManageFiles = p.permissions.has('products.files.manage');
      const settings = await loadStockSettings(c, p.orgId);
      let where = 'WHERE pr.organization_id = $1';
      const params: any[] = [p.orgId];
      if (typeFilter) {
        where += ` AND pr.type = $${params.length + 1}`;
        params.push(typeFilter);
      }
      if (categoryId) {
        where += ` AND pr.category_id = $${params.length + 1}`;
        params.push(categoryId);
      }
      if (search) {
        where += ` AND (pr.name ILIKE $${params.length + 1} OR pr.sku ILIKE $${params.length + 1})`;
        params.push(`%${search}%`);
      }
      if (statusActive !== null) {
        where += ` AND pr.active = $${params.length + 1}`;
        params.push(statusActive);
      }
      const sql = `SELECT ${productColumns(canViewCost)} FROM public.products pr ${where} ORDER BY pr.name LIMIT 100`;
      const rows = (await c.query<any>(sql, params)).rows;
      const counts = new Map<string, { photo: number; video: number; manual: number; presentation: number }>();
      if (canManageFiles && rows.length) {
        const fileRows = (await c.query<any>(`SELECT product_id,
          count(*) FILTER (WHERE file_type = 'photo')::integer AS photo,
          count(*) FILTER (WHERE file_type = 'video')::integer AS video,
          count(*) FILTER (WHERE file_type = 'manual')::integer AS manual,
          count(*) FILTER (WHERE file_type = 'presentation')::integer AS presentation
          FROM public.product_files WHERE organization_id = $1 AND product_id = ANY($2::uuid[]) AND storage_status = 'ready' GROUP BY product_id`,
        [p.orgId, rows.map((r) => r.id)])).rows;
        for (const fileRow of fileRows) counts.set(fileRow.product_id, {
          photo: Number(fileRow.photo), video: Number(fileRow.video), manual: Number(fileRow.manual), presentation: Number(fileRow.presentation),
        });
      }
      return { items: rows.map((r) => ({
        ...mapProduct(r, { canViewStock, canViewCost, settings }),
        ...(canManageFiles ? { fileCounts: counts.get(r.id) ?? { photo: 0, video: 0, manual: 0, presentation: 0 } } : {}),
      })) };
    });
  });

  // Export is a separate explicit grant; sensitive cost and stock columns are
  // included only when the actor also has their respective read permissions.
  app.get<{ Querystring: { type?: string; categoryId?: string; familyId?: string; search?: string; status?: string } }>(
    '/api/products/export.csv', async (req, reply) => {
      const p = await requireAuth(req);
      need(p, 'products.view');
      need(p, 'products.export');
      const { type, categoryId, familyId, search, status } = req.query;
      if (type && !['product', 'service'].includes(type)) throw new HttpError(400, 'validation_error', 'Tipo inválido');
      if (status && !['active', 'inactive'].includes(status)) throw new HttpError(400, 'validation_error', 'Status inválido');
      if ((categoryId && !UUID.test(categoryId)) || (familyId && !UUID.test(familyId))) {
        throw new HttpError(400, 'validation_error', 'Categoria ou família inválida');
      }
      if (search && search.length > 200) throw new HttpError(400, 'validation_error', 'Busca deve ter até 200 caracteres');
      const params: unknown[] = [p.orgId];
      let where = 'WHERE pr.organization_id = $1';
      const addFilter = (sql: string, value: unknown) => {
        params.push(value);
        where += ` AND ${sql.replaceAll('?', `$${params.length}`)}`;
      };
      if (type) addFilter('pr.type = ?', type);
      if (categoryId) addFilter('pr.category_id = ?', categoryId);
      if (familyId) addFilter('pr.family_id = ?', familyId);
      if (search) addFilter('(pr.name ILIKE ? OR pr.sku ILIKE ?)', `%${search}%`);
      if (status) addFilter('pr.active = ?', status === 'active');
      // The endpoint is intentionally bounded to avoid an unbounded in-memory CSV.
      // Exceeding the cap fails explicitly; callers can narrow filters and retry.
      const exportLimit = 50_001;

      const result = await withProductAccess(p, ['products.view', 'products.export'], async (c, p) => {
        const canViewCost = p.permissions.has('products.cost.view');
        const canViewStock = p.permissions.has('products.stock.view');
        const settings = await loadStockSettings(c, p.orgId);
        const costColumn = canViewCost ? ', pr.cost_cents' : '';
        const rows = (await c.query<any>(
          `SELECT pr.type, pr.sku, pr.name, pr.description, cat.name AS category_name, fam.name AS family_name,
                  pr.default_value_cents${costColumn}, pr.stock_units, pr.capacity_units, pr.active, pr.created_at
             FROM public.products pr
             JOIN public.product_categories cat ON cat.id = pr.category_id AND cat.organization_id = pr.organization_id
             LEFT JOIN public.product_families fam ON fam.id = pr.family_id AND fam.organization_id = pr.organization_id
             ${where}
             ORDER BY pr.name, pr.id LIMIT ${exportLimit}`,
          params,
        )).rows;
        if (rows.length >= exportLimit) throw new HttpError(413, 'export_limit_exceeded', 'Refine os filtros: a exportação permite até 50.000 itens por arquivo.');
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'products_exported', objectType: 'products', detail: {
          count: rows.length, filters: [type ? 'type' : '', categoryId ? 'category' : '', familyId ? 'family' : '', search ? 'search' : '', status ? 'status' : ''].filter(Boolean).join(','),
          costIncluded: canViewCost, stockIncluded: canViewStock,
        } });
        return { csv: productCsv(rows, { canViewCost, canViewStock, settings }), count: rows.length };
      });
      const date = new Date().toISOString().slice(0, 10);
      const filenameType = type === 'service' ? 'servicos' : 'produtos';
      return reply
        .type('text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="doctorsale-${filenameType}-${date}.csv"`)
        .header('cache-control', 'no-store')
        .header('x-exported-count', String(result.count))
        .send(result.csv);
    },
  );

  app.post<{ Querystring: { preview?: string }; Body: { csv?: string } }>('/api/products/import.csv', { bodyLimit: 2 * MAX_PRODUCT_IMPORT_BYTES }, async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.create');
    need(p, 'products.import');
    if (req.query.preview !== undefined && req.query.preview !== 'true' && req.query.preview !== 'false') {
      throw new HttpError(400, 'validation_error', 'Parâmetro preview inválido');
    }
    if (typeof req.body?.csv !== 'string') throw new HttpError(400, 'invalid_csv_import', 'Conteúdo CSV ausente');
    const rows = parseProductImportCsv(Buffer.from(req.body.csv, 'utf8'));
    const preview = req.query.preview === 'true';
    const result = await withProductAccess(p, ['products.create', 'products.import'], async (c, p) => {
      const categories = (await c.query<any>(`SELECT id, name FROM public.product_categories
        WHERE organization_id = $1 AND active = true`, [p.orgId])).rows;
      const families = (await c.query<any>(`SELECT f.id, f.category_id, f.name FROM public.product_families f
        JOIN public.product_categories c ON c.id = f.category_id AND c.organization_id = f.organization_id
        WHERE f.organization_id = $1 AND f.active = true AND c.active = true`, [p.orgId])).rows;
      const normalizeName = (value: string) => value.trim().toLocaleLowerCase('pt-BR');
      const categoryByName = new Map(categories.map((item) => [normalizeName(item.name), item]));
      const familyByKey = new Map(families.map((item) => [`${item.category_id}:${normalizeName(item.name)}`, item]));
      const skus = new Set<string>();
      for (const row of rows) {
        const category = categoryByName.get(normalizeName(row.categoryName));
        if (!category) throw new HttpError(400, 'invalid_csv_import', `Linha ${row.line}: categoria ativa não encontrada`);
        const family = familyByKey.get(`${category.id}:${normalizeName(row.familyName)}`);
        if (!family) throw new HttpError(400, 'invalid_csv_import', `Linha ${row.line}: família ativa não encontrada nesta categoria`);
        row.input.categoryId = category.id;
        row.input.familyId = family.id;
        if (row.input.sku) {
          if (skus.has(row.input.sku)) throw new HttpError(409, 'duplicate_sku', `Linha ${row.line}: SKU repetido no arquivo`);
          skus.add(row.input.sku);
        }
      }
      if (skus.size) {
        const existing = (await c.query<any>(`SELECT sku FROM public.products WHERE organization_id = $1 AND sku = ANY($2::text[])`,
          [p.orgId, [...skus]])).rows[0];
        if (existing) {
          const duplicate = rows.find((row) => row.input.sku === existing.sku)!;
          throw new HttpError(409, 'duplicate_sku', `Linha ${duplicate.line}: SKU já cadastrado nesta organização`);
        }
      }
      if (preview) return { count: rows.length };
      for (const row of rows) {
        try {
          await c.query(`INSERT INTO public.products
            (organization_id, category_id, family_id, type, name, sku, description, default_value_cents,
             stock_units, stock_low_threshold, capacity_units, stock_initialized, cost_cents, active)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,NULL,NULL,NULL,false,NULL,true)`,
          [p.orgId, row.input.categoryId, row.input.familyId, row.input.type, row.input.name,
            row.input.sku, row.input.description ?? null, row.input.defaultValueCents]);
        } catch (error: any) {
          if (isSkuConflict(error)) throw new HttpError(409, 'duplicate_sku', `Linha ${row.line}: SKU já cadastrado nesta organização`);
          throw error;
        }
      }
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'products_imported', objectType: 'products', detail: { count: rows.length } });
      return { count: rows.length };
    });
    return reply.code(preview ? 200 : 201).header('cache-control', 'no-store').send({ ...result, preview });
  });

  // Products: create (PRD-03/PRD-04/PRD-07): SKU obrigatório e único; categoria/família do mesmo tenant
  app.post<{ Body: any }>('/api/products', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.create');
    const body = (req.body ?? {}) as Record<string, unknown>;

    // Resposta enviada só após COMMIT: withTenant confirma depois do callback, então enviar dentro dele deixaria o item invisível por um instante.
    const created = await withProductAccess(p, ['products.create'], async (c, p) => {
      const canViewStock = p.permissions.has('products.stock.view');
      const canViewCost = p.permissions.has('products.cost.view');
      if (Object.hasOwn(body, 'costCents') && !canViewCost) throw new HttpError(403, 'forbidden', 'Permissão insuficiente para informar custo ou margem');
      const costCents = canViewCost && Object.hasOwn(body, 'costCents') ? requestedCost(body.costCents) : null;
      const settings = await loadStockSettings(c, p.orgId);
      const input = parseProductWrite(body, { enabled: { product: settings.useProductStock, service: settings.useServiceCapacity } });
      await assertCategoryFamily(c, p.orgId, input.categoryId, input.familyId, true);
      let r: any;
      try {
        r = (await c.query<any>(
          `INSERT INTO public.products(organization_id, category_id, family_id, type, name, sku, description, default_value_cents, stock_units, stock_low_threshold, capacity_units, stock_initialized, cost_cents)
           VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING ${productColumns(canViewCost, false)}`,
          [p.orgId, input.categoryId, input.familyId, input.type, input.name, input.sku, input.description ?? null, input.defaultValueCents, input.stockUnits, input.stockLowThreshold, input.capacityUnits, input.stockInitialized, costCents]
        )).rows[0];
      } catch (e: any) {
        if (isSkuConflict(e)) throw new HttpError(409, 'duplicate_sku', 'SKU já cadastrado nesta organização');
        throw e;
      }
      if (!r) throw new HttpError(400, 'validation_error', 'Falha ao criar item');
      if (input.type === 'product' && input.stockUnits) {
        // Saldo inicial registrado como movimentação, para o histórico de estoque ficar completo
        await c.query(
          'INSERT INTO public.product_stock_movements(organization_id, product_id, quantity_change, balance_after, reason, actor_id) VALUES($1, $2, $3, $4, $5, $6)',
          [p.orgId, r.id, input.stockUnits, input.stockUnits, 'Saldo inicial no cadastro', p.userId],
        );
      } else if (input.type === 'product' && input.stockInitialized) {
        // Saldo inicial zero: a CHECK de movimento exige quantidade diferente de zero, então registra-se auditoria sem movimento.
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_stock_initialized', objectType: 'product', objectId: r.id, detail: { count: 0 } });
      }
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_created', objectType: 'product', objectId: r.id, detail: { type: input.type } });
      return mapProduct(r, { canViewStock, canViewCost, settings });
    });
    return reply.code(201).send(created);
  });

  // Products: update (PRD-03/PRD-04/PRD-07): persiste todos os campos editáveis; estoque/capacidade/limite exigem products.stock.adjust
  app.put<{ Params: { id: string }; Body: any }>('/api/products/:id', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.edit');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Item não encontrado');
    const b = (req.body ?? {}) as Record<string, unknown>;
    return withProductAccess(p, ['products.edit'], async (c, p) => {
      const canViewStock = p.permissions.has('products.stock.view');
      const canViewCost = p.permissions.has('products.cost.view');
      if (Object.hasOwn(b, 'costCents') && !canViewCost) throw new HttpError(403, 'forbidden', 'Permissão insuficiente para informar custo ou margem');
      const settings = await loadStockSettings(c, p.orgId);
      const cur = (await c.query<any>(
        `SELECT id, type, category_id, family_id, sku, stock_units, stock_low_threshold, capacity_units, stock_initialized${canViewCost ? ', cost_cents' : ''}
           FROM public.products WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
        [id, p.orgId],
      )).rows[0];
      if (!cur) throw new HttpError(404, 'not_found', 'Item não encontrado');
      const input = parseProductWrite(b, {
        type: cur.type,
        existing: { sku: cur.sku, stockUnits: cur.stock_units, stockLowThreshold: cur.stock_low_threshold, capacityUnits: cur.capacity_units, stockInitialized: cur.stock_initialized },
        enabled: { product: settings.useProductStock, service: settings.useServiceCapacity },
      });
      const stockChanged = input.type === 'product'
        ? input.stockUnits !== cur.stock_units || input.stockLowThreshold !== cur.stock_low_threshold || input.stockInitialized !== cur.stock_initialized
        : input.capacityUnits !== cur.capacity_units || input.stockLowThreshold !== cur.stock_low_threshold || input.stockInitialized !== cur.stock_initialized;
      if (stockChanged && !p.permissions.has('products.stock.adjust')) {
        throw new HttpError(403, 'forbidden', 'Permissão insuficiente para alterar estoque ou capacidade');
      }
      const relationChanged = input.categoryId !== cur.category_id || input.familyId !== cur.family_id;
      await assertCategoryFamily(c, p.orgId, input.categoryId, input.familyId, relationChanged);
      const costCents = canViewCost
        ? (Object.hasOwn(b, 'costCents') ? requestedCost(b.costCents) : (cur.cost_cents == null ? null : Number(cur.cost_cents)))
        : undefined;

      let r: any;
      try {
        r = (await c.query<any>(
          `UPDATE public.products SET sku = $2, category_id = $3, family_id = $4, name = $5, description = $6, default_value_cents = $7,
             stock_units = $8, stock_low_threshold = $9, capacity_units = $10, stock_initialized = $12${canViewCost ? ', cost_cents = $13' : ''}, updated_at = now()
           WHERE id = $1 AND organization_id = $11
           RETURNING ${productColumns(canViewCost, false)}`,
          [id, input.sku, input.categoryId, input.familyId, input.name, input.description ?? null, input.defaultValueCents,
            input.stockUnits, input.stockLowThreshold, input.capacityUnits, p.orgId, input.stockInitialized, ...(canViewCost ? [costCents] : [])],
        )).rows[0];
      } catch (e: any) {
        if (isSkuConflict(e)) throw new HttpError(409, 'duplicate_sku', 'SKU já cadastrado nesta organização');
        throw e;
      }
      if (!r) throw new HttpError(404, 'not_found', 'Item não encontrado');
      if (input.type === 'product' && input.stockUnits !== null && input.stockUnits !== cur.stock_units) {
        // Primeiro saldo informado: vira movimento de saldo inicial (CHECK exige quantidade diferente de zero)
        if (!cur.stock_initialized) {
          if (input.stockUnits !== 0) {
            await c.query(
              'INSERT INTO public.product_stock_movements(organization_id, product_id, quantity_change, balance_after, reason, actor_id) VALUES($1, $2, $3, $4, $5, $6)',
              [p.orgId, id, input.stockUnits, input.stockUnits, 'Saldo inicial informado pelo cadastro', p.userId],
            );
          } else {
            await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_stock_initialized', objectType: 'product', objectId: id, detail: { count: 0 } });
          }
        } else {
          const delta = input.stockUnits - (cur.stock_units ?? 0);
          await c.query(
            'INSERT INTO public.product_stock_movements(organization_id, product_id, quantity_change, balance_after, reason, actor_id) VALUES($1, $2, $3, $4, $5, $6)',
            [p.orgId, id, delta, input.stockUnits, 'Ajuste pelo cadastro do produto', p.userId],
          );
        }
      }
      const changed = ['sku', 'categoryId', 'familyId', 'name', 'description', 'defaultValueCents', ...(canViewCost && Object.hasOwn(b, 'costCents') ? ['costCents'] : []), 'stockUnits', 'stockLowThreshold', 'capacityUnits']
        .filter((k) => stockChanged || !['stockUnits', 'stockLowThreshold', 'capacityUnits'].includes(k));
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_updated', objectType: 'product', objectId: id, detail: { fields: changed.join(',') } });
      return mapProduct(r, { canViewStock, canViewCost, settings });
    });
  });

  // Products: inactivate/reactivate
  app.patch<{ Params: { id: string }; Body: any }>('/api/products/:id/status', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.inactivate');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Item não encontrado');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');
    const updated = await withProductAccess(p, ['products.inactivate'], async (c, p) => {
      const canViewStock = p.permissions.has('products.stock.view');
      const canViewCost = p.permissions.has('products.cost.view');
      const settings = await loadStockSettings(c, p.orgId);
      const r = (await c.query<any>(
        `UPDATE public.products SET active = $2, updated_at = now() WHERE id = $1 AND organization_id = $3 RETURNING ${productColumns(canViewCost, false)}`,
        [id, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Item não encontrado');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_status_changed', objectType: 'product', objectId: id, detail: { active } });
      return mapProduct(r, { canViewStock, canViewCost, settings });
    });
    return reply.send(updated);
  });

  // Products: exclusão definitiva (PRD-08). Exige products.delete e só para item nunca usado.
  // A linha do item é travada (FOR UPDATE): uma referência nova espera o commit pela FK e falha, sem órfão.
  app.delete<{ Params: { id: string } }>('/api/products/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.delete');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Item não encontrado');

    const created = await withProductAccess(p, ['products.delete'], async (c, p) => {
      const row = (await c.query<{ id: string; ever_used: boolean }>(
        'SELECT id, ever_used FROM public.products WHERE id = $1 AND organization_id = $2 FOR UPDATE',
        [id, p.orgId]
      )).rows[0];
      if (!row) throw new HttpError(404, 'not_found', 'Item não encontrado');

      const usage = (await c.query<{ used: boolean; has_files: boolean }>(
        `SELECT
           (EXISTS (SELECT 1 FROM public.product_stock_movements WHERE organization_id = $2 AND product_id = $1)
            OR EXISTS (SELECT 1 FROM public.product_cross_selling WHERE organization_id = $2 AND (source_product_id = $1 OR target_product_id = $1))
            OR EXISTS (SELECT 1 FROM public.lst_list_items WHERE organization_id = $2 AND product_id = $1)) AS used,
           EXISTS (SELECT 1 FROM public.product_files WHERE organization_id = $2 AND product_id = $1) AS has_files`,
        [id, p.orgId]
      )).rows[0];

      if (row.ever_used || usage.used) {
        throw new HttpError(409, 'product_in_use', 'Item já utilizado não pode ser excluído; descontinue-o para preservar o histórico.');
      }
      if (usage.has_files) {
        throw new HttpError(409, 'product_has_files', 'Remova os arquivos do item antes de excluí-lo.');
      }

      await c.query('DELETE FROM public.products WHERE id = $1 AND organization_id = $2', [id, p.orgId]);
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_deleted', objectType: 'product', objectId: id });
      return true;
    });
    return reply.code(204).send();
  });

  // Stock: adjust with atomic negative balance prevention (PRD-07: só com posição ligada e saldo informado)
  app.post<{ Params: { id: string }; Body: any }>('/api/products/:id/stock-adjustment', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.stock.adjust');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Item não encontrado');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const quantityChange = integer(b.quantityChange, 'quantityChange');
    if (quantityChange === 0) invalid('quantityChange');
    const reason = text(b.reason, 'reason', 1, 200);

    // Resposta só após COMMIT (ver criação de produto).
    const adjusted = await withProductAccess(p, ['products.stock.adjust'], async (c, p) => {
      const canViewStock = p.permissions.has('products.stock.view');
      // Check product exists and is a product type with row lock for atomicity
      const prod = (await c.query<any>(
        'SELECT type, stock_units, stock_initialized FROM public.products WHERE id = $1 AND organization_id = $2 FOR UPDATE',
        [id, p.orgId]
      )).rows[0];
      if (!prod) throw new HttpError(404, 'not_found', 'Item não encontrado');
      if (prod.type !== 'product') throw new HttpError(400, 'validation_error', 'Ajuste de estoque só para produtos');
      const settings = await loadStockSettings(c, p.orgId);
      if (!settings.useProductStock) {
        throw new HttpError(409, 'stock_setting_disabled', 'Posição de estoque desativada nas configurações da organização');
      }
      if (!prod.stock_initialized) {
        throw new HttpError(409, 'stock_not_initialized', 'Informe o saldo inicial do produto antes de ajustar o estoque');
      }

      // Atomically check balance and prevent negative stock
      const currentStock = prod.stock_units ?? 0;
      const newStock = currentStock + quantityChange;
      if (newStock < 0) {
        const message = canViewStock
          ? `Estoque insuficiente: saldo atual ${currentStock} não permite redução de ${Math.abs(quantityChange)}`
          : 'Estoque insuficiente para a redução solicitada';
        throw new HttpError(400, 'validation_error', message);
      }

      // Record the movement with balance_after in one transaction
      await c.query(
        'INSERT INTO public.product_stock_movements(organization_id, product_id, quantity_change, balance_after, reason, actor_id) VALUES($1, $2, $3, $4, $5, $6)',
        [p.orgId, id, quantityChange, newStock, reason!, p.userId]
      );

      // Update the product stock
      await c.query(
        'UPDATE public.products SET stock_units = $1, updated_at = now() WHERE id = $2 AND organization_id = $3',
        [newStock, id, p.orgId]
      );

      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'stock_adjusted', objectType: 'product', objectId: id, detail: { reason: reason! } });
      return { message: 'Ajuste registrado', ...(canViewStock ? { newStock } : {}) };
    });
    return reply.code(201).send(adjusted);
  });

  app.get('/api/products/payment-rules', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    return withProductAccess(p, ['products.payment.manage'], async (c, p) => {
      const rows = (await c.query<any>(
        'SELECT id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at FROM public.payment_rules WHERE organization_id = $1 ORDER BY is_default DESC, created_at',
        [p.orgId]
      )).rows;
      return { items: rows.map(mapPaymentRule) };
    });
  });

  app.get('/api/products/payment-rule-categories', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    return withProductAccess(p, ['products.payment.manage'], async (c, p) => {
      const rows = (await c.query<{ id: string; name: string; active: boolean }>(
        'SELECT id, name, active FROM public.product_categories WHERE organization_id = $1 AND active = true ORDER BY name, id',
        [p.orgId]
      )).rows;
      return { items: rows };
    });
  });

  // Payment Rules: create
  app.post<{ Body: any }>('/api/products/payment-rules', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100);
    const method = ['credit_card', 'debit', 'pix', 'boleto', 'bank_transfer', 'cash'].includes(b.method as any) ? b.method : invalid('method');
    const minValue = integer(b.minValueCents, 'minValueCents', 0);
    const maxValue = integer(b.maxValueCents, 'maxValueCents', minValue + 1);
    const parcelsMin = integer(b.parcelsMin, 'parcelsMin', 1);
    const parcelsMax = integer(b.parcelsMax, 'parcelsMax', parcelsMin);
    const parcelMinValue = integer(b.parcelMinValueCents, 'parcelMinValueCents', 100);
    const ratePercent = percent(b.ratePercent, 'ratePercent');
    const interestPercent = percent(b.monthlyInterestPercent, 'monthlyInterestPercent');
    const methodDiscount = b.methodDiscountPercent === undefined ? 0 : percent(b.methodDiscountPercent, 'methodDiscountPercent');
    const interestFreeMax = b.interestFreeParcelsMax === undefined ? 0 : integer(b.interestFreeParcelsMax, 'interestFreeParcelsMax', 0);
    const categoryId = b.categoryId === undefined || b.categoryId === null || b.categoryId === ''
      ? null
      : (typeof b.categoryId === 'string' && UUID.test(b.categoryId) ? b.categoryId : invalid('categoryId'));

    const created = await withProductAccess(p, ['products.payment.manage'], async (c, p) => {
      if (categoryId) {
        const category = (await c.query<{ id: string }>(
          'SELECT id FROM public.product_categories WHERE id = $1 AND organization_id = $2', [categoryId, p.orgId]
        )).rows[0];
        if (!category) throw new HttpError(404, 'not_found', 'Categoria não encontrada');
      }
      const r = (await c.query<any>(
        `INSERT INTO public.payment_rules(organization_id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max)
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at`,
        [p.orgId, categoryId, name, method, minValue, maxValue, parcelsMin, parcelsMax, parcelMinValue, ratePercent, interestPercent, methodDiscount, interestFreeMax]
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_created', objectType: 'payment_rule', objectId: r.id });
      return mapPaymentRule(r);
    });
    return reply.code(201).send(created);
  });

  // Discount Policies: list
  app.get('/api/products/discount-policies', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    return withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      const rows = (await c.query<any>(
        'SELECT id, name, description, priority, criteria, min_order_value_cents, max_order_value_cents, category_id, family_id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, active, valid_from, valid_until, created_at FROM public.discount_policies WHERE organization_id = $1 ORDER BY priority DESC, created_at',
        [p.orgId]
      )).rows;
      return { items: rows.map(mapDiscountPolicy) };
    });
  });

  // Discount Policies: create
  app.post<{ Body: any }>('/api/products/discount-policies', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100);
    const description = text(b.description, 'description', 0, 500, true);
    const criteria = ['value_range', 'category', 'family'].includes(b.criteria as any) ? b.criteria : invalid('criteria');
    const discountType = ['fixed_cents', 'percent'].includes(b.discountType as any) ? b.discountType : invalid('discountType');
    const discountAmount = typeof b.discountAmount === 'number' && Number.isFinite(b.discountAmount) && b.discountAmount > 0
      ? b.discountAmount : invalid('discountAmount');
    if (discountType === 'fixed_cents') {
      if (!Number.isInteger(discountAmount) || discountAmount > 2_147_483_647) invalid('discountAmount');
    } else if (discountAmount > 100 || Math.round(discountAmount * 100) !== discountAmount * 100) invalid('discountAmount');
    const minOrderValueCents = b.minOrderValueCents === undefined ? 0 : integer(b.minOrderValueCents, 'minOrderValueCents', 0);
    if (minOrderValueCents > 2_147_483_647) invalid('minOrderValueCents');
    const maxOrderValueCents = b.maxOrderValueCents == null ? null : integer(b.maxOrderValueCents, 'maxOrderValueCents', 0);
    if (maxOrderValueCents !== null && (maxOrderValueCents > 2_147_483_647 || maxOrderValueCents <= minOrderValueCents)) invalid('maxOrderValueCents');
    if (b.categoryId != null && (typeof b.categoryId !== 'string' || !UUID.test(b.categoryId))) invalid('categoryId');
    if (b.familyId != null && (typeof b.familyId !== 'string' || !UUID.test(b.familyId))) invalid('familyId');
    const categoryId = typeof b.categoryId === 'string' ? b.categoryId : null;
    const familyId = typeof b.familyId === 'string' ? b.familyId : null;
    if (criteria === 'category' && !categoryId) invalid('categoryId');
    if (criteria === 'family' && !familyId) invalid('familyId');
    if (criteria === 'value_range' && (categoryId || familyId)) throw new HttpError(400, 'validation_error', 'Critério value_range não aceita categoria ou família');
    const applyRule = ['max_only', 'sum'].includes(b.applyRule as any) ? b.applyRule : 'max_only';
    const limitPerProfilePercent = b.limitPerProfilePercent === undefined ? 100 : percent(b.limitPerProfilePercent, 'limitPerProfilePercent');
    const requireApprovalAbovePercent = b.requireApprovalAbovePercent == null ? null : percent(b.requireApprovalAbovePercent, 'requireApprovalAbovePercent');
    const approvalRequired = typeof b.approvalRequired === 'boolean' ? b.approvalRequired : false;
    const isDefault = typeof b.isDefault === 'boolean' ? b.isDefault : false;
    const validFrom = optionalTimestamp(b.validFrom, 'validFrom');
    const validUntil = optionalTimestamp(b.validUntil, 'validUntil');

    // Validar datas
    if (validFrom && validUntil && new Date(validUntil) <= new Date(validFrom)) {
      throw new HttpError(400, 'validation_error', 'validUntil deve ser posterior a validFrom');
    }

    const created = await withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      if (categoryId) {
        const category = (await c.query('SELECT id FROM public.product_categories WHERE id = $1 AND organization_id = $2', [categoryId, p.orgId])).rows[0];
        if (!category) throw new HttpError(400, 'validation_error', 'Categoria inválida');
      }
      if (familyId) {
        const family = (await c.query<any>('SELECT category_id FROM public.product_families WHERE id = $1 AND organization_id = $2', [familyId, p.orgId])).rows[0];
        if (!family) throw new HttpError(400, 'validation_error', 'Família inválida');
        if (categoryId && family.category_id !== categoryId) throw new HttpError(400, 'validation_error', 'Família não pertence à categoria informada');
      }
      const r = (await c.query<any>(
        `INSERT INTO public.discount_policies(organization_id, name, description, criteria, discount_type, discount_amount, min_order_value_cents, max_order_value_cents, category_id, family_id, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, valid_from, valid_until)
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         RETURNING id, name, description, priority, criteria, min_order_value_cents, max_order_value_cents, category_id, family_id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, active, valid_from, valid_until, created_at`,
        [p.orgId, name, description, criteria, discountType, discountAmount, minOrderValueCents, maxOrderValueCents, categoryId, familyId, applyRule, limitPerProfilePercent, requireApprovalAbovePercent, approvalRequired, isDefault, validFrom, validUntil]
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_created', objectType: 'discount_policy', objectId: r.id });
      return mapDiscountPolicy(r);
    });
    return reply.code(201).send(created);
  });

  // Payment Simulator: Price formula
  app.post<{ Body: any }>('/api/products/payment-simulator', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const totalCents = integer(b.totalCents, 'totalCents', 100);
    const parcels = integer(b.parcels, 'parcels', 1);
    const monthlyInterestPercent = percent(b.monthlyInterestPercent, 'monthlyInterestPercent');
    const ratePercent = percent(b.ratePercent, 'ratePercent');

    const installments = calculatePaymentInstallments(totalCents, parcels, monthlyInterestPercent, ratePercent);
    return reply.send({
      totalCents,
      parcels,
      ratePercent,
      monthlyInterestPercent,
      installments,
      totalFinalCents: installments.reduce((sum, inst) => sum + inst.total, 0),
    });
  });

  // Cross-selling: list by source product
  app.get<{ Params: { sourceProductId: string } }>('/api/products/:sourceProductId/cross-selling', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const sourceProductId = UUID.test(req.params.sourceProductId) ? req.params.sourceProductId : null;
    if (!sourceProductId) throw new HttpError(404, 'not_found', 'Item não encontrado');

    return withProductAccess(p, ['products.view'], async (c, p) => {
      // Verify source product exists
      const source = (await c.query<any>(
        'SELECT id, active FROM public.products WHERE id = $1 AND organization_id = $2',
        [sourceProductId, p.orgId]
      )).rows[0];
      if (!source) throw new HttpError(404, 'not_found', 'Item não encontrado');
      if (!source.active) return { items: [] };

      // Get cross-selling targets
      const rows = (await c.query<any>(
        `SELECT cs.id, cs.target_product_id, cs.display_order, p.type, p.name, p.sku, p.description, p.default_value_cents, p.active
         FROM public.product_cross_selling cs
         JOIN public.products p ON cs.target_product_id = p.id AND cs.organization_id = p.organization_id
         WHERE cs.source_product_id = $1 AND cs.organization_id = $2 AND p.active = true
         ORDER BY cs.display_order, p.name`,
        [sourceProductId, p.orgId]
      )).rows;

      return { items: rows.map(r => ({
        id: r.id, targetProductId: r.target_product_id, displayOrder: r.display_order,
        product: { id: r.target_product_id, type: r.type, name: r.name, sku: r.sku, description: r.description, defaultValueCents: r.default_value_cents, active: r.active }
      })) };
    });
  });

  // Cross-selling: add target to source
  app.post<{ Params: { sourceProductId: string }; Body: any }>('/api/products/:sourceProductId/cross-selling', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.edit');
    const sourceProductId = UUID.test(req.params.sourceProductId) ? req.params.sourceProductId : null;
    if (!sourceProductId) throw new HttpError(404, 'not_found', 'Item não encontrado');

    const b = (req.body ?? {}) as Record<string, unknown>;
    const targetProductId = typeof b.targetProductId === 'string' && UUID.test(b.targetProductId) ? b.targetProductId : invalid('targetProductId');
    const displayOrder = typeof b.displayOrder === 'number' ? b.displayOrder : 0;

    if (sourceProductId === targetProductId) throw new HttpError(400, 'validation_error', 'Produto não pode fazer cross-selling com ele mesmo');

    const created = await withProductAccess(p, ['products.edit'], async (c, p) => {
      // Verify both products exist and belong to the same org
      const [source, target] = await Promise.all([
        c.query<any>('SELECT id, active FROM public.products WHERE id = $1 AND organization_id = $2', [sourceProductId, p.orgId]),
        c.query<any>('SELECT id, active FROM public.products WHERE id = $1 AND organization_id = $2', [targetProductId, p.orgId])
      ]);

      if (!source.rows[0]) throw new HttpError(404, 'not_found', 'Item de origem não encontrado');
      if (!target.rows[0]) throw new HttpError(404, 'not_found', 'Item de destino não encontrado');
      if (!source.rows[0].active || !target.rows[0].active) {
        throw new HttpError(400, 'inactive_product', 'Cross-selling aceita somente itens ativos');
      }

      try {
        const r = (await c.query<any>(
          `INSERT INTO public.product_cross_selling(organization_id, source_product_id, target_product_id, display_order)
           VALUES($1, $2, $3, $4)
           RETURNING id, source_product_id, target_product_id, display_order, created_at`,
          [p.orgId, sourceProductId, targetProductId, displayOrder]
        )).rows[0];

        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'cross_selling_added', objectType: 'product', objectId: sourceProductId, detail: { targetProductId } });
        return { id: r.id, sourceProductId: r.source_product_id, targetProductId: r.target_product_id, displayOrder: r.display_order, createdAt: r.created_at };
      } catch (e: any) {
        if (e.code === '23505') throw new HttpError(409, 'duplicate_cross_selling', 'Cross-selling duplicado');
        throw e;
      }
    });
    return reply.code(201).send(created);
  });

  // Cross-selling: update or remove
  app.put<{ Params: { crossSellingId: string }; Body: any }>('/api/products/cross-selling/:crossSellingId', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.edit');
    const crossSellingId = UUID.test(req.params.crossSellingId) ? req.params.crossSellingId : null;
    if (!crossSellingId) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

    const b = (req.body ?? {}) as Record<string, unknown>;
    const displayOrder = typeof b.displayOrder === 'number' ? b.displayOrder : 0;

    const updated = await withProductAccess(p, ['products.edit'], async (c, p) => {
      const r = (await c.query<any>(
        `UPDATE public.product_cross_selling SET display_order = $2 WHERE id = $1 AND organization_id = $3
         RETURNING id, source_product_id, target_product_id, display_order`,
        [crossSellingId, displayOrder, p.orgId]
      )).rows[0];

      if (!r) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'cross_selling_updated', objectType: 'product', objectId: r.source_product_id });
      return { id: r.id, sourceProductId: r.source_product_id, targetProductId: r.target_product_id, displayOrder: r.display_order };
    });
    return reply.send(updated);
  });

  // Cross-selling: delete
  app.delete<{ Params: { crossSellingId: string } }>('/api/products/cross-selling/:crossSellingId', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.edit');
    const crossSellingId = UUID.test(req.params.crossSellingId) ? req.params.crossSellingId : null;
    if (!crossSellingId) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

    await withProductAccess(p, ['products.edit'], async (c, p) => {
      const r = (await c.query<any>(
        'DELETE FROM public.product_cross_selling WHERE id = $1 AND organization_id = $2 RETURNING source_product_id',
        [crossSellingId, p.orgId]
      )).rows[0];

      if (!r) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'cross_selling_deleted', objectType: 'product', objectId: r.source_product_id });
    });
    return reply.code(204).send();
  });

  // Discount Profile Ceilings: get limits by profile
  app.get<{ Params: { profileId: string } }>('/api/products/discount-profile-ceilings/:profileId', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const profileId = UUID.test(req.params.profileId) ? req.params.profileId : null;
    if (!profileId) throw new HttpError(404, 'not_found', 'Perfil não encontrado');

    return withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      const r = (await c.query<any>(
        'SELECT id, profile_id, max_discount_percent, active, created_at FROM public.discount_profile_ceilings WHERE organization_id = $1 AND profile_id = $2',
        [p.orgId, profileId]
      )).rows[0];

      if (!r) throw new HttpError(404, 'not_found', 'Limite de desconto não encontrado');

      return { id: r.id, profileId: r.profile_id, maxDiscountPercent: r.max_discount_percent, active: r.active, createdAt: r.created_at };
    });
  });

  // Discount Profile Ceilings: set limits by profile
  app.put<{ Params: { profileId: string }; Body: any }>('/api/products/discount-profile-ceilings/:profileId', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const profileId = UUID.test(req.params.profileId) ? req.params.profileId : null;
    if (!profileId) throw new HttpError(404, 'not_found', 'Perfil não encontrado');

    const b = (req.body ?? {}) as Record<string, unknown>;
    const maxDiscountPercent = percent(b.maxDiscountPercent, 'maxDiscountPercent');
    const active = typeof b.active === 'boolean' ? b.active : true;

    const updated = await withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      // Verify profile exists and belongs to organization
      const profile = (await c.query<any>(
        'SELECT id FROM public.access_profiles WHERE id = $1 AND organization_id = $2',
        [profileId, p.orgId]
      )).rows[0];
      if (!profile) throw new HttpError(404, 'not_found', 'Perfil não encontrado');

      const r = (await c.query<any>(
        `INSERT INTO public.discount_profile_ceilings(organization_id, profile_id, max_discount_percent, active)
         VALUES($1, $2, $3, $4)
         ON CONFLICT(organization_id, profile_id) DO UPDATE SET max_discount_percent = $3, active = $4, updated_at = now()
         RETURNING id, profile_id, max_discount_percent, active, created_at`,
        [p.orgId, profileId, maxDiscountPercent, active]
      )).rows[0];

      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'profile_ceiling_updated', objectType: 'profile', objectId: profileId, detail: { maxDiscountPercent } });
      return { id: r.id, profileId: r.profile_id, maxDiscountPercent: r.max_discount_percent, active: r.active, createdAt: r.created_at };
    });
    return reply.send(updated);
  });

  // Payment Rules: update
  app.put<{ Params: { id: string }; Body: any }>('/api/products/payment-rules/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100);
    const method = ['credit_card', 'debit', 'pix', 'boleto', 'bank_transfer', 'cash'].includes(b.method as any) ? b.method : invalid('method');
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');
    const minValue = integer(b.minValueCents, 'minValueCents', 0);
    const maxValue = integer(b.maxValueCents, 'maxValueCents', minValue + 1);
    const parcelsMin = integer(b.parcelsMin, 'parcelsMin', 1);
    const parcelsMax = integer(b.parcelsMax, 'parcelsMax', parcelsMin);
    const parcelMinValue = integer(b.parcelMinValueCents, 'parcelMinValueCents', 100);
    const ratePercent = percent(b.ratePercent, 'ratePercent');
    const interestPercent = percent(b.monthlyInterestPercent, 'monthlyInterestPercent');
    const methodDiscount = b.methodDiscountPercent === undefined ? 0 : percent(b.methodDiscountPercent, 'methodDiscountPercent');
    const interestFreeMax = b.interestFreeParcelsMax === undefined ? 0 : integer(b.interestFreeParcelsMax, 'interestFreeParcelsMax', 0);
    const categoryId = b.categoryId === undefined || b.categoryId === null || b.categoryId === ''
      ? null
      : (typeof b.categoryId === 'string' && UUID.test(b.categoryId) ? b.categoryId : invalid('categoryId'));

    const updated = await withProductAccess(p, ['products.payment.manage'], async (c, p) => {
      if (categoryId) {
        const category = (await c.query<{ id: string }>(
          'SELECT id FROM public.product_categories WHERE id = $1 AND organization_id = $2', [categoryId, p.orgId]
        )).rows[0];
        if (!category) throw new HttpError(404, 'not_found', 'Categoria não encontrada');
      }
      const r = (await c.query<any>(
        `UPDATE public.payment_rules SET name = $2, active = $3, min_value_cents = $4, max_value_cents = $5, parcels_min = $6, parcels_max = $7, parcel_min_value_cents = $8, rate_percent = $9, monthly_interest_percent = $10, method = $12, category_id = $13, method_discount_percent = $14, interest_free_parcels_max = $15, updated_at = now()
         WHERE id = $1 AND organization_id = $11
         RETURNING id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at`,
        [id, name, active, minValue, maxValue, parcelsMin, parcelsMax, parcelMinValue, ratePercent, interestPercent, p.orgId, method, categoryId, methodDiscount, interestFreeMax]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_updated', objectType: 'payment_rule', objectId: id });
      return mapPaymentRule(r);
    });
    return reply.send(updated);
  });

  // Payment Rules: inactivate
  app.patch<{ Params: { id: string }; Body: any }>('/api/products/payment-rules/:id/status', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');

    const updated = await withProductAccess(p, ['products.payment.manage'], async (c, p) => {
      const r = (await c.query<any>(
        'UPDATE public.payment_rules SET active = $2, updated_at = now() WHERE id = $1 AND organization_id = $3 RETURNING id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at',
        [id, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_status_changed', objectType: 'payment_rule', objectId: id, detail: { active } });
      return mapPaymentRule(r);
    });
    return reply.send(updated);
  });

  // Payment Rules: delete
  app.delete<{ Params: { id: string } }>('/api/products/payment-rules/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');

    await withProductAccess(p, ['products.payment.manage'], async (c, p) => {
      const r = (await c.query<any>(
        'DELETE FROM public.payment_rules WHERE id = $1 AND organization_id = $2 RETURNING id',
        [id, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_deleted', objectType: 'payment_rule', objectId: id });
    });
    return reply.code(204).send();
  });

  // Discount Policies: update
  app.put<{ Params: { id: string }; Body: any }>('/api/products/discount-policies/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100);
    const description = text(b.description, 'description', 0, 500, true);
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');
    const priority = typeof b.priority === 'number' ? b.priority : 0;
    const applyRule = ['max_only', 'sum'].includes(b.applyRule as any) ? b.applyRule : 'max_only';
    const approvalRequired = typeof b.approvalRequired === 'boolean' ? b.approvalRequired : false;
    const isDefault = typeof b.isDefault === 'boolean' ? b.isDefault : false;
    const validFrom = optionalTimestamp(b.validFrom, 'validFrom');
    const validUntil = optionalTimestamp(b.validUntil, 'validUntil');

    const updated = await withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      // Validar datas
      if (validFrom && validUntil && new Date(validUntil) <= new Date(validFrom)) {
        throw new HttpError(400, 'validation_error', 'validUntil deve ser posterior a validFrom');
      }

      const r = (await c.query<any>(
        `UPDATE public.discount_policies SET name = $2, description = $3, active = $4, priority = $5, apply_rule = $6, approval_required = $7, is_default = $8, valid_from = $9, valid_until = $10, updated_at = now()
         WHERE id = $1 AND organization_id = $11
         RETURNING id, name, description, priority, criteria, min_order_value_cents, max_order_value_cents, category_id, family_id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, active, valid_from, valid_until, created_at`,
        [id, name, description, active, priority, applyRule, approvalRequired, isDefault, validFrom, validUntil, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_updated', objectType: 'discount_policy', objectId: id });
      return mapDiscountPolicy(r);
    });
    return reply.send(updated);
  });

  // Discount Policies: inactivate
  app.patch<{ Params: { id: string }; Body: any }>('/api/products/discount-policies/:id/status', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');

    const updated = await withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      const r = (await c.query<any>(
        'UPDATE public.discount_policies SET active = $2, updated_at = now() WHERE id = $1 AND organization_id = $3 RETURNING id, name, description, priority, criteria, min_order_value_cents, max_order_value_cents, category_id, family_id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, active, valid_from, valid_until, created_at',
        [id, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_status_changed', objectType: 'discount_policy', objectId: id, detail: { active } });
      return mapDiscountPolicy(r);
    });
    return reply.send(updated);
  });

  // Discount Policies: delete
  app.delete<{ Params: { id: string } }>('/api/products/discount-policies/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');

    await withProductAccess(p, ['products.discount.manage'], async (c, p) => {
      const r = (await c.query<any>(
        'DELETE FROM public.discount_policies WHERE id = $1 AND organization_id = $2 RETURNING id',
        [id, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_deleted', objectType: 'discount_policy', objectId: id });
    });
    return reply.code(204).send();
  });

  // Discount Approvals: create (request discount exception above ceiling)
  app.post<{ Body: any }>('/api/products/discount-approvals', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.approve');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const policyId = typeof b.discountPolicyId === 'string' && UUID.test(b.discountPolicyId) ? b.discountPolicyId : invalid('discountPolicyId');
    const discountPercent = percent(b.discountPercent, 'discountPercent');
    const limitPercent = percent(b.limitPercent, 'limitPercent');
    const reason = text(b.overrideReason, 'overrideReason', 0, 500, true);

    const created = await withProductAccess(p, ['products.discount.approve'], async (c, p) => {
      // Verify policy exists
      const policy = (await c.query<any>(
        'SELECT id FROM public.discount_policies WHERE id = $1 AND organization_id = $2',
        [policyId, p.orgId]
      )).rows[0];
      if (!policy) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');

      const r = (await c.query<any>(
        `INSERT INTO public.discount_approvals(organization_id, discount_policy_id, approval_actor_id, discount_percent, limit_percent, override_reason, approval_status)
         VALUES($1, $2, $3, $4, $5, $6, 'approved')
         RETURNING id, discount_policy_id, discount_percent, limit_percent, approval_status, created_at`,
        [p.orgId, policyId, p.userId, discountPercent, limitPercent, reason]
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_approval_granted', objectType: 'discount_policy', objectId: policyId, detail: { discountPercent, limitPercent } });
      return { id: r.id, discountPolicyId: r.discount_policy_id, discountPercent: r.discount_percent, limitPercent: r.limit_percent, approvalStatus: r.approval_status, createdAt: r.created_at };
    });
    return reply.code(201).send(created);
  });

  // Pricing Simulator: combined discount + payment methods for given total + category/family
  app.post<{ Body: any }>('/api/products/pricing-simulator', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const totalCents = integer(b.totalCents, 'totalCents', 100);
    if (b.categoryId != null && (typeof b.categoryId !== 'string' || !UUID.test(b.categoryId))) invalid('categoryId');
    if (b.familyId != null && (typeof b.familyId !== 'string' || !UUID.test(b.familyId))) invalid('familyId');
    const categoryId = typeof b.categoryId === 'string' ? b.categoryId : null;
    const familyId = typeof b.familyId === 'string' ? b.familyId : null;
    const result = await withProductAccess(p, ['products.view'], async (c, p) => {
      // CRITICAL: profile_id comes from the reloaded session principal, never from body.
      const profileId = p.profile.id;
      // Resolve scope inside the tenant before selecting policies. A family inherits category rules.
      let resolvedCategoryId = categoryId;
      if (categoryId) {
        const category = (await c.query('SELECT id FROM public.product_categories WHERE id = $1 AND organization_id = $2', [categoryId, p.orgId])).rows[0];
        if (!category) throw new HttpError(404, 'not_found', 'Categoria não encontrada');
      }
      if (familyId) {
        const family = (await c.query<any>('SELECT category_id FROM public.product_families WHERE id = $1 AND organization_id = $2', [familyId, p.orgId])).rows[0];
        if (!family) throw new HttpError(404, 'not_found', 'Família não encontrada');
        if (resolvedCategoryId && resolvedCategoryId !== family.category_id) throw new HttpError(400, 'validation_error', 'Família não pertence à categoria informada');
        resolvedCategoryId = family.category_id;
      }

      // Include only global value-range rules, the selected category, and the exact family.
      let policiesWhere = `WHERE organization_id = $1 AND active = true
        AND (valid_from IS NULL OR valid_from <= now())
        AND (valid_until IS NULL OR valid_until >= now())`;
      const policyParams: any[] = [p.orgId];
      if (familyId) {
        policiesWhere += ` AND (criteria = 'value_range' OR (criteria = 'category' AND category_id = $2) OR (criteria = 'family' AND family_id = $3))`;
        policyParams.push(resolvedCategoryId, familyId);
      } else if (categoryId) {
        policiesWhere += ` AND (criteria = 'value_range' OR (criteria = 'category' AND category_id = $2))`;
        policyParams.push(categoryId);
      } else {
        policiesWhere += ` AND criteria = 'value_range'`;
      }

      const policies = (await c.query<any>(
        `SELECT id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, criteria, min_order_value_cents, max_order_value_cents
         FROM public.discount_policies
         ${policiesWhere}
         ORDER BY family_id DESC NULLS LAST, category_id DESC NULLS LAST, priority DESC`,
        policyParams
      )).rows;

      // Filter policies by value range
      const applicablePolicies = policies.filter(policy => {
        if (policy.min_order_value_cents && policy.min_order_value_cents > totalCents) return false;
        if (policy.max_order_value_cents && policy.max_order_value_cents < totalCents) return false;
        return true;
      });

      // Get profile ceiling from database (using session profile_id, never from body)
      let profileCeiling = 100;
      if (profileId) {
        const ceilingRow = (await c.query<any>(
          'SELECT max_discount_percent FROM public.discount_profile_ceilings WHERE organization_id = $1 AND profile_id = $2 AND active = true',
          [p.orgId, profileId]
        )).rows[0];
        if (ceilingRow) {
          profileCeiling = ceilingRow.max_discount_percent;
        }
      }

      // Calculate discount: check if policies marked with apply_rule='sum' should be combined
      let totalDiscount = 0;
      const appliedPolicies: any[] = [];
      let approvalRequired = false;

      if (applicablePolicies.length > 0) {
        // Separate policies into sum group and max_only group
        const sumPolicies = applicablePolicies.filter(p => p.apply_rule === 'sum');
        const maxPolicies = applicablePolicies.filter(p => p.apply_rule !== 'sum');

        let discountFromSum = 0;
        let discountFromMax = 0;

        // Calculate sum if sum policies exist
        if (sumPolicies.length > 0) {
          for (const policy of sumPolicies) {
            const discountAmount = Number(policy.discount_amount);
            const discountValue = policy.discount_type === 'fixed_cents'
              ? discountAmount
              : Math.round(totalCents * discountAmount / 100);
            discountFromSum += discountValue;
            appliedPolicies.push({ policyId: policy.id, discountValue, approvalRequired: policy.approval_required || false });
            if (policy.approval_required) approvalRequired = true;
          }
        }

        // Calculate max from max_only policies if any
        if (maxPolicies.length > 0) {
          let maxDiscountValue = 0;
          let maxDiscountPolicy: any = null;
          for (const policy of maxPolicies) {
            const discountAmount = Number(policy.discount_amount);
            const discountValue = policy.discount_type === 'fixed_cents'
              ? discountAmount
              : Math.round(totalCents * discountAmount / 100);
            if (discountValue > maxDiscountValue) {
              maxDiscountValue = discountValue;
              maxDiscountPolicy = policy;
            }
          }
          if (maxDiscountPolicy) {
            discountFromMax = maxDiscountValue;
            if (!appliedPolicies.some(ap => ap.policyId === maxDiscountPolicy.id)) {
              appliedPolicies.push({ policyId: maxDiscountPolicy.id, discountValue: maxDiscountValue, approvalRequired: maxDiscountPolicy.approval_required || false });
              if (maxDiscountPolicy.approval_required) approvalRequired = true;
            }
          }
        }

        // Choose which discount to apply: sum or max_only (take the larger)
        totalDiscount = Math.max(discountFromSum, discountFromMax);

        // Apply per-policy limits
        let limitedDiscount = totalDiscount;
        for (const policy of applicablePolicies) {
          if (policy.limit_per_profile_percent) {
            const policyMaxAllowed = Math.round(totalCents * policy.limit_per_profile_percent / 100);
            limitedDiscount = Math.min(limitedDiscount, policyMaxAllowed);
          }
        }
        totalDiscount = limitedDiscount;

        // Apply profile ceiling from RBAC
        const maxAllowed = Math.round(totalCents * profileCeiling / 100);
        const discountAfterCeiling = Math.min(totalDiscount, maxAllowed);

        // Check if discount was cut by ceiling (which requires approval)
        if (discountAfterCeiling < totalDiscount && !approvalRequired) {
          approvalRequired = true;
        }

        totalDiscount = discountAfterCeiling;

        // Never exceed 100%
        totalDiscount = Math.min(totalDiscount, totalCents);
      }

      // Calculate value after commercial discount (before payment method discount and fees/interest)
      const valueAfterCommercial = totalCents - totalDiscount;

      // Find eligible payment methods/rules filtered by category
      let rulesWhere = `WHERE organization_id = $1 AND active = true
        AND min_value_cents <= $2 AND (max_value_cents IS NULL OR max_value_cents >= $2)`;
      const ruleParams: any[] = [p.orgId, valueAfterCommercial];
      let ruleParamIndex = 3;

      if (resolvedCategoryId) {
        rulesWhere += ` AND (category_id IS NULL OR category_id = $${ruleParamIndex})`;
        ruleParams.push(resolvedCategoryId);
        ruleParamIndex++;
      } else {
        rulesWhere += ' AND category_id IS NULL';
      }

      const rules = (await c.query<any>(
        `SELECT id, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max
         FROM public.payment_rules
         ${rulesWhere}
         ORDER BY method`,
        ruleParams
      )).rows;

      const methods = rules.map(rule => {
        const eligibleParcels: any[] = [];
        // Apply method discount (percentage of value after commercial discount)
        const methodDiscount = Math.round(valueAfterCommercial * (rule.method_discount_percent || 0) / 100);
        const valueAfterMethodDiscount = valueAfterCommercial - methodDiscount;

        for (let parcels = rule.parcels_min; parcels <= rule.parcels_max; parcels++) {
          const minParcelValue = Math.round(valueAfterMethodDiscount / parcels);
          if (minParcelValue >= rule.parcel_min_value_cents) {
            // Check if parcels qualify for interest-free
            const interestFreeMax = rule.interest_free_parcels_max || 0;
            const hasInterest = parcels > interestFreeMax;
            const monthlyInterest = hasInterest ? rule.monthly_interest_percent : 0;

            const installments = calculatePaymentInstallments(valueAfterMethodDiscount, parcels, monthlyInterest, rule.rate_percent);
            eligibleParcels.push({
              parcels,
              withInterest: hasInterest,
              installments,
              totalFinalCents: installments.reduce((sum, inst) => sum + inst.total, 0)
            });
          }
        }
        return { method: rule.method, methodDiscountPercent: Number(rule.method_discount_percent || 0), eligibleParcels };
      });

      return {
        originalTotalCents: totalCents,
        appliedDiscountCents: totalDiscount,
        discountPercentApplied: totalDiscount > 0 ? Math.round(totalDiscount * 10000 / totalCents) / 100 : 0,
        discountPolicies: appliedPolicies,
        profileCeilingPercent: profileCeiling,
        discountEligibleCents: Math.max(...appliedPolicies.map((p: any) => p.discountValue), 0),
        discountCutByCeiling: appliedPolicies.length > 0 ? Math.max(...appliedPolicies.map((p: any) => p.discountValue), 0) > totalDiscount : false,
        approvalRequired: approvalRequired,
        finalTotalCents: valueAfterCommercial,
        paymentMethods: methods.filter(m => m.eligibleParcels.length > 0),
        note: 'Simulação local sem cobrança - desconto máximo aplicado por padrão, soma apenas se apply_rule=sum'
      };
    });
    return reply.send(result);
  });
}
