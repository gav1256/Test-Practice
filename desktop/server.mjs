// The Practice Test program. Serves the app to this computer only, keeps its data in plain files,
// and passes questions to Claude Code, ChatGPT and the notebook reader with the user's own sign-ins.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as gpt from './chatgpt.mjs';

delete process.env.ELECTRON_RUN_AS_NODE; // set by the app window to start this file, and not meant for other programs
const HERE = path.dirname(fileURLToPath(import.meta.url)), WIN = process.platform === 'win32';
const DATA = process.env.PT_DATA || path.join(HERE, '..', 'My data'), PORT = +process.env.PT_PORT || 47831, IDLE = +process.env.PT_IDLE || 25000;
const TOKEN = crypto.randomBytes(24).toString('base64url'), COLS = ['tests', 'attempts', 'sources', 'plans', 'papers'], MODELS = ['sonnet', 'opus', 'haiku'];
const say = (code, message) => Object.assign(new Error(message), { code });
const log = (m) => { try { fss.appendFileSync(path.join(DATA, 'log.txt'), `${new Date().toISOString()} ${m}\n`); } catch { /* the log is optional */ } };
for (const c of COLS) fss.mkdirSync(path.join(DATA, c), { recursive: true });
try { if (fss.statSync(path.join(DATA, 'log.txt')).size > 1e6) fss.rmSync(path.join(DATA, 'log.txt')); } catch { /* no log yet */ }

/* ---------- saved data: one readable file for each test, result, study file, plan and printout ---------- */
const place = (c, id) => { if (!COLS.includes(c) || (id !== undefined && !/^[\w-]{1,80}$/.test(id))) throw say('bad_request', 'That can’t be saved.'); return path.join(DATA, c, id === undefined ? '' : id + '.json'); };
async function readAll(c) {
  const dir = place(c), out = {};
  for (const f of await fs.readdir(dir)) if (/^[\w-]+\.json$/.test(f)) try { out[f.slice(0, -5)] = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')); } catch (e) { log(`unreadable ${c}/${f}: ${e.message}`); }
  return out;
}
const chain = new Map();
function write(c, id, v) {
  const f = place(c, id), run = async () => {
    if (v === null) return fs.rm(f, { force: true });
    const t = `${f}.${crypto.randomBytes(4).toString('hex')}.tmp`; await fs.writeFile(t, JSON.stringify(v, null, 1));
    for (let i = 0; ; i++) try { return await fs.rename(t, f); } catch (e) { if (i > 8) { await fs.rm(t, { force: true }); throw e; } await new Promise((r) => setTimeout(r, 60)); } // virus scanners hold new files briefly
  };
  const p = (chain.get(f) || Promise.resolve()).catch(() => {}).then(run); chain.set(f, p); p.finally(() => chain.get(f) === p && chain.delete(f)).catch(() => {}); return p;
}

/* ---------- Claude, through the Claude Code program the user signs in to ---------- */
// Keys and settings from other tools are left out, so this always uses the user's own Claude plan.
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => process.env.PT_KEEP_ENV || !/^(ANTHROPIC_|CLAUDE(?!_CONFIG_DIR$|_CODE_OAUTH_TOKEN$|_CODE_GIT_BASH_PATH$))/i.test(k)));
const REST = path.join(os.tmpdir(), 'practice-test-empty'); fss.mkdirSync(REST, { recursive: true });
function findClaude() {
  if (process.env.PT_CLAUDE) return process.env.PT_CLAUDE;
  const h = os.homedir(), x = WIN ? 'claude.exe' : 'claude', npm = ['node_modules', '@anthropic-ai', 'claude-code', 'bin', x];
  const l = [path.join(h, '.local', 'bin', x), ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).flatMap((d) => [path.join(d, x), ...(WIN ? [path.join(d, ...npm)] : [])])];
  if (WIN) l.push(path.join(process.env.APPDATA || h, 'npm', ...npm), path.join(process.env.LOCALAPPDATA || h, 'Microsoft', 'WinGet', 'Links', x));
  return l.find((f) => { try { return fss.statSync(f).isFile(); } catch { return false; } }) || '';
}
const cl = { job: null, kind: '', error: '', link: '' };
async function claudeStatus() {
  const exe = findClaude(), out = { installed: !!exe, on: false, email: '', plan: '', api: false, waiting: !!cl.job, kind: cl.kind, error: cl.error, link: cl.link };
  if (!exe) return out;
  const text = await new Promise((r) => execFile(exe, ['auth', 'status'], { env: cleanEnv(), cwd: REST, timeout: 30000, windowsHide: true }, (e, o) => r(o || '')));
  try { const j = JSON.parse(text.slice(text.indexOf('{'))); out.on = !!j.loggedIn; out.email = j.email || ''; out.plan = j.subscriptionType || ''; out.api = out.on && !['claude.ai', 'oauth_token'].includes(j.authMethod); } catch { out.error ||= 'Claude Code did not answer. Try again.'; }
  return out;
}
function background(kind, exe, args, bad) {
  if (cl.job) return; cl.error = ''; cl.link = ''; cl.kind = kind;
  const p = (cl.job = spawn(exe, args, { env: cleanEnv(), cwd: REST, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })); let t = '';
  const eat = (d) => { t = (t + d).slice(-6000); const m = t.match(/https:\/\/(?:claude\.(?:ai|com)|platform\.claude\.com|console\.anthropic\.com)\/[^\s"'\x1b]+/); if (m && kind === 'login') cl.link = m[0]; };
  p.stdout.on('data', eat); p.stderr.on('data', eat);
  const stop = setTimeout(() => p.kill(), 10 * 60000), end = (c) => { clearTimeout(stop); if (cl.job !== p) return; cl.job = null; cl.link = ''; if (c !== 0) { cl.error = bad; log(`${kind} ended with ${c}`); } };
  p.on('error', () => end(-1)); p.on('close', end);
}
function claudeLogin() { const exe = findClaude(); if (!exe) throw say('missing', 'Install Claude Code first.'); background('login', exe, ['auth', 'login', '--claudeai'], 'The Claude sign-in was not finished. Try again.'); return {}; }
function claudeInstall() {
  if (!WIN) throw say('missing', 'Install Claude Code from claude.com/claude-code, then try again.');
  background('install', 'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://claude.ai/install.ps1 | iex'], 'Claude Code could not be installed. Check your internet connection and try again.'); return {};
}
let asking = 0;
function askClaude({ prompt, images = [], model, effort }, emit, signal) {
  return new Promise((done, no) => {
    const exe = findClaude(); if (!exe) return no(say('signed_out', 'Claude isn’t connected yet. Open Accounts and choose Connect Claude.'));
    if (typeof prompt !== 'string' || !prompt.trim() || !Array.isArray(images) || images.length > 10) return no(say('bad_request', 'That request could not be sent.'));
    const pics = images.map((x) => /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(x)); if (pics.includes(null)) return no(say('bad_request', 'Those pictures could not be sent.'));
    const p = spawn(exe, ['-p', '--model', MODELS.includes(model) ? model : 'sonnet', '--tools', '', '--strict-mcp-config', '--setting-sources', 'project', '--disable-slash-commands', '--no-session-persistence',
      '--system-prompt', 'You help a student study, inside a practice test app. Do exactly what the message asks and reply with only what it asks for.',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'], { env: { ...cleanEnv(), ...(['low', 'medium', 'high'].includes(effort) ? { CLAUDE_CODE_EFFORT_LEVEL: effort } : {}) }, cwd: REST, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let text = '', res = null, err = '', kind = ''; asking++;
    const kill = () => p.kill(); signal.addEventListener('abort', kill, { once: true });
    readline.createInterface({ input: p.stdout }).on('line', (l) => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.parent_tool_use_id) return;
      if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') { text += m.event.delta.text; emit({ d: m.event.delta.text }); }
      else if (m.type === 'stream_event' && m.event?.type === 'message_start' && text) { text = ''; emit({ reset: 1 }); }
      else if (m.type === 'assistant' && m.error) kind = m.error;
      else if (m.type === 'result') res = m;
    });
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.stdin.on('error', () => {}); p.on('error', () => no(say('failed', 'Claude Code could not be started.')));
    p.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content: [...pics.map((x) => ({ type: 'image', source: { type: 'base64', media_type: x[1], data: x[2] } })), { type: 'text', text: prompt }] } }) + '\n');
    p.on('close', (c) => {
      asking--; signal.removeEventListener('abort', kill);
      if (signal.aborted) return no(say('cancelled', 'Stopped.'));
      const why = `${kind} ${res?.is_error ? res.result || (res.errors || []).join(' ') : ''} ${res ? '' : err}`;
      if (res && !res.is_error && (res.result || text)) {
        const n = res.usage || {}; log(`claude used: ${model || 'sonnet'} read ${(n.input_tokens || 0) + (n.cache_creation_input_tokens || 0) + (n.cache_read_input_tokens || 0)} wrote ${n.output_tokens || 0} tokens, worth $${(+res.total_cost_usd || 0).toFixed(3)} at API prices`);
        return done(res.result || text);
      }
      log(`claude failed (${c}): ${why.trim().slice(0, 500)}`);
      if (/authentication|not logged in|\/login|oauth|401/i.test(why)) return no(say('signed_out', 'Your Claude sign-in is missing or ended. Open Accounts and choose Connect Claude.'));
      if (/rate_limit|usage limit|session limit|weekly limit|hit your|429/i.test(why)) return no(say('rate_limited', 'You have reached a Claude usage limit for now. Try again later, or use ChatGPT.'));
      if (/prompt is too long|too large/i.test(why)) return no(say('too_long', 'That was too much for Claude to read at once. Untick some files and try again.'));
      no(say('failed', 'Claude could not finish. Try again.'));
    });
  });
}

/* ---------- Gemini notebooks, through the read-only helper ---------- */
let nb = null;
function notebooks() {
  if (nb) return nb;
  const py = process.env.PT_PYTHON || path.join(HERE, 'python', WIN ? 'python.exe' : 'bin/python3'), p = spawn(py, [path.join(HERE, 'notebooks.py')], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONUTF8: '1' } });
  const me = { waits: new Map(), n: 0 }; let err = '';
  const send = (o) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  me.rpc = (method, params) => new Promise((r, j) => { const id = ++me.n, t = setTimeout(() => { me.waits.delete(id); j(say('tool_error', 'Google took too long to answer. Try again.')); }, 180000); me.waits.set(id, (m) => { clearTimeout(t); m instanceof Error ? j(m) : m.error ? j(say('tool_error', 'The notebook reader could not do that.')) : r(m.result); }); send({ id, method, params }); });
  readline.createInterface({ input: p.stdout }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } const w = me.waits.get(m.id); if (w && !m.method) { me.waits.delete(m.id); w(m); } });
  p.stderr.on('data', (d) => { err = (err + d).slice(-1500); }); p.stdin.on('error', () => {});
  const dead = (c) => { if (nb === me) nb = null; if (c) log(`notebook reader ended: ${c} ${err}`); for (const w of me.waits.values()) w(say('tool_error', 'The notebook reader stopped. Try again.')); me.waits.clear(); };
  p.on('error', (e) => dead(e.message)); p.on('close', dead); me.kill = () => p.kill();
  me.ready = me.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'practice-test', version: '1' } }).then(() => send({ method: 'notifications/initialized' })); me.ready.catch(() => {});
  return (nb = me);
}
const NB = ['notebooks_status', 'notebooks_sign_in', 'notebooks_sign_out', 'list_notebooks', 'list_sources', 'read_source'];
const GPT = { chatgpt_status: gpt.status, chatgpt_sign_in: gpt.signIn, chatgpt_sign_out: gpt.signOut, chatgpt_ask: gpt.ask, chatgpt_result: gpt.result };
async function tool({ tool: t, args = {} }) {
  if (Object.hasOwn(GPT, t)) { try { return await GPT[t](args); } catch (e) { log(`${t}: ${e.code || ''} ${e.message}`); throw say('tool_error', e.code && !/^E[A-Z]/.test(e.code) ? e.message : 'ChatGPT could not be reached. Try again.'); } }
  if (!NB.includes(t)) throw say('bad_request', 'Unknown tool.');
  const n = notebooks(); await n.ready; const r = await n.rpc('tools/call', { name: t, arguments: args }), text = r.content?.find((x) => x.type === 'text')?.text || '';
  if (r.isError) throw say('tool_error', text || 'Google could not be reached. Try again.'); return r.structuredContent || JSON.parse(text);
}

/* ---------- the local web server ---------- */
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8' };
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const live = new Set(); let idle = null, port = PORT;
const tell = (o, not) => live.forEach((x) => x.id !== not && x.s.write(`data: ${JSON.stringify(o)}\n\n`));
function rest() { clearTimeout(idle); idle = setTimeout(() => { if (live.size) return; if (asking) return rest(); quit(); }, IDLE); }
function quit() { try { nb?.kill(); } catch { /* already gone */ } Promise.allSettled([...chain.values()]).then(() => process.exit(0)); }
const body = async (q) => { const b = []; let n = 0; for await (const c of q) { n += c.length; if (n > 80e6) throw say('too_long', 'That was too large to send.'); b.push(c); } return b.length ? JSON.parse(Buffer.concat(b)) : {}; };
const UI = path.join(DATA, 'settings.json');
const uiText = () => { try { return JSON.stringify(JSON.parse(fss.readFileSync(UI, 'utf8'))).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, ''); } catch { return 'null'; } };
async function saveUi({ v }) { if (!v || typeof v !== 'object') throw say('bad_request', 'Nothing to save.'); const t = UI + '.tmp'; fss.writeFileSync(t, JSON.stringify(v)); fss.renameSync(t, UI); return {}; }
const API = {
  ui: saveUi,
  get: async ({ c }) => readAll(c),
  set: async ({ c, id, v }, from) => { if (!v || typeof v !== 'object') throw say('bad_request', 'Nothing to save.'); await write(c, id, v); tell({ c }, from); return {}; },
  del: async ({ c, id }, from) => { await write(c, id, null); tell({ c }, from); return {}; },
  tool, claude: claudeStatus, claudelogin: async () => claudeLogin(), claudeinstall: async () => claudeInstall(), where: async () => ({ data: path.resolve(DATA) }),
};
const srv = http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'), head = (c, t, x = {}) => s.writeHead(c, { 'content-type': t, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', ...x });
  const json = (c, o) => { head(c, 'application/json'); s.end(JSON.stringify(o)); };
  try {
    // Only this computer's own address is answered, so another website can't reach the program through the browser.
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(q.headers.host) || (q.headers.origin && ![`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(q.headers.origin))) { head(403, 'text/plain'); return s.end('No'); }
    if (u.pathname === '/ping') return json(200, { app: 'practice-test' });
    if (q.method === 'GET' && u.pathname === '/') { head(200, TYPES['.html'], { 'content-security-policy': CSP }); return s.end((await fs.readFile(path.join(HERE, 'index.html'), 'utf8')).replace('%PT_TOKEN%', TOKEN).replace('"%PT_UI%"', uiText)); }
    if (q.method === 'GET' && /^\/lib\/[\w.-]+$/.test(u.pathname)) { const f = path.join(HERE, 'lib', path.basename(u.pathname)); const b = await fs.readFile(f).catch(() => null); if (!b) { head(404, 'text/plain'); return s.end(); } head(200, TYPES[path.extname(f)] || 'application/octet-stream'); return s.end(b); }
    if ((q.headers['x-pt-token'] || u.searchParams.get('t')) !== TOKEN) return json(403, { error: { code: 'stale', message: 'Reload this page.' } });
    if (u.pathname === '/api/live') { head(200, 'text/event-stream'); s.write(': hi\n\n'); const me = { s, id: u.searchParams.get('id') }; live.add(me); clearTimeout(idle); s.on('close', () => { live.delete(me); if (!live.size) rest(); }); return; }
    if (q.method !== 'POST') return json(404, {});
    const b = await body(q), name = u.pathname.slice(5);
    if (name === 'ask') {
      const ctl = new AbortController(); s.on('close', () => ctl.abort()); head(200, 'application/x-ndjson'); const out = (o) => s.write(JSON.stringify(o) + '\n');
      try { out({ text: await askClaude(b, out, ctl.signal) }); } catch (e) { out({ error: { code: e.code || 'failed', message: e.code ? e.message : 'Claude could not finish. Try again.' } }); }
      return s.end();
    }
    if (!Object.hasOwn(API, name)) return json(404, {});
    json(200, { ok: await API[name](b, q.headers['x-pt-id']) });
  } catch (e) { log(`${u.pathname}: ${e.message}`); if (!s.headersSent) json(400, { error: { code: typeof e.code === 'string' && !/^E[A-Z]/.test(e.code) ? e.code : 'failed', message: e.code && !/^E[A-Z]/.test(e.code) ? e.message : 'Something went wrong on this computer. Try again.' } }); else s.end(); }
});
srv.requestTimeout = 0;
srv.on('error', (e) => { if (e.code === 'EADDRINUSE' && port < PORT + 9) srv.listen(++port, '127.0.0.1'); else { log(e.message); process.exit(1); } });
srv.on('listening', () => { fss.writeFileSync(path.join(DATA, 'port.txt'), String(port)); log('started on ' + port); rest(); });
srv.listen(port, '127.0.0.1');
process.on('uncaughtException', (e) => log('error: ' + e.stack)); process.on('unhandledRejection', (e) => log('error: ' + (e?.stack || e)));
