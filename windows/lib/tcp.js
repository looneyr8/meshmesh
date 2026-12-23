'use strict';
// The board's USB port through another computer, tools/usb_tcp_bridge.py (android link/TcpLink.kt, flash/SerialIo.kt).
const net = require('net');
const { t } = require('./i18n');
const { LinkClosed } = require('./transport');
const { Inbox } = require('./serial');

function connect(host, port) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host, port, noDelay: true }), timer = setTimeout(() => s.destroy(new Error('timeout')), 5000);
    s.once('error', e => { clearTimeout(timer); reject(new Error(`${host}:${port}: ${e.message}`)); });
    s.once('connect', () => { clearTimeout(timer); s.removeAllListeners('error'); s.on('error', () => {}); resolve(s); });
  });
}
class TcpLink {
  onBytes = () => {}; onClosed = () => {}; maxCommand = 1000; #open = true;
  constructor(socket) {
    this.socket = socket;
    socket.on('data', d => this.onBytes(d));
    socket.on('close', () => { if (this.#open) { this.#open = false; this.onClosed(t('Мост USB на компьютере закрыл соединение')); } });
  }
  static async open(host, port) { return new TcpLink(await connect(host, port)); }
  write(data) {
    return new Promise((resolve, reject) => {
      if (!this.#open) return reject(new LinkClosed(t('Мост USB: ошибка записи')));
      this.socket.write(data, e => (e ? reject(new LinkClosed(t('Мост USB: ошибка записи'))) : resolve()));
    });
  }
  close() { if (this.#open) { this.#open = false; this.socket.destroy(); } }
}

/**
 * After the line "MMRAW1" and its answer the bridge passes bytes and takes frames [type, length u16 LE, payload]:
 * 0 data, 1 DTR and RTS, 2 baud rate u32 LE, 3 nRF52 bootloader (answered "MMBOOT ok" or "MMBOOT fail <why>").
 */
class TcpSerialIo {
  #dtr = false; #rts = false; #in = new Inbox(); native = false;
  static async open(host, port) {
    const io = new TcpSerialIo(); io.socket = await connect(host, port);
    io.socket.on('data', d => io.#in.push(d));
    io.socket.on('close', () => io.#in.fail(new Error(t('Мост USB закрыл соединение'))));
    try {
      io.socket.write('MMRAW1\n');
      let answer = Buffer.alloc(0); const end = Date.now() + 5000;
      while (!answer.includes(10) && answer.length <= 40 && Date.now() < end) answer = Buffer.concat([answer, await io.#in.read(200)]);
      const at = answer.indexOf(10), line = answer.subarray(0, at < 0 ? answer.length : at).toString('latin1');
      if (!line.startsWith('MMRAW1 ')) throw new Error(t('Мост USB не поддерживает прошивку: обновите tools/usb_tcp_bridge.py'));
      if (at >= 0 && at + 1 < answer.length) io.#in.push(answer.subarray(at + 1));
      io.native = line.trim().endsWith('native');
      return io;
    } catch (e) { io.close(); throw e; }
  }
  /** nRF52 through the bridge: it makes the 1200-baud touch and moves to the bootloader's port. */
  async nrfBootloader() {
    await this.#frame(3, Buffer.alloc(0));
    let text = ''; const end = Date.now() + 30000;
    while (Date.now() < end) {
      text += (await this.#in.read(200)).toString('latin1');
      if (text.includes('MMBOOT ok\n')) return;
      const m = /MMBOOT fail ([^\n]*)\n/.exec(text); if (m) throw new Error(t('Мост: {0}', m[1]));
    }
    throw new Error(t('Плата не вошла в загрузчик: дважды быстро нажмите на ней RESET и повторите'));
  }
  #frame(type, payload) {
    const head = Buffer.from([type, payload.length & 255, payload.length >> 8]);
    return new Promise((resolve, reject) => this.socket.write(Buffer.concat([head, payload]), e => (e ? reject(e) : resolve())));
  }
  async write(data) { for (let at = 0; at < data.length; at += 32768) await this.#frame(0, data.subarray(at, at + 32768)); }
  read(ms) { return this.#in.read(ms); }
  flushInput() { return this.#in.flush(); }
  setDtr(on) { this.#dtr = on; return this.#frame(1, Buffer.from([+this.#dtr, +this.#rts])); }
  setRts(on) { this.#rts = on; return this.#frame(1, Buffer.from([+this.#dtr, +this.#rts])); }
  setBaud(rate) { const b = Buffer.alloc(4); b.writeUInt32LE(rate); return this.#frame(2, b); }
  close() { this.socket.destroy(); }
}
module.exports = { TcpLink, TcpSerialIo };
