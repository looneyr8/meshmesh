'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), http = require('http'), net = require('net'), path = require('path');
const { phone } = require('./phone');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (f()) return; assert.fail('timeout: ' + f); };
const KEY = '5A'.repeat(32);
function board() {
  const b = { rx: 1, messages: [] };
  b.answer = c => (c === 'status' ? JSON.stringify({ board_name: 'Test board', name: 'Sam', node: '0123456789ABCDEF', public_key: KEY, rx: b.rx, wifi: true }) : c === 'messages' ? JSON.stringify(b.messages)
    : c === 'channels' ? '{"channels":[]}' : c === 'connections' ? '{"ssid":"MM-TEST","password":"SECRETPASS"}' : c === 'nodes' ? '[]' : c.startsWith('chess') || c === 'duel' ? '{"games":[]}' : 'OK');
  return b;
}
const ble = JSON.stringify({ kind: 'ble', id: 'AA' });
const settled = p => until(() => ['connected', 'failed'].includes(p.state().state));

test('Bluetooth: scan, connect, commands, messages kept, news in the background, a lost link', async () => {
  const b = board(), p = phone({ answer: b.answer }); p.fire('page', true);
  p.call('scan', 'ble'); await until(() => p.pages.some(c => c.includes('MeshCore-Sam')));
  p.call('stopScan'); p.call('connect', ble); await settled(p);
  assert.equal(p.state().state, 'connected'); assert.equal(p.state().label, 'Test board · Sam · Bluetooth');
  await until(() => JSON.parse(p.ask('prefs')).passwords['MM-TEST'] === 'SECRETPASS');
  b.messages = [{ source: 'AAAA', name: 'Kim', destination: '01', id: 1, session: 1, text: 'привет, hello' }];
  p.call('request', 7, 'GET', '/api/messages', null); await until(() => p.pages.some(c => c.includes('MeshHost.done(7,200,') && c.includes('привет')));
  assert.ok(fs.readdirSync(path.join(p.dir, 'messages')).includes(KEY.toLowerCase() + '.json'));
  p.fire('visible', false); await sleep(200); assert.deepEqual(p.notes, []);
  b.messages.push({ source: 'AAAA', name: 'Kim', destination: '01', id: 2, session: 1, text: 'second' }); b.rx++;
  await until(() => p.notes.length === 1); assert.equal(p.notes[0].title, 'Kim'); assert.match(p.notes[0].key, /^message/); assert.equal(p.notes[0].route, 'chat/AAAA');
  p.fire('ble.closed', { reason: '' }); assert.equal(p.state().state, 'lost'); await until(() => p.notes.length === 2);
});
test('in the background nothing comes from a blocked person, and offensive words are hidden', async () => {
  const b = board(), p = phone({ answer: b.answer }); p.fire('page', true); p.call('setAlerts', JSON.stringify({ blocked: [{ ids: ['BBBB'], name: 'Pest' }], mask: '(^|[^\\p{L}])(?:darn)(?![\\p{L}])' }));
  p.call('connect', ble); await settled(p); b.messages = [{ source: 'AAAA', name: 'Kim', destination: '01', id: 1, session: 1, text: 'first' }];
  p.fire('visible', false); await sleep(200);
  b.messages.push({ source: 'BBBB', name: 'Pest', destination: '01', id: 2, session: 1, text: 'spam' }, { source: 'AAAA', name: 'Kim', destination: '01', id: 3, session: 1, text: 'oh darn!' }); b.rx++;
  await until(() => p.notes.length === 1); await sleep(150); assert.deepEqual(p.notes.map(n => [n.title, n.text]), [['Kim', 'oh ****!']]);
});
test('the texts of an iPhone do not speak of Android', () => {
  const p0 = phone();
  for (const l of ['en', 'de', 'zh']) { const d = JSON.parse(p0.serve(`i18n/${l}.js`).text.replace(/^[^{]*/, '').replace(/;$/, '')); assert.doesNotMatch(d['Для обновления подключите плату кабелем USB к компьютеру или телефону с Android'], /Android/); assert.doesNotMatch(d['В Android'], /Android/); }
});
for (const where of ['connect', 'services', 'pair', 'listen']) test(`Bluetooth: a link lost at "${where}" is made again`, async () => {
  const p = phone({ answer: board().answer, drops: [where] }); p.call('connect', ble); await settled(p);
  assert.equal(p.state().state, 'connected'); assert.equal(p.attempts, 2);
});
test('Bluetooth: reasons the person can act on, in English', async () => {
  for (const [step, code, text] of [['connect', 'off', /Bluetooth is off/], ['connect', 'denied', /allow it/], ['services', 'service', /not a? ?Manymesh/i], ['pair', 'forgotten', /Forget This Device/], ['pair', 'refused', /check the PIN/]]) {
    const p = phone({ errors: { [step]: code } }); p.call('connect', ble); await settled(p);
    assert.equal(p.state().state, 'failed'); assert.match(p.state().message, text); assert.equal(p.attempts, 1);
  }
});
test('Bluetooth: cancelled while it connects', async () => {
  const p = phone({ answer: board().answer, drops: Array(9).fill('services') }); p.call('connect', ble); await until(() => p.attempts === 1);
  p.call('disconnect'); await sleep(1500); assert.equal(p.state().state, 'idle'); assert.equal(p.attempts, 1);
});
function httpBoard(b, password) {
  return new Promise(done => { const s = http.createServer((q, r) => {
    if (q.headers.authorization !== 'Basic ' + Buffer.from('meshmesh:' + password).toString('base64')) { r.statusCode = 401; return r.end(); }
    r.end(q.url === '/api/config' ? '{}' : b.answer(q.url.replace('/api/', '')));
  }).listen(0, '127.0.0.1', () => done(s)); });
}
test('Wi-Fi: joined by hand, joined by the app, not joined, a wrong password', async () => {
  const s = await httpBoard(board(), 'SECRETPASS'), url = 'http://127.0.0.1:' + s.address().port;
  const go = async (wifi, password = 'SECRETPASS', ssid = '') => { const p = phone({ wifi }); p.call('connect', JSON.stringify({ kind: 'wifi', ssid, password, address: '192.168.4.1' })); await settled(p); return p; };
  let p = await go({ board: url }); assert.equal(p.state().state, 'connected'); assert.equal(p.joined, undefined);
  p = await go({ board: url }, 'SECRETPASS', 'MM-TEST'); assert.equal(p.state().state, 'connected'); assert.equal(p.joined, undefined); assert.equal(JSON.parse(p.ask('prefs')).passwords['MM-TEST'], 'SECRETPASS');
  p = await go({ board: url }, 'wrong'); assert.match(p.state().message, /password/i);
  p = await go({ entitled: true, after: url }); assert.equal(p.state().state, 'connected'); assert.equal(p.joined.ssid, null); p.call('disconnect'); await until(() => p.left);
  p = await go({}); assert.equal(p.state().state, 'failed'); assert.match(p.state().message, /Settings → Wi-Fi/);
  s.close();
});
test('the bridge on a computer', async () => {
  const b = board(), s = net.createServer(c => c.on('data', d => { for (const l of d.toString().split('\n').filter(Boolean)) c.write(b.answer(l) + '\n'); }).on('error', () => {})); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const p = phone(); p.fire('page', true); p.call('connect', JSON.stringify({ kind: 'tcp', host: '127.0.0.1', port: s.address().port })); await settled(p); assert.equal(p.state().state, 'connected');
  p.call('flashFirmware', false); await until(() => p.pages.some(c => c.includes('from a computer'))); assert.equal(p.state().state, 'connected');
  p.call('disconnect'); await until(() => p.state().state === 'idle'); s.close();
});
test('maps, page files and links', async () => {
  const p = phone(); p.fire('page', true);
  const area = p.ask('mapBegin', 'phone', JSON.stringify({ name: 'Sydney', latitude: -33.9, longitude: 151.2, zooms: [10] })), rle = Buffer.alloc(8); rle.writeUInt16LE(65535, 0); rle.writeUInt16LE(1, 4);
  assert.equal(p.ask('mapTile', area, 10, 942, 614, rle.toString('base64')), 'OK'); assert.equal(JSON.parse(p.ask('mapFinish', area)).tiles, 1);
  const tile = Buffer.from(p.serve('/phone-maps/tile?z=10&x=942&y=614').data, 'base64');
  assert.equal(tile.length, 32); assert.equal(tile.subarray(0, 4).toString(), 'MMT1'); assert.equal(tile.readUInt32LE(20), require('zlib').crc32(rle));
  assert.equal(p.serve('/phone-maps/tile?z=10&x=1&y=1'), null); assert.equal(p.serve('/../engine.js'), null);
  const html = p.serve('/index.html').text; assert.ok(html.indexOf('/native.js') < html.indexOf('</head>') && html.includes('/host.js')); assert.match(p.serve('/i18n/en.js').text, /^globalThis\.MeshMeshWebDict=\{/);
  const link = 'meshcore://contact/add?name=Sam&public_key=' + KEY + '&type=1';
  p.clipboard = link; p.call('pasteContact'); await until(() => p.pages.some(c => c.includes('channelLink') && c.includes(KEY)));
  p.call('shareContact', link); p.call('shareContact', 'https://example.com'); await sleep(20); assert.equal(p.shared, link);
});
test('the position is watched only while someone needs it', async () => {
  const p = phone(); p.call('locate'); await until(() => p.location);
  p.fire('location', { lat: -33.9, lon: 151.2, accuracy: 10, age: 0 }); await until(() => !p.location); assert.equal(JSON.parse(p.ask('location')).lat, -33.9);
});
