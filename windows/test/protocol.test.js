'use strict';
// What breaks silently, as android ProtocolTest.kt, MessageHistoryTest.kt, AlertsTest.kt, ChessNewsTest.kt, DuelNewsTest.kt.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { LineAssembler } = require('../lib/lines');
const { LineTransport, Garbled } = require('../lib/transport');
const { CommandApi } = require('../lib/api');
const { MessageHistory, ArchiveApi } = require('../lib/archive');
const { TileStore, MapStore, tileOf } = require('../lib/maps');
const { Alerts, conversation } = require('../lib/alerts');
const { chessNews, duelNews, san } = require('../lib/gamenews');
const { sleep } = require('../lib/util');

/** A board stand-in: answers each command line with answer()'s lines, in chunks of 20 bytes. */
class FakeBoard {
  commands = []; writes = [];
  constructor(answer, maxCommand = 1000, chunk = 20) { Object.assign(this, { answer, maxCommand, chunk }); }
  async write(data) {
    this.writes.push(data); const c = data.toString().replace(/\n$/, ''); this.commands.push(c);
    const out = Buffer.from([this.answer(c)].flat().map(l => l + '\n').join(''));
    for (let at = 0; at < out.length; at += this.chunk) this.onBytes(out.subarray(at, at + this.chunk));
  }
  close() {}
}
const api = (board, kind = 'usb', tiles = null) => new CommandApi(new LineTransport(board), kind, 'test', tiles);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mm-test-'));

test('UTF-8 split across chunks', () => {
  const text = 'Привет, мир ♟ — ok', a = new LineAssembler();
  assert.deepEqual([...Buffer.from(text + '\r\n')].flatMap(b => a.feed(Buffer.from([b]))), [text]);
});
test('log lines are skipped, a cut JSON answer is reported at once', async () => {
  assert.equal(await new LineTransport(new FakeBoard(() => ['READY: type help', 'SELFTEST PASS', '{"a":1}'])).exchange('status'), '{"a":1}');
  assert.equal(await new LineTransport(new FakeBoard(() => ['[  1234][E][WiFiGeneric.cpp:1062] Reason: [2]', 'OK sent'])).exchange('send ALL hi', 500), 'OK sent');
  await assert.rejects(new LineTransport(new FakeBoard(() => ['{"active":false,"scan_ wifi:timeout', 'frames":0}}'])).exchange('radar', 2000), Garbled);
});
test('a late answer is not taken for the next command, also while it still arrives', async () => {
  let first = true;
  const board = { maxCommand: 1000, close() {}, async write() {
    if (!first) return this.onBytes(Buffer.from('{"targets":[]}\n'));
    first = false; const bytes = Buffer.from('[' + Array.from({ length: 30 }, (_, i) => `{"id":${i}}`).join() + ']\n');
    (async () => { for (let at = 0; at < bytes.length; at += 24) { await sleep(200); this.onBytes(bytes.subarray(at, at + 24)); } })();
  } };
  const tr = new LineTransport(board); await assert.rejects(tr.exchange('messages', 300));
  assert.equal(await tr.exchange('radar web', 5000), '{"targets":[]}');
});
test('a closed link rejects what is waiting', async () => {
  const board = { maxCommand: 1000, close() {}, async write() { setTimeout(() => this.onClosed('cable'), 50); } };
  const a = api(board); let lost; a.onLost = r => { lost = r; };
  assert.deepEqual(await a.request('GET', '/api/status'), { status: 0, body: 'cable', base64: false }); assert.equal(lost, 'cable');
});
test('map chunks fit BLE writes', async () => {
  const board = new FakeBoard(() => 'OK map chunk', 255), data = Buffer.from(Array.from({ length: 2048 }, (_, i) => i * 7 & 255));
  assert.equal((await api(board, 'ble').request('POST', '/api/maps/chunk', JSON.stringify({ data: data.toString('base64') }))).status, 200);
  assert.ok(board.writes.every(w => w.length - 1 <= 255));
  assert.deepEqual(Buffer.concat(board.commands.map(c => Buffer.from(c.slice(10), 'base64'))), data);
});
test('requests become commands with the device status codes', async () => {
  const board = new FakeBoard(c => (c.startsWith('send') || c === 'wifi' ? 'OK' : c === 'chess show 0001' || c.startsWith('set ') ? 'ERR no' : 'Commands: status')), a = api(board);
  await a.request('POST', '/api/send', '{"to":"ALL","text":"две\\nстроки"}'); await a.request('POST', '/api/send', '{"to":"ALL","text":"одна"}');
  assert.deepEqual(board.commands, ['sendjson {"to":"ALL","text":"две\\nстроки"}', 'send ALL одна']);
  const code = async (...r) => (await a.request(...r)).status;
  assert.equal(await code('GET', '/api/chess?id=0001'), 400); assert.equal(await code('POST', '/api/config', '{"sf":13}'), 400);
  assert.equal(await code('POST', '/api/command', '{"command":"wifi"}'), 200); assert.equal(await code('GET', '/api/unknown'), 404);
  assert.equal(await code('POST', '/api/config', 'not json'), 400); assert.equal(await code('GET', '/api/radar?open=1'), 501); assert.equal(await code('GET', '/api/channels'), 501);
  assert.equal(await code('GET', '/api/chess?id=1%0Awifi'), 400); assert.ok(!board.commands.some(c => c.includes('\n')));
});
test('a tile is assembled from parts and reused while unchanged', async () => {
  const body = Buffer.from(Array.from({ length: 15000 }, (_, i) => i % 251)), head = Buffer.alloc(24); head.write('MMT1'); head.writeUInt32LE(zlib.crc32(body), 20);
  const file = Buffer.concat([head, body]);
  const board = new FakeBoard(c => { const [, , , , , o, n] = c.split(' ').map(Number); return `OK tile ${file.length} ${o} ${file.subarray(o, o + n).toString('base64')}`; }, 255, 4096), a = api(board, 'ble', new TileStore(tmp()));
  for (const commands of [3, 4]) { const r = await a.request('GET', '/api/maps/tile?z=14&x=9&y=5'); assert.deepEqual(Buffer.from(r.body, 'base64'), file); assert.equal(board.commands.length, commands); }
});
test('BLE lists are read again when the status or a list changes', async () => {
  let rx = 1; const board = new FakeBoard(c => (c === 'status' ? `{"rx":${rx}}` : c.startsWith('channel do') ? 'OK' : '[]')), a = api(board, 'ble'), n = c => board.commands.filter(x => x === c).length;
  const round = async () => { await a.request('GET', '/api/status'); await a.request('GET', '/api/channels'); };
  await round(); await round(); assert.equal(n('channels'), 1); rx = 2; await round(); assert.equal(n('channels'), 2);
  await a.request('POST', '/api/channels', '{\n "action": "add"\n}'); assert.equal(board.commands.at(-1), 'channel do {"action":"add"}'); await round(); assert.equal(n('channels'), 3);
});

const msg = (id, more = {}) => ({ source: '1111222233334444', destination: 'ALL', session: 1, id, text: 'text ' + id, time: 0, status: 0, ...more });
const run = (a, b, f = msg) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i));
test('history: a short board list keeps the archive; updates keep one message; pruned ones stay out', () => {
  let h = new MessageHistory(); h.merge(run(0, 31)); h.merge(run(24, 39)); assert.equal(h.messages().length, 40); assert.equal(new MessageHistory(h.saved()).messages().length, 40);
  h = new MessageHistory(); h.merge([msg(1)]); h.merge([msg(1, { time: 123, status: 3, heard: 4 })]); h.merge([msg(1)]);
  assert.deepEqual(h.messages(), [msg(1, { time: 123, status: 3, heard: 4 })]);
  h = new MessageHistory(); h.policies([{ id: 'ALL', policy: { app_limit: 8 } }]); for (let i = 0; i < 5; i++) h.merge(run(0, 15)); assert.equal(h.messages().length, 8); assert.equal(h.messages()[0].id, 8);
  h = new MessageHistory(JSON.parse(JSON.stringify(h.saved()))); h.merge(run(0, 15)); assert.equal(h.messages()[0].id, 8);
});
test('archive survives a restart and sets the clock once', async () => {
  const dir = tmp(), key = 'AB'.repeat(32), seen = [];
  const link = list => ({ kind: 'usb', close() {}, async request(m, p, b) { seen.push([p, b]); return { status: 200, body: p === '/api/messages' ? JSON.stringify(list) : '{"channels":[]}' }; } });
  let a = new ArchiveApi(link(run(1, 3)), dir, key); await a.request('GET', '/api/status'); await a.request('GET', '/api/status'); await a.request('GET', '/api/messages');
  assert.equal(seen.filter(([, b]) => b?.includes('clock')).length, 1);
  a = new ArchiveApi(link(run(4, 5)), dir, key); assert.equal(JSON.parse((await a.request('GET', '/api/messages')).body).length, 5);
});
test('blocked people and hidden words', () => {
  const chan = 'FF0123456789ABCD', a = new Alerts(JSON.stringify({ blocked: [{ ids: ['AA'], name: 'Kim' }, { room: '11', name: 'Ann' }], mask: '(^|[^\\p{L}\\p{N}])(?:f+u+c+k+\\p{L}*|хуй)(?![\\p{L}\\p{N}])|操你妈' }));
  const m = (source, name, destination = '01') => ({ source, name, destination });
  assert.ok(a.hidden(m('AA', 'Renamed'))); assert.ok(a.hidden(m('99', 'kim ', chan))); assert.ok(!a.hidden(m('99', 'Kim')), 'somebody else of that name writes directly');
  assert.ok(a.hidden(m('11', 'Ann'))); assert.ok(!a.hidden(m('11', 'Bob'))); assert.ok(a.hiddenId('AA')); assert.ok(!a.hiddenId('11'));
  assert.equal(a.clean('what the FUCKING, fuck!'), 'what the *******, ****!'); assert.equal(a.clean('ХУЙ 你操你妈'), '*** 你***');
  assert.equal(new Alerts('{"mask":"("}').clean('text'), 'text'); assert.ok(!new Alerts(null).hidden(m('AA', 'Kim')));
});
test('alerts', () => {
  const chan = 'FF0123456789ABCD', node = '1A2B3C4D5E6F7081'; let a = new Alerts(null);
  assert.equal(a.forMessage(node, 'привет', 'Igor'), 'message'); assert.equal(a.forMessage('ALL', 'всем', 'Igor'), null); assert.equal(a.forMessage('ALL', '@[igor] тут?', 'Igor'), 'mention');
  a = new Alerts(JSON.stringify({ chan: 'all', pub: 'all', per: { [chan]: 'off', ALL: 'mention' }, words: ['Казань'] }));
  assert.equal(a.forMessage(chan, '@[Igor]', 'Igor'), null); assert.equal(a.forMessage('ALL', 'в казань?', 'Igor'), 'mention');
  a = new Alerts('{"quiet":true,"from":"23:00","to":"07:00"}'); const at = (h, m) => a.quietAt(new Date(2026, 0, 1, h, m));
  assert.deepEqual([at(23, 0), at(3, 30), at(7, 0), at(12, 0)], [true, true, false, false]);
  assert.equal(conversation({ source: node, destination: 'FFFFFFFFFFFFFFFF' }), 'ALL'); assert.equal(conversation({ source: node, destination: chan }), chan); assert.equal(conversation({ source: node, destination: '01' }), node);
});
test('chess and duel news', () => {
  const g = (o, id = '3F2A') => [{ id, name: 'V4', ...o }];
  const mine = g({ state: 'playing', color: 'white', plies: 3, last_san: 'Nf3' });
  assert.deepEqual(chessNews(g({ state: 'playing', color: 'white', plies: 2 }), mine), []);
  assert.deepEqual(chessNews(mine, g({ state: 'playing', color: 'white', plies: 4, my_turn: true, last_san: 'Nc6' })), [{ game: '3F2A', title: 'V4', text: 'Кc6 — ваш ход' }]);
  assert.equal(chessNews(g({ state: 'playing', color: 'black', plies: 6 }), g({ state: 'over', color: 'black', plies: 7, result: 'white', reason: 'mate', last_san: 'Qxf7#' }))[0].text, 'Фxf7# — поражение: мат');
  assert.equal(san('e8=Q+'), 'e8=Ф+');
  const sea = o => g({ kind: 'sea', state: 'playing', ships_left: 10, last_in: 'a1', ...o });
  assert.equal(duelNews([], g({ kind: 'sea', state: 'invited' }))[0].text, 'V4 зовёт вас в морской бой');
  assert.equal(duelNews(sea(), sea({ last_in: 'e5', my_turn: true }))[0].text, 'V4: E5 — мимо, ваш выстрел');
  assert.deepEqual(duelNews(sea(), sea({ last_in: 'e5', ships_left: 9 })), []);
  assert.equal(duelNews(sea(), sea({ last_in: 'e5', state: 'over', result: 'lost' }))[0].text, 'V4: E5 — флот потоплен, вы проиграли');
});
test('map areas: saved, found by tile, incomplete ones hidden, deleted', () => {
  const root = tmp(), m = new MapStore({ phone: root }), lat = -33.87, lon = 151.21, [x, y] = tileOf(lat, lon, 14), rle = Buffer.from([0, 128, 1, 2, 0, 128, 3, 4]);
  const id = m.begin('phone', JSON.stringify({ name: 'Sydney', latitude: lat, longitude: lon, zooms: [14], bounds: [lat - 0.01, lon - 0.01, lat + 0.01, lon + 0.01] }));
  m.tile(id, 14, x, y, rle); assert.equal(m.read(14, x, y), null); assert.equal(m.finish(id).tiles, 1);
  const again = new MapStore({ phone: root }), d = again.read(14, x, y);
  assert.equal(d.toString('latin1', 0, 4), 'MMT1'); assert.equal(d.readUInt32LE(20), zlib.crc32(rle)); assert.deepEqual(d.subarray(24), rle); assert.equal(again.read(13, x, y), null); assert.deepEqual(again.tiles(id), [[14, x, y]]);
  assert.throws(() => m.tile(id, 14, x, y, rle)); assert.throws(() => m.begin('phone', '{"name":"x"}')); assert.throws(() => m.begin('__proto__', '{}'));
  again.delete(id); assert.deepEqual(again.areas(), []); assert.deepEqual(fs.readdirSync(root), []);
});
