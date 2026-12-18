// Fixture local e descartável para a QA de navegador de Flows.
// - Serve a build estática da aplicação React (diretório informado por --dist).
// - Responde a API /api/* com dados SINTÉTICOS mantidos em memória (sem banco, sem serviço externo).
// - Não é o backend real: é um contrato simulado conforme docs/contracts/LOCAL-FLOWS.md, usado para
//   exercitar a interface. Asserts de autorização aqui são do contrato simulado, não prova do backend.
// - Controles de cenário ficam sob /__qa/ (não fazem parte da API da aplicação) e só aceitam 127.0.0.1.
// Sem dependências. Uso: node flows-ui-fixture-server.mjs --port 18391 --dist <dir> --log <arquivo.jsonl>

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
  return acc;
}, []));
const PORT = Number(args.port ?? 18391);
const DIST = path.resolve(args.dist ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'dist'));
const LOG = args.log ? path.resolve(args.log) : null;

const ORG = { id: 'org-qa', name: 'Organização QA Sintética', slug: 'qa-sintetica', orgType: 'saude' };
const ME_ID = 'u-me';
const OTHER_ID = 'u-outro';
const TEAM_ID = 'g-equipe';
const DEF_ID = 'def-opp';
const STAGES = [
  { id: 'st-qual', name: 'Qualificação', position: 1, percent: 10, role: 'open', active: true,
    checklist: [{ id: 'ck-1', label: 'Verificar dados', position: 1, active: true }, { id: 'ck-2', label: 'Contactar cliente', position: 2, active: true }],
    assignments: { userIds: [], groupIds: [] } },
  { id: 'st-prop', name: 'Proposta', position: 2, percent: 50, role: 'open', active: true, checklist: [], assignments: { userIds: [], groupIds: [] } },
  { id: 'st-won', name: 'Ganho', position: 3, percent: 100, role: 'won', active: true, checklist: [], assignments: { userIds: [], groupIds: [] } },
  { id: 'st-lost', name: 'Perdido', position: 4, percent: 0, role: 'lost', active: true, checklist: [], assignments: { userIds: [], groupIds: [] } },
  { id: 'st-canc', name: 'Cancelado', position: 5, percent: 0, role: 'cancelled', active: true, checklist: [], assignments: { userIds: [], groupIds: [] } },
];

// Estado mutável por cenário. Reconstruído por /__qa/reset.
let state;
function freshState(permissions = ['flow.view']) {
  return {
    permissions,
    failNext: {}, // rota -> { status, code, count }
    flows: [
      {
        id: 'fl-synth-1', title: 'Oportunidade sintética A', kind: 'opportunity', status: 'open', version: 1,
        stageId: 'st-qual', responsibleUserId: ME_ID, valueCents: 50000, expectedCloseOn: '2026-12-20',
        observations: null, assignments: { userIds: [], groupIds: [] },
        checklistState: { 'ck-1': { done: false, note: null, doneAt: null, doneByUserId: null }, 'ck-2': { done: false, note: null, doneAt: null, doneByUserId: null } },
        createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z',
      },
      {
        id: 'fl-synth-2', title: 'Oportunidade sintética de equipe', kind: 'opportunity', status: 'open', version: 1,
        stageId: 'st-prop', responsibleUserId: OTHER_ID, valueCents: 120000, expectedCloseOn: null,
        observations: null, assignments: { userIds: [], groupIds: [TEAM_ID] },
        checklistState: {},
        createdAt: '2026-12-09T12:05:00.000Z', updatedAt: '2026-12-09T12:05:00.000Z',
      },
      {
        id: 'fl-synth-3', title: 'Oportunidade sintética de outro grupo', kind: 'opportunity', status: 'open', version: 1,
        stageId: 'st-qual', responsibleUserId: OTHER_ID, valueCents: 9900, expectedCloseOn: null,
        observations: null, assignments: { userIds: [], groupIds: [] },
        checklistState: {},
        createdAt: '2026-12-09T12:10:00.000Z', updatedAt: '2026-12-09T12:10:00.000Z',
      },
    ],
  };
}
state = freshState();

const USERS = { [ME_ID]: 'Agente Sintético Um', [OTHER_ID]: 'Agente Sintético Dois' };
const GROUPS = [{ id: TEAM_ID, name: 'Equipe QA Sintética', active: true, is_equipe: true }];

// ---------- regras do contrato simulado ----------
const hasPerm = (p) => state.permissions.includes(p);
function allowedScopes() {
  const s = ['mine'];
  if (hasPerm('flow.view_group') || hasPerm('flow.view_global')) s.push('group');
  if (hasPerm('flow.view_global')) s.push('global');
  return s;
}
// Equipe: visível quando atribuído ao grupo Equipe ativo ou quando o responsável pertence à Equipe (aqui: ME e OTHER são membros).
const TEAM_MEMBERS = new Set([ME_ID, OTHER_ID]);
function visibleTo(flow, scope) {
  const mine = flow.responsibleUserId === ME_ID || flow.assignments.userIds.includes(ME_ID);
  if (scope === 'mine') return mine;
  if (scope === 'group') return mine || flow.assignments.groupIds.includes(TEAM_ID) || TEAM_MEMBERS.has(flow.responsibleUserId);
  return true; // global
}
function card(flow) {
  const stage = STAGES.find((s) => s.id === flow.stageId);
  const out = {
    id: flow.id, kind: flow.kind, title: flow.title, status: flow.status, version: flow.version,
    definition: { id: DEF_ID, name: 'Venda Padrão QA' },
    stage: { id: stage.id, name: stage.name, percent: stage.percent, position: stage.position, role: stage.role },
    responsible: { userId: flow.responsibleUserId, name: USERS[flow.responsibleUserId] ?? 'Responsável sintético' },
    expectedCloseOn: flow.expectedCloseOn, late: false, pendingChecklistItems: 0, tags: [],
    createdAt: flow.createdAt, updatedAt: flow.updatedAt, closedAt: null,
    observations: flow.observations, assignments: flow.assignments,
    checklist: stage.checklist.map((it) => ({
      id: it.id, label: it.label, position: it.position,
      done: !!flow.checklistState[it.id]?.done, note: null,
      doneAt: flow.checklistState[it.id]?.doneAt ?? null, doneByUserId: flow.checklistState[it.id]?.doneByUserId ?? null,
    })),
  };
  out.pendingChecklistItems = out.checklist.filter((c) => !c.done).length;
  if (flow.kind === 'opportunity' && hasPerm('flow.value.view')) out.valueCents = flow.valueCents;
  return out;
}
const err = (status, code, message) => ({ status, body: { error: { code, message } } });
const ok = (body, status = 200) => ({ status, body });

function handleApi(method, url, body, reqLog) {
  const u = new URL(url, 'http://127.0.0.1');
  const p = u.pathname;
  const q = u.searchParams;
  // Falha injetada casa somente o caminho exato (ex.: /api/flows, sem afetar /api/flows/config).
  const failKey = Object.keys(state.failNext).find((k) => p === k && state.failNext[k].count > 0);
  if (failKey) {
    state.failNext[failKey].count -= 1;
    return err(state.failNext[failKey].status, state.failNext[failKey].code, 'Falha simulada pelo fixture.');
  }
  if (method === 'GET' && p === '/api/me') {
    return ok({
      user: { id: ME_ID, name: USERS[ME_ID], profile: { id: 'pf-qa', name: 'Perfil QA', isMaster: false } },
      conversationView: 'none', org: ORG, permissions: state.permissions, features: { simulatedChannel: true },
      scope: { channels: [], queues: [] },
    });
  }
  if (method === 'GET' && p === '/api/settings/tags') return ok({ items: [] });
  if (method === 'GET' && p === '/api/access/groups') return ok({ items: GROUPS });
  if (method === 'GET' && p === '/api/contact-assignment-options') return ok({ items: [{ id: ME_ID, name: USERS[ME_ID] }, { id: OTHER_ID, name: USERS[OTHER_ID] }] });
  // Rotas laterais já consumidas pela aplicação (Atendimento e sino de notificações): respostas vazias sintéticas,
  // para que o 404 de "rota inexistente" não seja confundido com a negação de Flows. Não passam pela guarda de /api/flows.
  if (method === 'GET' && p === '/api/conversation-tags') return ok({ items: [] });
  if (method === 'GET' && p === '/api/flow-checklist-notifications') return ok({ unreadCount: 0, items: [] });
  if (method === 'GET' && p === '/api/flow-tasks') return hasPerm('flow.view') ? ok({ items: [], hasMore: false }) : err(403, 'forbidden', 'Permissão ausente.');

  if (!p.startsWith('/api/flows')) return err(404, 'not_found', 'Rota não existe no fixture.');
  // Ordem do contrato §1: sessão, permissão da rota, validação, tenant/visibilidade, estado.
  if (!hasPerm('flow.view')) return err(403, 'forbidden', 'Permissão ausente.');

  if (method === 'GET' && p === '/api/flows/config') {
    return ok({
      definitions: [{ id: DEF_ID, kind: 'opportunity', name: 'Venda Padrão QA', active: true, stages: STAGES }],
      closeReasons: [],
    });
  }
  if (method === 'GET' && p === '/api/flows') {
    const scope = q.get('scope') ?? 'mine';
    if (!['mine', 'group', 'global'].includes(scope)) return err(400, 'validation_error', 'Escopo inválido.');
    if (!allowedScopes().includes(scope)) return err(403, 'forbidden', 'Escopo acima da permissão.');
    let items = state.flows.filter((f) => visibleTo(f, scope));
    if (q.get('stageId')) items = items.filter((f) => f.stageId === q.get('stageId'));
    if (q.get('status')) items = items.filter((f) => f.status === q.get('status'));
    if (q.get('kind')) items = items.filter((f) => f.kind === q.get('kind'));
    const limit = Number(q.get('limit') ?? 50);
    return ok({ scope, limit, hasMore: false, items: items.slice(0, limit).map(card) });
  }
  if (method === 'GET' && p === '/api/flows/summary') {
    const scope = q.get('scope') ?? 'mine';
    if (!allowedScopes().includes(scope)) return err(403, 'forbidden', 'Escopo acima da permissão.');
    const vis = state.flows.filter((f) => visibleTo(f, scope) && f.status === 'open');
    const byStage = STAGES.filter((s) => s.role === 'open').map((s) => {
      const inStage = vis.filter((f) => f.stageId === s.id);
      const row = { definitionId: DEF_ID, stageId: s.id, stageName: s.name, percent: s.percent, count: inStage.length, late: 0 };
      if (hasPerm('flow.value.view')) row.valueCents = String(inStage.reduce((a, f) => a + f.valueCents, 0));
      return row;
    });
    return ok({ scope, openCount: vis.length, lateCount: 0, byStage });
  }
  const m = /^\/api\/flows\/([^/]+)(\/.*)?$/.exec(p);
  if (m) {
    const flow = state.flows.find((f) => f.id === m[1]);
    const sub = m[2] ?? '';
    const visible = flow && visibleTo(flow, allowedScopes().includes('global') ? 'global' : allowedScopes().includes('group') ? 'group' : 'mine');
    // Visibilidade real depende do escopo pedido; para o detalhe, usa-se a maior visão permitida.
    if (!flow || !visible) return err(404, 'not_found', 'Flow não encontrado ou fora do seu escopo.');
    if (method === 'GET' && sub === '') return ok(card(flow));
    if (method === 'PATCH' && sub === '') {
      if (!hasPerm('flow.edit')) return err(403, 'forbidden', 'Permissão ausente.');
      if (flow.status !== 'open') return err(409, 'flow_closed', 'Flow encerrado.');
      if (body.expectedVersion !== flow.version) return err(409, 'version_conflict', 'Versão divergente.');
      if (typeof body.title === 'string') flow.title = body.title;
      if (body.valueCents !== undefined) {
        if (!hasPerm('flow.value.view')) return err(403, 'forbidden', 'Permissão ausente.');
        flow.valueCents = body.valueCents;
      }
      flow.version += 1; flow.updatedAt = new Date().toISOString();
      return ok(card(flow));
    }
    if (method === 'POST' && /^\/checklist\/[^/]+\/(complete|reopen)$/.test(sub)) {
      if (!hasPerm('flow.move')) return err(403, 'forbidden', 'Permissão ausente.');
      if (flow.status !== 'open') return err(409, 'flow_closed', 'Flow encerrado.');
      const [, itemId, action] = /^\/checklist\/([^/]+)\/(complete|reopen)$/.exec(sub);
      const stage = STAGES.find((s) => s.id === flow.stageId);
      if (!stage.checklist.some((c) => c.id === itemId)) return err(404, 'not_found', 'Item fora do escopo.');
      const st = flow.checklistState[itemId] ?? { done: false, note: null, doneAt: null, doneByUserId: null };
      if (action === 'complete') {
        if (st.done) return err(409, 'already_done', 'Este item já está concluído.');
        flow.checklistState[itemId] = { done: true, note: null, doneAt: new Date().toISOString(), doneByUserId: ME_ID };
      } else {
        if (!st.done) return err(409, 'not_done', 'Este item não está concluído.');
        flow.checklistState[itemId] = { done: false, note: null, doneAt: null, doneByUserId: null };
      }
      return ok(card(flow));
    }
    if (method === 'GET' && sub === '/timeline') return ok({ limit: 50, hasMore: false, items: [] });
  }
  return err(404, 'not_found', 'Rota não existe no fixture.');
}

// ---------- servidor ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
function serveStatic(res, pathname) {
  let file = path.join(DIST, pathname === '/' ? 'index.html' : pathname);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}
function logLine(entry) { if (LOG) fs.appendFileSync(LOG, JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n'); }

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = { __invalid: true }; }
    const url = new URL(req.url, 'http://127.0.0.1');
    const remote = req.socket.remoteAddress;
    // Controles de cenário: só loopback.
    if (url.pathname.startsWith('/__qa/')) {
      if (remote !== '127.0.0.1' && remote !== '::ffff:127.0.0.1' && remote !== '::1') return send(res, 403, { error: 'loopback' });
      if (url.pathname === '/__qa/reset' && req.method === 'POST') {
        state = freshState(Array.isArray(body.permissions) ? body.permissions : ['flow.view']);
        return send(res, 200, { ok: true, permissions: state.permissions });
      }
      if (url.pathname === '/__qa/state' && req.method === 'POST') {
        if (Array.isArray(body.permissions)) state.permissions = body.permissions;
        if (body.failNext) state.failNext = { ...state.failNext, ...body.failNext };
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/__qa/bump' && req.method === 'POST') {
        // Simula alteração concorrente por outra operação (muda título e versão no servidor).
        const f = state.flows.find((x) => x.id === body.flowId);
        if (!f) return send(res, 404, { error: 'no_flow' });
        f.title = body.title ?? `${f.title} (alterado por outra operação)`;
        f.version += 1;
        return send(res, 200, { ok: true, version: f.version });
      }
      if (url.pathname === '/__qa/frame' && req.method === 'GET') {
        // Moldura de mesma origem com viewport fixo (ex.: 390x844) para medir a app nessa largura.
        const w = Number(url.searchParams.get('w') ?? 390);
        const h = Number(url.searchParams.get('h') ?? 844);
        if (!Number.isInteger(w) || !Number.isInteger(h) || w < 200 || w > 2000 || h < 200 || h > 2000) return send(res, 400, { error: 'dimensao' });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>moldura QA</title></head><body style="margin:0;background:#fff"><iframe id="app" src="/" width="${w}" height="${h}" style="border:0;display:block"></iframe></body></html>`);
      }
      if (url.pathname === '/__qa/state' && req.method === 'GET') return send(res, 200, { permissions: state.permissions, versions: state.flows.map((f) => ({ id: f.id, version: f.version, title: f.title, stageId: f.stageId })) });
      return send(res, 404, { error: 'unknown_control' });
    }
    if (url.pathname.startsWith('/api/')) {
      const r = handleApi(req.method, req.url, body, null);
      logLine({ method: req.method, path: url.pathname, query: url.search, status: r.status, perms: state.permissions.length, bodyKeys: Object.keys(body).filter((k) => k !== '__invalid').sort() });
      return send(res, r.status, r.body);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method' });
    return serveStatic(res, url.pathname);
  });
});

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

server.listen(PORT, '127.0.0.1', () => {
  // Linha de identificação para o runner confirmar o dono do processo.
  process.stdout.write(JSON.stringify({ fixture: 'flows-ui', pid: process.pid, port: PORT, dist: DIST }) + '\n');
});
