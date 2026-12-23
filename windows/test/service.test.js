'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), http = require('http'), net = require('net'), os = require('os'), path = require('path');
const { MeshService } = require('../lib/service');
const { Prefs } = require('../lib/prefs');
const { TcpLink } = require('../lib/tcp');
const { Bluetooth } = require('../lib/ble');
const wifi = require('../lib/wifi'), i18n = require('../lib/i18n');
const { sleep } = require('../lib/util');
const until = async (f, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (f()) return; assert.fail('timeout: ' + f); };
const listen = server => new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));

const KEY = '5A'.repeat(32);
function board() {
  const b = { rx: 1, messages: [], commands: [] };
  b.answer = c => { b.commands.push(c); return c === 'status' ? JSON.stringify({ board_name: 'Test board', name: 'Sam', node: '0123456789ABCDEF', public_key: KEY, rx: b.rx, wifi: true }) : c === 'messages' ? JSON.stringify(b.messages) : c === 'channels' ? '{"channels":[{"id":"FF0123456789ABCD","name":"#hill"}]}'
    : c === 'connections' ? '{"ssid":"MM-TEST","password":"SECRETPASS"}' : c === 'nodes' ? '[]' : c.startsWith('chess') || c === 'duel' ? '{"games":[]}' : 'OK'; };
  return b;
}
function make(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-test-')), prefs = new Prefs(path.join(dir, 'settings.json')), notes = [], states = [];
  const s = new MeshService({ dir, prefs, tcp: TcpLink, notify: n => notes.push(n), pollMs: 30, watchLocation: () => () => {}, ...extra }); s.onState = x => states.push(x);
  return { s, prefs, notes, states, dir };
}

test('connects over TCP, keeps the password, notifies in the background, reports a lost link', async () => {
  const b = board(), sockets = [];
  const server = net.createServer(c => { sockets.push(c); c.on('error', () => {}); c.on('data', d => { for (const l of d.toString().split('\n').filter(Boolean)) c.write(b.answer(l) + '\n'); }); }), port = await listen(server);
  const { s, prefs, notes } = make();
  await s.connectTcp('127.0.0.1', port); assert.equal(s.state.state, 'connected'); assert.equal(s.label, 'Test board · Sam');
  await until(() => prefs.password('MM-TEST') === 'SECRETPASS'); assert.equal(prefs.snapshot().last.kind, 'tcp');
  s.visible = false; await until(() => b.commands.filter(c => c === 'status').length > 4); assert.deepEqual(notes, []);
  b.messages = [{ source: 'AAAA', name: 'Kim', destination: '01', id: 1, session: 1, text: 'hello' }, { source: 'AAAA', name: 'Kim', destination: 'ALL', id: 2, session: 1, text: 'to all' }, { source: 'AAAA', name: 'Kim', destination: 'FF0123456789ABCD', id: 3, session: 1, text: '@[Sam] up?' }, { source: 'me', destination: 'AAAA', id: 4, session: 1, text: 'mine', outgoing: true }]; b.rx++;
  await until(() => notes.length >= 2); await sleep(100);
  assert.deepEqual(notes.map(n => [n.title, n.text, n.route]), [['Kim', 'hello', 'chat/AAAA'], ['@ #hill · Kim', '@[Sam] up?', 'chat/FF0123456789ABCD']]);
  sockets.forEach(c => c.destroy()); await until(() => s.state.state === 'lost'); assert.equal(notes.at(-1).id, 'lost'); assert.ok(s.idle);
  server.close();
});
test('a new attempt replaces one that hangs', async () => {
  const b = board(), silent = net.createServer(() => {}), good = net.createServer(c => c.on('data', d => { for (const l of d.toString().split('\n').filter(Boolean)) c.write(b.answer(l) + '\n'); }));
  const [p1, p2] = [await listen(silent), await listen(good)], { s, states } = make();
  const hung = s.connectTcp('127.0.0.1', p1); await sleep(100); await s.connectTcp('127.0.0.1', p2); await hung;
  assert.equal(s.state.state, 'connected'); assert.ok(!states.some(x => x.state === 'failed')); await s.disconnect('bye'); assert.equal(s.state.message, 'bye'); silent.close(); good.close();
});
test('Wi-Fi: wrong password, right password, silent address', async () => {
  const b = board(), want = 'Basic ' + Buffer.from('meshmesh:right').toString('base64');
  const server = http.createServer((q, r) => { if (q.headers.authorization !== want) { r.statusCode = 401; return r.end(); } r.end(q.url === '/api/config' ? '{}' : b.answer(q.url.slice(5))); }), port = await listen(server);
  const { s } = make({ wifi });
  await s.connectWifi(null, 'wrong', '127.0.0.1:' + port); assert.equal(s.state.state, 'failed'); assert.match(s.state.message, /Неверный пароль/);
  await s.connectWifi(null, 'right', '127.0.0.1:' + port); assert.equal(s.state.state, 'connected');
  server.close(); server.closeAllConnections(); for (let i = 0; i < 3; i++) assert.equal((await s.request('GET', '/api/status')).status, 0); assert.equal(s.state.state, 'lost');
});
test('a firmware update hands the port over and connects again; a failure offers a repeat', async () => {
  const b = { ...board() }, server = net.createServer(c => { c.on('error', () => {}); c.on('data', d => { for (const l of d.toString().split('\n').filter(Boolean)) c.write(b.answer(l).replace('{', '{"board":"heltec_v4","psram":8000000,') + '\n'); }); }), port = await listen(server);
  let calls = 0; const flash = async (p, env) => { assert.deepEqual([p.kind, env], ['tcp', 'heltec_v4_r8']); if (!calls++) throw new Error('cable'); return '9.9.9'; };
  const { s } = make({ flash }); await s.connectTcp('127.0.0.1', port);
  await s.flashFirmware(false); assert.equal(s.state.state, 'failed'); assert.equal(s.state.flash, true);
  await s.flashFirmware(true); assert.equal(s.state.state, 'connected'); await s.disconnect('x'); server.close();
});
test('Bluetooth: the chosen device is picked from the search, lines are carried, a lost link is told', async () => {
  const b = board(), chosen = []; let bt;
  const page = async code => {
    if (code === 'MeshBle.request()') { const id = await new Promise(r => { bt.select([{ deviceId: 'aa', deviceName: 'Unknown or Unsupported Device (aa)' }], r); setTimeout(() => bt.select([{ deviceId: 'aa', deviceName: 'MeshCore-One' }, { deviceId: 'bb', deviceName: 'MeshCore-Two' }], r), 20); }); chosen.push(id); return id ? { id } : { error: 'NotFoundError' }; }
    const m = /write\("(.*)"\)/.exec(code); if (m) for (const l of Buffer.from(m[1], 'base64').toString().split('\n').filter(Boolean)) setImmediate(() => bt.event('data', Buffer.from(b.answer(l) + '\n').toString('base64')));
    return {};
  };
  const lists = []; bt = new Bluetooth(page, (l, done) => lists.push([l.map(x => x.name), done]), () => false);
  const { s } = make({ bluetooth: bt });
  const scan = bt.scan(); await sleep(60); assert.deepEqual(lists.at(-1), [['MeshCore-One', 'MeshCore-Two'], false]);
  await s.connectBle('bb'); await scan; assert.equal(chosen.at(-1), 'bb'); assert.equal(s.state.state, 'connected');
  bt.event('closed'); assert.equal(s.state.state, 'lost');
  await s.connectBle('aa'); assert.equal(s.state.state, 'connected'); assert.equal(chosen.at(-1), 'aa'); // the last device, without a scan
  await s.disconnect('x');
});
test('netsh output in any language, and the profile', () => {
  const text = 'Interface name : Wi-Fi\r\nThere are 2 networks\r\n\r\nSSID 1 : MM-6B60\r\n    Network type            : Infrastructure\r\n    BSSID 1                 : 7c:4f:ad:00:00:01\r\n         Signal             : 80%\r\nSSID 2 : Zu Hause\r\n    BSSID 1 : 00:00:00:00:00:00\r\n         Signal             : 99 %\r\n';
  assert.deepEqual(wifi.parseNetworks(text), [{ id: 'Zu Hause', rssi: -50 }, { id: 'MM-6B60', rssi: -60 }]);
  assert.equal(wifi.parseCurrent('    Name : Wi-Fi\r\n    SSID                   : My net\r\n    BSSID                  : 00:11\r\n'), 'My net'); assert.equal(wifi.parseCurrent('  State : disconnected'), null);
  assert.match(wifi.profile('MM-1', 'a<b&c'), /<keyMaterial>a&#60;b&#38;c</);
});
test('settings keep what is written; texts over the page\'s dictionaries', () => {
  const { prefs, dir } = make(); prefs.set('lang', 'de'); prefs.savePassword('MM-1', 'x'); assert.deepEqual(new Prefs(path.join(dir, 'settings.json')).snapshot().passwords, { 'MM-1': 'x' });
  const repo = path.join(__dirname, '../..'); i18n.init(path.join(repo, 'i18n/web'), path.join(__dirname, '../i18n'), 'en');
  assert.equal(i18n.t('В телефоне'), 'On this computer'); assert.equal(i18n.t('Нет ответа устройства на «{0}»', 'status').includes('status'), true);
  i18n.use('ru');
});
