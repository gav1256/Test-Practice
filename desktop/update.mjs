// Turns an installed copy that opens in a browser window (1.0) into the desktop app (1.2). My data is not touched.
// node update.mjs "<Practice Test folder>"   (run from a copy of this repository)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.resolve(process.argv[2] || ''), APP = path.join(OUT, 'app'), WIN = process.platform === 'win32';
if (!fs.existsSync(path.join(APP, 'server.mjs')) || !fs.existsSync(path.join(APP, 'python'))) throw new Error('That is not a Practice Test folder.');
const EL = '45.8.3', GET = [
  [`https://github.com/electron/electron/releases/download/v${EL}/electron-v${EL}-win32-x64.zip`, 'sha256', '7NF3BxpFHJaVFsyUUYfqHJ3NXJWATIUggejTaplMdgA='],
  ['https://registry.npmjs.org/resedit/-/resedit-3.1.1.tgz', 'sha512', 'YP6HNcXm2VIZN9Fl2iq8En3RpEfBFtKY2lKd1HLpnwjokr6nk39pnTO5Eby8OeQVjhRI4qZeUt4brWf43K/EGg=='], ['https://registry.npmjs.org/pe-library/-/pe-library-2.0.3.tgz', 'sha512', '+iR+uRyBpBfhnxgP2ia1hh1rQ2Gu+TzCV75E0nSql/pWGQw/BwY2QUaOWX8/qIsrQiqVdYaOIIYRfrBuRu4PXw==']];
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-test-update-')), tar = WIN ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', curl = WIN ? path.join(process.env.SystemRoot, 'System32', 'curl.exe') : 'curl', got = [];
for (const [url, alg, want] of GET) {
  // curl carries on from where it stopped when the connection drops
  const f = path.join(T, path.basename(url)); let ok = false;
  for (let i = 0; i < 15 && !ok; i++) { if (i) await new Promise((r) => setTimeout(r, 3000)); try { execFileSync(curl, ['-fsSL', '-C', '-', '--connect-timeout', '20', '--speed-limit', '1000', '--speed-time', '30', '-o', f, url], { stdio: 'inherit' }); ok = true; } catch { console.log('The connection dropped. Trying again...'); } }
  if (!ok) throw new Error('Could not download ' + url); const b = fs.readFileSync(f);
  if (crypto.createHash(alg).update(b).digest('base64') !== want) throw new Error('The download was damaged or changed: ' + url);
  got.push(f); console.log('Downloaded and checked', path.basename(url));
}
const el = path.join(T, 'electron'); fs.mkdirSync(el); if (WIN) execFileSync(tar, ['-xf', got[0], '-C', el]); else execFileSync('unzip', ['-qo', got[0], '-d', el]);
for (const [i, n] of [[1, 'resedit'], [2, 'pe-library']]) { const d = path.join(T, 'node_modules', n); fs.mkdirSync(d, { recursive: true }); execFileSync(tar, ['-xzf', got[i], '-C', d, '--strip-components=1']); }
for (const f of fs.readdirSync(path.join(el, 'locales'))) if (f !== 'en-US.pak') fs.rmSync(path.join(el, 'locales', f));
fs.rmSync(path.join(el, 'resources', 'default_app.asar')); fs.copyFileSync(path.join(HERE, 'brand.mjs'), path.join(T, 'brand.mjs'));
execFileSync(process.execPath, [path.join(T, 'brand.mjs'), path.join(el, 'electron.exe'), path.join(HERE, 'icon.ico'), path.join(el, 'Practice Test.exe')], { stdio: 'inherit' }); fs.rmSync(path.join(el, 'electron.exe'));
fs.cpSync(path.join(HERE, 'app'), path.join(el, 'resources', 'app'), { recursive: true }); fs.cpSync(el, APP, { recursive: true });
const page = path.join(APP, 'index.html'), s = fs.readFileSync(page, 'utf8'), a = 'window.PT_TOKEN="%PT_TOKEN%"', b = a + ';window.PT_UI="%PT_UI%"'; if (!s.includes(a)) throw new Error('The page was not as expected.'); if (!s.includes(b)) fs.writeFileSync(page, s.replace(a, b));
fs.copyFileSync(path.join(HERE, 'server.mjs'), path.join(APP, 'server.mjs')); fs.copyFileSync(path.join(HERE, 'local.js'), path.join(APP, 'lib', 'local.js'));
for (const f of ['Start Practice Test.cmd', 'READ ME.txt']) fs.writeFileSync(path.join(OUT, f), fs.readFileSync(path.join(HERE, f), 'latin1').replace(/\r?\n/g, '\r\n'), 'latin1');
fs.rmSync(T, { recursive: true, force: true });
console.log('Updated. Practice Test.exe sha256', crypto.createHash('sha256').update(fs.readFileSync(path.join(APP, 'Practice Test.exe'))).digest('hex'));
