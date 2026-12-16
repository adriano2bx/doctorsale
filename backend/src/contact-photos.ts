/** CTT-13: foto manual e privada de contato; sincronização de foto de canal não implementada. */
import { chmod, mkdir, open, readFile, realpath, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { audit } from './audit.js';
import { contactVisibilitySql, loadUserAccess, lockUserAccessForWrite } from './access-scope.js';
import { HttpError, withTenant } from './db.js';
import { MalwareDetectedError, type MalwareScanner, type PrivateObjectStore } from './private-file-services.js';
import type { Principal } from './app.js';
import type { Permission } from './permissions.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 4096;
const MAX_PIXELS = 16_777_216;
type PhotoMime = 'image/png' | 'image/jpeg' | 'image/webp';
type StoredPhoto = { id: string; stored_name: string; mime_type: PhotoMime; size_bytes: number; storage_backend: 'local' | 's3' };

interface Deps {
  pool: pg.Pool;
  requireAuth: (req: FastifyRequest) => Promise<Principal>;
  need: (p: Principal, perm: Permission) => void;
  storageDir: string;
  objectStore?: PrivateObjectStore;
  malwareScanner?: MalwareScanner;
  allowLocalStorage: boolean;
}

function notFound(): never { throw new HttpError(404, 'not_found', 'Contato não encontrado'); }
function keyPath(root: string, key: string): string {
  if (!/^[a-f0-9]{32}$/.test(key)) throw new HttpError(404, 'not_found', 'Foto não encontrada');
  return path.join(root, key);
}

function pngDimensions(bytes: Buffer): [number, number] | null {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(sig) || bytes.readUInt32BE(8) !== 13 || bytes.subarray(12, 16).toString('ascii') !== 'IHDR') return null;
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function jpegDimensions(bytes: Buffer): [number, number] | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (sof.has(marker)) {
      if (segmentLength < 7) return null;
      return [bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3)];
    }
    offset += segmentLength;
  }
  return null;
}

function webpDimensions(bytes: Buffer): [number, number] | null {
  if (bytes.length < 25 || bytes.subarray(0, 4).toString('ascii') !== 'RIFF' || bytes.subarray(8, 12).toString('ascii') !== 'WEBP') return null;
  const chunk = bytes.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X' && bytes.length >= 30) {
    return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  }
  if (chunk === 'VP8 ' && bytes.length >= 30 && bytes.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))) {
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
  if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
    const b1 = bytes[21]; const b2 = bytes[22]; const b3 = bytes[23]; const b4 = bytes[24];
    return [1 + b1 + ((b2 & 0x3f) << 8), 1 + (b2 >> 6) + (b3 << 2) + ((b4 & 0x0f) << 10)];
  }
  return null;
}

function inspectImage(contentType: string | undefined, raw: unknown): { bytes: Buffer; mime: PhotoMime } {
  if (!Buffer.isBuffer(raw) || !raw.length) throw new HttpError(400, 'validation_error', 'Imagem obrigatória');
  if (raw.length > MAX_BYTES) throw new HttpError(413, 'payload_too_large', 'Imagem deve ter até 5 MiB');
  const mime = (contentType ?? '').split(';', 1)[0].trim().toLowerCase();
  let detected: PhotoMime | null = null;
  let dimensions: [number, number] | null = null;
  if (mime === 'image/png') { detected = pngDimensions(raw) ? 'image/png' : null; dimensions = pngDimensions(raw); }
  else if (mime === 'image/jpeg') { detected = jpegDimensions(raw) ? 'image/jpeg' : null; dimensions = jpegDimensions(raw); }
  else if (mime === 'image/webp') { detected = webpDimensions(raw) ? 'image/webp' : null; dimensions = webpDimensions(raw); }
  if (!detected || detected !== mime || !dimensions) throw new HttpError(415, 'unsupported_file_type', 'Envie uma imagem PNG, JPEG ou WebP válida');
  const [width, height] = dimensions;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS) {
    throw new HttpError(413, 'image_dimensions_too_large', 'Dimensões da imagem excedem o limite');
  }
  return { bytes: raw, mime };
}

export function registerContactPhotoRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool, requireAuth, need, objectStore, malwareScanner, allowLocalStorage } = deps;
  const privateDir = path.resolve(deps.storageDir);
  const ensurePrivateDir = async () => {
    await mkdir(privateDir, { recursive: true, mode: 0o700 });
    if (await realpath(privateDir) !== privateDir) throw new Error('Diretório privado inválido');
    await chmod(privateDir, 0o700);
  };
  const checkContact = async (c: pg.PoolClient, principal: Principal, contactId: string, lock = false) => {
    const row = await c.query(`SELECT id FROM public.contacts ct WHERE ct.id=$1 AND ${contactVisibilitySql('ct', principal.contactView, 2, 3)}${lock ? ' FOR UPDATE OF ct' : ''}`, [contactId, principal.orgId, principal.userId]);
    if (!row.rowCount) notFound();
  };
  const lockAndReloadContactAccess = async (c: pg.PoolClient, principal: Principal, permission: Permission): Promise<Principal> => {
    await lockUserAccessForWrite(c, principal.orgId);
    const access = await loadUserAccess(c, principal.userId);
    if (!access?.userActive) throw new HttpError(401, 'unauthenticated', 'Sessão inválida');
    if (!access.profileActive || !access.permissions.has(permission)) throw new HttpError(403, 'forbidden', 'Permissão insuficiente');
    return { ...principal, profile: { ...principal.profile, isMaster: access.isMaster }, permissions: access.permissions, contactView: access.contactView };
  };

  app.get<{ Params: { contactId: string } }>('/api/contacts/:contactId/photo', async (req, reply) => {
    const principal = await requireAuth(req); need(principal, 'contact.read');
    const contactId = UUID.test(req.params.contactId) ? req.params.contactId : null;
    if (!contactId) notFound();
    const result = await withTenant(pool, principal.orgId, async (c) => {
      const current = await lockAndReloadContactAccess(c, principal, 'contact.read');
      await checkContact(c, current, contactId, true);
      const photo = (await c.query<StoredPhoto>(`SELECT id,stored_name,mime_type,size_bytes,storage_backend
        FROM public.contact_photos WHERE organization_id=$1 AND contact_id=$2 AND storage_status='ready'`, [principal.orgId, contactId])).rows[0];
      if (!photo) throw new HttpError(404, 'photo_not_found', 'Foto não cadastrada');
      let bytes: Buffer;
      try {
        bytes = photo.storage_backend === 's3'
          ? await objectStore!.get(photo.stored_name, MAX_BYTES)
          : allowLocalStorage ? await readFile(keyPath(privateDir, photo.stored_name)) : Buffer.alloc(0);
      } catch { throw new HttpError(503, 'private_storage_unavailable', 'Foto indisponível'); }
      if (bytes.length !== photo.size_bytes) throw new HttpError(503, 'private_storage_unavailable', 'Foto indisponível');
      return { photo, bytes };
    });
    return reply.type(result.photo.mime_type).header('Content-Disposition', 'inline').header('Cache-Control', 'no-store').send(result.bytes);
  });

  app.put<{ Params: { contactId: string }; Body: Buffer }>('/api/contacts/:contactId/photo', {
    // Reject unauthenticated/out-of-scope targets before Fastify buffers up to 20 MiB;
    // image validation later limits accepted photo files to 5 MiB.
    preParsing: async (req, _reply, payload) => {
      const principal = await requireAuth(req); need(principal, 'contact.write');
      const contactId = UUID.test(req.params.contactId) ? req.params.contactId : null;
      if (!contactId) notFound();
      await withTenant(pool, principal.orgId, async (c) => { const current = await lockAndReloadContactAccess(c, principal, 'contact.write'); await checkContact(c, current, contactId); });
      return payload;
    },
  }, async (req, reply) => {
    const principal = await requireAuth(req); need(principal, 'contact.write');
    const contactId = UUID.test(req.params.contactId) ? req.params.contactId : null;
    if (!contactId) notFound();
    const image = inspectImage(req.headers['content-type'], req.body);
    const localMode = allowLocalStorage && !objectStore;
    if (!objectStore && !localMode) throw new HttpError(503, 'private_storage_unavailable', 'Armazenamento privado indisponível');
    if (!malwareScanner && !localMode) throw new HttpError(503, 'malware_scan_unavailable', 'Varredura antimalware indisponível');
    // Recheck contact visibility after parse and before scanning to cover concurrent scope changes.
    await withTenant(pool, principal.orgId, async (c) => { const current = await lockAndReloadContactAccess(c, principal, 'contact.write'); await checkContact(c, current, contactId); });
    if (malwareScanner) {
      try { await malwareScanner.scan(image.bytes); }
      catch (error) {
        if (error instanceof MalwareDetectedError) throw new HttpError(422, 'malware_detected', 'Imagem bloqueada pela verificação de segurança');
        throw new HttpError(503, 'malware_scan_unavailable', 'Varredura antimalware indisponível');
      }
    }

    const storedName = randomUUID().replaceAll('-', '');
    const backend = objectStore ? 's3' : 'local';
    const pendingId = await withTenant(pool, principal.orgId, async (c) => {
      const current = await lockAndReloadContactAccess(c, principal, 'contact.write');
      await checkContact(c, current, contactId);
      return (await c.query<{ id: string }>(`INSERT INTO public.contact_photos
        (organization_id,contact_id,stored_name,mime_type,size_bytes,storage_backend,storage_status,created_by)
        VALUES($1,$2,$3,$4,$5,$6,'pending',$7) RETURNING id`,
      [principal.orgId, contactId, storedName, image.mime, image.bytes.length, backend, principal.userId])).rows[0].id;
    });

    let localFile: string | undefined;
    try {
      if (objectStore) await objectStore.put(storedName, image.bytes, image.mime);
      else {
        await ensurePrivateDir();
        localFile = keyPath(privateDir, storedName);
        const handle = await open(localFile, 'wx', 0o600);
        try { await handle.writeFile(image.bytes); } finally { await handle.close(); }
      }
      const oldLocalKeys = await withTenant(pool, principal.orgId, async (c) => {
        const current = await lockAndReloadContactAccess(c, principal, 'contact.write');
        await checkContact(c, current, contactId, true);
        const pending = (await c.query('SELECT id FROM public.contact_photos WHERE id=$1 AND organization_id=$2 AND storage_status=\'pending\' FOR UPDATE', [pendingId, principal.orgId])).rowCount;
        if (!pending) throw new HttpError(409, 'photo_upload_expired', 'Envio da foto não pôde ser concluído');
        const old = (await c.query<StoredPhoto>(`SELECT id,stored_name,mime_type,size_bytes,storage_backend FROM public.contact_photos
          WHERE organization_id=$1 AND contact_id=$2 AND storage_status='ready' FOR UPDATE`, [principal.orgId, contactId])).rows;
        for (const previous of old) {
          if (previous.storage_backend === 's3') await c.query(`INSERT INTO public.private_object_deletion_queue(organization_id,object_key)
            VALUES($1,$2) ON CONFLICT(organization_id,object_key) DO NOTHING`, [principal.orgId, previous.stored_name]);
        }
        await c.query(`DELETE FROM public.contact_photos WHERE organization_id=$1 AND contact_id=$2 AND storage_status='ready'`, [principal.orgId, contactId]);
        const updated = await c.query(`UPDATE public.contact_photos SET storage_status='ready' WHERE id=$1 AND organization_id=$2 AND storage_status='pending'`, [pendingId, principal.orgId]);
        if (updated.rowCount !== 1) throw new HttpError(409, 'photo_upload_expired', 'Envio da foto não pôde ser concluído');
        await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'contact_photo_uploaded', objectType: 'contact', objectId: contactId });
        return old.filter((row) => row.storage_backend === 'local').map((row) => row.stored_name);
      });
      await Promise.all(oldLocalKeys.map((key) => unlink(keyPath(privateDir, key)).catch(() => undefined)));
      return reply.code(204).send();
    } catch (error) {
      if (localFile) {
        await unlink(localFile).catch(() => undefined);
        await withTenant(pool, principal.orgId, async (c) => { await c.query(`DELETE FROM public.contact_photos WHERE id=$1 AND organization_id=$2 AND storage_status='pending'`, [pendingId, principal.orgId]); }).catch(() => undefined);
      }
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, 'private_storage_unavailable', 'Foto não pôde ser armazenada com segurança');
    }
  });

  app.delete<{ Params: { contactId: string } }>('/api/contacts/:contactId/photo', async (req, reply) => {
    const principal = await requireAuth(req); need(principal, 'contact.write');
    const contactId = UUID.test(req.params.contactId) ? req.params.contactId : null;
    if (!contactId) notFound();
    const localKeys = await withTenant(pool, principal.orgId, async (c) => {
      const current = await lockAndReloadContactAccess(c, principal, 'contact.write');
      await checkContact(c, current, contactId, true);
      const rows = (await c.query<StoredPhoto>(`SELECT id,stored_name,mime_type,size_bytes,storage_backend FROM public.contact_photos
        WHERE organization_id=$1 AND contact_id=$2 AND storage_status='ready' FOR UPDATE`, [principal.orgId, contactId])).rows;
      for (const row of rows) {
        if (row.storage_backend === 's3') await c.query(`INSERT INTO public.private_object_deletion_queue(organization_id,object_key)
          VALUES($1,$2) ON CONFLICT(organization_id,object_key) DO NOTHING`, [principal.orgId, row.stored_name]);
      }
      await c.query(`DELETE FROM public.contact_photos WHERE organization_id=$1 AND contact_id=$2 AND storage_status='ready'`, [principal.orgId, contactId]);
      if (rows.length) await audit(c, { orgId: current.orgId, actorId: current.userId, action: 'contact_photo_deleted', objectType: 'contact', objectId: contactId });
      return rows.filter((row) => row.storage_backend === 'local').map((row) => row.stored_name);
    });
    if (allowLocalStorage) await Promise.all(localKeys.map((key) => unlink(keyPath(privateDir, key)).catch(() => undefined)));
    return reply.code(204).send();
  });
}
