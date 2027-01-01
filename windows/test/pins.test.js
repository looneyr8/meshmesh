'use strict';
// The pin setup page: its pin rules (page/pins-rules.js) and its link to a board (lib/pinsetup.js).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), crypto = require('crypto');
const { PinSetup } = require('../lib/pinsetup');
const firmware = require('../lib/firmware');
const { Inbox } = require('../lib/serial'), { Slip } = require('../lib/esploader');

const box = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../page/pins-rules.js'), 'utf8'), box);
const R = box.PinRules, plain = o => JSON.parse(JSON.stringify(o));
const xc4392 = () => ({ radio: 'sx1276', screen: 'ssd1351', gps: 'nmea', region: 'au', tcxo: 1.8, divider: 2, led_low: false,
  pins: { sck: 12, miso: 13, mosi: 11, nss: 10, reset: 21, irq: 14, dio1: 15, tclk: 9, tdat: 8, tres: 7, tdc: 6, tcs: 5, grx: 18, gtx: 17, button: 0 } });

test('pin rules: the same answers as tests/pin_rules_test.cpp', () => {
  const faults = (l, octal = true) => plain(R.problems(l, octal)), wrong = (change, octal) => { const l = xc4392(); change(l); return faults(l, octal); };
  assert.deepEqual(faults(xc4392()), {});
  assert.deepEqual(Object.keys(wrong(l => { l.pins.grx = 14; })), ['irq', 'grx']);
  assert.deepEqual(wrong(l => { l.pins.busy = 14; }), {}); // an SX1276 has no BUSY
  assert.deepEqual(Object.keys(wrong(l => { l.radio = 'sx1262'; })), ['busy']);
  for (const n of [19, 20, 22, 25, 26, 32, 45, 46, 49, -2, 1.5]) assert.ok(wrong(l => { l.pins.led = n; }).led, `GPIO${n}`);
  assert.ok(wrong(l => { l.pins.led = 35; }).led); assert.deepEqual(wrong(l => { l.pins.led = 35; }, false), {});
  assert.ok(wrong(l => { delete l.pins.button; l.pins.led = 0; }).led); assert.ok(wrong(l => { l.pins.battery = 16; }).battery); assert.deepEqual(wrong(l => { l.pins.battery = 4; }), {});
});
test('filling the gaps keeps what is right and always ends in a layout without faults', () => {
  const l = xc4392(); l.radio = 'sx1262'; l.pins.grx = 12; l.pins.battery = 30; l.pins = R.fill(l, true);
  assert.deepEqual(plain(R.problems(l, true)), {}); assert.equal(l.pins.sck, 12); assert.equal(l.pins.mosi, 11); assert.equal(l.pins.battery, undefined);
  for (const radio of ['none', 'sx1262', 'sx1276']) for (const screen of ['none', 'ssd1306', 'sh1106', 'ssd1351']) for (const octal of [true, false]) {
    const e = { radio, screen, gps: 'nmea', pins: {} }; e.pins = R.fill(e, octal); assert.deepEqual(plain(R.problems(e, octal)), {}, radio + screen); }
});
test('a layout survives the file and drops the pins of parts that are not chosen; other files are refused', () => {
  const l = xc4392(); l.pins.busy = 40; const saved = plain(R.layout(l)); assert.equal(saved.pins.busy, undefined); assert.equal(saved.tcxo, 0);
  assert.deepEqual(plain(R.layout(R.parse(saved))), saved); assert.ok(JSON.stringify(saved).length < 600);
  for (const o of [null, 5, {}, { pins: 3 }, { pins: {}, radio: 'sx1280' }, { pins: { sck: '12' } }, { pins: {}, v: 2 }]) assert.throws(() => R.parse(o));
});

/** A board on a USB port that answers lines; `gone` while it restarts. */
function bench(answer, { fails = 0 } = {}) {
  const info = { path: 'COM7', vid: 0x303a, pid: 0x1001 }, log = [], b = { log, info, gone: 0, opened: 0 };
  b.serial = { isNative: p => p.vid === 0x303a, isNrf: () => false, describe: p => p.path, list: async () => (b.gone-- > 0 ? [] : [info]),
    UsbLink: { open: async () => { b.opened++; return { maxCommand: 1000, native: true, close() {}, async write(d) { const line = d.toString().trim(); log.push(line); const r = answer(line, b); if (r) setTimeout(() => this.onBytes(Buffer.from(r + '\n')), 1); } }; } } };
  b.service = { held: 0, to: undefined, async hold() { b.service.held++; }, async release(p) { b.service.held--; b.service.to = p; } };
  b.pins = new PinSetup({ serial: b.serial, service: b.service, progress() {}, answerMs: 60, restartMs: 1, install: b.install }); return b;
}
const unset = '{"board":"esp32s3_custom","version":"0.40.0","setup":"unset","octal":true}';
test('who is on the port: a custom board, another one, nobody', async () => {
  const custom = bench(l => (l === 'pins' ? unset : '')); const a = await custom.pins.run('look', 'COM7'); assert.deepEqual([a.kind, a.setup], ['custom', 'unset']);
  assert.equal(custom.service.held, 1); await custom.pins.run('end', true); assert.deepEqual([custom.service.held, custom.service.to], [0, 'COM7']);
  const other = bench(l => (l === 'pins' ? 'Commands: status' : '{"board":"m9","board_name":"ThinkNode M9","firmware":"MeshMesh 0.37.1"}'));
  assert.deepEqual(await other.pins.run('look', 'COM7'), { kind: 'other', name: 'ThinkNode M9', version: '0.37.1' });
  await other.pins.run('end', false); assert.equal(other.service.to, undefined);
  assert.deepEqual(await bench(() => '').pins.run('look', 'COM7'), { kind: 'silent', native: true });
  await assert.rejects(custom.pins.run('look', 'COM9'), /gone/);
});
test('a command that restarts the board waits until it is back', async () => {
  let setup = 'unset'; const b = bench((l, me) => { if (l.startsWith('pins try ')) { setup = 'trial'; me.gone = 2; return 'OK trying'; } return l === 'pins' ? `{"board":"esp32s3_custom","setup":"${setup}"}` : l === 'pins keep' ? 'ERR no pins on trial' : ''; });
  await b.pins.run('look', 'COM7'); assert.equal((await b.pins.run('apply', 'pins try {}')).setup, 'trial');
  await assert.rejects(b.pins.run('apply', 'pins keep'), /^Error: no pins on trial$/); await assert.rejects(b.pins.run('send', 'restart'), /Unknown/); await assert.rejects(b.pins.run('constructor'), /Unknown/);
});

/** The ROM loader answers of an ESP32-S3 with this flash chip and PSRAM (MB); blocks are counted, not kept. */
class Rom {
  native = true; in = new Inbox(); regs = new Map(); ops = []; pending = Buffer.alloc(0);
  constructor(id, e4) { this.id = id; this.regs.set(0x60007054, e4); this.regs.set(0x40001000, 9); this.regs.set(0x3fcef14c, 4); }
  async setDtr() {} async setRts() {} async setBaud() {} async close() { this.closed = true; } read(ms) { return this.in.read(ms); } flushInput() { return this.in.flush(); }
  async write(d) { this.pending = Buffer.concat([this.pending, d]); for (;;) { const [f, rest] = Slip.next(this.pending); this.pending = rest; if (!f) return; this.#command(f[1], f.subarray(8)); } }
  #command(op, d) {
    const u = i => d.readUInt32LE(i * 4); let value = 0, body = Buffer.alloc(4); this.ops.push(op);
    if (op === 0x0a) value = this.regs.get(u(0)) ?? 0;
    if (op === 0x09) { if (u(0) === 0x60002000) { assert.equal(this.regs.get(0x60002020) & 0xff, 0x9f); this.regs.set(0x60002058, this.id); } else this.regs.set(u(0), u(1)); }
    if (op === 0x10) { this.size = (this.size || 0) + 1; }
    if (op === 0x13) body = Buffer.concat([Buffer.from(this.sums.shift()), body]);
    const head = Buffer.from([1, op, body.length, 0, 0, 0, 0, 0]); head.writeUInt32LE(value >>> 0, 4); for (let i = 0; i < (op === 8 ? 8 : 1); i++) this.in.push(Slip.encode(Buffer.concat([head, body])));
  }
}
const image = (size, ...head) => { const d = crypto.randomBytes(size); Buffer.from(head).copy(d); return d; };
const files = () => { const offsets = [['bootloader.bin', 0, image(14032, 0xe9, 3, 2)], ['partitions.bin', 0x8000, image(3072, 0xaa, 0x50)], ['boot_app0.bin', 0xe000, image(8192)], ['firmware.bin', 0x10000, image(150000, 0xe9)]]; return offsets.map(([name, offset, data]) => ({ name, offset, data })); };
test('installing: the flash size and PSRAM are read first, and a chip that is too small is left alone', async () => {
  const parts = files(), from = async () => ({ version: '0.40.0', flashSize: 8 << 20, parts });
  const rom = new Rom(0x1840c8, 1 << 3); rom.sums = parts.map(p => crypto.createHash('md5').update(p.data).digest('hex')); // GD 16 MB, 8 MB PSRAM
  assert.deepEqual(await firmware.installCustom({ open: async () => rom }, () => {}, from), { version: '0.40.0', flash: 16, psram: 8 }); assert.equal(rom.size, 4); assert.ok(rom.closed);
  const small = new Rom(0x1640c8, 0); await assert.rejects(firmware.installCustom({ open: async () => small }, () => {}, from), /4 MB of flash.*Nothing was changed/); assert.ok(!small.size && small.closed);
  const other = new Rom(0x3a25c2, 2 << 3); other.regs.set(0x40001000, 0x00f01d83); await assert.rejects(firmware.installCustom({ open: async () => other }, () => {}, from), /has an ESP32\./); assert.ok(!other.size);
});
test('the files that came with the app are used before the published ones, and checked', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pins-')), parts = files(); for (const p of parts) fs.writeFileSync(path.join(dir, p.name), p.data);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: '0.40.0', builds: [{ parts: parts.map(p => ({ path: p.name, offset: p.offset })) }] }));
  const found = await firmware.customFiles(() => {}, dir); assert.equal(found.version, '0.40.0'); assert.deepEqual(found.parts, parts);
  fs.writeFileSync(path.join(dir, 'firmware.bin'), 'x'); await assert.rejects(firmware.customFiles(() => {}, dir)); fs.rmSync(dir, { recursive: true });
});
