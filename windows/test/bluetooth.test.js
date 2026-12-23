'use strict';
const test = require('node:test'), assert = require('node:assert');
const { Bluetooth } = require('../lib/ble');
const { sleep } = require('../lib/util');

/** Electron's chooser: an empty list as the search opens, then each device. Choosing inside that first event, or a board
 *  that is not listed yet, closes the whole program (Chromium's StartDeviceDiscovery uses the options already given away). */
function chromium(delay = 20) {
  const c = { crashes: [], chosen: [], requests: 0 };
  c.page = async code => {
    if (code !== 'MeshBle.request()') return {};
    c.requests++; await sleep(5);
    const id = await new Promise(done => {
      let listed = [], inside = false, over = false;
      const choose = id => { if (over) return; if (id && (inside || !listed.includes(id))) c.crashes.push(id); over = true; setTimeout(done, 5, id); };
      const emit = l => { if (over) return; listed = l.map(d => d.deviceId); inside = true; c.bt.select(l, choose); inside = false; };
      emit([]); setTimeout(emit, delay, [{ deviceId: 'aa', deviceName: 'MeshCore-One' }]);
    });
    c.chosen.push(id); return id ? { id } : { error: 'NotFoundError' };
  };
  c.bt = new Bluetooth(c.page, (l, done) => { c.list = l; c.done = done; }, () => false);
  return c;
}
const nothing = () => {};

test('a board found earlier is chosen only when the new search lists it', async () => {
  const c = chromium(); const scan = c.bt.scan(); await sleep(50); c.bt.stop(); await scan;
  await c.bt.open('aa', nothing);
  assert.deepEqual(c.crashes, []); assert.deepEqual(c.chosen, ['', 'aa']);
});
test('choosing a row stops the scan and connects at once', async () => {
  const c = chromium(); const scan = c.bt.scan(); await sleep(50);
  assert.deepEqual(c.list.map(d => d.name), ['MeshCore-One']);
  c.bt.stop(); await c.bt.open('aa', nothing); await scan;
  assert.deepEqual(c.crashes, []); assert.equal(c.chosen.at(-1), 'aa');
});
test('connecting while the scan still runs uses the board it lists', async () => {
  const c = chromium(); const scan = c.bt.scan(); await sleep(50);
  await c.bt.open('aa', nothing); await scan;
  assert.deepEqual(c.crashes, []); assert.deepEqual(c.chosen, ['aa']);
});
test('a scan stopped before its search opens still ends', async () => {
  const c = chromium(); const scan = c.bt.scan(); c.bt.stop(); await scan;
  assert.deepEqual(c.chosen, ['']); assert.equal(c.done, true);
});
