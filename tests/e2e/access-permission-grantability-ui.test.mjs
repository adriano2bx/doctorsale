// BL-01 / D-22 / D-31 / D-33: só ações ainda indisponíveis ficam bloqueadas.
// UI sintética via fixtures; nenhum backend real, banco, canal ou dado pessoal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { assertDistBuilt, launchChrome, openPage, serveDist } from './ui-harness.mjs';

const BASE_URL = process.env.BASE_URL;
const MASTER_ID = '10000000-0000-4000-8000-000000000001';
const LEGACY_ID = '10000000-0000-4000-8000-000000000002';
const TARGET_ID = '10000000-0000-4000-8000-000000000003';
const unavailable = [
  { key: 'dsp.approve_volume', module: 'Central de Disparos', label: 'Aprovar campanha acima do limite ➕', grantable: false, availabilityNote: 'Indisponível: o limite e o fluxo de aprovação ainda não estão definidos ou implementados.' },
  { key: 'products.discount.approve', module: 'Produtos e Serviços', label: 'Aprovar descontos acima do limite ➕', grantable: false, availabilityNote: 'Indisponível: ainda não há pedido vinculado nem fluxo de aprovação por outra pessoa.' },
];
const masterOnlyPermission = { key: 'products.delete', module: 'Produtos e Serviços', label: 'Excluir itens nunca utilizados', masterOnly: true, availabilityNote: 'Exclusão definitiva é restrita ao perfil Master; não pode ser delegada a outros perfis.' };
const financialPermission = { key: 'products.cost.view', module: 'Produtos e Serviços', label: 'Ver custo e margem', grantable: true };
const exportPermission = { key: 'products.export', module: 'Produtos e Serviços', label: 'Exportar catálogo', grantable: true };
const importPermission = { key: 'products.import', module: 'Produtos e Serviços', label: 'Importar catálogo', grantable: true };
const me = {
  user: { id: '20000000-0000-4000-8000-000000000001', name: 'Master Sintético', profile: { id: MASTER_ID, name: 'Master', isMaster: true } },
  conversationView: 'all',
  org: { id: '30000000-0000-4000-8000-000000000001', name: 'Organização Sintética', slug: 'org-sintetica', orgType: 'negocios' },
  permissions: ['access.view', 'access.manage'],
  features: { simulatedChannel: false },
  scope: { channels: [], queues: [] },
};
const unavailableKeys = unavailable.map((p) => p.key);
const views = [
  { key: 'none', label: 'Sem acesso' }, { key: 'mine', label: 'Só os meus' }, { key: 'group', label: 'Do meu grupo' },
  { key: 'scope', label: 'Das minhas filas/canais' }, { key: 'all', label: 'Todos' },
];
const contactViews = [
  { key: 'none', label: 'Sem acesso' }, { key: 'mine', label: 'Só os meus' },
  { key: 'group', label: 'Do meu grupo' }, { key: 'all', label: 'Todos' },
];
const profiles = [
  { id: MASTER_ID, name: 'Master', isMaster: true, active: true, conversationView: 'all', contactView: 'all', permissions: [], usersCount: 1 },
  { id: LEGACY_ID, name: 'Perfil legado sintético', isMaster: false, active: true, conversationView: 'none', contactView: 'none', permissions: [...unavailableKeys, 'products.delete'], usersCount: 0 },
];
const targetUser = { id: TARGET_ID, name: 'Agente Sintético', status: 'ativo',
  profile: { id: '10000000-0000-4000-8000-000000000004', name: 'Agente', isMaster: false },
  groupIds: [], channelIds: [], queueIds: [], isSelf: false };
const preview = {
  user: { id: TARGET_ID, name: 'Agente Sintético', status: 'ativo', profile: 'Agente', profileActive: true, isMaster: false },
  effective: true,
  permissions: [{ key: 'conv.view', module: 'Conversas e atendimento', label: 'Ver conversas' },
    { key: 'contact.read', module: 'Contatos e Empresas', label: 'Ver contatos' }],
  unavailablePermissions: [],
  channels: { all: false, items: [{ id: '20000000-0000-4000-8000-000000000001', name: 'Canal sintético' }] },
  queues: { all: false, items: [{ id: '30000000-0000-4000-8000-000000000001', name: 'Fila sintética', channelName: 'Canal sintético' }] },
  conversations: { canView: true, view: 'scope', viewLabel: 'Das minhas filas/canais', teamGroups: [],
    rules: ['Somente dentro do escopo efetivo de canais e filas.', 'Transferências ocultadas para este usuário continuam fora da visão.', 'Pendências privadas ficam visíveis somente ao agente responsável.'] },
  contacts: { canView: true, scope: 'organização', sensitiveData: false, sensitiveFields: [], rules: ['Visibilidade limitada ao escopo do perfil.'] },
  email: { canViewOwnLocalMailbox: true, canViewOtherUsers: false, externalChannelConnected: false, note: 'Sem conteúdo.' },
  contentLoaded: false,
};
const state = { writes: [] };
function fixture({ method, path, body }) {
  if (method === 'GET' && path === '/api/me') return { status: 200, json: me };
  if (method === 'GET' && path === '/api/me/presence') return { status: 200, json: { availability: 'available', pauseReason: null, pauseStartedAt: null } };
  if (method === 'GET' && path === '/api/access/catalog') return { status: 200, json: { permissions: [...unavailable, masterOnlyPermission, financialPermission, exportPermission, importPermission], conversationViews: views, contactViews } };
  if (method === 'GET' && path === '/api/access/profiles') return { status: 200, json: { items: profiles } };
  if (method === 'GET' && path === '/api/access/groups') return { status: 200, json: { items: [] } };
  if (method === 'GET' && path === '/api/access/users') return { status: 200, json: { items: [targetUser] } };
  if (method === 'GET' && path === `/api/access/users/${TARGET_ID}/visibility-preview`) return { status: 200, json: preview };
  if (method === 'GET' && path === '/api/access/resources') return { status: 200, json: { channels: [], queues: [] } };
  if (method === 'GET' && path === '/api/access/invitations') return { status: 200, json: { items: [] } };
  if (method === 'PUT' && path === `/api/access/profiles/${LEGACY_ID}`) {
    state.writes.push(body);
    return { status: 200, json: { ...profiles[1], ...body } };
  }
  return { status: 200, json: {} };
}
let chrome;
let dist;
before(async () => {
  if (!BASE_URL) { assertDistBuilt(); dist = await serveDist(); }
  chrome = await launchChrome();
});
after(async () => { await chrome?.close(); await dist?.close(); });
async function openAccess() {
  const page = await openPage(chrome, fixture);
  await page.goto(`${BASE_URL ?? dist.url}/`);
  await page.waitFor('[...document.querySelectorAll(".nav")].some((b) => b.textContent.includes("Configurações"))', { label: 'menu Configurações' });
  await page.click('.nav', 'Configurações', { exact: false });
  await page.waitFor('document.querySelector(".cfg-nav") !== null', { label: 'menu de seções de Configurações' });
  await page.click('.cfg-item', 'Usuários e Acesso', { exact: false });
  await page.waitFor('document.querySelector(".acc-form") !== null', { label: 'editor de perfis' });
  return page;
}
async function permissionState(page, labelText) {
  return page.evaluate(`(() => {
    const label = [...document.querySelectorAll('.acc-check')].find((el) => el.textContent.includes(${JSON.stringify(labelText)}));
    const input = label?.querySelector('input[type=checkbox]');
    return { checked: input?.checked ?? null, disabled: input?.disabled ?? null, note: label?.querySelector('small')?.textContent ?? null };
  })()`);
}
test('BL-01 UI · propostas indisponíveis ficam bloqueadas e grants legados são preservados', async () => {
  state.writes.length = 0;
  const page = await openAccess();
  await page.click('button', 'Novo perfil');
  for (const permission of unavailable) {
    const fresh = await permissionState(page, permission.label);
    assert.deepEqual(fresh, { checked: false, disabled: true, note: permission.availabilityNote });
  }

  await page.click('.acc-item', 'Perfil legado sintético', { exact: false });
  for (const permission of unavailable) {
    const legacy = await permissionState(page, permission.label);
    assert.deepEqual(legacy, { checked: true, disabled: true, note: permission.availabilityNote });
  }
  assert.deepEqual(await permissionState(page, masterOnlyPermission.label), { checked: true, disabled: true, note: masterOnlyPermission.availabilityNote });
  await page.click('button', 'Salvar perfil');
  await page.waitFor('document.querySelector(".acc-form")?.textContent.includes("Escolha um perfil")', { label: 'perfil legado salvo' });
  assert.equal(state.writes.length, 1);
  assert.deepEqual(state.writes[0].permissions, [...unavailableKeys, 'products.delete']);
  assert.equal(page.pageErrors.length, 0, `sem exceções JS: ${page.pageErrors.join('; ')}`);
  await page.close();
});

test('D-43 UI · exclusão definitiva de produtos não pode ser delegada', async () => {
  const page = await openAccess();
  await page.click('button', 'Novo perfil');
  assert.deepEqual(await permissionState(page, masterOnlyPermission.label), { checked: false, disabled: true, note: masterOnlyPermission.availabilityNote });
  await page.close();
});

test('PRM-R10 UI · custo e margem podem ser concedidos explicitamente', async () => {
  const page = await openAccess();
  await page.click('button', 'Novo perfil');
  assert.deepEqual(await permissionState(page, financialPermission.label), { checked: false, disabled: false, note: null });
  await page.click('.acc-check', financialPermission.label, { exact: false });
  assert.deepEqual(await permissionState(page, financialPermission.label), { checked: true, disabled: false, note: null });
  assert.equal(page.pageErrors.length, 0, `sem exceções JS: ${page.pageErrors.join('; ')}`);
  await page.close();
});

test('D-33 UI · exportação de catálogo pode ser concedida explicitamente', async () => {
  const page = await openAccess();
  await page.click('button', 'Novo perfil');
  assert.deepEqual(await permissionState(page, exportPermission.label), { checked: false, disabled: false, note: null });
  await page.click('.acc-check', exportPermission.label, { exact: false });
  assert.deepEqual(await permissionState(page, exportPermission.label), { checked: true, disabled: false, note: null });
  assert.equal(page.pageErrors.length, 0, `sem exceções JS: ${page.pageErrors.join('; ')}`);
  await page.close();
});

test('D-34 UI · importação de catálogo pode ser concedida explicitamente', async () => {
  const page = await openAccess();
  await page.click('button', 'Novo perfil');
  assert.deepEqual(await permissionState(page, importPermission.label), { checked: false, disabled: false, note: null });
  await page.click('.acc-check', importPermission.label, { exact: false });
  assert.deepEqual(await permissionState(page, importPermission.label), { checked: true, disabled: false, note: null });
  assert.equal(page.pageErrors.length, 0, `sem exceções JS: ${page.pageErrors.join('; ')}`);
  await page.close();
});

test('PERM-05 UI · prévia mostra escopo e omissão de conteúdo', async () => {
  const page = await openAccess();
  await page.click('button[role=tab]', 'Usuários', { exact: true });
  await page.waitFor('document.querySelectorAll(".acc-user").length === 1', { label: 'usuário sintético listado' });
  await page.click('button', 'Prévia de acesso', { exact: true });
  try {
    await page.waitFor('document.body.innerText.includes("Conversas:")', { label: 'prévia calculada pelo servidor' });
  } catch (error) {
    const state = await page.evaluate('({text:document.body.innerText, errors:document.querySelector("[role=alert]")?.innerText})');
    throw new Error(`${error.message}; requests=${JSON.stringify(page.requests.map((x) => [x.method, x.path]))}; state=${JSON.stringify(state)}; js=${page.pageErrors.join('; ')}`);
  }
  const body = await page.evaluate('document.body.innerText');
  assert.match(body, /Das minhas filas\/canais/);
  assert.match(body, /Canal sintético/);
  assert.match(body, /Fila sintética/);
  assert.match(body, /dados sensíveis ocultos/);
  assert.match(body, /nenhum conteúdo de conversa, contato ou e-mail é aberto/i);
  assert.equal(page.pageErrors.length, 0, `sem exceções JS: ${page.pageErrors.join('; ')}`);
  await page.close();
});
