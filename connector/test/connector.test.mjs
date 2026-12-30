// Runs the connector against a stand-in for OpenAI. No real account is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const seen = { authorize: null, tokens: [], asks: 0, revoked: 0 };
let expires = 3600, mode = 'ok', base;
const srv = http.createServer(async (q, s) => {
  let body = ''; for await (const c of q) body += c;
  const u = new URL(q.url, base), json = (o, c = 200) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
  if (u.pathname.endsWith('jwks.json')) return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k' }] });
  if (u.pathname.endsWith('/oauth/token')) {
    const f = Object.fromEntries(new URLSearchParams(body)); seen.tokens.push(f);
    if (f.grant_type === 'refresh_token' && mode === 'dead') return json({ error: 'invalid_grant' }, 400);
    const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const p = `${enc({ alg: 'RS256', kid: 'k' })}.${enc({ iss: base, aud: f.client_id, nonce: seen.authorize?.get('nonce'), exp: Date.now() / 1000 + 600, sub: 'u', email: 'a@example.com' })}`;
    return json({ access_token: 'AT' + seen.tokens.length, refresh_token: 'RT' + seen.tokens.length, id_token: `${p}.${crypto.sign('RSA-SHA256', Buffer.from(p), privateKey).toString('base64url')}`, expires_in: expires, scope: 'openid chatgpt.tokens.use.direct' });
  }
  if (u.pathname.endsWith('/revoke')) { seen.revoked++; s.writeHead(200); return s.end(); }
  if (u.pathname === '/v1/models') return json({ models: [{ slug: 'hidden', visibility: 'hide' }, { slug: 'gpt-x', display_name: 'GPT X', visibility: 'list' }] });
  if (u.pathname === '/v1/responses') {
    seen.asks++; seen.last = JSON.parse(body);
    if (mode === 'limit') return json({ error: { code: 'subscription_sharing_usage_limit_exceeded' } }, 429);
    s.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (o) => s.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
    ev({ type: 'response.output_text.delta', delta: 'Hé' }); ev({ type: 'response.output_text.delta', delta: 'llo' });
    if (mode !== 'cut') ev({ type: 'response.completed', response: {} }); return s.end();
  }
  json({}, 404);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptc-')), bin = path.join(dir, 'bin'); fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\nprintf %s "$1" > "${dir}/url"\n`, { mode: 0o755 });
const p = spawn(process.execPath, [fileURLToPath(new URL('../server/index.mjs', import.meta.url))], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PTC_AUTH_BASE: base, PTC_API_BASE: base + '/v1', PTC_DATA_DIR: dir }, stdio: ['pipe', 'pipe', 'inherit'] });
const waits = new Map(); let n = 0, buf = '';
p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waits.get(m.id)(m); } });
const rpc = (method, params) => new Promise((r) => { waits.set(++n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
const call = async (name, args) => { const { result: r } = await rpc('tools/call', { name, arguments: args }); return r.isError ? { toolError: r.content[0].text } : JSON.parse(r.content[0].text); };
const url = async () => { for (let i = 0; i < 100; i++) { try { const u = fs.readFileSync(path.join(dir, 'url'), 'utf8'); fs.rmSync(path.join(dir, 'url')); if (u) return new URL(u); } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 30)); } throw new Error('browser not opened'); };
const back = (a, extra) => fetch(`${a.get('redirect_uri')}?${new URLSearchParams({ code: 'c', state: a.get('state'), ...extra })}`);
test.after(() => { p.kill(); srv.close(); });

test('lists tools', async () => { assert.equal((await rpc('initialize', {})).result.serverInfo.name, 'practice-test-connector'); assert.equal((await rpc('tools/list')).result.tools.length, 5); });
test('asks for sign-in first', async () => { assert.equal((await call('chatgpt_status')).signedIn, false); assert.match((await call('chatgpt_ask', { prompt: 'x' })).toolError, /Sign in/); });
test('signs in, and rejects a wrong state', async () => {
  await call('chatgpt_sign_in'); const a = (seen.authorize = (await url()).searchParams);
  assert.equal(a.get('client_id'), 'dynamic_agent_client'); assert.match(a.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  assert.equal((await back(a, { state: 'nope', client_id: 'evil' })).status, 400);
  assert.equal((await back(a, { client_id: 'oaiapp_1' })).status, 200);
  const st = await call('chatgpt_status'); assert.deepEqual([st.signedIn, st.email, st.models], [true, 'a@example.com', [{ id: 'gpt-x', name: 'GPT X' }]]);
  assert.ok(!JSON.stringify(st).includes('AT1')); assert.equal(fs.statSync(path.join(dir, 'chatgpt.json')).mode & 0o777, 0o600);
  assert.equal(crypto.createHash('sha256').update(seen.tokens[0].code_verifier).digest('base64url'), a.get('code_challenge'));
});
const askFor = async () => { const { job } = await call('chatgpt_ask', { prompt: 'hi' }); return call('chatgpt_result', { job }); };
test('returns an answer', async () => { assert.deepEqual(await askFor(), { done: true, error: '', text: 'Héllo' }); assert.deepEqual([seen.last.store, seen.last.stream, seen.last.model], [false, true, 'gpt-x']); });
test('sends pictures, and refuses anything else', async () => {
  const pic = 'data:image/jpeg;base64,' + 'A'.repeat(2e6), { job } = await call('chatgpt_ask', { prompt: 'read', images: [pic] }); assert.equal((await call('chatgpt_result', { job })).done, true);
  assert.deepEqual(seen.last.input[0].content, [{ type: 'input_text', text: 'read' }, { type: 'input_image', image_url: pic, detail: 'high' }]);
  assert.match((await call('chatgpt_ask', { prompt: 'x', images: ['https://example.com/a.png'] })).toolError, /could not be sent/);
});
test('a cut-off answer and a usage limit are errors', async () => { mode = 'cut'; assert.match((await askFor()).error, /could not finish/); mode = 'limit'; assert.match((await askFor()).error, /usage limit/); mode = 'ok'; });
test('refreshes once, and signs out when the login is dead', async () => {
  const f = path.join(dir, 'chatgpt.json'), old = () => { const s = JSON.parse(fs.readFileSync(f)); s.expires_at = 0; fs.writeFileSync(f, JSON.stringify(s)); };
  old(); const k = seen.tokens.length; await Promise.all([askFor(), askFor()]); assert.equal(seen.tokens.length, k + 1); assert.equal(seen.tokens.at(-1).client_id, 'oaiapp_1');
  old(); mode = 'dead'; assert.match((await call('chatgpt_ask', { prompt: 'x' })).toolError || (await askFor()).error, /Sign in|ended/); mode = 'ok'; assert.equal((await call('chatgpt_status')).signedIn, false);
});
test('signs in again with the saved app ID, then signs out', async () => {
  await call('chatgpt_sign_in'); const a = (seen.authorize = (await url()).searchParams); assert.equal(a.get('client_id'), 'oaiapp_1'); assert.equal(a.get('agent_name_hint'), null);
  assert.equal((await back(a, {})).status, 200); assert.deepEqual(await call('chatgpt_sign_out'), { signedOut: true, revoked: true }); assert.ok(!fs.readFileSync(path.join(dir, 'chatgpt.json'), 'utf8').includes('RT'));
});
