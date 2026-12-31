// Gives the page the same tools it has as a Claude artifact, served by the program on this computer.
{
const T = window.PT_TOKEN, ID = Math.random().toString(36).slice(2), H = { 'content-type': 'application/json', 'x-pt-token': T, 'x-pt-id': ID };
const bad = (e) => ({ code: e.code, message: e.message, say: e.message, m: e.message });
const gone = { code: 'offline', message: 'The program isn’t running. Close this window and open Practice Test again.' };
const api = async (n, b = {}) => { let r; try { r = await (await fetch('/api/' + n, { method: 'POST', headers: H, body: JSON.stringify(b) })).json(); } catch { throw bad(gone); } if (r.error) throw bad(r.error); return r.ok; };
const url = (b) => new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(f.result); f.onerror = j; f.readAsDataURL(b); });
async function sample(input, o = {}) {
  const prompt = typeof input === 'string' ? input : input.map((m) => `${m.role === 'user' ? 'Student' : 'You'}: ${m.content}`).join('\n\n');
  const body = JSON.stringify({ prompt, images: await Promise.all((o.images || []).map(url)), model: o.modelTier === 'quick' ? 'haiku' : claude.local.model, effort: o.effort });
  let r; try { r = await fetch('/api/ask', { method: 'POST', headers: H, body, signal: o.signal }); } catch { throw o.signal?.aborted ? { code: 'cancelled', message: 'Stopped.' } : bad(gone); }
  if (!r.ok) throw bad((await r.json().catch(() => ({}))).error || gone);
  const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '', text = '';
  try { for (;;) { const { value, done } = await rd.read(); if (done) break; buf += value; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.reset) text = ''; else if (m.d !== undefined) { text += m.d; o.onText?.({ text, delta: m.d }); } else if (m.error) throw m.error.code === 'cancelled' ? { code: 'cancelled' } : bad(m.error); else return { text: m.text, truncated: false }; } } }
  catch (e) { throw o.signal?.aborted ? { code: 'cancelled', message: 'Stopped.' } : e.code && e.code !== 20 ? e : bad(gone); }
  throw bad(gone);
}
sample.limits = async () => ({ images: { maxCount: 5 } });
sample.json = async (p, o) => { const { text } = await sample(p, o); for (const [a, b] of [['[', ']'], ['{', '}']]) { const i = text.indexOf(a), j = text.lastIndexOf(b); if (i >= 0 && j > i) try { return JSON.parse(text.slice(i, j + 1)); } catch { /* try the next shape */ } } throw bad({ code: 'failed', message: 'Claude’s answer could not be read. Try again.' }); };
const watch = {};
const db = { collection(p) { const c = p.match(/lists\/(\w+)$/)?.[1] || 'tests', m = (watch[c] ??= { v: null, f: [] }), fire = () => m.f.forEach((f) => f({ docs: Object.entries(m.v).map(([id, v]) => ({ id, data: () => v })), metadata: { fromCache: false } }));
  m.load = async () => { m.v = await api('get', { c }); fire(); };
  return { onSnapshot(f, no) { m.f.push(f); m.load().catch(() => no?.()); return () => { m.f = m.f.filter((x) => x !== f); }; },
    doc: (id) => ({ set: async (v) => { await api('set', { c, id, v }); if (m.v) { m.v[id] = v; fire(); } }, delete: async () => { await api('del', { c, id }); if (m.v) { delete m.v[id]; fire(); } } }) }; } };
const downloads = { async save({ filename, data }) { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return { status: 'saved' }; } };
const mcp = { callTool: async (_, tool, args) => ({ payload: await api('tool', { tool, args }) }) };
const all = { db, downloads, mcp, sample, user: { id: async () => 'local' } };
window.claude = { use: async (n) => all[n] ?? null, local: { model: 'sonnet', api } };
// Settings and the chat are kept with the other data, so they are the same whichever window opens the program.
const mine = () => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('ptg.')).sort().map((k) => [k, localStorage.getItem(k)]));
if (typeof window.PT_UI !== 'object') window.PT_UI = null; // an older program is still running behind a newer page
try { if (window.PT_UI) { Object.keys(mine()).forEach((k) => localStorage.removeItem(k)); for (const [k, v] of Object.entries(window.PT_UI)) if (k.startsWith('ptg.')) localStorage.setItem(k, v); } } catch { /* starts with the usual settings */ }
let kept = window.PT_UI ? JSON.stringify(mine()) : '{}';
const keepUi = (last) => { const v = mine(), t = JSON.stringify(v); if (t === kept) return; kept = t; const b = JSON.stringify({ v }); return fetch('/api/ui', { method: 'POST', headers: H, body: b, keepalive: !!last && b.length < 6e4 }).catch(() => { kept = ''; }); };
setInterval(keepUi, 1000); addEventListener('pagehide', () => keepUi(true));
window.ptSave = async () => { await new Promise((r) => setTimeout(r, 250)); await keepUi(true); }; // the app window waits for this before it closes
let miss = 0; const es = new EventSource(`/api/live?t=${encodeURIComponent(T)}&id=${ID}`);
es.onopen = () => { miss = 0; }; es.onmessage = (e) => { const { c } = JSON.parse(e.data); watch[c]?.load?.().catch(() => {}); };
es.onerror = () => { if (es.readyState !== 2 && ++miss < 3) return; es.close(); const d = document.createElement('div'); d.setAttribute('role', 'alert'); d.style.cssText = 'position:fixed;inset:auto 0 0;padding:16px 24px;background:#1f2429;color:#fff;font:600 16px Barlow,sans-serif;z-index:99'; d.textContent = gone.message + ' Your saved work is safe.'; document.body.append(d); };
}
