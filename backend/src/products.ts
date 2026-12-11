import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { chmod, mkdir, open, readFile, realpath, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { HttpError, withTenant } from './db.js';
import { audit } from './audit.js';
import type { Permission } from './permissions.js';
import type { Principal } from './app.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Deps { pool: pg.Pool; requireAuth: (req: FastifyRequest) => Promise<Principal>; need: (p: Principal, perm: Permission) => void; storageDir: string }

const MAX_PRODUCT_FILE_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = new Map<string, { mime: string; fileType: 'photo' | 'manual' }>([
  ['.pdf', { mime: 'application/pdf', fileType: 'manual' }],
  ['.png', { mime: 'image/png', fileType: 'photo' }],
  ['.jpg', { mime: 'image/jpeg', fileType: 'photo' }],
  ['.jpeg', { mime: 'image/jpeg', fileType: 'photo' }],
  ['.webp', { mime: 'image/webp', fileType: 'photo' }],
]);

export function inspectProductFile(name: string, bytes: Buffer): { mime: string; fileType: 'photo' | 'manual'; safeName: string } {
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
  const detected = pdf ? 'application/pdf' : png ? 'image/png' : jpeg ? 'image/jpeg' : webp ? 'image/webp' : null;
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

function mapProduct(r: any, opts: { canViewStock: boolean; settings: StockSettings }): any {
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

/** Colunas de Produtos lidas pela API (prefixo `pr.` para consultas com alias). */
const PRODUCT_COLUMNS = 'pr.id, pr.type, pr.name, pr.sku, pr.description, pr.category_id, pr.family_id, pr.default_value_cents, pr.stock_units, pr.stock_low_threshold, pr.capacity_units, pr.stock_initialized, pr.active, pr.created_at, pr.ever_used';

export function registerProductRoutes(app: FastifyInstance, { pool, requireAuth, need, storageDir }: Deps): void {
  const privateDir = path.resolve(storageDir);
  const ensurePrivateDir = async () => {
    await mkdir(privateDir, { recursive: true, mode: 0o700 });
    if (await realpath(privateDir) !== privateDir) throw new Error('Diretório de arquivos deve ser caminho real, sem symlink');
    await chmod(privateDir, 0o700);
  };

  app.get<{ Params: { productId: string } }>('/api/products/:productId/files', async (req) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    const productId = UUID.test(req.params.productId) ? req.params.productId : null;
    if (!productId) throw new HttpError(404, 'not_found', 'Produto não encontrado');
    return withTenant(pool, p.orgId, async (c) => {
      const product = (await c.query('SELECT id FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId])).rows[0];
      if (!product) throw new HttpError(404, 'not_found', 'Produto não encontrado');
      const rows = (await c.query<any>(`SELECT id, original_name, mime_type, size_bytes, file_type, created_at
        FROM public.product_files WHERE organization_id = $1 AND product_id = $2 ORDER BY sort_order, created_at, id`, [p.orgId, productId])).rows;
      return { items: rows.map((r) => ({ id: r.id, name: r.original_name, mimeType: r.mime_type, sizeBytes: r.size_bytes, fileType: r.file_type, createdAt: r.created_at })) };
    });
  });

  app.post<{ Params: { productId: string }; Body: Buffer }>('/api/products/:productId/files', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    const productId = UUID.test(req.params.productId) ? req.params.productId : null;
    if (!productId) throw new HttpError(404, 'not_found', 'Produto não encontrado');
    const encoded = req.headers['x-file-name'];
    if (typeof encoded !== 'string' || encoded.length > 1024) throw new HttpError(400, 'validation_error', 'Nome de arquivo obrigatório');
    let suppliedName: string;
    try { suppliedName = decodeURIComponent(encoded); } catch { throw new HttpError(400, 'validation_error', 'Nome de arquivo inválido'); }
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const inspected = inspectProductFile(suppliedName, bytes);
    await ensurePrivateDir();
    const storedName = randomUUID().replaceAll('-', '');
    const fullPath = storedFilePath(privateDir, storedName);
    const handle = await open(fullPath, 'wx', 0o600);
    try { await handle.writeFile(bytes); } catch (err) { await unlink(fullPath).catch(() => undefined); throw err; }
    finally { await handle.close(); }
    try {
      const item = await withTenant(pool, p.orgId, async (c) => {
        const product = (await c.query('SELECT id FROM public.products WHERE id = $1 AND organization_id = $2', [productId, p.orgId])).rows[0];
        if (!product) throw new HttpError(404, 'not_found', 'Produto não encontrado');
        const row = (await c.query<any>(`INSERT INTO public.product_files
          (organization_id, product_id, original_name, stored_name, mime_type, size_bytes, file_type, updated_by_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, original_name, mime_type, size_bytes, file_type, created_at`,
        [p.orgId, productId, inspected.safeName, storedName, inspected.mime, bytes.length, inspected.fileType, p.userId])).rows[0];
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_file_uploaded', objectType: 'product_file', objectId: row.id });
        return { id: row.id, name: row.original_name, mimeType: row.mime_type, sizeBytes: row.size_bytes, fileType: row.file_type, createdAt: row.created_at };
      });
      return reply.code(201).send(item);
    } catch (err) { await unlink(fullPath).catch(() => undefined); throw err; }
  });

  app.get<{ Params: { fileId: string } }>('/api/products/files/:fileId/content', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    const fileId = UUID.test(req.params.fileId) ? req.params.fileId : null;
    if (!fileId) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
    const row = await withTenant(pool, p.orgId, async (c) => (await c.query<any>(`SELECT id, original_name, stored_name, mime_type
      FROM public.product_files WHERE id = $1 AND organization_id = $2`, [fileId, p.orgId])).rows[0]);
    if (!row) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
    const fullPath = storedFilePath(privateDir, row.stored_name);
    let bytes: Buffer;
    try { bytes = await readFile(fullPath); } catch { throw new HttpError(404, 'file_bytes_missing', 'Bytes do arquivo não encontrados'); }
    const asciiName = row.original_name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100) || 'arquivo';
    return reply.type(row.mime_type).header('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(row.original_name)}`)
      .header('X-Content-Type-Options', 'nosniff').send(bytes);
  });

  app.delete<{ Params: { fileId: string } }>('/api/products/files/:fileId', async (req, reply) => {
    const p = await requireAuth(req); need(p, 'products.files.manage');
    const fileId = UUID.test(req.params.fileId) ? req.params.fileId : null;
    if (!fileId) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
    const quarantineName = randomUUID().replaceAll('-', '');
    let moved: { from: string; to: string } | undefined;
    try {
      await withTenant(pool, p.orgId, async (c) => {
        const row = (await c.query<any>(`SELECT id, product_id, stored_name FROM public.product_files
          WHERE id = $1 AND organization_id = $2 FOR UPDATE`, [fileId, p.orgId])).rows[0];
        if (!row) throw new HttpError(404, 'not_found', 'Arquivo não encontrado');
        const from = storedFilePath(privateDir, row.stored_name);
        const to = storedFilePath(privateDir, quarantineName);
        try { await rename(from, to); moved = { from, to }; }
        catch (err: any) { if (err.code !== 'ENOENT') throw err; }
        await c.query('DELETE FROM public.product_files WHERE id = $1 AND organization_id = $2', [fileId, p.orgId]);
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_file_deleted', objectType: 'product_file', objectId: fileId });
      });
    } catch (err) {
      if (moved) await rename(moved.to, moved.from).catch(() => undefined);
      throw err;
    }
    if (moved) await unlink(moved.to).catch(() => undefined);
    return reply.code(204).send();
  });
  // Categories: list
  app.get<{ Querystring: { type?: string } }>('/api/products/categories', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    return withTenant(pool, p.orgId, async (c) => {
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

    return withTenant(pool, p.orgId, async (c) => {
      try {
        const r = (await c.query<any>(
          'INSERT INTO public.product_categories(organization_id, name, slug, description) VALUES($1, $2, $3, $4) RETURNING id, name, description, active, created_at',
          [p.orgId, name, slug, description]
        )).rows[0];
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_category_created', objectType: 'product_category', objectId: r.id });
        return reply.code(201).send(mapCategory(r));
      } catch (e: any) {
        if (e.code === '23505') throw new HttpError(409, 'duplicate_name', 'Categoria já existe');
        throw e;
      }
    });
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

    return withTenant(pool, p.orgId, async (c) => {
      const slug = name!.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      const r = (await c.query<any>(
        'UPDATE public.product_categories SET name = $2, slug = $3, description = $4, active = $5, updated_at = now() WHERE id = $1 AND organization_id = $6 RETURNING id, name, description, active, created_at',
        [id, name, slug, description, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Categoria não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_category_updated', objectType: 'product_category', objectId: id });
      return reply.send(mapCategory(r));
    });
  });

  // Families: list by category
  app.get<{ Querystring: { categoryId?: string } }>('/api/products/families', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const { categoryId } = req.query;
    const catId = categoryId && UUID.test(categoryId) ? categoryId : null;

    return withTenant(pool, p.orgId, async (c) => {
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

    return withTenant(pool, p.orgId, async (c) => {
      try {
        const r = (await c.query<any>(
          'INSERT INTO public.product_families(organization_id, category_id, name, slug, description) VALUES($1, $2, $3, $4, $5) RETURNING id, category_id, name, description, active, created_at',
          [p.orgId, categoryId, name, slug, description]
        )).rows[0];
        if (!r) throw new HttpError(400, 'validation_error', 'Falha ao criar família');
        await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_family_created', objectType: 'product_family', objectId: r.id });
        return reply.code(201).send({ id: r.id, categoryId: r.category_id, name: r.name, description: r.description, active: r.active, createdAt: r.created_at });
      } catch (e: any) {
        if (e.code === '23505') throw new HttpError(409, 'duplicate_name', 'Família já existe nesta categoria');
        throw e;
      }
    });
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

    return withTenant(pool, p.orgId, async (c) => {
      const slug = name!.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      const r = (await c.query<any>(
        'UPDATE public.product_families SET name = $2, slug = $3, description = $4, active = $5, updated_at = now() WHERE id = $1 AND organization_id = $6 RETURNING id, category_id, name, description, active, created_at',
        [id, name, slug, description, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Família não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_family_updated', objectType: 'product_family', objectId: id });
      return reply.send({ id: r.id, categoryId: r.category_id, name: r.name, description: r.description, active: r.active, createdAt: r.created_at });
    });
  });

  // PRD-07 · Configuração organizacional de estoque e vagas. Leitura: products.view. Alteração: products.stock.adjust.
  app.get('/api/products/stock-settings', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    return withTenant(pool, p.orgId, async (c) => loadStockSettings(c, p.orgId));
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

    return withTenant(pool, p.orgId, async (c) => {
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
    const canViewStock = p.permissions.has('products.stock.view');

    return withTenant(pool, p.orgId, async (c) => {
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
      const sql = `SELECT ${PRODUCT_COLUMNS} FROM public.products pr ${where} ORDER BY pr.name LIMIT 100`;
      const rows = (await c.query<any>(sql, params)).rows;
      return { items: rows.map(r => mapProduct(r, { canViewStock, settings })) };
    });
  });

  // Products: create (PRD-03/PRD-04/PRD-07): SKU obrigatório e único; categoria/família do mesmo tenant
  app.post<{ Body: any }>('/api/products', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.create');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const canViewStock = p.permissions.has('products.stock.view');

    // Resposta enviada só após COMMIT: withTenant confirma depois do callback, então enviar dentro dele deixaria o item invisível por um instante.
    const created = await withTenant(pool, p.orgId, async (c) => {
      const settings = await loadStockSettings(c, p.orgId);
      const input = parseProductWrite(body, { enabled: { product: settings.useProductStock, service: settings.useServiceCapacity } });
      await assertCategoryFamily(c, p.orgId, input.categoryId, input.familyId, true);
      let r: any;
      try {
        r = (await c.query<any>(
          `INSERT INTO public.products(organization_id, category_id, family_id, type, name, sku, description, default_value_cents, stock_units, stock_low_threshold, capacity_units, stock_initialized)
           VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           RETURNING ${PRODUCT_COLUMNS.replaceAll('pr.', '')}`,
          [p.orgId, input.categoryId, input.familyId, input.type, input.name, input.sku, input.description ?? null, input.defaultValueCents, input.stockUnits, input.stockLowThreshold, input.capacityUnits, input.stockInitialized]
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
      return mapProduct(r, { canViewStock, settings });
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
    const canViewStock = p.permissions.has('products.stock.view');

    return withTenant(pool, p.orgId, async (c) => {
      const settings = await loadStockSettings(c, p.orgId);
      const cur = (await c.query<any>(
        `SELECT id, type, category_id, family_id, sku, stock_units, stock_low_threshold, capacity_units, stock_initialized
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

      let r: any;
      try {
        r = (await c.query<any>(
          `UPDATE public.products SET sku = $2, category_id = $3, family_id = $4, name = $5, description = $6, default_value_cents = $7,
             stock_units = $8, stock_low_threshold = $9, capacity_units = $10, stock_initialized = $12, updated_at = now()
           WHERE id = $1 AND organization_id = $11
           RETURNING ${PRODUCT_COLUMNS.replaceAll('pr.', '')}`,
          [id, input.sku, input.categoryId, input.familyId, input.name, input.description ?? null, input.defaultValueCents,
            input.stockUnits, input.stockLowThreshold, input.capacityUnits, p.orgId, input.stockInitialized],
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
      const changed = ['sku', 'categoryId', 'familyId', 'name', 'description', 'defaultValueCents', 'stockUnits', 'stockLowThreshold', 'capacityUnits']
        .filter((k) => stockChanged || !['stockUnits', 'stockLowThreshold', 'capacityUnits'].includes(k));
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_updated', objectType: 'product', objectId: id, detail: { fields: changed.join(',') } });
      return mapProduct(r, { canViewStock, settings });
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
    const canViewStock = p.permissions.has('products.stock.view');

    return withTenant(pool, p.orgId, async (c) => {
      const settings = await loadStockSettings(c, p.orgId);
      const r = (await c.query<any>(
        `UPDATE public.products SET active = $2, updated_at = now() WHERE id = $1 AND organization_id = $3 RETURNING ${PRODUCT_COLUMNS.replaceAll('pr.', '')}`,
        [id, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Item não encontrado');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'product_status_changed', objectType: 'product', objectId: id, detail: { active } });
      return reply.send(mapProduct(r, { canViewStock, settings }));
    });
  });

  // Products: exclusão definitiva (PRD-08). Exige products.delete e só para item nunca usado.
  // A linha do item é travada (FOR UPDATE): uma referência nova espera o commit pela FK e falha, sem órfão.
  app.delete<{ Params: { id: string } }>('/api/products/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.delete');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Item não encontrado');

    return withTenant(pool, p.orgId, async (c) => {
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
      return reply.code(204).send();
    });
  });

  // Stock: adjust with atomic negative balance prevention (PRD-07: só com posição ligada e saldo informado)
  app.post<{ Params: { id: string }; Body: any }>('/api/products/:id/stock-adjustment', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.stock.adjust');
    const canViewStock = p.permissions.has('products.stock.view');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Item não encontrado');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const quantityChange = integer(b.quantityChange, 'quantityChange');
    if (quantityChange === 0) invalid('quantityChange');
    const reason = text(b.reason, 'reason', 1, 200);

    // Resposta só após COMMIT (ver criação de produto).
    const adjusted = await withTenant(pool, p.orgId, async (c) => {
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
    return withTenant(pool, p.orgId, async (c) => {
      const rows = (await c.query<any>(
        'SELECT id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at FROM public.payment_rules WHERE organization_id = $1 ORDER BY is_default DESC, created_at',
        [p.orgId]
      )).rows;
      return { items: rows.map(mapPaymentRule) };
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

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        `INSERT INTO public.payment_rules(organization_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max)
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at`,
        [p.orgId, name, method, minValue, maxValue, parcelsMin, parcelsMax, parcelMinValue, ratePercent, interestPercent, methodDiscount, interestFreeMax]
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_created', objectType: 'payment_rule', objectId: r.id });
      return reply.code(201).send(mapPaymentRule(r));
    });
  });

  // Discount Policies: list
  app.get('/api/products/discount-policies', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    return withTenant(pool, p.orgId, async (c) => {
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
    const discountAmount = typeof b.discountAmount === 'number' && b.discountAmount > 0 ? b.discountAmount : invalid('discountAmount');
    const minOrderValueCents = typeof b.minOrderValueCents === 'number' ? b.minOrderValueCents : 0;
    const maxOrderValueCents = typeof b.maxOrderValueCents === 'number' ? b.maxOrderValueCents : null;
    const categoryId = typeof b.categoryId === 'string' && UUID.test(b.categoryId) ? b.categoryId : null;
    const familyId = typeof b.familyId === 'string' && UUID.test(b.familyId) ? b.familyId : null;
    const applyRule = ['max_only', 'sum'].includes(b.applyRule as any) ? b.applyRule : 'max_only';
    const limitPerProfilePercent = typeof b.limitPerProfilePercent === 'number' ? b.limitPerProfilePercent : 100;
    const requireApprovalAbovePercent = typeof b.requireApprovalAbovePercent === 'number' ? b.requireApprovalAbovePercent : null;
    const approvalRequired = typeof b.approvalRequired === 'boolean' ? b.approvalRequired : false;
    const isDefault = typeof b.isDefault === 'boolean' ? b.isDefault : false;
    const validFrom = typeof b.validFrom === 'string' ? b.validFrom : null;
    const validUntil = typeof b.validUntil === 'string' ? b.validUntil : null;

    // Validar datas
    if (validFrom && validUntil && new Date(validUntil) <= new Date(validFrom)) {
      throw new HttpError(400, 'validation_error', 'validUntil deve ser posterior a validFrom');
    }

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        `INSERT INTO public.discount_policies(organization_id, name, description, criteria, discount_type, discount_amount, min_order_value_cents, max_order_value_cents, category_id, family_id, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, valid_from, valid_until)
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         RETURNING id, name, description, priority, criteria, min_order_value_cents, max_order_value_cents, category_id, family_id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, active, valid_from, valid_until, created_at`,
        [p.orgId, name, description, criteria, discountType, discountAmount, minOrderValueCents, maxOrderValueCents, categoryId, familyId, applyRule, limitPerProfilePercent, requireApprovalAbovePercent, approvalRequired, isDefault, validFrom, validUntil]
      )).rows[0];
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_created', objectType: 'discount_policy', objectId: r.id });
      return reply.code(201).send(mapDiscountPolicy(r));
    });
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

    return withTenant(pool, p.orgId, async (c) => {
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

    return withTenant(pool, p.orgId, async (c) => {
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
        return reply.code(201).send({ id: r.id, sourceProductId: r.source_product_id, targetProductId: r.target_product_id, displayOrder: r.display_order, createdAt: r.created_at });
      } catch (e: any) {
        if (e.code === '23505') throw new HttpError(409, 'duplicate_cross_selling', 'Cross-selling duplicado');
        throw e;
      }
    });
  });

  // Cross-selling: update or remove
  app.put<{ Params: { crossSellingId: string }; Body: any }>('/api/products/cross-selling/:crossSellingId', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.edit');
    const crossSellingId = UUID.test(req.params.crossSellingId) ? req.params.crossSellingId : null;
    if (!crossSellingId) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

    const b = (req.body ?? {}) as Record<string, unknown>;
    const displayOrder = typeof b.displayOrder === 'number' ? b.displayOrder : 0;

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        `UPDATE public.product_cross_selling SET display_order = $2 WHERE id = $1 AND organization_id = $3
         RETURNING id, source_product_id, target_product_id, display_order`,
        [crossSellingId, displayOrder, p.orgId]
      )).rows[0];

      if (!r) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'cross_selling_updated', objectType: 'product', objectId: r.source_product_id });
      return reply.send({ id: r.id, sourceProductId: r.source_product_id, targetProductId: r.target_product_id, displayOrder: r.display_order });
    });
  });

  // Cross-selling: delete
  app.delete<{ Params: { crossSellingId: string } }>('/api/products/cross-selling/:crossSellingId', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.edit');
    const crossSellingId = UUID.test(req.params.crossSellingId) ? req.params.crossSellingId : null;
    if (!crossSellingId) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        'DELETE FROM public.product_cross_selling WHERE id = $1 AND organization_id = $2 RETURNING source_product_id',
        [crossSellingId, p.orgId]
      )).rows[0];

      if (!r) throw new HttpError(404, 'not_found', 'Cross-selling não encontrado');

      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'cross_selling_deleted', objectType: 'product', objectId: r.source_product_id });
      return reply.code(204).send();
    });
  });

  // Discount Profile Ceilings: get limits by profile
  app.get<{ Params: { profileId: string } }>('/api/products/discount-profile-ceilings/:profileId', async (req) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const profileId = UUID.test(req.params.profileId) ? req.params.profileId : null;
    if (!profileId) throw new HttpError(404, 'not_found', 'Perfil não encontrado');

    return withTenant(pool, p.orgId, async (c) => {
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

    return withTenant(pool, p.orgId, async (c) => {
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
      return reply.send({ id: r.id, profileId: r.profile_id, maxDiscountPercent: r.max_discount_percent, active: r.active, createdAt: r.created_at });
    });
  });

  // Payment Rules: update
  app.put<{ Params: { id: string }; Body: any }>('/api/products/payment-rules/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const name = text(b.name, 'name', 2, 100);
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

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        `UPDATE public.payment_rules SET name = $2, active = $3, min_value_cents = $4, max_value_cents = $5, parcels_min = $6, parcels_max = $7, parcel_min_value_cents = $8, rate_percent = $9, monthly_interest_percent = $10, method_discount_percent = $12, interest_free_parcels_max = $13, updated_at = now()
         WHERE id = $1 AND organization_id = $11
         RETURNING id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at`,
        [id, name, active, minValue, maxValue, parcelsMin, parcelsMax, parcelMinValue, ratePercent, interestPercent, p.orgId, methodDiscount, interestFreeMax]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_updated', objectType: 'payment_rule', objectId: id });
      return reply.send(mapPaymentRule(r));
    });
  });

  // Payment Rules: inactivate
  app.patch<{ Params: { id: string }; Body: any }>('/api/products/payment-rules/:id/status', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        'UPDATE public.payment_rules SET active = $2, updated_at = now() WHERE id = $1 AND organization_id = $3 RETURNING id, category_id, name, method, min_value_cents, max_value_cents, parcels_min, parcels_max, parcel_min_value_cents, rate_percent, monthly_interest_percent, method_discount_percent, interest_free_parcels_max, is_default, active, created_at',
        [id, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_status_changed', objectType: 'payment_rule', objectId: id, detail: { active } });
      return reply.send(mapPaymentRule(r));
    });
  });

  // Payment Rules: delete
  app.delete<{ Params: { id: string } }>('/api/products/payment-rules/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.payment.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        'DELETE FROM public.payment_rules WHERE id = $1 AND organization_id = $2 RETURNING id',
        [id, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Regra de pagamento não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'payment_rule_deleted', objectType: 'payment_rule', objectId: id });
      return reply.code(204).send();
    });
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
    const validFrom = b.validFrom ? new Date(b.validFrom as string) : null;
    const validUntil = b.validUntil ? new Date(b.validUntil as string) : null;

    return withTenant(pool, p.orgId, async (c) => {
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
      return reply.send(mapDiscountPolicy(r));
    });
  });

  // Discount Policies: inactivate
  app.patch<{ Params: { id: string }; Body: any }>('/api/products/discount-policies/:id/status', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const active = typeof b.active === 'boolean' ? b.active : invalid('active');

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        'UPDATE public.discount_policies SET active = $2, updated_at = now() WHERE id = $1 AND organization_id = $3 RETURNING id, name, description, priority, criteria, min_order_value_cents, max_order_value_cents, category_id, family_id, discount_type, discount_amount, apply_rule, limit_per_profile_percent, require_approval_above_percent, approval_required, is_default, active, valid_from, valid_until, created_at',
        [id, active, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_status_changed', objectType: 'discount_policy', objectId: id, detail: { active } });
      return reply.send(mapDiscountPolicy(r));
    });
  });

  // Discount Policies: delete
  app.delete<{ Params: { id: string } }>('/api/products/discount-policies/:id', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.discount.manage');
    const id = UUID.test(req.params.id) ? req.params.id : null;
    if (!id) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');

    return withTenant(pool, p.orgId, async (c) => {
      const r = (await c.query<any>(
        'DELETE FROM public.discount_policies WHERE id = $1 AND organization_id = $2 RETURNING id',
        [id, p.orgId]
      )).rows[0];
      if (!r) throw new HttpError(404, 'not_found', 'Política de desconto não encontrada');
      await audit(c, { orgId: p.orgId, actorId: p.userId, action: 'discount_policy_deleted', objectType: 'discount_policy', objectId: id });
      return reply.code(204).send();
    });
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

    return withTenant(pool, p.orgId, async (c) => {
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
      return reply.code(201).send({ id: r.id, discountPolicyId: r.discount_policy_id, discountPercent: r.discount_percent, limitPercent: r.limit_percent, approvalStatus: r.approval_status, createdAt: r.created_at });
    });
  });

  // Pricing Simulator: combined discount + payment methods for given total + category/family
  app.post<{ Body: any }>('/api/products/pricing-simulator', async (req, reply) => {
    const p = await requireAuth(req);
    need(p, 'products.view');
    const b = (req.body ?? {}) as Record<string, unknown>;
    const totalCents = integer(b.totalCents, 'totalCents', 100);
    const categoryId = typeof b.categoryId === 'string' && UUID.test(b.categoryId) ? b.categoryId : null;
    const familyId = typeof b.familyId === 'string' && UUID.test(b.familyId) ? b.familyId : null;
    // CRITICAL: profile_id comes from session, never from body (security: RBAC cannot be falsified)
    const profileId = p.profile.id;

    return withTenant(pool, p.orgId, async (c) => {
      // Find eligible discount policies matching criteria, ordered by priority and specificity
      let policiesWhere = `WHERE organization_id = $1 AND active = true
        AND (valid_from IS NULL OR valid_from <= now())
        AND (valid_until IS NULL OR valid_until >= now())`;
      const policyParams: any[] = [p.orgId];
      let paramIndex = 2;

      // Filter by category and family if provided (most specific matches first)
      if (familyId) {
        policiesWhere += ` AND (family_id = $${paramIndex} OR (family_id IS NULL AND category_id IS NULL))`;
        policyParams.push(familyId);
        paramIndex++;
      } else if (categoryId) {
        policiesWhere += ` AND (category_id = $${paramIndex} OR category_id IS NULL)`;
        policyParams.push(categoryId);
        paramIndex++;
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
            const discountValue = policy.discount_type === 'fixed_cents'
              ? policy.discount_amount
              : Math.round(totalCents * policy.discount_amount / 100);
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
            const discountValue = policy.discount_type === 'fixed_cents'
              ? policy.discount_amount
              : Math.round(totalCents * policy.discount_amount / 100);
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

      if (categoryId) {
        rulesWhere += ` AND (category_id IS NULL OR category_id = $${ruleParamIndex})`;
        ruleParams.push(categoryId);
        ruleParamIndex++;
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

      return reply.send({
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
      });
    });
  });
}
