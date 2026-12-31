// The Practice Test window. Starts the program behind it if needed, and shows it in its own app window.
const { app, BrowserWindow, Menu, dialog, shell, session } = require('electron');
const { spawn } = require('node:child_process'), path = require('node:path'), fs = require('node:fs');
const WIN = process.platform === 'win32', APP = process.env.PT_APP || path.dirname(process.execPath), DATA = process.env.PT_DATA || path.join(APP, '..', 'My data'), OWN = path.join(APP, 'window');
app.setName('Practice Test'); fs.mkdirSync(OWN, { recursive: true }); app.setPath('userData', OWN); if (WIN) app.setAppUserModelId('gav.PracticeTest');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(OWN, f), 'utf8')); } catch { return d; } };
const keep = (f, v) => { try { fs.writeFileSync(path.join(OWN, f), JSON.stringify(v)); } catch { /* only a convenience */ } };
let win = null, port = 0;

async function up() { try { const p = +fs.readFileSync(path.join(DATA, 'port.txt'), 'utf8'), r = await fetch(`http://127.0.0.1:${p}/ping`, { signal: AbortSignal.timeout(1500) }); return (await r.json()).app === 'practice-test' ? p : 0; } catch { return 0; } }
async function start() {
  if ((port = await up())) return;
  spawn(process.execPath, [path.join(APP, 'server.mjs')], { cwd: APP, detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).on('error', () => {}).unref();
  for (let i = 0; i < 120 && !port; i++) { await new Promise((r) => setTimeout(r, 200)); port = await up(); }
}
// Puts a shortcut on the desktop the first time, and points it here again if the folder was moved. A deleted shortcut stays deleted.
function shortcut() {
  if (!WIN || process.env.PT_NO_LINK || read('shortcut.json', {}).to === process.execPath) return;
  const f = path.join(app.getPath('desktop'), 'Practice Test.lnk'); let old = null, there = fs.existsSync(f); try { old = shell.readShortcutLink(f).target; } catch { /* none yet */ }
  if (there && !/\\Practice Test\.exe$/i.test(old || '')) return;
  if (!there && read('shortcut.json', null)) return;
  if (shell.writeShortcutLink(f, there ? 'replace' : 'create', { target: process.execPath, cwd: APP, icon: process.execPath, iconIndex: 0, appUserModelId: 'gav.PracticeTest', description: 'Make, take and grade practice tests' })) keep('shortcut.json', { to: process.execPath });
}
const web = (u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); };
async function open() {
  const s = read('size.json', {});
  win = new BrowserWindow({ width: s.width || 1240, height: s.height || 900, minWidth: 380, minHeight: 500, show: false, title: 'Practice Test', backgroundColor: '#fdfdfb', autoHideMenuBar: true, webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  if (s.max) win.maximize();
  const home = `http://127.0.0.1:${port}`, wc = win.webContents;
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => e.preventDefault());
  let saved = false; const w = win;
  win.on('close', (e) => { if (!saved) { e.preventDefault(); if (w.closing) return; w.closing = true; w.hide(); Promise.race([wc.executeJavaScript('window.ptSave?.().then(() => 1)').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]).then(() => { saved = true; if (!w.isDestroyed()) w.close(); app.quit(); }); } const { width, height } = win.getNormalBounds(); keep('size.json', { width, height, max: win.isMaximized() }); });
  win.on('closed', () => { win = null; });
  wc.setWindowOpenHandler(({ url }) => { web(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, u) => { if (new URL(u).origin !== home) { e.preventDefault(); web(u); } });
  wc.on('context-menu', (_, p) => { const m = []; for (const w of p.dictionarySuggestions.slice(0, 4)) m.push({ label: w, click: () => wc.replaceMisspelling(w) }); if (m.length) m.push({ type: 'separator' }); if (p.isEditable) m.push({ role: 'cut' }); if (p.isEditable || p.selectionText) m.push({ role: 'copy' }); if (p.isEditable) m.push({ role: 'paste' }); if (m.length) Menu.buildFromTemplate(m).popup(); });
  try { await win.loadURL(home + '/'); } catch { if (win) { win.destroy(); fail(); } }
}
const fail = () => { dialog.showErrorBox('Practice Test could not start', 'Try opening it again. Details may be in the file "log.txt" in the "My data" folder.'); app.quit(); };

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_, p, ok) => ok(p === 'clipboard-sanitized-write'));
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CommandOrControl+=', visible: false }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'quit' }] }]));
    await start(); if (!port) return fail();
    await open(); try { shortcut(); } catch { /* the program works without it */ }
  });
}
