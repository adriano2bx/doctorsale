// Harness de UI sem dependências: serve frontend/dist, abre o Chrome headless por CDP e
// intercepta /api/* para responder com fixtures sintéticos. Não usa backend, banco ou dados reais.
import { spawn } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

// Node 22 exposes WebSocket globally. The local QA host may still run Node 20,
// where the same implementation is available through its bundled undici.
const WebSocketImpl = globalThis.WebSocket ?? createRequire(import.meta.url)('undici').WebSocket;

const DIST = process.env.FRONTEND_DIST_DIR
  ? path.resolve(process.env.FRONTEND_DIST_DIR)
  : fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const CHROME = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };

export function assertDistBuilt() {
  if (!existsSync(path.join(DIST, 'index.html'))) throw new Error('frontend/dist ausente: rode "npm run build" em frontend/ antes dos testes de UI.');
}

export async function serveDist() {
  const server = createHttpServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname);
    let file = path.join(DIST, pathname);
    if (!file.startsWith(DIST) || !existsSync(file) || pathname === '/') file = path.join(DIST, 'index.html');
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = createNetServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function waitHttp(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Chrome não respondeu em ${url}`);
}

export async function launchChrome() {
  const port = await freePort();
  const profile = await mkdtemp(path.join(tmpdir(), 'ds-ui-profile-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });
  try {
    await waitHttp(`http://127.0.0.1:${port}/json/version`);
  } catch (err) {
    proc.kill('SIGKILL');
    await rm(profile, { recursive: true, force: true });
    throw err;
  }
  return {
    port,
    close: async () => { proc.kill('SIGKILL'); await rm(profile, { recursive: true, force: true }).catch(() => {}); },
  };
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocketImpl(url);
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = reject; });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        this.listeners.get(msg.method)(msg.params);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(method, fn) { this.listeners.set(method, fn); }
  close() { this.ws.close(); }
}

/**
 * Abre uma página nova. `mock(req)` responde às chamadas /api/*: devolve { status, json } ou uma promessa dela.
 * Resposta binária explícita: { status, body, headers } com `body` (Buffer, Uint8Array ou string) e `headers` opcionais
 * (ex.: { 'content-type': 'image/png' }; padrão application/octet-stream). Sem `body`, vale a resposta JSON de sempre.
 * Cada entrada de `requests` traz também `headers` (cabeçalhos enviados pela página, como o Chrome os emitiu).
 */
export async function openPage(chrome, mock) {
  const target = await (await fetch(`http://127.0.0.1:${chrome.port}/json/new?about:blank`, { method: 'PUT' })).json();
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.ready;
  const pageErrors = [];
  const requests = [];
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'erro'));
  cdp.on('Fetch.requestPaused', async (p) => {
    const req = p.request;
    const url = new URL(req.url);
    // Corpo não JSON (ex.: upload de arquivo application/octet-stream) fica indefinido em vez de travar a resposta sintética.
    let body;
    try { body = req.postData ? JSON.parse(req.postData) : undefined; } catch { body = undefined; }
    const entry = { method: req.method, path: url.pathname, query: url.search, body, headers: req.headers ?? {} };
    requests.push(entry);
    let reply = { status: 404, json: { error: { code: 'not_found', message: 'Não encontrado (fixture)' } } };
    try {
      const out = await mock({ ...entry, requests });
      if (out) reply = out;
    } catch (err) {
      reply = { status: 500, json: { error: { code: 'fixture_error', message: String(err?.message ?? err) } } };
    }
    const isBinary = reply.body !== undefined;
    // Cabeçalhos binários: nomes sem diferença de caixa, Content-Type padrão application/octet-stream.
    const headers = new Map([['content-type', ['Content-Type', isBinary ? 'application/octet-stream' : 'application/json; charset=utf-8']]]);
    if (isBinary) for (const [name, value] of Object.entries(reply.headers ?? {})) headers.set(name.toLowerCase(), [name, value]);
    const payload = isBinary ? Buffer.from(reply.body) : Buffer.from(JSON.stringify(reply.json ?? {}));
    await cdp.send('Fetch.fulfillRequest', {
      requestId: p.requestId,
      responseCode: reply.status,
      responseHeaders: [...headers.values()].map(([name, value]) => ({ name, value })).concat({ name: 'Cache-Control', value: 'no-store' }),
      body: payload.toString('base64'),
    });
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }] });
  return new Page(cdp, pageErrors, requests);
}

/** Abre Chrome sem interceptação de rede para E2E contra uma origem QA real e autenticada. */
export async function openDirectPage(chrome) {
  const target = await (await fetch(`http://127.0.0.1:${chrome.port}/json/new?about:blank`, { method: 'PUT' })).json();
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.ready;
  const pageErrors = [];
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'erro'));
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Network.enable');
  return new Page(cdp, pageErrors, []);
}

export class Page {
  constructor(cdp, pageErrors, requests) { this.cdp = cdp; this.pageErrors = pageErrors; this.requests = requests; }

  async goto(url) { await this.cdp.send('Page.navigate', { url }); await this.waitFor('document.readyState === "complete" && !!document.querySelector("#root")', { label: 'carregamento inicial' }); }

  async evaluate(expression) {
    const r = await this.cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`JS na página: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }

  async waitFor(expression, { timeout = 8000, label = expression } = {}) {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) {
      try { last = await this.evaluate(`Boolean(${expression})`); if (last) return; } catch { /* página ainda montando */ }
      await new Promise((r) => setTimeout(r, 60));
    }
    throw new Error(`Tempo esgotado aguardando: ${label}`);
  }

  /** Clica no primeiro elemento que casa com o seletor e, se dado, cujo texto normalizado é igual a `text` (ou contém, com exact=false). */
  async click(selector, text, { exact = true, within = 'document' } = {}) {
    const ok = await this.evaluate(`(() => {
      const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
      if (!root) return false;
      const want = ${JSON.stringify(text ?? null)};
      const el = [...root.querySelectorAll(${JSON.stringify(selector)})].find((e) => {
        if (want === null) return true;
        const t = e.textContent.replace(/\\s+/g, ' ').trim();
        return ${exact ? 't === want' : 't.includes(want)'};
      });
      if (!el || el.disabled) return false;
      el.click();
      return true;
    })()`);
    if (!ok) throw new Error(`Não foi possível clicar em ${selector} ${text ?? ''}`);
  }

  /** Define o valor de um campo via setter nativo, disparando input/change como o usuário faria. */
  async setField(selector, value, { within = 'document' } = {}) {
    const ok = await this.evaluate(`(() => {
      const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
      const el = root && root.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`Campo não encontrado: ${selector}`);
  }

  /** Campo identificado pelo texto do rótulo dentro de `within` (rótulo envolve o campo, como no app). */
  async setFieldByLabel(labelText, value, { within = 'document' } = {}) {
    const ok = await this.evaluate(`(() => {
      const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
      const label = [...root.querySelectorAll('label')].find((l) => l.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(labelText)}));
      const el = label && label.querySelector('input, select, textarea');
      if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!ok) throw new Error(`Rótulo não encontrado: ${labelText}`);
  }

  async setFiles(selector, filePaths) {
    const { root } = await this.cdp.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await this.cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`Input de arquivo não encontrado: ${selector}`);
    await this.cdp.send('DOM.setFileInputFiles', { nodeId, files: filePaths });
  }

  async valueByLabel(labelText, { within = 'document' } = {}) {
    return this.evaluate(`(() => {
      const root = ${within === 'document' ? 'document' : `document.querySelector(${JSON.stringify(within)})`};
      const label = [...root.querySelectorAll('label')].find((l) => l.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(labelText)}));
      const el = label && label.querySelector('input, select, textarea');
      return el ? el.value : null;
    })()`);
  }

  async text(selector) {
    return this.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  }

  async bodyText() { return this.evaluate('document.body.textContent.replace(/\\s+/g, " ")'); }

  async close() { this.cdp.close(); }
}
