// Sign in with ChatGPT for a local tool, following
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
// The login stays in one file on this computer and is never returned to the page.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const AUTH = process.env.PTC_AUTH_BASE || 'https://auth.openai.com';
const API = process.env.PTC_API_BASE || 'https://api.openai.com/v1';
const RESOURCE = 'https://api.openai.com/v1';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const DIR = process.env.PTC_DATA_DIR || path.join(process.platform === 'win32' ? process.env.LOCALAPPDATA || os.homedir() : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'practice-test-connector');
const FILE = path.join(DIR, 'chatgpt.json');
const DEAD = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);

const b64 = (n) => crypto.randomBytes(n).toString('base64url');
const fail = (code, message) => Object.assign(new Error(message), { code });

async function load() { try { return JSON.parse(await fs.readFile(FILE, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } }
async function save(s) {
  await fs.mkdir(DIR, { recursive: true, mode: 0o700 });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  await fs.rename(tmp, FILE);
}
function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
  p.on('error', () => { pending && (pending.error = 'The browser could not be opened.'); });
  p.unref();
}
async function tokenCall(form) {
  const r = await fetch(`${AUTH}/api/accounts/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw fail(typeof j.error === 'string' ? j.error : j.error?.code || `http_${r.status}`, 'ChatGPT did not accept the sign-in.');
  return j;
}
async function checkIdToken(jwt, clientId, nonce) {
  const [h, p, s] = jwt.split('.');
  const head = JSON.parse(Buffer.from(h, 'base64url')), c = JSON.parse(Buffer.from(p, 'base64url'));
  if (head.alg !== 'RS256') throw fail('bad_id_token', 'The ChatGPT sign-in could not be verified.');
  const { keys } = await (await fetch(`${AUTH}/.well-known/jwks.json`, { signal: AbortSignal.timeout(30000) })).json();
  const jwk = keys.find((k) => k.kid === head.kid);
  const good = jwk && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
  const aud = [].concat(c.aud);
  if (!good || String(c.iss).replace(/\/$/, '') !== AUTH || !aud.includes(clientId) || c.nonce !== nonce || c.exp * 1000 < Date.now() - 60000) throw fail('bad_id_token', 'The ChatGPT sign-in could not be verified.');
  return c;
}

let pending = null;
export async function signIn() {
  if (pending?.server) { openBrowser(pending.url); return { opened: true }; }
  const st = await load();
  st.host_id ||= `urn:uuid:${crypto.randomUUID()}`;
  await save(st);
  const known = st.client_id, state = b64(24), nonce = b64(24), verifier = b64(48);
  const server = http.createServer();
  const listen = (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.off('error', no); ok(); }); });
  await listen(1455).catch(() => listen(0));
  const redirect = `http://127.0.0.1:${server.address().port}/auth/callback`;
  const q = new URLSearchParams({ client_id: known || 'dynamic_agent_client', ext_agent_host_id: st.host_id, response_type: 'code', redirect_uri: redirect, scope: SCOPE, resource: RESOURCE, state, nonce, code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url') });
  if (!known) q.set('agent_name_hint', 'Practice test grader');
  const me = (pending = { server, url: `${AUTH}/api/accounts/authorize?${q}`, error: '' });
  const stop = () => { clearTimeout(timer); server.close(); me.server = null; };
  const timer = setTimeout(() => { me.error = 'The sign-in took too long. Try again.'; stop(); }, 5 * 60000);
  server.on('request', async (req, res) => {
    const u = new URL(req.url, redirect), p = u.searchParams;
    const page = (code, text) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }); res.end(`<!doctype html><title>Practice test grader</title><p style="font:18px sans-serif;margin:3em">${text}</p>`); };
    if (u.pathname !== '/auth/callback') return page(404, 'Nothing here.');
    if (p.get('state') !== state) return page(400, 'This sign-in link is out of date. Go back to the app and try again.');
    try {
      if (p.get('error')) throw fail(p.get('error'), p.get('error') === 'access_denied' ? 'You did not allow the sign-in.' : 'ChatGPT returned an error.');
      const given = p.get('client_id');
      if (known && given && given !== known) throw fail('client_mismatch', 'ChatGPT returned an unexpected app ID.');
      const clientId = known || given;
      if (!clientId || clientId === 'dynamic_agent_client' || !p.get('code')) throw fail('incomplete', 'ChatGPT did not finish the sign-in.');
      const t = await tokenCall({ grant_type: 'authorization_code', client_id: clientId, code: p.get('code'), code_verifier: verifier, redirect_uri: redirect, resource: RESOURCE });
      const c = await checkIdToken(t.id_token, clientId, nonce);
      if (!String(t.scope || '').split(' ').includes(PLAN_SCOPE)) throw fail('no_plan_scope', 'Signed in, but ChatGPT plan use was not allowed. It needs Plus or Pro. Try again and allow it.');
      await save({ host_id: st.host_id, client_id: clientId, email: c.email || '', subject: c.sub, issuer: c.iss, access_token: t.access_token, refresh_token: t.refresh_token, id_token: t.id_token, scopes: t.scope, expires_at: Date.now() + (t.expires_in || 3600) * 1000 });
      models = null; me.error = '';
      page(200, 'You are signed in. You can close this tab and go back to the app.');
    } catch (e) { me.error = e.code ? e.message : 'Could not reach ChatGPT. Try again.'; page(400, me.error); }
    stop();
  });
  openBrowser(me.url);
  return { opened: true };
}

let refreshing = null;
async function token(force) {
  const st = await load();
  if (!st.refresh_token) throw fail('signed_out', 'Sign in to ChatGPT first.');
  if (!force && st.expires_at - Date.now() > 120000) return st.access_token;
  return (refreshing ||= (async () => {
    try {
      const t = await tokenCall({ grant_type: 'refresh_token', client_id: st.client_id, refresh_token: st.refresh_token, resource: RESOURCE });
      await save({ ...st, access_token: t.access_token, refresh_token: t.refresh_token || st.refresh_token, id_token: t.id_token || st.id_token, scopes: t.scope || st.scopes, expires_at: Date.now() + (t.expires_in || 3600) * 1000 });
      return t.access_token;
    } catch (e) {
      if (DEAD.has(e.code)) { await save({ host_id: st.host_id, client_id: st.client_id }); throw fail('signed_out', 'Your ChatGPT sign-in ended. Sign in again.'); }
      throw e.code ? e : fail('unavailable', 'Could not reach ChatGPT. Try again.');
    } finally { refreshing = null; }
  })());
}
const bearer = async (force) => ({ authorization: `Bearer ${await token(force)}` });

let models = null;
async function listModels() {
  if (models) return models;
  const r = await fetch(`${API}/models`, { headers: await bearer(), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw fail(`http_${r.status}`, 'ChatGPT did not return a list of models.');
  const j = await r.json();
  models = (j.models || j.data || []).filter((m) => !m.visibility || m.visibility === 'list').map((m) => ({ id: m.slug || m.id, name: m.display_name || m.slug || m.id }));
  return models;
}
export async function status() {
  const st = await load(), out = { images: true, signedIn: !!st.refresh_token, email: st.email || '', waiting: !!pending?.server, error: pending?.error || '', models: [] };
  if (out.signedIn) try { out.models = await listModels(); } catch (e) { if (e.code === 'signed_out') { out.signedIn = false; out.email = ''; } out.error = e.message; }
  return out;
}
export async function signOut() {
  const st = await load(); let revoked = !st.refresh_token;
  if (st.refresh_token) try { revoked = (await fetch(`${AUTH}/api/accounts/oauth/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: st.refresh_token, token_type_hint: 'refresh_token', client_id: st.client_id }), signal: AbortSignal.timeout(15000) })).ok; } catch { /* reported below */ }
  await save({ host_id: st.host_id, client_id: st.client_id }); models = null;
  return { signedOut: true, revoked };
}

const SAY = {
  subscription_sharing_user_not_eligible: 'Your ChatGPT account can’t use its plan here. It needs Plus or Pro.',
  subscription_sharing_usage_limit_exceeded: 'You reached a ChatGPT usage limit. Check Settings, then Usage, in ChatGPT.',
  subscription_sharing_usage_unavailable: 'ChatGPT is busy right now. Try again in a minute.',
  subscription_sharing_user_unavailable: 'ChatGPT is busy right now. Try again in a minute.',
};
async function run(job, content, model) {
  const send = async (force) => fetch(`${API}/responses`, { method: 'POST', headers: { ...(await bearer(force)), 'content-type': 'application/json' }, body: JSON.stringify({ model, input: [{ role: 'user', content }], store: false, stream: true }), signal: job.ctl.signal });
  const oops = (err) => fail(err?.code || 'failed', SAY[err?.code] || 'ChatGPT could not finish. Try again.');
  let r = await send(false);
  if (r.status === 401) r = await send(true);
  if (!r.ok) throw oops((await r.json().catch(() => ({}))).error);
  let buf = '', ok = false; const dec = new TextDecoder();
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true }).replace(/\r/g, '');
    let i; while ((i = buf.indexOf('\n\n')) >= 0) {
      const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n'); buf = buf.slice(i + 2);
      if (!data || data === '[DONE]') continue;
      const ev = JSON.parse(data);
      if (ev.type === 'response.output_text.delta') job.text += ev.delta;
      else if (ev.type === 'response.completed') ok = true;
      else if (ev.type === 'response.failed' || ev.type === 'error') throw oops(ev.response?.error || ev.error || ev);
    }
  }
  if (!ok) throw oops();
}
const jobs = new Map();
const PIC = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export async function ask({ prompt, model, images = [] }) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw fail('bad_request', 'The prompt is empty.');
  if (!Array.isArray(images) || images.length > 10 || !images.every((x) => typeof x === 'string' && PIC.test(x))) throw fail('bad_request', 'Those pictures could not be sent.');
  const list = await listModels(), use = list.find((m) => m.id === model)?.id || list[0]?.id;
  if (!use) throw fail('no_model', 'Your ChatGPT account has no model available here.');
  const id = crypto.randomUUID(), job = { text: '', done: false, error: '', ctl: new AbortController() };
  jobs.set(id, job);
  job.end = run(job, images.length ? [{ type: 'input_text', text: prompt }, ...images.map((image_url) => ({ type: 'input_image', image_url, detail: 'high' }))] : prompt, use).catch((e) => { job.error = e.name === 'AbortError' ? 'Stopped.' : e.code ? e.message : 'Lost the connection to ChatGPT. Try again.'; }).finally(() => { job.done = true; setTimeout(() => jobs.delete(id), 10 * 60000).unref(); });
  return { job: id, model: use };
}
// Waits up to 15 seconds so the page can poll without hammering.
export async function result({ job: id, stop }) {
  const job = jobs.get(id); if (!job) throw fail('no_job', 'That request is no longer available. Try again.');
  if (stop) job.ctl.abort();
  let t; await Promise.race([job.end, new Promise((r) => { t = setTimeout(r, stop ? 1000 : 15000); })]); clearTimeout(t);
  return job.done ? { done: true, error: job.error, text: job.error ? '' : job.text } : { done: false, error: '', written: (job.text.match(/^Q\d+ \[/gm) || []).length };
}
