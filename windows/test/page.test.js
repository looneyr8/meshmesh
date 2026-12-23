'use strict';
// page/win.js MeshBle against a Bluetooth engine whose link drops.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const error = (name, message = name) => Object.assign(new Error(message), { name });

/** drops[n]: where the link of attempt n is lost ('connect', 'services', 'read'), or undefined for none. */
function load(drops) {
  const events = [], heard = new Set(); let attempt = -1;
  const gatt = { connected: false,
    async connect() { attempt++; if (drops[attempt] === 'connect') throw error('NetworkError', 'Connection attempt failed.'); gatt.connected = true; return gatt; },
    disconnect() { if (gatt.connected) lose(); },
    async getPrimaryService() {
      if (drops[attempt] === 'none') throw error('NotFoundError');
      if (drops[attempt] === 'services') { lose(); throw error('NetworkError', 'GATT Server is disconnected. Cannot retrieve services.'); }
      return { getCharacteristic: async () => tx };
    } };
  const lose = () => { gatt.connected = false; for (const f of [...heard]) f(); };
  const tx = { addEventListener() {}, removeEventListener() {}, async startNotifications() {}, async writeValueWithResponse() {},
    async readValue() { if (drops[attempt] === 'read') { lose(); throw error('NetworkError'); } } };
  const device = { id: 'aa', gatt, addEventListener: (n, f) => heard.add(f), removeEventListener: (n, f) => heard.delete(f) };
  const w = { L: s => s, setTimeout: f => setTimeout(f, 1), Uint8Array, atob, btoa, MeshDesktop: { ble: (kind, value) => events.push([kind, value]) },
    navigator: { bluetooth: { getAvailability: async () => true, requestDevice: async () => device } } };
  w.window = w; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../page/win.js'), 'utf8'), w);
  return { ble: w.MeshBle, events, lose, attempts: () => attempt + 1, closed: () => events.filter(e => e[0] === 'closed').length };
}
const plain = o => JSON.parse(JSON.stringify(o));

for (const where of ['connect', 'services', 'read']) test(`a link lost at "${where}" is made again`, async () => {
  const p = load([where, where]); await p.ble.request();
  assert.deepEqual(plain(await p.ble.open()), {}); assert.equal(p.attempts(), 3);
  assert.equal(p.closed(), 0, 'the program is not told of links that were never ready');
  assert.deepEqual(plain(await p.ble.write('AA==')), {});
  p.lose(); assert.equal(p.closed(), 1);
});
test('a link that always drops ends with a reason', async () => {
  const p = load(Array(20).fill('services')); await p.ble.request();
  assert.deepEqual(plain(await p.ble.open()), { error: 'dropped' }); assert.equal(p.attempts(), 4); assert.equal(p.closed(), 0);
});
test('a device without the service is not tried again', async () => {
  const p = load(['none']); await p.ble.request();
  assert.deepEqual(plain(await p.ble.open()), { error: 'service' }); assert.equal(p.attempts(), 1);
});
test('closing while it connects stops the attempts', async () => {
  const p = load(Array(20).fill('services')); await p.ble.request();
  const o = p.ble.open(); p.ble.close(); await o; assert.ok(p.attempts() <= 1);
});
