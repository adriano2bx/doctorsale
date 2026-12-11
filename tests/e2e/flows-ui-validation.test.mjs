// QA de navegador do módulo Flows (FLW-01..19, 21, 23, 26, 27) contra docs/contracts/LOCAL-FLOWS.md.
// Navegador real (Chrome headless por CDP, via ui-harness.mjs), desktop 1440x900 e mobile 390x844.
// A API é um fixture sintético com estado em memória que segue as regras do contrato (permissões, escopo,
// versão, trava do checklist, encerramento, motivos, linha do tempo). Dados exclusivamente sintéticos.
// Requer frontend/dist (ou FLOWS_UI_DIST apontando para um build). Não toca backend, banco ou Compose.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, openPage } from './ui-harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIST = process.env.FLOWS_UI_DIST ?? path.join(ROOT, 'frontend/dist/');
const OUT = process.env.FLOWS_UI_OUT ?? path.join(ROOT, 'artifacts/qa/flows-ui-validation-20261209/evidence');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

const VIEWPORTS = [
  { name: 'desktop-1440x900', width: 1440, height: 900, mobile: false },
  { name: 'mobile-390x844', width: 390, height: 844, mobile: true },
];

// ---------- Identidades e permissões sintéticas ----------
const ME_ID = 'u-master-sint';
const B_ID = 'u-agente-b-sint';
const R_ID = 'u-restrito-sint';
const G_ID = 'g-equipe-sint';
const USERS = [
  { id: ME_ID, name: 'Usuária Sintética Master' },
  { id: B_ID, name: 'Agente Sintético B' },
  { id: R_ID, name: 'Agente Sintético Restrito' },
];
const MEMBERS = [ME_ID, B_ID, R_ID];
const PERMS_MASTER = ['flow.view', 'flow.view_group', 'flow.view_global', 'flow.create', 'flow.edit', 'flow.assign', 'flow.move',
  'flow.close', 'flow.config.manage', 'flow.task.manage', 'flow.task.assign', 'flow.value.view', 'contact.read', 'access.view'];
// Agente sem valor, sem visão de grupo/global, sem encerramento, sem atribuição, sem catálogos de contato/acesso.
const PERMS_AGENT = ['flow.view', 'flow.create', 'flow.edit', 'flow.move', 'flow.task.manage'];
const PERMS_READONLY = ['flow.view'];
const PERSONA = {
  master: { id: ME_ID, name: USERS[0].name, perms: PERMS_MASTER, isMaster: true },
  agent: { id: R_ID, name: USERS[2].name, perms: PERMS_AGENT, isMaster: false },
  readonly: { id: R_ID, name: USERS[2].name, perms: PERMS_READONLY, isMaster: false },
};

// ---------- Modelos sintéticos (contrato §4 e §4 invariantes) ----------
const CONFIG = {
  definitions: [
    {
      id: 'd-opp', kind: 'opportunity', name: 'Funil Sintético', active: true,
      stages: [
        { id: 's-qual', name: 'Qualificação', position: 1, percent: 25, role: 'open', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [
          { id: 'c-1', label: 'Checklist sintético um', position: 1, active: true },
          { id: 'c-2', label: 'Checklist sintético dois', position: 2, active: true }] },
        { id: 's-prop', name: 'Proposta', position: 2, percent: 50, role: 'open', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
        { id: 's-neg', name: 'Negociação', position: 3, percent: 75, role: 'open', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [
          { id: 'c-3', label: 'Checklist sintético três', position: 1, active: true }] },
        { id: 's-won', name: 'Ganho', position: 4, percent: 100, role: 'won', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
        { id: 's-lost', name: 'Perdido', position: 5, percent: 100, role: 'lost', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
        { id: 's-canc', name: 'Cancelado', position: 6, percent: 100, role: 'cancelled', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
      ],
    },
    {
      id: 'd-proc', kind: 'process', name: 'Processo Sintético', active: true,
      stages: [
        { id: 'p-impl', name: 'Implantação', position: 1, percent: 50, role: 'open', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [
          { id: 'c-4', label: 'Checklist de processo', position: 1, active: true }] },
        { id: 'p-fin', name: 'Finalizado', position: 2, percent: 100, role: 'finished', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
        { id: 'p-lost', name: 'Perdido', position: 3, percent: 100, role: 'lost', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
        { id: 'p-canc', name: 'Cancelado', position: 4, percent: 100, role: 'cancelled', active: true, assignments: { userIds: [], groupIds: [] }, checklist: [] },
      ],
    },
  ],
  closeReasons: [
    { id: 'rl-1', kind: 'loss', name: 'Motivo sintético de perda', active: true },
    { id: 'rc-1', kind: 'cancel', name: 'Motivo sintético de cancelamento', active: true },
  ],
};
const TAGS = [{ id: 't-1', name: 'Tag Sintética A', type: 'flow', active: true }];
const GROUPS = [{ id: G_ID, name: 'Equipe Sintética', active: true, isEquipe: true }];
const TASK_TYPES = ['WhatsApp', 'Telegram', 'Direct', 'Facebook', 'Ligação', 'E-mail', 'Conference call', 'Video conference', 'Reunião presencial', 'Evento', 'Envio de proposta'];

class Fail extends Error {
  constructor(status, code, message = 'Falha sintética') { super(message); this.status = status; this.code = code; }
}
const res = (json, status = 200) => ({ status, json });
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Fixture com regras do contrato ----------
class FlowsFixture {
  constructor(persona) {
    this.me = persona.id;
    this.persona = persona;
    this.perms = new Set(persona.perms);
    this.config = structuredClone(CONFIG);
    this.flows = [];
    this.tasks = [];
    this.events = new Map();
    this.requests = [];
    this.faults = [];
    this.gates = [];
    this.seq = 0;
    this.clock = 0;
  }

  id(prefix) { this.seq += 1; return `${prefix}-${this.seq}`; }
  now() { this.clock += 1; return new Date(Date.UTC(2026, 11, 9, 12, 0, this.clock)).toISOString(); }
  has(p) { return this.perms.has(p); }
  need(p) { if (!this.has(p)) throw new Fail(403, 'forbidden', 'Permissão ausente'); }
  widest() { return this.has('flow.view_global') ? 'global' : this.has('flow.view_group') ? 'group' : 'mine'; }
  userName(id) { return USERS.find((u) => u.id === id)?.name ?? 'Usuário sintético'; }
  defOf(f) { return this.config.definitions.find((d) => d.id === f.defId); }
  stageOf(f) { return this.defOf(f).stages.find((s) => s.id === f.stageId); }

  isMine(f) { return f.responsibleUserId === this.me || f.userIds.includes(this.me); }
  visibleIn(f, scope) {
    if (this.isMine(f)) return true;
    if (scope === 'mine') return false;
    if (scope === 'global') return true;
    return f.groupIds.includes(G_ID) || MEMBERS.includes(f.responsibleUserId);
  }

  seedFlow(o = {}) {
    const kind = o.kind ?? 'opportunity';
    const defId = o.defId ?? (kind === 'opportunity' ? 'd-opp' : 'd-proc');
    const f = {
      id: o.id ?? this.id('flow'), kind, defId, title: o.title ?? 'Flow sintético', status: 'open', version: 1,
      stageId: o.stageId ?? (kind === 'opportunity' ? 's-qual' : 'p-impl'), responsibleUserId: o.responsibleUserId ?? this.me,
      valueCents: o.valueCents ?? null, expectedCloseOn: o.expectedCloseOn ?? '2099-12-31', observations: o.observations ?? null,
      closeReasonId: null, closedAt: null, createdAt: '2026-12-09T12:00:00.000Z', updatedAt: '2026-12-09T12:00:00.000Z',
      done: new Set(), tags: [], userIds: o.userIds ?? [], groupIds: o.groupIds ?? [],
    };
    this.flows.push(f);
    this.event(f, 'created', { status: 'open' });
    return f;
  }

  seedTask(o) {
    const t = { id: this.id('task'), title: o.title, activityType: o.activityType ?? 'Ligação', details: null, dueAt: o.dueAt,
      status: 'open', flowId: o.flowId ?? null, createdByUserId: o.createdByUserId ?? this.me, assigneeUserId: o.assigneeUserId ?? this.me };
    this.tasks.push(t);
    return t;
  }

  event(f, eventType, extra = {}) {
    const list = this.events.get(f.id) ?? [];
    list.unshift({ id: this.id('ev'), eventType, origin: 'manual', actorName: this.userName(this.me), createdAt: this.now(), changedFields: extra.changedFields ?? null, status: extra.status ?? null });
    this.events.set(f.id, list);
  }

  card(f, detail) {
    const def = this.defOf(f);
    const stage = this.stageOf(f);
    const items = stage.checklist.filter((i) => i.active).sort((a, b) => a.position - b.position);
    const pending = items.filter((i) => !f.done.has(i.id)).length;
    const out = {
      id: f.id, kind: f.kind, title: f.title, status: f.status, version: f.version,
      definition: { id: def.id, name: def.name },
      stage: { id: stage.id, name: stage.name, percent: stage.percent, position: stage.position, role: stage.role },
      responsible: { userId: f.responsibleUserId, name: this.userName(f.responsibleUserId) },
      expectedCloseOn: f.expectedCloseOn, late: false, pendingChecklistItems: pending, tags: f.tags,
      createdAt: f.createdAt, updatedAt: f.updatedAt, closedAt: f.closedAt,
    };
    if (this.has('flow.value.view')) out.valueCents = f.valueCents;
    if (detail) {
      out.observations = f.observations;
      out.closeReasonId = f.closeReasonId;
      out.checklist = items.map((i) => ({ id: i.id, label: i.label, position: i.position, done: f.done.has(i.id), note: null, doneAt: null, doneByUserId: null }));
      out.assignments = { userIds: f.userIds, groupIds: f.groupIds };
    }
    return out;
  }

  taskOut(t) {
    const today = '2026-12-09';
    const day = new Date(t.dueAt).toISOString().slice(0, 10);
    const bucket = day < today ? 'overdue' : day === today ? 'today' : 'later';
    return { id: t.id, title: t.title, activityType: t.activityType, details: null, dueAt: t.dueAt, status: t.status, bucket,
      flowId: t.flowId, flowTitle: t.flowId ? this.flows.find((f) => f.id === t.flowId)?.title ?? null : null,
      createdByUserId: t.createdByUserId, assigneeUserId: t.assigneeUserId };
  }

  // Regras de correspondência para falhas e bloqueios: caminho exato (sem query) ou prefixo.
  matches(rule, req) {
    if (rule.method !== req.method) return false;
    return rule.exact ? req.path === rule.exact : req.path.startsWith(rule.prefix);
  }

  /** Falha as próximas `remaining` chamadas que casam com a regra. */
  failNext(rule, { status = 500, code = 'internal_error', remaining = 1 } = {}) {
    this.faults.push({ ...rule, status, code, remaining });
  }

  /** Segura a resposta de chamadas que casam com a regra até `release()`. */
  gateNext(rule) {
    let release;
    const promise = new Promise((r) => { release = r; });
    const gate = { ...rule, promise, released: false, release: () => { gate.released = true; release(); } };
    this.gates.push(gate);
    return gate;
  }

  async handle(req) {
    this.requests.push({ method: req.method, path: req.path, query: req.query, body: req.body });
    const fault = this.faults.find((f) => f.remaining > 0 && this.matches(f, req));
    if (fault) { fault.remaining -= 1; return res({ error: { code: fault.code, message: 'Falha sintética' } }, fault.status); }
    const gate = this.gates.find((g) => !g.released && this.matches(g, req));
    if (gate) await gate.promise;
    try {
      return await this.route(req);
    } catch (err) {
      if (err instanceof Fail) return res({ error: { code: err.code, message: err.message } }, err.status);
      throw err;
    }
  }

  route({ method, path: p, query, body }) {
    const qs = new URLSearchParams(query ?? '');
    if (method === 'GET' && p === '/api/me') {
      return res({
        user: { id: this.me, name: this.persona.name, profile: { id: 'p-sint', name: 'Perfil Sintético', isMaster: this.persona.isMaster } },
        conversationView: 'none', org: { id: 'o-sint', name: 'Organização Sintética', slug: 'org-sintetica', orgType: 'saude' },
        permissions: [...this.perms], features: { simulatedChannel: false }, scope: { channels: [], queues: [] },
      });
    }
    if (method === 'GET' && p === '/api/flows/config') { this.need('flow.view'); return res({ definitions: this.config.definitions, closeReasons: this.config.closeReasons }); }
    if (method === 'POST' && p === '/api/flow-close-reasons') {
      this.need('flow.config.manage');
      const reason = { id: this.id('rs'), kind: body.kind, name: body.name, active: true };
      this.config.closeReasons.push(reason);
      return res(reason, 201);
    }
    if (method === 'GET' && p === '/api/contact-assignment-options') { this.need('contact.read'); return res({ items: USERS }); }
    if (method === 'GET' && p === '/api/access/groups') { this.need('access.view'); return res({ items: GROUPS }); }
    if (method === 'GET' && p === '/api/settings/tags') { this.need('access.view'); return res({ items: TAGS }); }

    if (method === 'GET' && p === '/api/flows') return this.list(qs);
    if (method === 'GET' && p === '/api/flows/summary') return this.summary(qs);
    if (method === 'POST' && p === '/api/flows') return this.create(body);

    const flowTask = /^\/api\/flow-tasks(?:\/([^/]+)\/(complete|reopen))?$/.exec(p);
    if (flowTask) {
      if (method === 'GET' && !flowTask[1]) return this.listTasks(qs);
      if (method === 'POST' && !flowTask[1]) return this.createTask(body);
      if (method === 'POST' && flowTask[1]) return this.changeTask(flowTask[1], flowTask[2]);
    }

    const m = /^\/api\/flows\/([^/]+)(?:\/(assignment|tags|move|timeline|checklist\/([^/]+)\/(complete|reopen)))?$/.exec(p);
    if (m) {
      const [, id, sub, itemId, itemAction] = m;
      const f = this.flows.find((x) => x.id === id);
      if (!f) throw new Fail(404, 'not_found', 'Flow não encontrado');
      if (!sub && method === 'GET') { this.need('flow.view'); if (!this.visibleIn(f, this.widest())) throw new Fail(404, 'not_found'); return res(this.card(f, true)); }
      if (!sub && method === 'PATCH') return this.patch(f, body);
      if (sub === 'assignment' && method === 'PUT') return this.assign(f, body);
      if (sub === 'tags' && method === 'PUT') return this.tags(f, body);
      if (sub === 'move' && method === 'POST') return this.move(f, body);
      if (sub === 'timeline' && method === 'GET') {
        this.need('flow.view');
        if (!this.visibleIn(f, this.widest())) throw new Fail(404, 'not_found');
        const limit = Number(qs.get('limit') ?? '50');
        const items = (this.events.get(f.id) ?? []).slice(0, limit);
        return res({ limit, hasMore: (this.events.get(f.id) ?? []).length > limit, items });
      }
      if (itemId && method === 'POST') return this.checklist(f, itemId, itemAction);
    }
    throw new Fail(404, 'not_found', 'Rota sem fixture');
  }

  list(qs) {
    this.need('flow.view');
    const scope = qs.get('scope') ?? 'mine';
    if (scope === 'group') this.need(this.has('flow.view_group') ? 'flow.view_group' : 'flow.view_global');
    if (scope === 'global') this.need('flow.view_global');
    const limit = Number(qs.get('limit') ?? '50');
    let items = this.flows.filter((f) => this.visibleIn(f, scope));
    for (const key of ['kind', 'definitionId', 'stageId', 'status']) {
      const v = qs.get(key);
      if (v) items = items.filter((f) => (key === 'kind' ? f.kind : key === 'definitionId' ? f.defId : key === 'stageId' ? f.stageId : f.status) === v);
    }
    const hasMore = items.length > limit;
    return res({ scope, limit, hasMore, items: items.slice(0, limit).map((f) => this.card(f, false)) });
  }

  summary(qs) {
    this.need('flow.view');
    const scope = qs.get('scope') ?? 'mine';
    const def = this.config.definitions.find((d) => d.id === qs.get('definitionId'));
    if (!def) throw new Fail(400, 'validation_error');
    const open = this.flows.filter((f) => f.defId === def.id && f.status === 'open' && this.visibleIn(f, scope));
    const byStage = def.stages.map((s) => {
      const inStage = open.filter((f) => f.stageId === s.id);
      const row = { definitionId: def.id, stageId: s.id, stageName: s.name, percent: s.percent, count: inStage.length, late: 0 };
      if (this.has('flow.value.view')) row.valueCents = String(inStage.reduce((acc, f) => acc + (f.valueCents ?? 0), 0));
      return row;
    });
    return res({ scope, openCount: open.length, lateCount: 0, byStage });
  }

  create(body) {
    this.need('flow.create');
    const allowed = ['kind', 'definitionId', 'title', 'contactId', 'companyId', 'valueCents', 'expectedCloseOn', 'observations', 'responsibleUserId', 'userIds', 'groupIds'];
    for (const k of Object.keys(body ?? {})) if (!allowed.includes(k)) throw new Fail(400, 'validation_error');
    if (body.valueCents !== undefined) this.need('flow.value.view');
    if (body.contactId !== undefined || body.companyId !== undefined) this.need('contact.read');
    const def = this.config.definitions.find((d) => d.id === body.definitionId && d.kind === body.kind);
    if (!def) throw new Fail(400, 'validation_error');
    if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.length > 120) throw new Fail(400, 'validation_error');
    if (body.valueCents !== undefined && body.valueCents !== null && body.kind !== 'opportunity') throw new Fail(400, 'validation_error');
    if (body.expectedCloseOn && !ISO_DATE.test(body.expectedCloseOn)) throw new Fail(400, 'validation_error');
    const responsible = body.responsibleUserId ?? this.me;
    if (responsible !== this.me) this.need('flow.assign');
    if (!def.active) throw new Fail(409, 'definition_inactive');
    const first = def.stages.filter((s) => s.active && s.role === 'open').sort((a, b) => a.position - b.position)[0];
    const f = this.seedFlow({
      kind: body.kind, defId: def.id, title: body.title.trim(), stageId: first.id, responsibleUserId: responsible,
      valueCents: body.valueCents ?? null, expectedCloseOn: body.expectedCloseOn ?? null, observations: body.observations ?? null,
    });
    return res(this.card(f, true), 201);
  }

  patch(f, body) {
    this.need('flow.edit');
    const allowed = ['title', 'contactId', 'companyId', 'valueCents', 'expectedCloseOn', 'observations', 'expectedVersion'];
    for (const k of Object.keys(body ?? {})) if (!allowed.includes(k)) throw new Fail(400, 'validation_error');
    if (body.valueCents !== undefined) this.need('flow.value.view');
    if (f.status !== 'open') throw new Fail(409, 'flow_closed');
    if (body.expectedVersion !== f.version) throw new Fail(409, 'version_conflict');
    const changed = [];
    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || body.title.trim().length < 3) throw new Fail(400, 'validation_error');
      f.title = body.title.trim(); changed.push('title');
    }
    if (body.valueCents !== undefined) {
      if (body.valueCents !== null && f.kind !== 'opportunity') throw new Fail(400, 'validation_error');
      f.valueCents = body.valueCents; changed.push('value');
    }
    if (body.expectedCloseOn !== undefined) { f.expectedCloseOn = body.expectedCloseOn; changed.push('expectedCloseOn'); }
    if (body.observations !== undefined) { f.observations = body.observations; changed.push('observations'); }
    f.version += 1; f.updatedAt = this.now();
    this.event(f, 'edited', { changedFields: changed });
    return res(this.card(f, true));
  }

  assign(f, body) {
    this.need('flow.assign');
    if (f.status !== 'open') throw new Fail(409, 'flow_closed');
    if (body.expectedVersion !== f.version) throw new Fail(409, 'version_conflict');
    f.responsibleUserId = body.responsibleUserId;
    f.userIds = body.userIds.filter((u) => u !== body.responsibleUserId);
    f.groupIds = body.groupIds;
    f.version += 1; f.updatedAt = this.now();
    this.event(f, 'assigned', { changedFields: ['responsible'] });
    return res(this.card(f, true));
  }

  tags(f, body) {
    this.need('flow.edit');
    if (f.status !== 'open') throw new Fail(409, 'flow_closed');
    f.tags = TAGS.filter((t) => body.tagIds.includes(t.id)).map((t) => ({ id: t.id, name: t.name, color: '#000000' }));
    f.version += 1; f.updatedAt = this.now();
    this.event(f, 'tag_changed', { changedFields: ['tags'] });
    return res(this.card(f, true));
  }

  move(f, body) {
    this.need('flow.move');
    const allowed = ['stageId', 'closeReasonId', 'closeWithPending', 'expectedVersion'];
    for (const k of Object.keys(body ?? {})) if (!allowed.includes(k)) throw new Fail(400, 'validation_error');
    if (f.status !== 'open') throw new Fail(409, 'flow_closed');
    if (body.expectedVersion !== f.version) throw new Fail(409, 'version_conflict');
    if (body.stageId === f.stageId) throw new Fail(400, 'validation_error');
    const def = this.defOf(f);
    const target = def.stages.find((s) => s.id === body.stageId);
    if (!target || !target.active) throw new Fail(409, 'stage_unavailable');
    const role = target.role;
    if (role !== 'open') this.need('flow.close');
    const pendingFlag = body.closeWithPending === true;
    if (body.closeWithPending !== undefined && typeof body.closeWithPending !== 'boolean') throw new Fail(400, 'validation_error');
    if (pendingFlag && !(f.kind === 'process' && role === 'finished')) throw new Fail(400, 'validation_error');
    let status = role === 'open' ? 'open' : role;
    if (role === 'finished') status = pendingFlag ? 'finished_pending' : 'finished';
    if (role === 'lost' || role === 'cancelled') {
      const kind = role === 'lost' ? 'loss' : 'cancel';
      const reason = this.config.closeReasons.find((r) => r.id === body.closeReasonId && r.kind === kind && r.active);
      if (!reason) throw new Fail(400, 'validation_error');
      f.closeReasonId = reason.id;
    } else if (body.closeReasonId) {
      throw new Fail(400, 'validation_error');
    }
    const items = this.stageOf(f).checklist.filter((i) => i.active);
    const pending = items.filter((i) => !f.done.has(i.id)).length;
    const exempt = f.kind === 'opportunity' ? role === 'won' || role === 'lost' : role === 'cancelled' || pendingFlag;
    if (pending > 0 && !exempt) throw new Fail(409, 'checklist_pending');
    f.stageId = target.id;
    f.status = status;
    f.closedAt = status === 'open' ? null : this.now();
    f.done = new Set();
    f.version += 1; f.updatedAt = this.now();
    this.event(f, 'stage_changed');
    if (pending > 0 && exempt) this.event(f, 'checklist_bypassed');
    if (status !== 'open') this.event(f, 'closed', { status });
    return res({ id: f.id, status, stageId: f.stageId, version: f.version });
  }

  checklist(f, itemId, action) {
    this.need('flow.move');
    if (f.status !== 'open') throw new Fail(409, 'flow_closed');
    const item = this.stageOf(f).checklist.find((i) => i.id === itemId && i.active);
    if (!item) throw new Fail(404, 'not_found');
    if (action === 'complete') {
      if (f.done.has(itemId)) throw new Fail(409, 'already_done');
      f.done.add(itemId);
      this.event(f, 'checklist_completed');
    } else {
      if (!f.done.has(itemId)) throw new Fail(409, 'not_done');
      f.done.delete(itemId);
      this.event(f, 'checklist_reopened');
    }
    return res(this.card(f, true));
  }

  listTasks(qs) {
    this.need('flow.view');
    const assignment = qs.get('assignment') ?? 'assigned';
    const status = qs.get('status') ?? 'open';
    const limit = Number(qs.get('limit') ?? '50');
    let items = this.tasks.filter((t) => (assignment === 'created' ? t.createdByUserId === this.me : t.assigneeUserId === this.me || t.createdByUserId === this.me));
    if (assignment === 'assigned') items = items.filter((t) => t.assigneeUserId === this.me);
    if (status !== 'all') items = items.filter((t) => t.status === status);
    items = items.map((t) => this.taskOut(t)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return res({ items: items.slice(0, limit), hasMore: items.length > limit });
  }

  createTask(body) {
    this.need('flow.task.manage');
    if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.length > 120) throw new Fail(400, 'validation_error');
    if (!TASK_TYPES.includes(body.activityType)) throw new Fail(400, 'validation_error');
    if (!body.dueAt || Number.isNaN(Date.parse(body.dueAt)) || !/(Z|[+-]\d{2}:\d{2})$/.test(body.dueAt)) throw new Fail(400, 'validation_error');
    const assignee = body.assigneeUserId ?? this.me;
    if (assignee !== this.me) this.need('flow.task.assign');
    if (body.flowId && !this.flows.some((f) => f.id === body.flowId && this.visibleIn(f, this.widest()))) throw new Fail(404, 'not_found');
    const t = this.seedTask({ title: body.title.trim(), activityType: body.activityType, dueAt: body.dueAt, flowId: body.flowId ?? null, assigneeUserId: assignee });
    return res(this.taskOut(t), 201);
  }

  changeTask(id, action) {
    this.need('flow.task.manage');
    const t = this.tasks.find((x) => x.id === id && (x.createdByUserId === this.me || x.assigneeUserId === this.me));
    if (!t) throw new Fail(404, 'not_found');
    if (action === 'complete') { if (t.status === 'done') throw new Fail(409, 'already_done'); t.status = 'done'; }
    else { if (t.status !== 'done') throw new Fail(409, 'not_done'); t.status = 'open'; }
    return res(this.taskOut(t));
  }
}

// ---------- Ambiente ----------
let chrome;
let staticServer;
let baseUrl;

before(async () => {
  if (!existsSync(path.join(DIST, 'index.html'))) throw new Error(`Build ausente em ${DIST}: rode o build antes do teste.`);
  mkdirSync(OUT, { recursive: true });
  staticServer = createServer(async (req, res2) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
    let file = path.join(DIST, pathname);
    if (!file.startsWith(DIST) || !existsSync(file) || pathname === '/') file = path.join(DIST, 'index.html');
    try {
      const body = await readFile(file);
      res2.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res2.end(body);
    } catch { res2.writeHead(404).end(); }
  });
  await new Promise((r) => staticServer.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${staticServer.address().port}`;
  chrome = await launchChrome();
});

after(async () => {
  await chrome?.close();
  await new Promise((r) => staticServer?.close(r));
});

// ---------- Helpers de página ----------
async function openFlows(vp, fixture, { tab = 'Oportunidades', waitSettled = true } = {}) {
  const page = await openPage(chrome, (req) => fixture.handle(req));
  await page.cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
  await page.goto(`${baseUrl}/`);
  await page.waitFor('!!document.querySelector(".nav")', { label: 'menu lateral' });
  await page.click('.nav', 'Flows');
  await page.waitFor('!!document.querySelector(".fl-tabs")', { label: 'abas de Flows' });
  if (tab !== 'Oportunidades') await page.click('.fl-tabs button', tab);
  if (waitSettled) await settle(page);
  return page;
}
const settle = (page) => page.waitFor('!Array.from(document.querySelectorAll("[role=status]")).some((e) => /Carregando/.test(e.textContent))', { label: 'fim do carregamento' });
const shot = async (page, vp, name) => {
  // Captura a página inteira (inclui seções abaixo da dobra no celular) para inspeção das evidências.
  const { data } = await page.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(path.join(OUT, `${vp.name}--${name}.png`), Buffer.from(data, 'base64'));
};
const evalBool = (page, expr) => page.evaluate(`Boolean(${expr})`);
const isDisabled = (page, text, within = 'document') => page.evaluate(`(() => {
  const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)});
  if (!b) throw new Error('botão ausente: ' + ${JSON.stringify(text)});
  return b.disabled;
})()`);
const hasButton = (page, text, within = 'document') => page.evaluate(`(() => {
  const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
  return [...root.querySelectorAll('button')].some((x) => x.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(text)});
})()`);
const checkByLabel = (page, text, within = 'document') => page.evaluate(`(() => {
  const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
  const l = [...root.querySelectorAll('label')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(text)}));
  const i = l && l.querySelector('input[type=checkbox]');
  if (!i) throw new Error('checkbox ausente: ' + ${JSON.stringify(text)});
  i.click();
  return true;
})()`);
const clickAria = (page, label) => page.evaluate(`(() => {
  const b = document.querySelector('[aria-label=${JSON.stringify(label)}]');
  if (!b || b.disabled) throw new Error('indisponível: ' + ${JSON.stringify(label)});
  b.click(); return true;
})()`);
const pageTextIncludes = async (page, s) => (await page.bodyText()).includes(s);
const rowTitles = (page) => page.evaluate(`[...document.querySelectorAll('.fl-row strong')].map((e) => e.textContent)`);
// Abre o card pela lista e espera o detalhe carregado (não apenas o contêiner, que existe durante "Carregando flow…").
const detailReady = (page) => page.waitFor('!!document.querySelector(".fl-detail h2") && !/Carregando flow/.test(document.querySelector("aside.fl-side").textContent)', { label: 'detalhe do flow carregado' });
const selectRow = async (page, title) => {
  await page.click('.fl-row', title, { exact: false, within: '.fl-main' });
  await detailReady(page);
};
const selectOptions = (page, labelText, within = '.fl-side') => page.evaluate(`(() => {
  const root = document.querySelector(${JSON.stringify(within)});
  const l = [...root.querySelectorAll('label')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(labelText)}));
  return [...l.querySelectorAll('option')].map((o) => ({ value: o.value, text: o.textContent, disabled: o.disabled }));
})()`);
const noHorizontalOverflow = (page) => page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1');
const EVIDENCE = [];
const record = (name, fixture) => EVIDENCE.push({ name, requests: fixture.requests.map((r) => ({ method: r.method, path: r.path, body: r.body ?? null })) });
process.on('exit', () => {
  if (EVIDENCE.length) writeFileSync(path.join(OUT, 'api-requests.json'), JSON.stringify(EVIDENCE, null, 2));
});

// ---------- Cenários ----------
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] abas, escopo e Novo flow abre formulário da aba correta`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedFlow({ title: 'Oportunidade sintética de lista' });
    const page = await openFlows(vp, fx);
    const tabs = await page.evaluate(`[...document.querySelectorAll('.fl-tabs[aria-label="Abas de Flows"] button')].map((b) => b.textContent)`);
    assert.deepEqual(tabs, ['Oportunidades', 'Processos', 'Minhas tarefas']);
    assert.equal(await evalBool(page, `document.querySelector('.fl-tabs button[aria-pressed=true]').textContent === 'Oportunidades'`), true);
    const scopes = (await selectOptions(page, 'Escopo', '.fl-filters')).map((o) => o.text);
    assert.deepEqual(scopes, ['Minhas', 'Equipe', 'Global']);
    await page.click('.fl-tabs button', 'Processos');
    await settle(page);
    await page.click('button', 'Novo flow');
    await page.waitFor('!!document.querySelector("#fl-create-title")', { label: 'formulário Novo flow' });
    assert.equal(await page.valueByLabel('Tipo', { within: '.fl-side' }), 'process', 'Novo flow na aba Processos deve nascer em Processo');
    assert.equal(await pageTextIncludes(page, 'Valor (R$)'), false, 'processo não tem campo de valor');
    await shot(page, vp, 'novo-flow-processo');
    await page.click('.fl-side button', 'Cancelar');
    await page.waitFor('!document.querySelector("#fl-create-title")');
    await page.click('button', 'Novo flow');
    await page.waitFor('!!document.querySelector("#fl-create-title")');
    assert.equal(await page.valueByLabel('Tipo', { within: '.fl-side' }), 'process');
    await page.setFieldByLabel('Tipo', 'opportunity', { within: '.fl-side' });
    assert.equal(await pageTextIncludes(page, 'Valor (R$)'), true, 'oportunidade com valor para Master');
    assert.equal(await noHorizontalOverflow(page), true, 'sem overflow horizontal');
    record(`${vp.name} abas`, fx);
    await page.close();
  });

  test(`[${vp.name}] criar oportunidade pelo formulário, persistir na API sintética e editar`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const page = await openFlows(vp, fx);
    await page.click('button', 'Novo flow');
    await page.waitFor('!!document.querySelector("#fl-create-title")');
    assert.equal(await page.valueByLabel('Modelo', { within: '.fl-side' }), 'd-opp');
    assert.equal(await isDisabled(page, 'Criar flow', '.fl-side'), true, 'Criar flow desabilitado com título vazio');
    await page.setFieldByLabel('Título', 'Oportunidade sintética UI', { within: '.fl-side' });
    await page.setFieldByLabel('Valor (R$)', '1500,00', { within: '.fl-side' });
    await page.setFieldByLabel('Previsão de fechamento', '2099-12-31', { within: '.fl-side' });
    await page.setFieldByLabel('Observações', 'Observação sintética de teste', { within: '.fl-side' });
    await shot(page, vp, 'criar-oportunidade-preenchida');
    await page.click('.fl-side button', 'Criar flow');
    await page.waitFor('!!document.querySelector(".fl-detail h2") && document.querySelector(".fl-detail h2").textContent === "Oportunidade sintética UI"', { label: 'detalhe criado' });
    const post = fx.requests.find((r) => r.method === 'POST' && r.path === '/api/flows');
    assert.ok(post, 'POST /api/flows deve ser enviado');
    assert.equal(post.body.kind, 'opportunity');
    assert.equal(post.body.definitionId, 'd-opp');
    assert.equal(post.body.valueCents, 150000, 'valor em centavos');
    assert.equal(post.body.expectedCloseOn, '2099-12-31');
    assert.equal(post.body.observations, 'Observação sintética de teste');
    assert.equal(post.body.responsibleUserId, undefined, 'responsável padrão não é enviado');
    const stored = fx.flows.find((f) => f.title === 'Oportunidade sintética UI');
    assert.ok(stored, 'flow persistido no fixture');
    assert.equal(stored.valueCents, 150000);
    assert.match(await page.bodyText(), /Qualificação · 25% · Aberta/);
    assert.match(await page.bodyText(), /R\$\s?1\.500,00/);
    await shot(page, vp, 'detalhe-criado');

    // Edição: valor inválido não chega à API.
    const before = fx.requests.filter((r) => r.method === 'PATCH').length;
    await page.setFieldByLabel('Valor (R$)', 'abc', { within: '.fl-side' });
    await page.click('.fl-side form button', 'Salvar dados');
    await page.waitFor('!!document.querySelector(".fl-side [role=alert]") && /Valor inválido/.test(document.querySelector(".fl-side [role=alert]").textContent)');
    assert.equal(fx.requests.filter((r) => r.method === 'PATCH').length, before, 'valor inválido não envia PATCH');

    await page.setFieldByLabel('Valor (R$)', '2000,50', { within: '.fl-side' });
    await page.setFieldByLabel('Título', 'Oportunidade sintética editada', { within: '.fl-side' });
    await page.setFieldByLabel('Observações', 'Observação revisada', { within: '.fl-side' });
    await page.click('.fl-side form button', 'Salvar dados');
    await page.waitFor('!!document.querySelector(".fl-side .notice.ok") && /Dados salvos/.test(document.querySelector(".fl-side .notice.ok").textContent)', { label: 'dados salvos' });
    const patch = fx.requests.filter((r) => r.method === 'PATCH').at(-1);
    assert.equal(patch.body.expectedVersion, 1, 'PATCH envia a versão lida');
    assert.equal(patch.body.valueCents, 200050);
    assert.equal(fx.flows.find((f) => f.id === stored.id).version, 2);
    await page.waitFor('/versão 2/.test(document.body.textContent)', { label: 'card recarregado após edição' });
    assert.equal(await page.evaluate(`document.querySelector('.fl-detail h2').textContent`), 'Oportunidade sintética editada');
    await page.waitFor('/Dados alterados/.test(document.body.textContent)', { label: 'linha do tempo mostra a edição' });
    assert.equal(await noHorizontalOverflow(page), true, 'sem overflow horizontal');
    await shot(page, vp, 'editado');
    record(`${vp.name} criar-editar`, fx);
    await page.close();
  });

  test(`[${vp.name}] checklist bloqueia a etapa, completa, move e encerra com motivo`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const flow = fx.seedFlow({ title: 'Oportunidade sintética checklist', valueCents: 50000 });
    const page = await openFlows(vp, fx);
    await selectRow(page, 'Oportunidade sintética checklist');
    await page.waitFor('!!document.querySelector(".fl-detail")');
    assert.match(await page.bodyText(), /2 item\(ns\) pendente\(s\)/);
    await page.setFieldByLabel('Nova etapa', 's-prop', { within: '.fl-side' });
    assert.equal(await isDisabled(page, 'Mover para etapa', '.fl-side'), true, 'mover bloqueado com checklist pendente');
    assert.match(await page.bodyText(), /Conclua os 2 item\(ns\) pendente\(s\)/);
    await shot(page, vp, 'checklist-bloqueado');

    await clickAria(page, 'Concluir item Checklist sintético um');
    await page.waitFor('!!document.querySelector("[aria-label=\\"Concluir item Checklist sintético dois\\"]")');
    await clickAria(page, 'Concluir item Checklist sintético dois');
    await page.waitFor('/Todos os itens padrão estão concluídos/.test(document.body.textContent)', { label: 'checklist concluído' });
    assert.equal(flow.done.size, 2);
    assert.equal(await isDisabled(page, 'Mover para etapa', '.fl-side'), false, 'move liberado após checklist');

    // Reabrir um item volta a bloquear.
    await clickAria(page, 'Reabrir item Checklist sintético dois');
    await page.waitFor('/1 item\\(ns\\) pendente/.test(document.body.textContent)');
    await clickAria(page, 'Concluir item Checklist sintético dois');
    await page.waitFor('/Todos os itens padrão estão concluídos/.test(document.body.textContent)');

    await page.setFieldByLabel('Nova etapa', 's-prop', { within: '.fl-side' });
    await page.click('.fl-side form button', 'Mover para etapa');
    await page.waitFor('/Etapa movida/.test(document.body.textContent)', { label: 'etapa movida' });
    assert.equal(fx.flows.find((f) => f.id === flow.id).stageId, 's-prop');
    await page.waitFor('/Proposta · 50% · Aberta/.test(document.body.textContent)', { label: 'etapa atualizada no detalhe' });
    assert.match(await page.bodyText(), /Proposta · 50% · Aberta/);

    // Perdido exige motivo; botão só habilita após escolher.
    await page.setFieldByLabel('Nova etapa', 's-lost', { within: '.fl-side' });
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), true, 'encerrar exige motivo');
    const reasons = (await selectOptions(page, 'Motivo de perda', '.fl-side')).map((o) => o.value);
    assert.deepEqual(reasons, ['', 'rl-1'], 'apenas motivos de perda ativos');
    await page.setFieldByLabel('Motivo de perda', 'rl-1', { within: '.fl-side' });
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), false);
    await page.click('.fl-side form button', 'Encerrar flow nesta etapa');
    await page.waitFor('/Flow encerrado \\(Perdido\\)/.test(document.body.textContent)', { label: 'encerrado' });
    const move = fx.requests.filter((r) => r.path.endsWith('/move')).at(-1);
    assert.equal(move.body.closeReasonId, 'rl-1');
    assert.equal(move.body.stageId, 's-lost');
    assert.equal(fx.flows.find((f) => f.id === flow.id).status, 'lost');
    assert.equal(await hasButton(page, 'Salvar dados'), false, 'encerrado não edita');
    assert.equal(await hasButton(page, 'Mover para etapa'), false, 'encerrado não move');
    assert.equal(await noHorizontalOverflow(page), true, 'sem overflow horizontal');
    await shot(page, vp, 'encerrado-perdido');
    record(`${vp.name} checklist-encerramento`, fx);
    await page.close();
  });

  test(`[${vp.name}] conflito 409 mostra erro, não registra sucesso e recupera após recarregar`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const flow = fx.seedFlow({ title: 'Oportunidade sintética conflito', stageId: 's-prop' });
    const page = await openFlows(vp, fx);
    await selectRow(page, 'Oportunidade sintética conflito');
    await page.waitFor('!!document.querySelector(".fl-detail")');
    await page.setFieldByLabel('Nova etapa', 's-neg', { within: '.fl-side' });
    // Outra operação altera o flow depois que a tela leu a versão 1.
    flow.version += 1;
    flow.observations = 'Alteração feita por outra operação';
    await page.click('.fl-side form button', 'Mover para etapa');
    await page.waitFor('!!document.querySelector(".fl-side [role=alert]")', { label: 'erro de conflito' });
    const alert = await page.text('.fl-side [role=alert]');
    assert.match(alert, /alterado por outra operação/);
    assert.equal(await hasButton(page, 'Recarregar card', '.fl-side'), true, 'oferece recarregar');
    assert.equal(/Etapa movida/.test(await page.bodyText()), false, 'sem falso sucesso');
    assert.equal(flow.stageId, 's-prop', 'servidor não trocou a etapa');
    assert.equal(fx.requests.filter((r) => r.path.endsWith('/move')).at(-1).body.expectedVersion, 1);
    await shot(page, vp, 'conflito-409');

    await page.click('.fl-side button', 'Recarregar card');
    await page.waitFor('/versão 2/.test(document.body.textContent)', { label: 'card recarregado' });
    assert.match(await page.bodyText(), /Proposta · 50% · Aberta/, 'etapa continua a do servidor');
    assert.equal(await page.valueByLabel('Nova etapa', { within: '.fl-side' }), 's-neg', 'destino escolhido é preservado para revisão');
    await page.click('.fl-side form button', 'Mover para etapa');
    await page.waitFor('/Etapa movida/.test(document.body.textContent)', { label: 'movido após recuperação' });
    assert.equal(fx.requests.filter((r) => r.path.endsWith('/move')).at(-1).body.expectedVersion, 2);
    assert.equal(flow.stageId, 's-neg');
    await page.waitFor('/Negociação · 75% · Aberta/.test(document.body.textContent)', { label: 'etapa atualizada após movimentação' });
    record(`${vp.name} conflito-409`, fx);
    await page.close();
  });

  test(`[${vp.name}] processo: encerrar com pendência, cancelar e oportunidade cancelada sem bypass`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const proc = fx.seedFlow({ kind: 'process', title: 'Processo sintético pendente' });
    const cancelProc = fx.seedFlow({ kind: 'process', title: 'Processo sintético cancelar' });
    const oppCancel = fx.seedFlow({ title: 'Oportunidade sintética cancelar' });
    const page = await openFlows(vp, fx, { tab: 'Processos' });
    await selectRow(page, 'Processo sintético pendente');
    await page.waitFor('!!document.querySelector(".fl-detail")');
    await page.setFieldByLabel('Nova etapa', 'p-fin', { within: '.fl-side' });
    assert.equal(await pageTextIncludes(page, 'Finalizar com pendência'), true, 'checkbox de pendência para processo finalizado');
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), true, 'trava sem pendência');
    await checkByLabel(page, 'Finalizar com pendência', '.fl-side');
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), false, 'com pendência a trava é dispensada');
    await page.click('.fl-side form button', 'Encerrar flow nesta etapa');
    await page.waitFor('/Finalizado com pendência/.test(document.body.textContent)', { label: 'finalizado com pendência' });
    const pmove = fx.requests.filter((r) => r.path.endsWith('/move')).at(-1);
    assert.equal(pmove.body.closeWithPending, true);
    assert.ok(fx.events.get(proc.id).some((e) => e.eventType === 'checklist_bypassed'), 'linha do tempo registra dispensa');
    await shot(page, vp, 'processo-finalizado-pendencia');

    await selectRow(page, 'Processo sintético cancelar');
    await page.setFieldByLabel('Nova etapa', 'p-canc', { within: '.fl-side' });
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), true, 'cancelamento exige motivo');
    assert.equal(await pageTextIncludes(page, 'Finalizar com pendência'), false, 'sem checkbox de pendência para cancelar');
    await page.setFieldByLabel('Motivo de cancelamento', 'rc-1', { within: '.fl-side' });
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), false, 'processo cancelado dispensa checklist');
    await page.click('.fl-side form button', 'Encerrar flow nesta etapa');
    await page.waitFor('/Flow encerrado \\(Cancelado\\)/.test(document.body.textContent)', { label: 'processo cancelado' });
    assert.equal(fx.flows.find((f) => f.id === cancelProc.id).status, 'cancelled');

    // Oportunidade cancelada não tem bypass: checklist pendente bloqueia.
    await page.click('.fl-tabs button', 'Oportunidades');
    await settle(page);
    await selectRow(page, 'Oportunidade sintética cancelar');
    await page.waitFor('!!document.querySelector(".fl-detail")');
    await page.setFieldByLabel('Nova etapa', 's-canc', { within: '.fl-side' });
    await page.setFieldByLabel('Motivo de cancelamento', 'rc-1', { within: '.fl-side' });
    assert.equal(await isDisabled(page, 'Encerrar flow nesta etapa', '.fl-side'), true, 'oportunidade cancelada exige checklist concluído');
    assert.match(await page.bodyText(), /Conclua os 2 item\(ns\) pendente\(s\)/);
    assert.equal(oppCancel.status, 'open');
    assert.equal(await noHorizontalOverflow(page), true, 'sem overflow horizontal');
    record(`${vp.name} processo`, fx);
    await page.close();
  });

  test(`[${vp.name}] checklist: leitura sem permissão, reabrir item concluído e sem flow.move`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const flow = fx.seedFlow({ title: 'Oportunidade sintética negociação', stageId: 's-neg' });
    flow.done.add('c-3');
    const page = await openFlows(vp, fx);
    await selectRow(page, 'Oportunidade sintética negociação');
    await page.waitFor('!!document.querySelector(".fl-detail")');
    assert.match(await page.bodyText(), /Todos os itens padrão estão concluídos/);
    await clickAria(page, 'Reabrir item Checklist sintético três');
    await page.waitFor('/Item reaberto/.test(document.body.textContent)');
    assert.equal(flow.done.has('c-3'), false, 'servidor reabriu o item');
    record(`${vp.name} checklist-reabrir`, fx);
    await page.close();

    const ro = new FlowsFixture(PERSONA.readonly);
    ro.seedFlow({ title: 'Oportunidade sintética somente leitura', stageId: 's-qual', responsibleUserId: R_ID });
    const page2 = await openFlows(vp, ro);
    await selectRow(page2, 'Oportunidade sintética somente leitura');
    await page2.waitFor('!!document.querySelector(".fl-detail")');
    assert.equal(await hasButton(page2, 'Concluir'), false, 'sem flow.move não conclui item');
    assert.equal(await hasButton(page2, 'Mover para etapa'), false);
    assert.match(await page2.bodyText(), /Sem permissão para alterar o checklist/);
    assert.match(await page2.bodyText(), /Sem permissão para movimentar/);
    assert.match(await page2.bodyText(), /Sem permissão para editar os dados/);
    assert.equal(await noHorizontalOverflow(page2), true, 'sem overflow horizontal');
    record(`${vp.name} somente-leitura`, ro);
    await page2.close();
  });

  test(`[${vp.name}] escopos mine/group/global, valor oculto sem flow.value.view e sem overflow`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedFlow({ title: 'Flow sintético meu', valueCents: 90000 });
    fx.seedFlow({ title: 'Flow sintético de B', responsibleUserId: B_ID, valueCents: 120000 });
    const page = await openFlows(vp, fx);
    assert.deepEqual(await rowTitles(page), ['Flow sintético meu']);
    await page.setFieldByLabel('Escopo', 'group', { within: '.fl-filters' });
    await settle(page);
    assert.deepEqual((await rowTitles(page)).sort(), ['Flow sintético de B', 'Flow sintético meu'].sort());
    await page.setFieldByLabel('Escopo', 'global', { within: '.fl-filters' });
    await settle(page);
    assert.equal((await rowTitles(page)).length, 2);
    assert.match(await page.bodyText(), /R\$\s?900,00/, 'Master vê valor');
    await shot(page, vp, 'escopo-global');
    record(`${vp.name} escopo-master`, fx);
    await page.close();

    const ag = new FlowsFixture(PERSONA.agent);
    ag.seedFlow({ title: 'Flow sintético do agente', responsibleUserId: R_ID, valueCents: 90000 });
    ag.seedFlow({ title: 'Flow sintético de outro', responsibleUserId: B_ID, valueCents: 120000 });
    const page2 = await openFlows(vp, ag);
    assert.deepEqual((await selectOptions(page2, 'Escopo', '.fl-filters')).map((o) => o.text), ['Minhas']);
    assert.deepEqual(await rowTitles(page2), ['Flow sintético do agente']);
    assert.equal(await pageTextIncludes(page2, 'R$'), false, 'sem flow.value.view não há valor em texto');
    assert.equal(await pageTextIncludes(page2, 'Valor'), false, 'sem flow.value.view não há rótulo de valor');
    assert.equal(await page2.evaluate(`!!document.querySelector('.fl-filters select[disabled]')`), true, 'filtro de tag sem catálogo fica desabilitado');
    await page2.click('.fl-tabs button', 'Processos');
    await settle(page2);
    await page2.click('button', 'Novo flow');
    await page2.waitFor('!!document.querySelector("#fl-create-title")');
    assert.equal(await pageTextIncludes(page2, 'Valor (R$)'), false, 'formulário sem valor');
    assert.match(await page2.bodyText(), /O flow nasce com você como responsável/);
    assert.equal(await noHorizontalOverflow(page2), true, 'sem overflow horizontal');
    await shot(page2, vp, 'agente-sem-valor');
    record(`${vp.name} escopo-agente`, ag);
    await page2.close();
  });

  test(`[${vp.name}] Minhas tarefas: criar, concluir, reabrir, visualizar em cards, lista e calendário`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedTask({ title: 'Tarefa sintética de B', assigneeUserId: B_ID, createdByUserId: B_ID, dueAt: '2099-12-31T10:00:00.000Z' });
    const page = await openFlows(vp, fx, { tab: 'Minhas tarefas' });
    await page.waitFor('!!document.querySelector("#fl-tasks-title")');
    assert.equal(await page.evaluate(`document.querySelector('.fl-form-inline button.primary').disabled`), true, 'criar tarefa exige título e prazo');
    await page.setFieldByLabel('Título', 'Tarefa sintética UI', { within: 'form.fl-form-inline' });
    await page.setFieldByLabel('Prazo (data e hora local)', '2099-12-30T09:30', { within: 'form.fl-form-inline' });
    await page.setFieldByLabel('Tipo', 'E-mail', { within: 'form.fl-form-inline' });
    await page.setFieldByLabel('Atribuir a', B_ID, { within: 'form.fl-form-inline' });
    await page.click('.fl-form-inline button', 'Criar tarefa');
    await page.waitFor('/Tarefa criada/.test(document.body.textContent)', { label: 'tarefa criada' });
    const post = fx.requests.filter((r) => r.path === '/api/flow-tasks' && r.method === 'POST').at(-1);
    assert.equal(post.body.activityType, 'E-mail');
    assert.equal(post.body.assigneeUserId, B_ID);
    assert.ok(post.body.dueAt.endsWith('Z'), 'prazo enviado em ISO com fuso');
    assert.equal(fx.tasks.find((t) => t.title === 'Tarefa sintética UI').assigneeUserId, B_ID);
    // Atribuída a outra pessoa: não aparece em "Atribuídas a mim", mas aparece em "Criadas por mim".
    assert.equal((await page.bodyText()).includes('Tarefa sintética UI'), false);
    await page.setFieldByLabel('Lista', 'created', { within: '.fl-filters' });
    await page.waitFor('/Tarefa sintética UI/.test(document.body.textContent)', { label: 'criadas por mim' });
    await shot(page, vp, 'tarefas-criadas-por-mim');

    // Tarefa própria: criar, concluir, reabrir.
    await page.setFieldByLabel('Lista', 'assigned', { within: '.fl-filters' });
    await page.waitFor('!!document.querySelector(".fl-task-cards, .fl-task-list, .fl-calendar-wrap") || /Nenhuma tarefa/.test(document.body.textContent)');
    await page.setFieldByLabel('Título', 'Tarefa sintética própria', { within: 'form.fl-form-inline' });
    await page.setFieldByLabel('Prazo (data e hora local)', '2099-12-29T14:00', { within: 'form.fl-form-inline' });
    await page.setFieldByLabel('Atribuir a', ME_ID, { within: 'form.fl-form-inline' });
    await page.click('.fl-form-inline button', 'Criar tarefa');
    await page.waitFor('/Tarefa sintética própria/.test(document.body.textContent)', { label: 'tarefa própria' });
    await page.click('.fl-task-cards button', 'Concluir');
    await page.waitFor('/Tarefa concluída/.test(document.body.textContent)', { label: 'concluída' });
    assert.equal(fx.tasks.find((t) => t.title === 'Tarefa sintética própria').status, 'done');
    await page.setFieldByLabel('Status', 'all', { within: '.fl-filters' });
    await page.waitFor('/Reabrir/.test(document.body.textContent)');
    await page.click('.fl-task-cards button', 'Reabrir');
    await page.waitFor('/Tarefa reaberta/.test(document.body.textContent)', { label: 'reaberta' });
    assert.equal(fx.tasks.find((t) => t.title === 'Tarefa sintética própria').status, 'open');

    await page.click('.fl-task-views button', 'Lista');
    await page.waitFor('!!document.querySelector(".fl-task-list")');
    assert.equal(await noHorizontalOverflow(page), true, 'lista de tarefas sem overflow');
    await shot(page, vp, 'tarefas-lista');
    await page.click('.fl-task-views button', 'Calendário');
    await page.waitFor('!!document.querySelector(".fl-calendar-wrap")');
    assert.equal(await noHorizontalOverflow(page), true, 'calendário sem overflow da página');
    await shot(page, vp, 'tarefas-calendario');
    await page.click('.fl-task-views button', 'Cards');
    record(`${vp.name} tarefas`, fx);
    await page.close();
  });

  test(`[${vp.name}] tarefas somente leitura para quem não gerencia tarefas`, async () => {
    const ro = new FlowsFixture(PERSONA.readonly);
    ro.seedTask({ title: 'Tarefa sintética somente leitura', assigneeUserId: R_ID, dueAt: '2099-12-31T10:00:00.000Z' });
    const page = await openFlows(vp, ro, { tab: 'Minhas tarefas' });
    await page.waitFor('/Visualização somente leitura/.test(document.body.textContent)');
    assert.equal(await pageTextIncludes(page, 'Criar tarefa'), false);
    // O botão pode aparecer, mas precisa estar desabilitado sem flow.task.manage.
    if (await hasButton(page, 'Concluir')) assert.equal(await isDisabled(page, 'Concluir'), true, 'Concluir desabilitado sem flow.task.manage');
    assert.equal(await pageTextIncludes(page, 'Criar tarefa'), false);
    record(`${vp.name} tarefas-leitura`, ro);
    await page.close();
  });

  test(`[${vp.name}] estados de carregamento, vazio, erro e nova tentativa`, async () => {
    // Carregamento: a resposta da lista fica retida até liberar o bloqueio.
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedFlow({ title: 'Flow sintético de retry' });
    const gate = fx.gateNext({ method: 'GET', exact: '/api/flows' });
    const page = await openFlows(vp, fx, { waitSettled: false });
    await page.waitFor('/Carregando/.test(document.body.textContent)', { label: 'estado de carregamento' });
    assert.equal(await pageTextIncludes(page, 'Nenhum flow encontrado'), false, 'não mostra vazio durante o carregamento');
    await shot(page, vp, 'lista-carregando');
    gate.release();
    await settle(page);
    assert.ok((await rowTitles(page)).includes('Flow sintético de retry'), 'lista carrega após a resposta');

    // Erro na lista com nova tentativa (filtro de escopo dispara nova consulta).
    // Linhas de outro filtro não podem continuar visíveis sob uma mensagem de erro.
    fx.seedFlow({ title: 'Flow sintético só do grupo', responsibleUserId: B_ID });
    fx.failNext({ method: 'GET', exact: '/api/flows' });
    await page.setFieldByLabel('Escopo', 'group', { within: '.fl-filters' });
    await page.waitFor('!!document.querySelector(".fl-main .notice.error")', { label: 'erro de lista' });
    assert.match(await page.text('.fl-main .notice.error'), /Não foi possível carregar os flows/);
    assert.deepEqual(await rowTitles(page), [], 'após erro, a lista não mantém linhas de consulta anterior');
    await shot(page, vp, 'lista-erro');
    await page.click('.fl-main .notice.error button', 'Tentar novamente');
    await page.waitFor('!document.querySelector(".fl-main .notice.error")', { label: 'erro removido' });
    await settle(page);
    assert.ok((await rowTitles(page)).includes('Flow sintético de retry'), 'nova tentativa carrega a lista');
    record(`${vp.name} lista-estados`, fx);
    await page.close();

    // Vazio: agente sem flows próprios.
    const empty = new FlowsFixture(PERSONA.agent);
    const page2 = await openFlows(vp, empty);
    await page2.waitFor('/Nenhum flow encontrado/.test(document.body.textContent)', { label: 'estado vazio' });
    assert.equal(await page2.evaluate(`document.querySelectorAll('.fl-row').length`), 0);
    await shot(page2, vp, 'lista-vazia');
    await page2.close();

    // Erro no detalhe com nova tentativa, e erro isolado na linha do tempo.
    const fx3 = new FlowsFixture(PERSONA.master);
    const target = fx3.seedFlow({ title: 'Flow sintético detalhe com erro' });
    fx3.failNext({ method: 'GET', exact: `/api/flows/${target.id}` });
    const page3 = await openFlows(vp, fx3);
    await page3.click('.fl-row', 'Flow sintético detalhe com erro', { exact: false, within: '.fl-main' });
    await page3.waitFor('!!document.querySelector(".fl-detail .notice.error")', { label: 'erro de detalhe' });
    assert.match(await page3.bodyText(), /Não foi possível carregar o flow/);
    await page3.click('.fl-detail .notice.error button', 'Tentar novamente');
    await page3.waitFor('!!document.querySelector(".fl-detail h2")', { label: 'detalhe recarregado' });
    assert.equal(await page3.evaluate(`document.querySelector('.fl-detail h2').textContent`), 'Flow sintético detalhe com erro');
    fx3.failNext({ method: 'GET', exact: `/api/flows/${target.id}/timeline` });
    await page3.click('.fl-detail button', 'Fechar');
    await selectRow(page3, 'Flow sintético detalhe com erro');
    await page3.waitFor('!!document.querySelector(".fl-tl-retry, .fl-sec .notice.error")', { label: 'erro da linha do tempo' });
    assert.match(await page3.bodyText(), /Não foi possível carregar a linha do tempo/);
    await page3.click('.fl-sec .notice.error button', 'Tentar novamente');
    await page3.waitFor('!!document.querySelector(".fl-tl") && !document.querySelector(".fl-sec .notice.error")', { label: 'linha do tempo recarregada' });
    assert.equal(await noHorizontalOverflow(page3), true, 'sem overflow horizontal');
    record(`${vp.name} detalhe-estados`, fx3);
    await page3.close();
  });

  test(`[${vp.name}] quadro por etapas e configuração restrita a flow.config.manage`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedFlow({ title: 'Flow sintético no quadro', stageId: 's-prop' });
    const page = await openFlows(vp, fx);
    await page.setFieldByLabel('Modelo', 'd-opp', { within: '.fl-filters' });
    await page.click('.fl-tabs button', 'Quadro por etapas');
    await page.waitFor('!!document.querySelector(".fl-board .fl-card") && !document.querySelector(".fl-board-wrap .notice.error")', { label: 'quadro carregado' });
    assert.match(await page.bodyText(), /Proposta/);
    assert.match(await page.bodyText(), /Flow sintético no quadro/);
    await shot(page, vp, 'quadro');
    assert.equal(await noHorizontalOverflow(page), true, 'quadro não estoura a página (rolagem interna)');
    await page.click('.fl-head-actions button', 'Configuração');
    await page.waitFor('!!document.querySelector(".fl-config")');
    assert.match(await page.bodyText(), /Motivos de encerramento/);
    await page.setFieldByLabel('Nome do motivo (3 a 80)', 'Motivo sintético de UI', { within: '.fl-config' });
    await page.click('.fl-config button', 'Criar motivo');
    await page.waitFor('/Motivo criado/.test(document.body.textContent)', { label: 'motivo criado' });
    const reasonPost = fx.requests.find((r) => r.method === 'POST' && r.path === '/api/flow-close-reasons');
    assert.deepEqual({ kind: reasonPost.body.kind, name: reasonPost.body.name }, { kind: 'loss', name: 'Motivo sintético de UI' });
    assert.equal(fx.config.closeReasons.some((r) => r.name === 'Motivo sintético de UI'), true);
    record(`${vp.name} quadro-config`, fx);
    await page.close();

    const ag = new FlowsFixture(PERSONA.agent);
    const page2 = await openFlows(vp, ag);
    assert.equal(await hasButton(page2, 'Configuração', '.fl-head-actions'), false, 'agente sem flow.config.manage não vê Configuração');
    await page2.close();
  });
}

// ---------- Follow-up: dados obsoletos em Quadro e Linha do tempo quando a consulta atual falha ----------
for (const vp of VIEWPORTS) {
  test(`[${vp.name}] quadro: falha da consulta atual descarta cartões e totais anteriores, e a nova tentativa recupera`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedFlow({ title: 'Quadro sintético um', stageId: 's-prop' });
    fx.seedFlow({ title: 'Quadro sintético dois', stageId: 's-prop' });
    for (let i = 0; i < 99; i += 1) fx.seedFlow({ title: `Quadro sintético extra ${i + 1}`, stageId: 's-prop' });
    const page = await openFlows(vp, fx);
    await page.setFieldByLabel('Modelo', 'd-opp', { within: '.fl-filters' });
    await page.click('.fl-tabs button', 'Quadro por etapas');
    await page.waitFor('document.querySelectorAll(".fl-board .fl-card").length === 100', { label: 'quadro com dados prévios e limite excedido' });
    assert.match(await page.bodyText(), /101 em aberto/);
    assert.match(await page.bodyText(), /O quadro mostra até 100 flows abertos/);

    // A próxima consulta de resumo falha ao trocar o escopo.
    fx.failNext({ method: 'GET', exact: '/api/flows/summary' });
    await page.setFieldByLabel('Escopo', 'group', { within: '.fl-filters' });
    await page.waitFor('!!document.querySelector("section.fl-board-wrap .notice.error")', { label: 'erro do quadro' });
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-board .fl-card").length`), 0, 'nenhum cartão anterior');
    const body = await page.bodyText();
    assert.equal(body.includes('Quadro sintético um'), false, 'título anterior não aparece');
    assert.equal(body.includes('Quadro sintético dois'), false, 'título anterior não aparece');
    assert.match(body, /Contagem indisponível/, 'não apresenta total como zero quando a consulta falha');
    assert.doesNotMatch(body, /\b0 em aberto|\b0 flows|Nenhum flow nesta etapa\./, 'não afirma zero flows quando a consulta falha');
    assert.equal(await page.evaluate(`document.querySelectorAll('.fl-col[aria-label$="contagem indisponível"]').length`), 6, 'etapas informam que a contagem não está disponível');
    assert.equal(await hasButton(page, 'Tentar novamente', 'section.fl-board-wrap'), true, 'retry visível');
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-board .fl-col-list li").length`), 0);
    await shot(page, vp, 'quadro-erro-sem-dados-anteriores');

    await page.click('section.fl-board-wrap .notice.error button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".fl-board .fl-card").length === 100', { label: 'quadro recuperado' });
    assert.match(await page.bodyText(), /101 em aberto/, 'retry restaura a contagem do quadro');
    assert.match(await page.bodyText(), /O quadro mostra até 100 flows abertos/);
    assert.equal(await evalBool(page, `!document.querySelector("section.fl-board-wrap .notice.error")`), true);
    assert.equal(await noHorizontalOverflow(page), true, 'sem overflow horizontal');
    record(`${vp.name} quadro-erro-retry`, fx);
    await page.close();
  });

  test(`[${vp.name}] quadro: resposta atrasada de um filtro antigo não sobrescreve o filtro atual`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    fx.seedFlow({ title: 'Quadro sintético meu', stageId: 's-prop' });
    fx.seedFlow({ title: 'Quadro sintético de B', stageId: 's-prop', responsibleUserId: B_ID });
    const page = await openFlows(vp, fx);
    await page.setFieldByLabel('Modelo', 'd-opp', { within: '.fl-filters' });
    await page.click('.fl-tabs button', 'Quadro por etapas');
    await page.waitFor('document.querySelectorAll(".fl-board .fl-card").length === 1', { label: 'quadro inicial (minhas)' });

    // A consulta do escopo Equipe fica retida; antes dela, o usuário volta para Minhas e recebe a resposta atual.
    const late = fx.gateNext({ method: 'GET', exact: '/api/flows/summary' });
    await page.setFieldByLabel('Escopo', 'group', { within: '.fl-filters' });
    await page.setFieldByLabel('Escopo', 'mine', { within: '.fl-filters' });
    await page.waitFor('document.querySelectorAll(".fl-board .fl-card").length === 1 && /Quadro sintético meu/.test(document.querySelector(".fl-board").textContent)', { label: 'filtro atual' });
    late.release();
    await settle(page);
    await new Promise((r) => setTimeout(r, 150));
    const body = await page.bodyText();
    assert.equal(body.includes('Quadro sintético de B'), false, 'resposta atrasada do escopo Equipe não entra no quadro atual');
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-board .fl-card").length`), 1);
    record(`${vp.name} quadro-race`, fx);
    await page.close();
  });

  test(`[${vp.name}] linha do tempo: falha após recarga descarta eventos anteriores e a nova tentativa recupera`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const flow = fx.seedFlow({ title: 'Linha sintética', valueCents: null });
    const page = await openFlows(vp, fx);
    await selectRow(page, 'Linha sintética');
    await page.waitFor('document.querySelectorAll(".fl-tl li").length === 1', { label: 'linha do tempo inicial' });
    assert.match(await page.bodyText(), /Flow criado/);

    // A recarga após a edição falha somente na linha do tempo.
    fx.failNext({ method: 'GET', exact: `/api/flows/${flow.id}/timeline` });
    await page.setFieldByLabel('Título', 'Linha sintética editada', { within: '.fl-side' });
    await page.click('.fl-side form button', 'Salvar dados');
    await page.waitFor('!!document.querySelector(".fl-sec .notice.error")', { label: 'erro da linha do tempo' });
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-tl li").length`), 0, 'eventos anteriores não ficam visíveis');
    const body = await page.bodyText();
    assert.equal(body.includes('Flow criado'), false, 'evento antigo não aparece sob o erro');
    assert.match(body, /Não foi possível carregar a linha do tempo/);
    assert.equal(await hasButton(page, 'Tentar novamente', 'section.fl-sec:has(h3[id^="fl-tl-"])'), true, 'retry visível');
    assert.equal(await page.evaluate(`!!document.querySelector(".fl-tl")`), false);
    await shot(page, vp, 'linha-erro-sem-eventos-anteriores');

    await page.click('section.fl-sec:has(h3[id^="fl-tl-"]) .notice.error button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".fl-tl li").length === 2 && !document.querySelector(".fl-sec .notice.error")', { label: 'linha do tempo recuperada' });
    assert.match(await page.bodyText(), /Dados alterados/);
    assert.match(await page.bodyText(), /Flow criado/);
    assert.equal(await noHorizontalOverflow(page), true, 'sem overflow horizontal');
    record(`${vp.name} timeline-erro-retry`, fx);
    await page.close();
  });

  test(`[${vp.name}] linha do tempo: resposta atrasada de outro flow não aparece no detalhe atual`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const a = fx.seedFlow({ title: 'Linha sintética A' });
    fx.event(a, 'edited', { changedFields: ['title'] });
    fx.seedFlow({ title: 'Linha sintética B' });
    const late = fx.gateNext({ method: 'GET', exact: `/api/flows/${a.id}/timeline` });
    const page = await openFlows(vp, fx);
    await selectRow(page, 'Linha sintética A');
    await page.waitFor('/Linha do tempo/.test(document.body.textContent)');
    await selectRow(page, 'Linha sintética B');
    await page.waitFor('document.querySelectorAll(".fl-tl li").length === 1', { label: 'linha do tempo de B' });
    late.release();
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-tl li").length`), 1, 'somente eventos de B');
    assert.equal(await pageTextIncludes(page, 'Dados alterados'), false, 'evento de A não aparece no detalhe de B');
    assert.equal(await page.evaluate(`document.querySelector("aside.fl-side h2")?.textContent`), 'Linha sintética B');
    record(`${vp.name} timeline-race`, fx);
    await page.close();
  });

  test(`[${vp.name}] linha do tempo: falha ao trocar flow ou página limpa eventos e hasMore`, async () => {
    const fx = new FlowsFixture(PERSONA.master);
    const first = fx.seedFlow({ title: 'Flow anterior da linha sintética' });
    fx.event(first, 'edited', { changedFields: ['title'] });
    const second = fx.seedFlow({ title: 'Flow atual da linha sintética' });
    for (let i = 0; i < 25; i += 1) fx.event(second, 'edited', { changedFields: ['title'] });
    const page = await openFlows(vp, fx);
    await selectRow(page, 'Flow anterior da linha sintética');
    await page.waitFor('document.querySelectorAll(".fl-tl li").length === 2', { label: 'eventos anteriores carregados' });

    fx.failNext({ method: 'GET', exact: `/api/flows/${second.id}/timeline` });
    await selectRow(page, 'Flow atual da linha sintética');
    await page.waitFor('!!document.querySelector(".fl-sec .notice.error")', { label: 'falha ao trocar flow' });
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-tl li").length`), 0, 'flowId atual com erro não mantém eventos do flow anterior');
    assert.equal(await pageTextIncludes(page, 'Dados alterados'), false, 'eventos anteriores não aparecem');
    assert.equal(await hasButton(page, 'Tentar novamente', 'section.fl-sec:has(h3[id^="fl-tl-"])'), true);
    await page.click('section.fl-sec:has(h3[id^="fl-tl-"]) .notice.error button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".fl-tl li").length === 25 && !document.querySelector(".fl-sec .notice.error")', { label: 'linha atual recarregada' });
    assert.equal(await page.evaluate(`!!document.querySelector('section.fl-sec:has(h3[id^="fl-tl-"]) button')`), true, 'mais eventos disponíveis');

    fx.failNext({ method: 'GET', exact: `/api/flows/${second.id}/timeline` });
    await page.click('section.fl-sec:has(h3[id^="fl-tl-"]) button', 'Carregar mais eventos');
    await page.waitFor('!!document.querySelector(".fl-sec .notice.error")', { label: 'falha ao carregar página seguinte' });
    assert.equal(await page.evaluate(`document.querySelectorAll(".fl-tl li").length`), 0, 'falha da página atual limpa linhas anteriores');
    assert.equal(await pageTextIncludes(page, 'Flow criado'), false, 'linha anterior não aparece após falha de página');
    assert.equal(await page.evaluate(`document.querySelectorAll('section.fl-sec:has(h3[id^="fl-tl-"]) button').length`), 1, 'botão restante é somente retry; hasMore foi limpo');
    await page.click('section.fl-sec:has(h3[id^="fl-tl-"]) .notice.error button', 'Tentar novamente');
    await page.waitFor('document.querySelectorAll(".fl-tl li").length === 26 && !document.querySelector(".fl-sec .notice.error")', { label: 'retry da página' });
    record(`${vp.name} timeline-flow-pagina-erro`, fx);
    await page.close();
  });
}
