'use strict';
// Manymesh for Windows and Mac: the device's own page (web/index.html) with the Android app's connection screen (host.js),
// and the link to the board in this process (android MainActivity.kt; lib/service.js is MeshService).
const { app, BrowserWindow, crashReporter, Menu, Notification, Tray, clipboard, dialog, ipcMain, nativeImage, net, powerSaveBlocker, protocol, session, shell, systemPreferences } = require('electron');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { execFile } = require('child_process');
const i18n = require('./lib/i18n'), { t } = i18n;
const { Prefs } = require('./lib/prefs');
const { MapStore } = require('./lib/maps');
const { MeshService, DEVICE_ADDRESS } = require('./lib/service');
const { Bluetooth } = require('./lib/ble');
const { PinSetup } = require('./lib/pinsetup');
const brand = require('./lib/brand'), { bring } = require('./lib/move');
const { TcpLink } = require('./lib/tcp');
const serial = require('./lib/serial'), MAC = process.platform === 'darwin';
const { wifi, location } = MAC ? require('./lib/mac')(require('./mac/native.node')) : { wifi: require('./lib/wifi'), location: require('./lib/location') };

const ORIGIN = 'app://meshmesh', WEB = path.join(__dirname, 'web'); // web/: tools/collect.js
const SMOKE = process.argv.find(a => a.startsWith('--smoke=')); // the build's check: starts, writes a report, quits
const STORE = !!process.windowsStore; // the Microsoft Store package: Windows gives it its identity and meshcore:// links
if (!STORE && !MAC) app.setAppUserModelId('org.manymesh.windows');
if (SMOKE) app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'meshmesh-smoke-')));
crashReporter.start({ uploadToServer: false }); // nothing is sent: the dumps and meshmesh.log stay in the settings folder
if (!SMOKE && !app.requestSingleInstanceLock()) app.exit(0);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

/** Steps of a connection, written at once so that they outlive a crash. Never a PIN, a password or a message. */
function log(...words) {
  try {
    const file = path.join(app.getPath('userData'), 'meshmesh.log');
    if (fs.statSync(file, { throwIfNoEntry: false })?.size > 200000) fs.renameSync(file, file + '.old');
    fs.appendFileSync(file, `${new Date().toISOString()} ${words.join(' ').replace(/\s+/g, ' ')}\n`);
  } catch {}
}
process.on('uncaughtExceptionMonitor', e => log('error', e.stack || e));

let win = null, tray = null, service = null, pinSetup = null, bluetooth = null, prefs = null, maps = null, ready = false, quitting = false;
let pendingLink = null, located = {}, stopLocate = null, awake = null;
const shown = new Map();

/** Runs code in the page; the promise is its result. */
const page = (code, gesture = false) => (win && !win.isDestroyed() ? win.webContents.executeJavaScript(code, gesture) : Promise.reject(new Error('no window')));
const js = code => { if (ready) page(`window.MeshHost&&${code};0`).catch(e => console.error(e.message)); };
const q = JSON.stringify;
const toast = (text, tone) => js(`MeshHost.toast(${q(text)},${q(tone)})`);
function open() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

/** A meshcore:// link: host.js checks it and passes channel and contact links to the page. */
function channelLink(text) { if (ready) js(`MeshHost.channelLink(${q(text)})`); else pendingLink = text; }
const linkIn = argv => argv.find(a => /^meshcore:\/\//i.test(a));

// The page's files. host.css and host.js are the Android app's; win.js adds what Windows needs.
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json' };
const answer = (body, type, status = 200) => new Response(body, { status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
async function serve(request) {
  const url = new URL(request.url), name = decodeURIComponent(url.pathname).slice(1);
  if (url.host !== 'meshmesh') return answer('', 'text/plain', 404);
  if (name === 'phone-maps/tile') {
    const n = k => { const v = url.searchParams.get(k); return /^\d+$/.test(v || '') ? Number(v) : null; }, data = maps.read(n('z'), n('x'), n('y'), url.searchParams.get('area'));
    return data ? answer(data, 'application/octet-stream') : answer('', 'text/plain', 404);
  }
  const lang = /^i18n\/([a-z]{2})\.js$/.exec(name);
  if (lang && i18n.LANGS.includes(lang[1])) return answer(`globalThis.MeshMeshWebDict=${q(i18n.dictionary(lang[1]))};`, TYPES.js);
  if (name === 'index.html') {
    const add = (html, tag, text) => html.replace(tag, () => text + tag);
    let html = fs.readFileSync(path.join(WEB, name), 'utf8');
    html = add(html, '</head>', '<link rel="stylesheet" href="/host.css"><link rel="stylesheet" href="/win.css"><link rel="stylesheet" href="/pins.css">');
    const at = html.lastIndexOf('</body>');
    return answer(html.slice(0, at) + '<script src="/host.js"></script><script src="/jsqr.js"></script><script src="/win.js"></script><script src="/pins-rules.js"></script><script src="/pins.js"></script>' + html.slice(at), TYPES.html);
  }
  if (!['host.js', 'host.css', 'win.js', 'win.css', 'pins-rules.js', 'pins.js', 'pins.css', 'jsqr.js', 'networks.json'].includes(name)) return answer('', 'text/plain', 404);
  return answer(fs.readFileSync(path.join(WEB, name)), TYPES[name.split('.').pop()]);
}

function notify({ id, title, text, route, silent }) {
  if (!Notification.isSupported()) return;
  shown.get(id)?.close(); // one notification per message or game, replaced by its next news
  const n = new Notification({ title, body: text, silent });
  shown.set(id, n); while (shown.size > 100) shown.delete(shown.keys().next().value);
  n.on('click', () => { open(); if (route) js(`MeshHost.go(${q(route)})`); });
  n.show();
}

function trayMenu() {
  if (!tray) return;
  const on = service.state.state === 'connected';
  tray.setToolTip(brand.NAME + (on ? ' · ' + service.label : ''));
  tray.setContextMenu(Menu.buildFromTemplate([{ label: t('Открыть {0}', brand.NAME), click: open }, { label: t('Отключиться'), enabled: on, click: () => service.disconnect(t('Отключено')) },
    { type: 'separator' }, { label: t('Выйти'), click: () => app.quit() }]));
}

const updateInfo = { state: 'idle' };
function locate() {
  located = {}; stopLocate?.();
  const stop = stopLocate = location.watch(f => { located = f; stop?.(); });
  setTimeout(stop, 20000);
}
const mapCall = block => { try { return block(); } catch (e) { return 'ERR ' + e.message; } };

// MeshNative: calls that answer at once, and calls that do not.
const asks = {
  state: () => q(service.state), prefs: () => q(prefs.snapshot()), location: () => q(located), wardriveLocationState: () => q(service.wardriveState()),
  version: () => app.getVersion(), updateInfo: () => q(updateInfo),
  mapStorages: () => mapCall(() => q(maps.storages())), mapAreas: () => mapCall(() => q(maps.areas())), mapBegin: (s, m) => mapCall(() => maps.begin(String(s), String(m))),
  mapTile: (id, z, x, y, b64) => mapCall(() => { maps.tile(id, z, x, y, Buffer.from(String(b64), 'base64')); return 'OK'; }), mapFinish: id => mapCall(() => q(maps.finish(id))),
  mapDelete: id => mapCall(() => { maps.delete(id); return 'OK'; }), mapTiles: id => mapCall(() => q(maps.tiles(id))),
};
const calls = {
  async request(id, method, route, body) {
    const r = await service.request(method, String(route), body ?? null).catch(e => ({ status: 0, body: e.message, base64: false }));
    js(`MeshHost.done(${Number(id)},${r.status},${q(r.body)},${r.base64})`);
  },
  setAlerts: json => prefs.set('alerts', String(json)),
  language(code) { prefs.set('lang', i18n.use(code)); trayMenu(); },
  async scan(kind) {
    if (kind === 'ble') return bluetooth.scan();
    let list = [];
    if (kind === 'usb') list = (await serial.list()).map(p => ({ id: p.path, name: serial.describe(p), native: serial.isNative(p) }));
    if (kind === 'wifi') list = await wifi.scan().catch(e => { toast(e.message, 'warn'); return []; }).then(l => l.map(n => ({ ...n, name: n.id, saved: prefs.password(n.id) !== null })));
    js(`MeshHost.devices(${q(kind)},${q(list)},true)`);
  },
  stopScan: () => bluetooth.stop(),
  async connect(json) {
    const s = JSON.parse(json);
    if (s.kind === 'usb') return service.connectUsb(s.id);
    if (s.kind === 'ble') return service.connectBle(String(s.id));
    if (s.kind === 'tcp') { prefs.set('bridge', `${s.host}:${s.port}`); return service.connectTcp(String(s.host), Number(s.port) || 8771); }
    if (s.kind === 'wifi') {
      const address = String(s.address || '').trim() || DEVICE_ADDRESS;
      if (!/^[a-z0-9.-]+(:\d+)?$/i.test(address)) return toast(t('Неверный адрес'), 'bad');
      prefs.set('address', address); return service.connectWifi(s.ssid || null, String(s.password || ''), address);
    }
  },
  disconnect: () => service.disconnect(t('Отключено')),
  async saveFile(name, type, b64) {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(String(name))) }); if (r.canceled) return;
    try { fs.writeFileSync(r.filePath, Buffer.from(b64, 'base64')); toast(t('Файл сохранён'), 'ok'); } catch (e) { toast(t('Файл не сохранён: {0}', e.message), 'bad'); }
  },
  wardriveLocation: on => service.wardriveLocation(!!on), locate,
  pasteContact() {
    const link = clipboard.readText().trim();
    if (/^meshcore:\/\/contact\/add\?/i.test(link) && link.length <= 512) channelLink(link); else toast(t('Неверный контакт'), 'bad');
  },
  shareContact(link) { if (/^meshcore:\/\/contact\/add\?/.test(link) && link.length <= 512) { clipboard.writeText(link); toast(t('Ссылка скопирована'), 'ok'); } },
  async scanQr() { if (MAC) await systemPreferences.askForMediaAccess('camera').catch(() => {}); const text = await page('MeshWin.scanQr()'); if (text) channelLink(text); },
  // Like an Android build that is not from the site: there is no published Windows build to update from.
  checkUpdate: () => js(`MeshHost.update(${q({ state: 'off', message: t('Эта сборка установлена не с сайта: обновлять её нужно вручную') })})`),
  installUpdate() {}, flashFirmware: retry => service.flashFirmware(!!retry),
  // The pin setup page (page/pins.js); the answer comes back by its number.
  async pins(id, action, arg) { const r = await pinSetup.run(String(action), arg).then(value => ({ value }), e => ({ error: e.message })); js(`MeshPins.done(${Number(id)},${q(r)})`); },
};

function createWindow() {
  win = new BrowserWindow({ width: 1100, height: 820, minWidth: 360, minHeight: 480, show: !SMOKE, backgroundColor: '#080C11', title: brand.NAME, icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const web = win.webContents, visible = () => { const on = win.isVisible() && !win.isMinimized() && win.isFocused(); service.visible = on; js(`(MeshHost.hidden=${!on})`); };
  for (const e of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) win.on(e, visible);
  web.on('did-finish-load', () => {
    ready = true; if (pinSetup.held) pinSetup.run('end').catch(() => {}); // the page was loaded anew
    visible(); js(`MeshHost.state(${q(service.state)})`);
    if (pendingLink) { const l = pendingLink; pendingLink = null; channelLink(l); }
    if (SMOKE) smoke();
  });
  web.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) ready = false; }); // not the page's own #routes
  const outside = url => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); };
  web.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  web.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); if (/^meshcore:/i.test(url)) channelLink(url); else outside(url); } });
  web.on('render-process-gone', (e, d) => { log('page gone', d.reason, d.exitCode); if (!quitting) win.reload(); });
  web.on('select-bluetooth-device', (e, devices, choose) => { e.preventDefault(); bluetooth.select(devices, choose); });
  // Alt+Left (on a Mac Command+[, as in Safari) and the mouse's back button do what Android's back does.
  const back = () => { if (ready) page('MeshHost.back()').then(handled => { if (!handled) win.minimize(); }, () => {}); };
  win.on('app-command', (e, c) => { if (c === 'browser-backward') { e.preventDefault(); back(); } });
  web.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && (MAC ? i.meta && i.key === '[' : i.alt && i.key === 'ArrowLeft')) { e.preventDefault(); back(); } });
  // Closing the window keeps a live link in the tray, as the Android service does in the background.
  win.on('close', e => {
    if (quitting || !tray || service.idle) return;
    e.preventDefault(); win.hide();
    if (!prefs.get('tray_told')) { prefs.set('tray_told', true); notify({ id: 'tray', title: brand.NAME, text: t('Связь с платой остаётся. Выйти можно через значок у часов'), route: '', silent: true }); }
  });
  win.loadURL(ORIGIN + '/index.html');
}

/** A known board plugged in while nothing else is connected: connect to it, as Android offers to. */
function watchUsb() {
  let known = null;
  setInterval(async () => {
    const now = await serial.list().catch(() => null); if (!now) return;
    const paths = new Set(now.map(p => p.path)), changed = known && (now.some(p => !known.has(p.path)) || [...known].some(p => !paths.has(p)));
    const fresh = known && now.find(p => !known.has(p.path) && serial.isKnownBoard(p)); known = paths;
    if (service.flashing) return;
    if (changed) calls.scan('usb');
    if (fresh && service.idle) service.connectUsb(fresh.path);
  }, 2000);
}

async function smoke() {
  const report = { version: app.getVersion(), electron: process.versions.electron, platform: process.platform, store: STORE };
  try {
    await new Promise(r => setTimeout(r, 1500));
    Object.assign(report, await page(`({title:document.title,panel:document.getElementById('hostPanel')?.innerText||'',lang:document.documentElement.lang,secure:isSecureContext,bluetooth:!!navigator.bluetooth,dict:!!window.MeshMeshWebDict,ble:!!window.MeshBle,storages:MeshNative.mapStorages()})`));
    report.ports = (await serial.list()).length; // the native serial module loads
    // What Windows answers about the position and Wi-Fi; a build machine usually has neither.
    report.location = await new Promise(r => { const stop = location.watch(f => { stop(); r(Object.keys(f).join() + ' ' + (f.error || '')); }); setTimeout(r, 15000, 'no answer'); });
    report.wifi = await Promise.race([wifi.scan().then(l => l.length, e => e.message), new Promise(r => setTimeout(r, 15000, 'no answer'))]);
    // A Store package has its own view of the temporary folder: netsh must see the Wi-Fi profile written there.
    const file = path.join(app.getPath('temp'), `meshmesh-${process.pid}.txt`); fs.writeFileSync(file, 'seen');
    if (!MAC) report.child = await new Promise(r => execFile('powershell.exe', ['-NoProfile', '-Command', `Get-Content -LiteralPath '${file}'`], { windowsHide: true }, (e, out) => r(e ? e.message : out.trim()))); fs.rmSync(file);
    if (MAC) report.menu = Menu.getApplicationMenu().items.map(i => i.role || i.label).join();
    report.radio = await Promise.race([page('navigator.bluetooth.getAvailability()'), new Promise(r => setTimeout(r, 10000, 'no answer'))]);
    const to = process.argv.find(a => a.startsWith('--connect=')); // a simulated board: {"kind":"wifi","address":"127.0.0.1:8790"}
    if (to) {
      await calls.connect(to.slice(10)); await new Promise(r => setTimeout(r, 3000));
      report.board = service.state; report.home = await page(`document.body.innerText.slice(0,300)`);
    }
    fs.writeFileSync(SMOKE.slice(8) + '.png', (await win.webContents.capturePage()).toPNG());
  } catch (e) { report.error = e.message; }
  fs.writeFileSync(SMOKE.slice(8), JSON.stringify(report, null, 1)); quitting = true; app.exit(report.error ? 1 : 0);
}

app.on('second-instance', (e, argv) => { open(); const l = linkIn(argv); if (l) channelLink(l); });
app.on('activate', open); // a click on the Dock's icon
let linkAtStart = null; // macOS gives a link in an event, also the one that started the program
app.on('open-url', (e, url) => { e.preventDefault(); if (!linkIn([url])) return; if (win) { open(); channelLink(url); } else linkAtStart = url; });
app.on('before-quit', () => { quitting = true; });
let left = false;
app.on('will-quit', e => { if (!left && service) { e.preventDefault(); left = true; Promise.race([service.disconnect(null), new Promise(r => setTimeout(r, 5000))]).finally(() => app.exit(0)); } }); // back to the computer's own Wi-Fi
app.on('window-all-closed', () => app.quit());

app.whenReady().then(() => {
  const dir = app.getPath('userData');
  let moved = false; if (!SMOKE) try { moved = bring(path.join(app.getPath('appData'), 'MeshMesh'), dir); } catch (e) { log('old settings', e.message); }
  prefs = new Prefs(path.join(dir, 'settings.json'));
  const system = app.getPreferredSystemLanguages().map(l => l.toLowerCase().split('-')[0]).map(l => (l === 'be' ? 'ru' : l)).find(l => i18n.LANGS.includes(l));
  i18n.init(path.join(WEB, 'i18n'), path.join(__dirname, 'i18n'), prefs.get('lang') || system || 'en');
  maps = new MapStore({ phone: path.join(dir, 'maps') });
  bluetooth = new Bluetooth(page, (list, done) => js(`MeshHost.devices('ble',${q(list)},${done})`), id => prefs.get('ble_paired', []).includes(id));
  bluetooth.log = (...w) => log('bluetooth:', ...w);
  log('start', app.getVersion(), 'Electron', process.versions.electron, process.getSystemVersion(), STORE ? 'Store' : '', moved ? 'settings of MeshMesh taken over' : '');
  bluetooth.onError = text => toast(text, 'warn');
  service = new MeshService({ dir, prefs, serial, tcp: TcpLink, bluetooth, wifi, watchLocation: location.watch, notify,
    keepAwake: on => { if (on) awake = powerSaveBlocker.start('prevent-app-suspension'); else if (awake !== null) { powerSaveBlocker.stop(awake); awake = null; } } });
  pinSetup = new PinSetup({ serial, service, progress: (text, percent) => js(`MeshPins.progress(${q(text)},${q(percent ?? null)})`) });
  let last = '';
  service.onState = s => { if (last !== (last = [s.state, s.kind, s.message || ''].join(' '))) log('state', last); js(`MeshHost.state(${q(s)})`); trayMenu(); };

  const ours = frame => { try { return new URL(frame.url).origin === ORIGIN || frame.url.startsWith(ORIGIN + '/'); } catch { return false; } };
  ipcMain.on('ask', (e, name, args) => { e.returnValue = ours(e.senderFrame) && Object.hasOwn(asks, name) ? asks[name](...args) : null; });
  ipcMain.on('call', (e, name, args) => { if (ours(e.senderFrame) && Object.hasOwn(calls, name)) Promise.resolve().then(() => calls[name](...args)).catch(err => toast(err.message, 'bad')); });
  ipcMain.on('ble', (e, kind, value) => { if (ours(e.senderFrame)) bluetooth.event(kind, value); });

  const s = session.defaultSession;
  s.protocol.handle('app', serve);
  s.setPermissionRequestHandler((web, name, done, d) => done((d.requestingUrl || '').startsWith(ORIGIN + '/') && ((name === 'media' && !d.mediaTypes?.includes('audio')) || name === 'clipboard-sanitized-write' || name === 'fullscreen')));
  // The PIN shown on the board, asked for by Windows' pairing.
  // Only the newest question is answered: Chromium gives an answer to whatever pairing is under way, and one that comes
  // too early or twice crashes it.
  let asked = 0;
  if (!MAC) s.setBluetoothPairingHandler( // macOS asks for the PIN itself
  (d, reply) => {
    const n = ++asked, done = r => { if (n !== asked) return; asked++; log('pairing answer', r.confirmed ? 'yes' : 'no'); reply(r); };
    log('pairing', d.pairingKind);
    if (d.pairingKind === 'providePin') { open(); page('MeshWin.askPin()').then(pin => done({ confirmed: !!pin, pin: pin || undefined }), () => done({ confirmed: false })); }
    else if (d.pairingKind === 'confirmPin') page(`MeshWin.confirmPin(${q(String(d.pin))})`).then(ok => done({ confirmed: !!ok }), () => done({ confirmed: false }));
    else done({ confirmed: true });
  });
  // OpenStreetMap asks applications to name themselves.
  s.webRequest.onBeforeSendHeaders({ urls: ['https://*.openstreetmap.org/*'] }, (d, done) => done({ requestHeaders: { ...d.requestHeaders, 'User-Agent': `Manymesh-${MAC ? 'Mac' : 'Windows'}/${app.getVersion()}` } }));

  // On a Mac copying and pasting by keyboard works only through this menu.
  if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  else Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: brand.NAME, submenu: [{ role: 'zoomIn', accelerator: 'Ctrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'quit' }] }]));
  if (!SMOKE) {
    if (app.isPackaged && !STORE) app.setAsDefaultProtocolClient('meshcore');
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize(MAC ? { width: 18, height: 18 } : { width: 32, height: 32 })); if (!MAC) tray.on('click', open); trayMenu();
    pendingLink = linkAtStart || linkIn(process.argv) || null;
  }
  createWindow(); if (!SMOKE) watchUsb();
});
