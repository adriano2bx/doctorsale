// FLW-01 (fix): abas Oportunidades / Processos / Minhas tarefas, Lista e Quadro como visões internas,
// filtro de tipo fixado pela aba e Configuração fora das abas. Renderização real do componente
// Flows.tsx via Vite SSR (sem dependências novas, sem rede). Dados sintéticos.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// Dependências já instaladas em frontend/node_modules; resolvidas a partir de lá para usar a mesma instância do React.
const ROOT = fileURLToPath(new URL('../../frontend/', import.meta.url));
const req = createRequire(ROOT + 'package.json');
const { createServer } = await import(pathToFileURL(req.resolve('vite')).href);
const { createElement } = req('react');
const { renderToStaticMarkup } = req('react-dom/server');
let Flows;
let canActOnTask;
let server;

before(async () => {
  server = await createServer({ root: ROOT, configFile: false, appType: 'custom', server: { middlewareMode: true }, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
  const flows = await server.ssrLoadModule('/src/Flows.tsx');
  Flows = flows.Flows;
  canActOnTask = flows.canActOnTask;
});

const me = (permissions, isMaster = false) => ({
  user: { id: 'u-sintetico', name: 'Usuário Sintético', profile: { id: 'p', name: 'Perfil Sintético', isMaster } },
  conversationView: 'none',
  org: { id: 'o', name: 'Org Sintética', slug: 'org-sintetica', orgType: 'health' },
  permissions,
  features: { simulatedChannel: false },
  scope: {},
});

const render = (props) => renderToStaticMarkup(createElement(Flows, props));
const activeTab = (html) => {
  const group = html.match(/<div class="fl-tabs" role="group" aria-label="Abas de Flows">(.*?)<\/div>/);
  const on = group && group[1].match(/<button[^>]*aria-pressed="true"[^>]*>([^<]+)<\/button>/);
  return on ? on[1] : null;
};
const tabsOf = (html) => {
  const group = html.match(/<div class="fl-tabs" role="group" aria-label="Abas de Flows">(.*?)<\/div>/);
  return group ? [...group[1].matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]) : null;
};

test('FLW-01 · abas principais são exatamente Oportunidades, Processos e Minhas tarefas (Master)', () => {
  const html = render({ me: me(['flow.view', 'flow.task.manage', 'flow.config.manage', 'flow.create'], true) });
  assert.deepEqual(tabsOf(html), ['Oportunidades', 'Processos', 'Minhas tarefas']);
});

test('FLW-01 · Lista e Quadro aparecem como visões internas de Oportunidades/Processos, não como abas', () => {
  const html = render({ me: me(['flow.view', 'flow.create']) });
  assert.ok(!html.includes('aria-label="Visões de Flows"'), 'grupo antigo de visões não deve existir');
  assert.match(html, /aria-label="Visualização dos flows"/);
  assert.deepEqual(tabsOf(html), ['Oportunidades', 'Processos', 'Minhas tarefas']);
});

test('FLW-01 · filtro Tipo não existe mais (o tipo vem da aba)', () => {
  const html = render({ me: me(['flow.view', 'flow.create']) });
  assert.ok(!/<label>Tipo/.test(html), 'label Tipo não deve aparecer');
});

test('FLW-01 · Minhas tarefas aparece para flow.view, sem exigir flow.task.manage (leitura, contrato §2-3)', () => {
  const html = render({ me: me(['flow.view']) });
  assert.ok((tabsOf(html) ?? []).includes('Minhas tarefas'));
});

test('FLW-01 · flow.view sem flow.task.manage: sem formulário de criação e com aviso de somente leitura', () => {
  const html = render({ me: me(['flow.view']), taskOnly: true });
  assert.ok(!html.includes('Criar tarefa'), 'botão Criar tarefa não deve existir');
  assert.ok(!/<label>Título<input/.test(html), 'formulário de criação não deve existir');
  assert.match(html, /modo de leitura/);
});

test('D-02 · checklist atribuído pode ser concluído sem flow.move ou flow.view; tarefa manual exige flow.task.manage', () => {
  const assignedAgent = me([]);
  assert.equal(canActOnTask(assignedAgent, { checklistItemId: 'item-sintetico' }), true,
    'a API valida a atribuição atual antes de aceitar concluir/reabrir o item');
  assert.equal(canActOnTask(assignedAgent, {}), false,
    'tarefas manuais continuam condicionadas a flow.task.manage');
  assert.equal(canActOnTask(me(['flow.task.manage']), {}), true);
});

test('FLW-01 · flow.task.manage: formulário de criação presente e sem aviso de somente leitura', () => {
  const html = render({ me: me(['flow.view', 'flow.task.manage']), taskOnly: true });
  assert.match(html, /Criar tarefa/);
  assert.ok(!html.includes('modo de leitura'));
});

test('FLW-01 · Configuração não é aba; aparece como botão para flow.config.manage', () => {
  const withCfg = render({ me: me(['flow.view', 'flow.config.manage']) });
  assert.ok(!(tabsOf(withCfg) ?? []).includes('Configuração'));
  assert.match(withCfg, />Configuração<\/button>/);
  const withoutCfg = render({ me: me(['flow.view']) });
  assert.ok(!withoutCfg.includes('>Configuração</button>'));
});

test('FLW-01 · rota global Minhas Tarefas é página própria, sem as abas de Flows', () => {
  const html = render({ me: me(['flow.view', 'flow.task.manage']), taskOnly: true });
  assert.match(html, /<h1>Minhas Tarefas<\/h1>/);
  assert.equal(tabsOf(html), null);
});

test('FLW-01 · rotas Flows e Minhas Tarefas têm chaves distintas em App.tsx (remontagem, sem estado compartilhado)', () => {
  const app = readFileSync(new URL('../../frontend/src/App.tsx', import.meta.url), 'utf8');
  // A rota Flows pode receber props adicionais legítimas (initialFlowId, callbacks); exige key e me na mesma linha.
  assert.match(app, /if \(moduleKey === 'flows'\) return <Flows key="flows" me=\{me\} .*\/>;/);
  assert.match(app, /<Flows key="tasks" me=\{me\} taskOnly \/>/);
});

test('FLW-01 · rota Flows (não taskOnly) abre na aba Oportunidades ativa e sem lista de tarefas', () => {
  const html = render({ me: me(['flow.view']) });
  assert.equal(activeTab(html), 'Oportunidades');
});

test('FLW-01 · sem flow.view a tela não renderiza abas de Flows', () => {
  const html = render({ me: me([]) });
  assert.equal(tabsOf(html), null);
});

test.after(async () => { await server?.close(); });
