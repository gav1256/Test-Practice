// Tries the directory on one class of an installed Practice Test, without changing anything there. Uses the page's own code and this computer's Claude Code sign-in.
// node try-directory.mjs "<Practice Test folder>" "<class>" compare        reads a few files with a cheaper and a stronger model
// node try-directory.mjs "<Practice Test folder>" "<class>" ask "<question>"   reads every file, then asks the missing-information chat
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const [, , ROOT, CLS, MODE, ASK = ''] = process.argv, HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.join(ROOT, 'My data'), OUT = path.join(os.tmpdir(), 'practice-test-try'); fs.mkdirSync(OUT, { recursive: true });
const load = (k) => Object.fromEntries(fs.readdirSync(path.join(DATA, k)).filter((f) => f.endsWith('.json')).map((f) => { const o = JSON.parse(fs.readFileSync(path.join(DATA, k, f), 'utf8')), id = o.id || f.slice(0, -5); return [id, { ...o, id }]; }));
const code = [...fs.readFileSync(path.join(HERE, '..', 'index.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n').split(/\r?\n/);
function take(name) { // a declaration is as many lines as it needs to parse
  const i = code.findIndex((l) => new RegExp(`^(async )?(const|let|function) ${name}\\b`).test(l) || l.startsWith('const ') && new RegExp(`(^const |[,\\s])${name.replace('$', '\\$')}=`).test(l)); if (i < 0) throw new Error('No ' + name);
  for (let j = i + 1; j < i + 200; j++) { const t = code.slice(i, j).join('\n'); try { new vm.Script(t); return t; } catch { /* needs more lines */ } } throw new Error('Unfinished ' + name);
}
let model = 'haiku'; const use = { calls: 0, in: 0, out: 0, cost: 0, ms: 0 };
const exe = [process.env.PT_CLAUDE, path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude')].find((x) => x && fs.existsSync(x)) || execFileSync(process.platform === 'win32' ? 'where' : 'which', ['claude'], { encoding: 'utf8' }).split(/\r?\n/)[0];
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|ELECTRON)/i.test(k)));
const run = (prompt, m) => new Promise((ok, no) => { const t0 = Date.now(), p = spawn(exe, ['-p', '--model', m, '--tools', '', '--strict-mcp-config', '--setting-sources', 'project', '--disable-slash-commands', '--no-session-persistence', '--system-prompt', 'You help a student study, inside a practice test app. Do exactly what the message asks and reply with only what it asks for.', '--output-format', 'json'], { env, cwd: OUT, windowsHide: true }); let o = '', e = '';
  p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { e += d; }); p.on('error', no); p.stdin.end(prompt);
  p.on('close', () => { let j; try { j = JSON.parse(o); if (Array.isArray(j)) j = j.at(-1); } catch { return no(new Error('Claude gave no answer: ' + (e || o).slice(0, 300))); } if (j.is_error) return no(new Error(j.result)); const u = j.usage || {}; use.calls++; use.in += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0); use.out += u.output_tokens || 0; use.cost += j.total_cost_usd || 0; use.ms += Date.now() - t0; ok(j.result); }); });
const R = load('sources'), P = load('plans'), g = vm.createContext({ console, R, P, U: { skip: {}, make: {} }, TextDecoder, put: (c, o) => { (c === 'sources' ? R : P)[o.id] = o; }, uid: () => 'new' + Math.random().toString(36).slice(2), sample: async (p, o) => ({ text: await run(p, o.modelTier === 'quick' ? model : 'sonnet') }), askGpt: null });
const got = new Set; for (const n of ['S', 'KIND', 'DECIDES', 'hasKind', 'uniq', 'alpha', 'kOf', 'sid', 'klass', 'sOf', 'planOf', 'srcFor', 'pid', 'askAI', 'jsonIn', 'objIn', 'savePlan', 'baseSig', 'gapsOf', 'gapKey', 'TAUGHT', 'PART', 'dirFiles', 'mapOf', 'dirPrompt', 'terms', 'readDir', 'dirText', 'mapText', 'refAt', 'mapping', 'buildDir', 'buildDir1', 'locate', 'askQuick', 'DIRCHARS', 'passages', 'gapPrompt']) { const t = take(n); if (!got.has(t)) { got.add(t); vm.runInContext(t, g); } }
g.CLS = CLS; const say = (m) => m && console.log(new Date().toISOString().slice(11, 19), m), save = (f, o) => { fs.writeFileSync(path.join(OUT, f), typeof o === 'string' ? o : JSON.stringify(o, null, 1)); console.log('saved', path.join(OUT, f)); }, spent = () => { const u = { ...use, cost: +use.cost.toFixed(4) }; Object.keys(use).forEach((k) => { use[k] = 0; }); return JSON.stringify(u); };
const files = vm.runInContext('dirFiles(CLS)', g); console.log(files.length, 'files,', files.reduce((a, x) => a + x.text.length, 0), 'characters in', CLS);
if (MODE === 'compare') {
  const n = files.filter((x) => x.kind === 'notes' && x.text.length > 3000 && x.text.length < 40000), pick = [0, .3, .6, .9].map((v) => n[Math.floor(v * n.length)]).filter((x, i, a) => x && a.indexOf(x) === i); g.pick = pick;
  for (const m of ['haiku', 'sonnet']) for (const each of [0, 1]) { const res = []; for (const l of each ? pick.map((x) => [x]) : [pick]) { g.l = l; const j = vm.runInContext('jsonIn', g)(await run(vm.runInContext('dirPrompt(CLS,l)', g), m)); l.forEach((x, i) => { g.x = x; g.o = (j || []).find((o) => +o.file === i + 1); res.push({ file: x.name, quoteFound: !!vm.runInContext('readDir(x,o,1)', g), dir: vm.runInContext('readDir(x,o,0)', g) }); }); } save(`${m}-${each ? 'one-by-one' : 'together'}.json`, res); console.log(m, each ? 'one file a call' : 'all in one call', 'parts', res.map((x) => x.dir?.parts.length ?? 'none').join(), 'terms', res.map((x) => x.dir?.parts.flatMap((q) => q.ex).length ?? 0).join(), 'quotes ok', res.filter((x) => x.quoteFound).length, spent()); }
} else {
  g.say = say; await vm.runInContext('buildDir(CLS,"claude",undefined,say)', g); console.log('directory', spent()); save('directory.txt', vm.runInContext('mapText(CLS)+"\\n\\n"+dirText(CLS)', g)); save('directory.json', { dirs: Object.fromEntries(files.map((x) => [x.id, R[x.id].dir])), map: vm.runInContext('mapOf(CLS)', g) });
  const plan = vm.runInContext('planOf(sid(CLS,""))', g); plan.gapChat = [...(plan.gapChat || []).slice(0, 0), { me: 1, t: ASK }]; g.q = ASK; const pr = await vm.runInContext('gapPrompt(CLS,q,"claude",undefined,say)', g); console.log('prompt', pr.length, 'finding pages', spent()); save('answer.txt', await run(pr, 'sonnet')); console.log('answer', spent()); console.log(fs.readFileSync(path.join(OUT, 'answer.txt'), 'utf8'));
}
