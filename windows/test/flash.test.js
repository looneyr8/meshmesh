'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('crypto'), zlib = require('zlib');
const { EspLoader, Slip } = require('../lib/esploader');
const nrf = require('../lib/nrfdfu');
const { Inbox } = require('../lib/serial');
const { check } = require('../lib/firmware');

test('SLIP: an escaped frame after boot text, one byte at a time; two frames in one read', () => {
  const packet = Buffer.from([1, 0x13, 0xc0, 0xdb, 0, 0xdb, 0xdc]), wire = Buffer.concat([Buffer.from('rst:0x15\r\n'), Slip.encode(packet)]);
  let buffer = Buffer.alloc(0), frame = null; for (const b of wire) { [frame, buffer] = Slip.next(Buffer.concat([buffer, Buffer.from([b])])); if (frame) break; }
  assert.deepEqual(frame, packet);
  const [a, rest] = Slip.next(Buffer.concat([Slip.encode(Buffer.from([1, 8])), Slip.encode(Buffer.from([1, 10]))])); assert.deepEqual([...a], [1, 8]); assert.deepEqual([...Slip.next(rest)[0]], [1, 10]);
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
