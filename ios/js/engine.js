'use strict';
// MeshMesh for iPhone without its screen: what MeshNative (page/native.js) answers, and the link to the board. The same
// classes as in the Windows app (windows/lib); windows/main.js is this file's counterpart there.
const { sync, ask, tell, on, hear, log } = require('./native');
const { fs, path } = require('./node');
const { Bluetooth, TcpLink, wifi } = require('./links');
const i18n = require('../../windows/lib/i18n'), { t } = i18n;
const { Prefs } = require('../../windows/lib/prefs');
const { MapStore } = require('../../windows/lib/maps');
const { MeshService, DEVICE_ADDRESS } = require('../../windows/lib/service');

let env = {}, prefs, maps, service, bluetooth, ready = false, pendingLink = null, located = {}, stopLocate = null;
const q = v => JSON.stringify(v ?? null).replace(/\u2028|\u2029/g, c => (c === '\u2028' ? '\\u2028' : '\\u2029'));
const js = code => { if (ready) tell('page', { code: `window.MeshHost&&${code};0` }); };
const toast = (text, tone) => js(`MeshHost.toast(${q(text)},${q(tone)})`);
function channelLink(text) { if (ready) js(`MeshHost.channelLink(${q(text)})`); else pendingLink = text; }

// One reader of the phone's position for the nearest networks and the wardrive log.
const watchers = new Set();
hear('location', f => { for (const w of [...watchers]) w(f); });
function watchLocation(onFix) {
  watchers.add(onFix); if (watchers.size === 1) tell('location.start');
  return () => { if (watchers.delete(onFix) && !watchers.size) tell('location.stop'); };
}
function locate() {
  located = {}; stopLocate?.();
  const stop = stopLocate = watchLocation(f => { located = f; setTimeout(() => stop()); });
  setTimeout(stop, 20000);
}
const mapCall = block => { try { return block(); } catch (e) { return 'ERR ' + e.message; } };
const asks = {
  state: () => q(service.state), prefs: () => q(prefs.snapshot()), location: () => q(located), wardriveLocationState: () => q(service.wardriveState()),
  version: () => env.version, updateInfo: () => '{"state":"idle"}',
  mapStorages: () => mapCall(() => q(maps.storages())), mapAreas: () => mapCall(() => q(maps.areas())), mapBegin: (s, m) => mapCall(() => maps.begin(String(s), String(m))),
  mapTile: (id, z, x, y, b64) => mapCall(() => { maps.tile(id, z, x, y, Buffer.from(String(b64), 'base64')); return 'OK'; }), mapFinish: id => mapCall(() => q(maps.finish(id))),
  mapDelete: id => mapCall(() => { maps.delete(id); return 'OK'; }), mapTiles: id => mapCall(() => q(maps.tiles(id))),
};
const calls = {
  async request(id, method, route, body) {
    const r = await service.request(method, String(route), body ?? null).catch(e => ({ status: 0, body: e.message, base64: false }));
    js(`MeshHost.done(${Number(id)},${r.status},${q(r.body)},${!!r.base64})`);
  },
  setAlerts(json) { prefs.set('alerts', String(json)); tell('notify.allow'); },
  language: code => prefs.set('lang', i18n.use(code)),
  async scan(kind) { if (kind === 'ble') return bluetooth.scan(); js(`MeshHost.devices(${q(kind)},[],true)`); },
  stopScan: () => bluetooth.stop(),
  async connect(json) {
    const s = JSON.parse(json); bluetooth.cancel();
    if (s.kind === 'ble') return service.connectBle(String(s.id));
    if (s.kind === 'tcp') { prefs.set('bridge', `${s.host}:${s.port}`); return service.connectTcp(String(s.host), Number(s.port) || 8771); }
    if (s.kind === 'wifi') {
      const address = String(s.address || '').trim() || DEVICE_ADDRESS;
      if (!/^[a-z0-9.-]+(:\d+)?$/i.test(address)) return toast(t('Неверный адрес'), 'bad');
      prefs.set('address', address); return service.connectWifi(s.ssid || null, String(s.password || ''), address);
    }
  },
  disconnect() { bluetooth.cancel(); return service.disconnect(t('Отключено')); },
  saveFile: (name, type, b64) => ask('file.save', { name: path.basename(String(name)), data: b64 }).then(saved => { if (saved) toast(t('Файл сохранён'), 'ok'); }, e => toast(t('Файл не сохранён: {0}', e.message), 'bad')),
  wardriveLocation: on => service.wardriveLocation(!!on), locate,
  pasteContact() {
    const link = String(sync('clipboard') || '').trim();
    if (/^meshcore:\/\/contact\/add\?/i.test(link) && link.length <= 512) channelLink(link); else toast(t('Неверный контакт'), 'bad');
  },
  shareContact(link) { if (/^meshcore:\/\/contact\/add\?/.test(link) && link.length <= 512) tell('share', { text: link }); },
  scanQr: () => ask('qr').then(text => { if (text) channelLink(text); }, () => toast(t('Нет доступа к камере: разрешите его в настройках iPhone'), 'bad')),
  checkUpdate: () => js(`MeshHost.update(${q({ state: 'off', message: t('Эта сборка установлена не с сайта: обновлять её нужно вручную') })})`),
  installUpdate() {}, flashFirmware: () => toast(t('Прошивка ставится с компьютера'), 'warn'),
};

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };
/** A file of the page: {type, text} or {type, data} in base64, or null. */
function serve(route) {
  const [name, query] = route.replace(/^\//, '').split('?');
  if (name === 'phone-maps/tile') {
    const p = new URLSearchParams(query || ''), n = k => (/^\d+$/.test(p.get(k) || '') ? Number(p.get(k)) : null), data = maps.read(n('z'), n('x'), n('y'), p.get('area'));
    return data && { type: 'application/octet-stream', data: data.toString('base64') };
  }
  const lang = /^i18n\/([a-z]{2})\.js$/.exec(name);
  if (lang) return i18n.LANGS.includes(lang[1]) ? { type: TYPES.js, text: `globalThis.MeshMeshWebDict=${q(i18n.dictionary(lang[1]))};` } : null;
  if (!['index.html', 'host.js', 'host.css', 'native.js', 'ios.css', 'networks.json'].includes(name)) return null;
  let text = fs.readFileSync(path.join(env.web, name), 'utf8');
  if (name === 'index.html') {
    const at = text.lastIndexOf('</body>'), head = text.indexOf('</head>');
    text = text.slice(0, head) + '<link rel="stylesheet" href="/host.css"><link rel="stylesheet" href="/ios.css"><script src="/native.js"></script>' + text.slice(head, at) + '<script src="/host.js"></script>' + text.slice(at);
  }
  return { type: TYPES[name.split('.').pop()], text };
}

/** {dir: the app's files, web, own: its resources, version, languages: the phone's} */
function start(json) {
  env = JSON.parse(json); prefs = new Prefs(path.join(env.dir, 'settings.json'));
  const system = env.languages.map(l => l.toLowerCase().split('-')[0]).map(l => (l === 'be' ? 'ru' : l)).find(l => i18n.LANGS.includes(l));
  i18n.init(path.join(env.web, 'i18n'), env.own, prefs.get('lang') || system || 'en');
  maps = new MapStore({ phone: path.join(env.dir, 'maps') });
  bluetooth = new Bluetooth((list, done) => js(`MeshHost.devices('ble',${q(list)},${done})`), id => prefs.get('ble_paired', []).includes(id));
  bluetooth.onError = text => toast(text, 'warn');
  service = new MeshService({ dir: env.dir, prefs, serial: { list: async () => [] }, tcp: TcpLink, bluetooth, wifi, watchLocation, notify: n => tell('notify', { ...n, key: n.id }), pollMs: env.pollMs });
  let last = '';
  service.onState = s => { const line = [s.state, s.kind, s.message || ''].join(' '); if (line !== last) log('state', last = line); js(`MeshHost.state(${q(s)})`); };
}
hear('visible', on => { service.visible = on; js(`(MeshHost.hidden=${!on})`); });
hear('link', text => { if (/^meshcore:\/\//i.test(text)) channelLink(text); });
hear('go', route => js(`MeshHost.go(${q(route)})`));
hear('page', on => { ready = on; if (!on) return; js(`MeshHost.state(${q(service.state)})`); if (pendingLink) { const l = pendingLink; pendingLink = null; channelLink(l); } });

module.exports = {
  start, serve: route => { try { return JSON.stringify(serve(route)); } catch (e) { log('serve', route, e); return 'null'; } },
  ask(name, json) { try { return Object.hasOwn(asks, name) ? asks[name](...JSON.parse(json)) : null; } catch (e) { log(name, e); return null; } },
  call(name, json) { if (Object.hasOwn(calls, name)) Promise.resolve().then(() => calls[name](...JSON.parse(json))).catch(e => { log(name, e); toast(e.message, 'bad'); }); },
  on: (kind, json) => { on(kind, JSON.parse(json)); },
};
