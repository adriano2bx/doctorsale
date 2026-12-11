// Usa somente o Compose/volume descartável reservado para PRD-05; falha fechado fora desse contexto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { call, login, EMAIL, ORG_A } from './helpers.mjs';

const PROJECT = process.env.DOCTORSALE_COMPOSE_PROJECT;
const EXPECTED_PROJECT = 'ds-prd05-qa-20261209-01';
const compose = (...args) => execFileSync('docker', ['compose', '-p', EXPECTED_PROJECT, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

test('PRD-05 storage: bytes ausentes retornam 404 sem path e metadados/bytes não ficam órfãos', async () => {
  assert.equal(PROJECT, EXPECTED_PROJECT, 'teste exige projeto Docker QA isolado explícito');
  const fixture = JSON.parse(await readFile(process.env.PRODUCT_FILES_TEST_FILE_ID_OUT, 'utf8'));
  const lookupScript = `import pg from 'pg'; import { readFileSync } from 'node:fs'; const p=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,user:process.env.DB_APP_USER,password:readFileSync(process.env.DB_APP_PASSWORD_FILE,'utf8').trim()}); const c=await p.connect(); try { await c.query('BEGIN'); await c.query("select set_config('app.org_id',$1,true)",[process.env.QA_ORG_ID]); const r=await c.query('select stored_name from public.product_files where id=$1 and organization_id=$2',[process.env.QA_FILE_ID,process.env.QA_ORG_ID]); if(!r.rows[0]||!/^[a-f0-9]{32}$/.test(r.rows[0].stored_name)) throw new Error('fixture ausente ou nome interno inválido'); console.log(r.rows[0].stored_name); await c.query('ROLLBACK'); } finally { c.release(); await p.end(); }`;
  const storedName = compose('exec', '-T', '-e', `QA_FILE_ID=${fixture.fileId}`, '-e', `QA_ORG_ID=${fixture.orgId}`, 'api', 'node', '--input-type=module', '-e', lookupScript);
  assert.match(storedName, /^[a-f0-9]{32}$/);
  const unlinkScript = `import { unlinkSync } from 'node:fs'; if(!/^[a-f0-9]{32}$/.test(process.argv[1]||'')) process.exit(2); try { unlinkSync('/var/lib/doctorsale/product-files/'+process.argv[1]); } catch(e) { if(e.code!=='ENOENT') throw e; }`;
  compose('exec', '-T', 'api', 'node', '--input-type=module', '-e', unlinkScript, storedName);

  const master = await login(ORG_A, EMAIL.master);
  const response = await call('GET', `/api/products/files/${fixture.fileId}/content`, { cookie: master.cookie });
  assert.equal(response.status, 404);
  assert.equal(response.data.error.code, 'file_bytes_missing');
  assert.equal(response.raw.includes('/var/lib/doctorsale/product-files'), false);
  assert.equal((await call('DELETE', `/api/products/files/${fixture.fileId}`, { cookie: master.cookie })).status, 204);
  const list = await call('GET', `/api/products/${fixture.productId}/files`, { cookie: master.cookie });
  assert.equal(list.data.items.some((item) => item.id === fixture.fileId), false);

  const countScript = `import { readdirSync } from 'node:fs'; const files=readdirSync('/var/lib/doctorsale/product-files'); console.log(files.length); if(files.length!==0) process.exit(1);`;
  assert.equal(compose('exec', '-T', 'api', 'node', '--input-type=module', '-e', countScript), '0');
});
