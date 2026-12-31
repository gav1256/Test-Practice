// Puts the newest page into an installed Practice Test (1.2 or later). It shows the next time the app is opened. Nothing else is touched.
// node update-page.mjs "<Practice Test folder>"   (run from a copy of this repository)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const to = path.join(path.resolve(process.argv[2] || ''), 'app', 'index.html'), old = fs.readFileSync(to, 'utf8');
let s = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const swap = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`Expected one ${a}, found ${n}`); s = s.replace(a, () => b); };
swap(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis[^>]*>/, '<link rel="stylesheet" href="/lib/fonts.css">\n<script>window.PT_TOKEN="%PT_TOKEN%";window.PT_UI="%PT_UI%"</script><script src="/lib/local.js"></script>');
s = s.replace(/<link rel="preconnect"[^>]*>\n?/g, '');
swap('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/', '/lib/'); swap('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', '/lib/');
if (!old.includes('%PT_UI%')) throw new Error('This Practice Test is too old for this update.');
for (const f of ['server.mjs']) { const a = path.join(path.dirname(to), f); fs.writeFileSync(a + '.new', fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), f), 'utf8').replace(/\r\n/g, '\n')); fs.renameSync(a + '.new', a); } // read when the app starts
const lib = path.join(path.dirname(to), 'lib', 'local.js'); fs.writeFileSync(lib + '.new', fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'local.js'), 'utf8').replace(/\r\n/g, '\n')); fs.renameSync(lib + '.new', lib); // its bridge to this computer
fs.writeFileSync(to + '.new', s); fs.renameSync(to + '.new', to);
console.log('Page updated. sha256', crypto.createHash('sha256').update(s).digest('hex'));
