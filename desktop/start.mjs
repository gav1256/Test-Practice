// Starts the program if it isn't running, then opens its window.
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = process.env.PT_DATA || path.join(HERE, '..', 'My data'), file = path.join(DATA, 'port.txt');
const up = async () => { try { const p = +fs.readFileSync(file, 'utf8'), r = await fetch(`http://127.0.0.1:${p}/ping`, { signal: AbortSignal.timeout(1500) }); return (await r.json()).app === 'practice-test' ? p : 0; } catch { return 0; } };
let port = await up();
if (!port) {
  console.log('Starting Practice Test...');
  spawn(process.execPath, [path.join(HERE, 'server.mjs')], { cwd: HERE, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 80 && !port; i++) { await new Promise((r) => setTimeout(r, 250)); port = await up(); }
}
if (!port) { console.error('Practice Test could not start. Details may be in "My data\\log.txt".'); process.exit(1); }
const url = `http://127.0.0.1:${port}/`;
if (process.env.PT_NO_OPEN) console.log(url);
else {
  const edge = process.platform === 'win32' && [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((f) => fs.existsSync(f));
  const [c, a] = edge ? [edge, [`--app=${url}`, '--window-size=1240,900']] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  spawn(c, a, { detached: true, stdio: 'ignore' }).on('error', () => console.log('Open this address in your browser: ' + url)).unref();
}
setTimeout(() => process.exit(0), 300);
