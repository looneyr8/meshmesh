'use strict';
// USB serial to the board through its COM port, on a Mac /dev/cu.* (android link/UsbLink.kt, flash/SerialIo.kt).
const { SerialPort } = require('serialport');
const { t } = require('./i18n');
const { sleep, within, TIMEOUT } = require('./util');
const { LinkClosed } = require('./transport');

const ESP = 0x303a, WCH = 0x1a86, NRF = 0x239a, SEEED = 0x2886;
const hex = v => (v ? parseInt(v, 16) : 0);
/** ESP32-S3 USB Serial/JTAG: no baud rate, its own reset sequence. */
const isNative = p => p.vid === ESP && p.pid === 0x1001;
/** An nRF52 board or its bootloader: Adafruit's IDs (GAT562, T114, RAK4631) or Seeed's (XIAO nRF52840, also the Sense). */
const isNrf = p => p.vid === NRF || (p.vid === SEEED && [0x44, 0x45].includes(p.pid & 0x7fff));
/** The Adafruit nRF52 bootloader: product IDs without the application's 0x8000 bit. */
const isNrfBootloader = p => isNrf(p) && !(p.pid & 0x8000);
/** Boards the app connects to by itself when they are plugged in (android res/xml/usb_devices.xml). */
const isKnownBoard = p => isNative(p) || (p.vid === WCH && [0x7522, 0x7523].includes(p.pid)) || (p.vid === NRF && [0x8029, 0x8071].includes(p.pid)) || (p.vid === SEEED && isNrf(p) && !isNrfBootloader(p));

function describe(p) {
  const name = isNative(p) ? 'ESP32-S3 (USB)' : p.vid === WCH && p.pid === 0x7522 ? 'ThinkNode M9 (CH340)' : isNrfBootloader(p) ? t('Загрузчик nRF52 (DFU)')
    : p.vid === NRF && p.pid === 0x8071 ? 'Heltec T114 (USB nRF52840)' : p.vid === NRF && p.pid === 0x8029 ? 'RAK4631 / GAT562 (USB nRF52840)' : isNrf(p) ? 'XIAO nRF52840 (USB)'
    : (p.friendlyName || p.manufacturer || 'USB').replace(/\s*\(COM\d+\)\s*$/i, '');
  return `${name} · ${p.path}`;
}
/** Serial ports of USB devices; a port without USB IDs (a modem, Bluetooth) is not a board. */
async function list() {
  return (await SerialPort.list()).map(p => ({ path: p.path.replace(/^\/dev\/tty\./, '/dev/cu.'), /* a Mac's tty.* waits for a modem's carrier */ vid: hex(p.vendorId), pid: hex(p.productId), friendlyName: p.friendlyName, manufacturer: p.manufacturer }))
    .filter(p => p.vid).sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }));
}

/** Opens with DTR and RTS off (hupcl false), as tools/device.py: neither board may see a reset. */
function openPort(path, baudRate = 115200) {
  return new Promise((resolve, reject) => {
    const port = new SerialPort({ path, baudRate, hupcl: false, autoOpen: false });
    port.open(e => {
      if (!e) return resolve(port);
      reject(new Error(/denied|busy|lock|temporarily/i.test(e.message) ? t('Порт {0} занят другой программой', path) : `${path}: ${e.message}`));
    });
  });
}
const call = (port, name, ...args) => new Promise((resolve, reject) => port[name](...args, e => (e ? reject(e) : resolve())));
/** Both lines every time: serialport's set() turns on the ones left out. */
const lines = (port, dtr, rts) => call(port, 'set', { dtr, rts, brk: false });
/** The data is written and has left the computer, or an error after ms. */
async function send(port, data, ms) {
  const done = (async () => { await call(port, 'write', data); await call(port, 'drain'); })(); done.catch(() => {});
  if (await within(ms, done) === TIMEOUT) throw new Error('timeout');
}
const shut = port => new Promise(r => { port.on('error', () => {}); if (port.isOpen) port.close(() => r()); else r(); });

/** The board's command line. */
class UsbLink {
  onBytes = () => {}; onClosed = () => {}; maxCommand = 1000; // src/main.cpp drops lines of 1024 characters
  baud = 115200; #open = true; #lastWrite = 0;
  constructor(port, info) {
    this.port = port; this.native = isNative(info);
    port.on('data', d => this.onBytes(d));
    port.on('error', () => {});
    port.on('close', () => this.#lost(t('USB: кабель отключён или порт закрыт')));
  }
  static async open(info) {
    const port = await openPort(info.path);
    // Native USB and nRF52 TinyUSB: DTR on, RTS off; CH340 auto-reset circuit: both off.
    await lines(port, isNative(info) || isNrf(info), false).catch(() => {});
    return new UsbLink(port, info);
  }
  #lost(reason) { if (!this.#open) return; this.#open = false; shut(this.port); this.onClosed(reason); }
  async write(data) {
    if (!this.#open) throw new LinkClosed(t('USB закрыт'));
    try {
      // USB-UART boards in repeater/room mode sleep between packets; CR wakes them and is ignored (src/Power.cpp).
      if (!this.native && Date.now() - this.#lastWrite > 20000) { await send(this.port, Buffer.from('\r\r\r\r'), 1000); await sleep(50); }
      this.#lastWrite = Date.now();
      await send(this.port, data, 3000);
    } catch { this.#lost(t('USB: ошибка записи')); throw new LinkClosed(t('USB: ошибка записи')); }
  }
  async setBaud(baudRate) { await call(this.port, 'update', { baudRate }); this.baud = baudRate; }
  close() { if (!this.#open) return; this.#open = false; shut(this.port); }
}

/** Bytes waiting to be read, for the loaders: read(ms) gives what has arrived, or an empty buffer after ms. */
class Inbox {
  #parts = []; #wake = null; error = null;
  push(d) { this.#parts.push(d); this.#wake?.(); }
  fail(e) { this.error ||= e; this.#wake?.(); }
  async read(ms) {
    if (!this.#parts.length && !this.error) { await within(Math.max(1, ms), new Promise(r => { this.#wake = r; })); this.#wake = null; }
    if (!this.#parts.length && this.error) throw this.error;
    const all = Buffer.concat(this.#parts); this.#parts = []; return all;
  }
  async flush() { while ((await this.read(20)).length); }
}

/** The port with its control lines, for the ROM loader and the nRF52 bootloader. */
class UsbSerialIo {
  #dtr = false; #rts = false; #in = new Inbox();
  constructor(port, info) {
    this.port = port; this.native = isNative(info);
    port.on('data', d => this.#in.push(d));
    port.on('error', e => this.#in.fail(e));
    port.on('close', () => this.#in.fail(new Error(t('USB: кабель отключён или порт закрыт'))));
  }
  static async open(info, baud) { return new UsbSerialIo(await openPort(info.path, baud), info); }
  write(data) { return send(this.port, data, 5000); }
  read(ms) { return this.#in.read(ms); }
  flushInput() { return this.#in.flush(); }
  setDtr(on) { this.#dtr = on; return lines(this.port, this.#dtr, this.#rts); }
  setRts(on) { this.#rts = on; return lines(this.port, this.#dtr, this.#rts); }
  setBaud(baudRate) { return call(this.port, 'update', { baudRate }); }
  close() { return shut(this.port); }
}
module.exports = { UsbLink, UsbSerialIo, Inbox, list, describe, isNative, isNrf, isNrfBootloader, isKnownBoard };
