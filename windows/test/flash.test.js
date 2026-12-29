'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('crypto'), zlib = require('zlib');
const { EspLoader, Slip } = require('../lib/esploader');
const nrf = require('../lib/nrfdfu');
const { Inbox, isNrfBootloader, isKnownBoard, describe } = require('../lib/serial');
const { check, target, update } = require('../lib/firmware');

test('SLIP: an escaped frame after boot text, one byte at a time; two frames in one read', () => {
  const packet = Buffer.from([1, 0x13, 0xc0, 0xdb, 0, 0xdb, 0xdc]), wire = Buffer.concat([Buffer.from('rst:0x15\r\n'), Slip.encode(packet)]);
  let buffer = Buffer.alloc(0), frame = null; for (const b of wire) { [frame, buffer] = Slip.next(Buffer.concat([buffer, Buffer.from([b])])); if (frame) break; }
  assert.deepEqual(frame, packet);
  const [a, rest] = Slip.next(Buffer.concat([Slip.encode(Buffer.from([1, 8])), Slip.encode(Buffer.from([1, 10]))])); assert.deepEqual([...a], [1, 8]); assert.deepEqual([...Slip.next(rest)[0]], [1, 10]);
});
test('nRF52 boards and their bootloaders are told apart by USB IDs, Seeed ones too', () => {
  const p = (vid, pid) => ({ vid, pid, path: 'COM7' }), rak = p(0x239a, 0x8029), rakBoot = p(0x239a, 0x0029), xiao = p(0x2886, 0x8044), xiaoBoot = p(0x2886, 0x0044), other = p(0x2886, 0x0002);
  assert.deepEqual([rak, rakBoot, xiao, xiaoBoot, other].map(isNrfBootloader), [false, true, false, true, false]);
  assert.deepEqual([rak, rakBoot, xiao, xiaoBoot, other].map(isKnownBoard), [true, false, true, false, false]);
  assert.match(describe(rak), /RAK4631/); assert.match(describe(xiao), /XIAO nRF52840/);
});
test('nRF52 DFU packets are byte for byte those of site/nrf52dfu.js', () => {
  const image = Buffer.from(Array.from({ length: 1100 }, (_, i) => i * 37 + 0xc0 & 255)), p = nrf.packets(image, Buffer.from([1, 2, 0xdb, 0xc0, 5, 6])), all = Buffer.concat(p.map(x => x.data));
  assert.deepEqual([p.length, all.length, nrf.crc16(image)], [6, 1208, 0xc7dd]);
  assert.equal(crypto.createHash('sha256').update(all).digest('hex'), '0d4899af853b3072b5f712919aa7fc0fa2e0e922592cc022603f3242ef194016');
});

/** The ESP32-S3 ROM loader on USB Serial/JTAG: enters only by its reset sequence, keeps what is written. */
class FakeRom {
  native = true; flash = Buffer.alloc(0x20000, 0xff); in = new Inbox(); lines = [false, false]; loader = false; pending = Buffer.alloc(0); seen = [];
  #line(i, on) { const before = this.lines[1]; this.lines[i] = on; if (before && !this.lines[1]) this.loader = this.armed; if (this.lines[0] && !this.lines[1]) this.armed = true; }
  async setDtr(on) { this.#line(0, on); } async setRts(on) { this.#line(1, on); } async setBaud() {}
  read(ms) { return this.in.read(ms); } flushInput() { return this.in.flush(); } close() {}
  async write(data) {
    if (!this.loader) return;
    this.pending = Buffer.concat([this.pending, data]);
    for (;;) { const [f, rest] = Slip.next(this.pending); this.pending = rest; if (!f) return; this.command(f[1], f.subarray(8), f.readUInt32LE(4)); }
  }
  command(op, d, sum) {
    const u = i => d.readUInt32LE(i * 4); let value = 0, body = Buffer.from([0, 0, 0, 0]); this.seen.push(op);
    if (op === 0x0a) value = { 0x40001000: 9, 0x3fcef14c: 4 }[u(0)] ?? 0;
    if (op === 0x10) this.write_ = { at: u(3), parts: [], blocks: u(1) };
    if (op === 0x11) {
      const block = d.subarray(16); assert.equal(block.length, u(0)); assert.equal(sum, block.reduce((a, b) => a ^ b, 0xef));
      if (this.failOnce) { this.failOnce = false; body = Buffer.from([1, 7, 0, 0]); } else { this.write_.parts[u(1)] = block; if (u(1) === this.write_.blocks - 1) zlib.inflateSync(Buffer.concat(this.write_.parts)).copy(this.flash, this.write_.at); }
    }
    if (op === 0x13) body = Buffer.concat([Buffer.from(crypto.createHash('md5').update(this.flash.subarray(u(0), u(0) + u(1))).digest('hex')), body]);
    const head = Buffer.from([1, op, body.length, 0, 0, 0, 0, 0]); head.writeUInt32LE(value, 4);
    for (let i = 0; i < (op === 8 ? 8 : 1); i++) this.in.push(Slip.encode(Buffer.concat([head, body])));
  }
}
test('ESP32-S3 loader: enters, writes, repeats a failed block, verifies', async () => {
  const io = new FakeRom(), loader = new EspLoader(io); await loader.connect(); assert.equal(loader.chip, 'ESP32-S3');
  const a = crypto.randomBytes(5001), b = Buffer.alloc(9000, 7); io.failOnce = true; let last = 0;
  await loader.flash([{ offset: 0, data: a, name: 'a' }, { offset: 0x10000, data: b, name: 'b' }], 1 << 24, (w, done, total) => { last = done / total; });
  assert.deepEqual(io.flash.subarray(0, 5001), a); assert.deepEqual(io.flash.subarray(0x10000, 0x10000 + 9000), b); assert.equal(io.flash[0x8000], 0xff); assert.ok(last >= 1);
  await loader.reset(); assert.equal(io.seen.at(-1), 9);
});
test('a file that is not firmware is refused', () => {
  assert.throws(() => check([{ name: 'bootloader.bin', data: Buffer.alloc(2000) }])); assert.throws(() => check([{ name: 'other.bin', data: Buffer.alloc(9) }]));
  assert.doesNotThrow(() => check([{ name: 'boot_app0.bin', data: Buffer.alloc(8192) }]));
});

/** The two feeds: this fork's (null: nothing published, 404) and the original project's, each {version, boards: {env: parts}}. */
function feeds(t, own, original) {
  const sha = d => crypto.createHash('sha256').update(d).digest('hex'), offsets = { 'bootloader.bin': 0, 'partitions.bin': 0x8000, 'boot_app0.bin': 0xe000, 'firmware.bin': 0x10000 };
  t.mock.method(globalThis, 'fetch', async url => {
    const feed = url.startsWith('https://raw.githubusercontent.com/looneyr8/meshmesh/firmware/firmware/') ? own : url.startsWith('https://ikrasnodymov.github.io/meshmesh/firmware/') ? original : null;
    const [file, env] = url.split('/').reverse(), parts = feed?.boards[env];
    if (feed && file === 'boards.json') return Response.json({ version: feed.version, boards: Object.keys(feed.boards).map(env => ({ env, name: env, flash: '16MB' })) });
    if (parts && file === 'manifest.json') return Response.json({ builds: [{ chipFamily: 'ESP32-S3', parts: Object.keys(offsets).map(path => ({ path, offset: offsets[path], sha256: (feed.sums || {})[path] || sha(parts[path]) })) }] });
    return parts?.[file] ? new Response(parts[file]) : new Response('404', { status: 404 });
  });
}
const image = (size, head) => { const d = crypto.randomBytes(size); Buffer.from(head).copy(d); return d; };
const parts = () => ({ 'bootloader.bin': image(14032, [0xe9, 3, 2]), 'partitions.bin': image(3072, [0xaa, 0x50]), 'boot_app0.bin': image(8192, []), 'firmware.bin': image(150001, [0xe9]) });
test('an update comes from this fork, and from the original project for a board the fork does not build', async t => {
  feeds(t, { version: '0.34.1', boards: { esp32s3_xc4392: parts() } }, { version: '0.35.0', boards: { m9: parts() } });
  assert.equal((await target('esp32s3_xc4392')).version, '0.34.1'); assert.equal((await target('m9')).version, '0.35.0'); await assert.rejects(target('other'));
});
test('before the fork publishes anything the original project is asked', async t => {
  feeds(t, null, { version: '0.35.0', boards: { m9: parts() } });
  assert.equal((await target('m9')).version, '0.35.0'); await assert.rejects(target('esp32s3_xc4392'));
});
test('an update is written to the board, settings untouched; a file that differs from the manifest is not', async t => {
  const files = parts(), io = new FakeRom(), port = { open: async () => io }; io.flash = Buffer.alloc(0x40000, 0x55);
  feeds(t, { version: '0.34.1', boards: { esp32s3_xc4392: files } }, null);
  assert.equal(await update(port, 'esp32s3_xc4392', null, () => {}), '0.34.1');
  for (const [name, at] of [['bootloader.bin', 0], ['partitions.bin', 0x8000], ['boot_app0.bin', 0xe000], ['firmware.bin', 0x10000]]) assert.ok(io.flash.subarray(at, at + files[name].length).equals(files[name]), name);
  assert.ok(io.flash.subarray(0x9000, 0xe000).every(b => b === 0x55)); // NVS: the key and the settings
  const other = new FakeRom(); feeds(t, { version: '0.34.1', boards: { esp32s3_xc4392: files }, sums: { 'firmware.bin': '0'.repeat(64) } }, null);
  await assert.rejects(update({ open: async () => other }, 'esp32s3_xc4392', null, () => {})); assert.equal(other.seen.length, 0);
});
