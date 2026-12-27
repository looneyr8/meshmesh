'use strict';
const test = require('node:test'), assert = require('node:assert');
const mac = require('../lib/mac');
const quick = () => new Promise(r => setImmediate(r));
const native = o => ({ calls: [], allowed: () => 'yes', wifi: () => '{"name":"en0","power":true,"ssid":null}', locate(on) { this.calls.push('locate ' + on); }, position: () => null, ...o });

test('only the boards\' access points are listed, each once, the nearest first', async () => {
  const n = native({ scan: async () => JSON.stringify([{ id: 'MM-A', rssi: -80 }, { id: 'Home', rssi: -30 }, { id: null, rssi: -20 }, { id: 'MM-B', rssi: -60 }, { id: 'MM-A', rssi: -50 }]) });
  assert.deepEqual(await mac(n, quick).wifi.scan(), [{ id: 'MM-A', rssi: -50 }, { id: 'MM-B', rssi: -60 }]);
});
test('the scan waits for the answer about the position, and says when it is no', async () => {
  let asked = 0; const n = native({ scan: async () => '[]', allowed: () => (++asked < 4 ? 'ask' : 'yes') });
  assert.deepEqual(await mac(n, quick).wifi.scan(), []); assert.equal(asked, 4);
  await assert.rejects(mac(native({ allowed: () => 'denied' }), quick).wifi.scan());
  await assert.rejects(mac(native({ wifi: () => null }), quick).wifi.scan());
});
test('a wrong password is an error, and the network the Mac is already on is left alone', async () => {
  await assert.rejects(mac(native({ join: async () => { throw new Error('com.apple.coreWLAN.error -3924'); } }), quick).wifi.join('MM-A', 'x'));
  const n = native({ wifi: () => '{"name":"en0","power":true,"ssid":"MM-A"}', power: async () => assert.fail('Wi-Fi restarted') });
  await (await mac(n, quick).wifi.join('MM-A', 'x')).release();
});
test('positions are given once each, and the receiver stops with the last watcher', async () => {
  let at = 1000; const n = native({ position: () => JSON.stringify({ lat: 1, lon: 2, accuracy: 9, at }) }), m = mac(n, quick), got = [], other = [];
  const stop = m.location.watch(f => got.push(f)), stop2 = m.location.watch(f => other.push(f));
  for (let i = 0; i < 9; i++) await quick(); assert.equal(got.length, 1); assert.equal(got[0].lat, 1); at = 2000;
  for (let i = 0; i < 9; i++) await quick(); assert.equal(got.length, 2);
  stop(); for (let i = 0; i < 5; i++) await quick(); assert.deepEqual(n.calls, ['locate true']);
  stop2(); for (let i = 0; i < 5; i++) await quick(); assert.deepEqual(n.calls, ['locate true', 'locate false']);
  const no = []; mac(native({ allowed: () => 'off' }), quick).location.watch(f => no.push(f)); await quick(); assert.deepEqual(no, [{ error: 'off' }]);
});
