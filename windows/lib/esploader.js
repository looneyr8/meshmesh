'use strict';
// The ESP32 / ESP32-S3 ROM serial loader as esptool speaks it without its stub (android flash/EspLoader.kt): SLIP
// frames, compressed writes of 1 KB blocks, an MD5 check of every region. NVS and LittleFS stay.
const crypto = require('crypto'), zlib = require('zlib');
const { t } = require('./i18n');
const { sleep } = require('./util');

/** SLIP framing: 0xC0 ends, 0xDB 0xDC and 0xDB 0xDD escape 0xC0 and 0xDB. */
const Slip = {
  encode(packet) {
    const out = [0xc0];
    for (const b of packet) if (b === 0xc0) out.push(0xdb, 0xdc); else if (b === 0xdb) out.push(0xdb, 0xdd); else out.push(b);
    out.push(0xc0); return Buffer.from(out);
  },
  /** The first complete frame (decoded) and the bytes after it; bytes before a frame are dropped. */
  next(buffer) {
    let start = buffer.indexOf(0xc0);
    while (start >= 0) {
      const end = buffer.indexOf(0xc0, start + 1);
      if (end < 0) return [null, buffer.subarray(start)];
      if (end === start + 1) { start = end; continue; } // two marks in a row: the second starts a frame
      const out = [];
      for (let i = start + 1; i < end; i++) if (buffer[i] === 0xdb && i + 1 < end) out.push(buffer[++i] === 0xdc ? 0xc0 : 0xdb); else out.push(buffer[i]);
      return [Buffer.from(out), buffer.subarray(end + 1)];
    }
    return [null, Buffer.alloc(0)];
  },
};
const le = (...values) => { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4)); return b; };
const checksum = data => data.reduce((a, b) => a ^ b, 0xef);
const BLOCK = 0x400; // FLASH_WRITE_SIZE of the ROM loader
const SYNC = 0x08, WRITE_REG = 0x09, READ_REG = 0x0a, SPI_SET_PARAMS = 0x0b, SPI_ATTACH = 0x0d, CHANGE_BAUD = 0x0f, DEFL_BEGIN = 0x10, DEFL_DATA = 0x11, SPI_FLASH_MD5 = 0x13;
// ESP32-S3 registers (esptool 5.4 targets/esp32s3.py).
const UARTDEV_BUF_NO = 0x3fcef14c, RTC = 0x60008000, WDT_CONFIG0 = RTC + 0x98, WDT_CONFIG1 = RTC + 0x9c, WDT_PROTECT = RTC + 0xb0, WDT_KEY = 0x50d83aa1,
  SWD_CONF = RTC + 0xb4, SWD_PROTECT = RTC + 0xb8, SWD_KEY = 0x8f1d312a, FORCE_DOWNLOAD = 0x6000812c;
const perMb = (ms, size) => Math.max(3000, ms * size / 1e6);
const hex = (v, n) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');

class EspLoader {
  chip = null; #usbJtag = false; #pending = Buffer.alloc(0);
  constructor(io, log = () => {}) { this.io = io; this.log = log; }

  /** Resets into the loader and syncs, several times (esptool --before default-reset). */
  async connect() {
    let last = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      if (this.io.native) await this.#usbJtagReset(); else await this.#classicReset(attempt % 2 ? 550 : 50);
      await sleep(50); await this.#flush();
      try { for (let i = 0; i < 5; i++) if (await this.#sync()) { await this.#detect(); return; } } catch (e) { last = e; }
    }
    throw new Error(t('Плата не вошла в загрузчик') + (last ? ': ' + last.message : ''));
  }
  async #classicReset(ms) {
    const { io } = this;
    await io.setDtr(false); await io.setRts(true); await sleep(100); // IO0 high, EN low: reset
    await io.setDtr(true); await io.setRts(false); await sleep(ms); // IO0 low, EN high: boot into the loader
    await io.setDtr(false);
  }
  async #usbJtagReset() {
    const { io } = this;
    await io.setRts(false); await io.setDtr(false); await sleep(100);
    await io.setDtr(true); await io.setRts(false); await sleep(100);
    await io.setRts(true); await io.setDtr(false); await io.setRts(true); await sleep(100);
    await io.setDtr(false); await io.setRts(false);
  }
  async #flush() { await this.io.flushInput(); this.#pending = Buffer.alloc(0); }
  async #sync() {
    await this.#send(SYNC, Buffer.concat([Buffer.from([7, 7, 0x12, 0x20]), Buffer.alloc(32, 0x55)]), 0);
    if (!await this.#receive(SYNC, 100)) return false;
    for (let i = 0; i < 7; i++) await this.#receive(SYNC, 50); // the loader answers the sync several times
    return true;
  }
  async #detect() {
    const magic = await this.#readReg(0x40001000);
    this.chip = { 0x00f01d83: 'ESP32', 0x9: 'ESP32-S3' }[magic];
    if (!this.chip) throw new Error(t('Неизвестный чип (0x%08X)').replace('%08X', hex(magic, 8)));
    if (this.chip === 'ESP32-S3') {
      this.#usbJtag = (await this.#readReg(UARTDEV_BUF_NO) & 0xff) === 4;
      if (this.#usbJtag) { // the RTC and super watchdogs keep running over USB Serial/JTAG
        await this.#writeReg(WDT_PROTECT, WDT_KEY); await this.#writeReg(WDT_CONFIG0, 0); await this.#writeReg(WDT_PROTECT, 0);
        await this.#writeReg(SWD_PROTECT, SWD_KEY); await this.#writeReg(SWD_CONF, await this.#readReg(SWD_CONF) | 0x80000000); await this.#writeReg(SWD_PROTECT, 0);
      }
    }
    this.log(t('Загрузчик {0}', this.chip) + (this.#usbJtag ? ' (USB)' : ''));
  }
  /** ESP32-S3, in the loader: the flash chip's size and the chip's own PSRAM in MB (0: none, or a separate chip). */
  async details() {
    await this.#check(SPI_ATTACH, Buffer.alloc(8));
    // RDID (0x9F) through the flash controller's user command, as esptool's run_spiflash_command.
    const SPI = 0x60002000, CMD = SPI, USR = SPI + 0x18, USR2 = SPI + 0x20, MISO_DLEN = SPI + 0x28, W0 = SPI + 0x58, RUN = 1 << 18;
    const usr = await this.#readReg(USR), usr2 = await this.#readReg(USR2);
    await this.#writeReg(MISO_DLEN, 23); await this.#writeReg(USR, 0x90000000); await this.#writeReg(USR2, 0x7000009f);
    await this.#writeReg(W0, 0); await this.#writeReg(CMD, RUN);
    for (let i = 0; i < 10 && await this.#readReg(CMD) & RUN; i++);
    const id = await this.#readReg(W0);
    await this.#writeReg(USR, usr); await this.#writeReg(USR2, usr2);
    // Some makers count from 0x32 (256 KB) instead of 0x12; 0x20 and 0x21 are 64 and 128 MB.
    let size = id >>> 16 & 0xff; if (size >= 0x32 && size <= 0x3a) size -= 0x20; if (size === 0x20 || size === 0x21) size -= 6;
    const e4 = await this.#readReg(0x60007054), e5 = await this.#readReg(0x60007058), cap = (e5 >>> 19 & 1) << 2 | e4 >>> 3 & 3; // eFuse block 1, words 4 and 5
    return { flash: size >= 0x12 && size <= 0x1b ? 2 ** (size - 20) : 0, psram: [0, 8, 2, 16, 4][cap] || 0 };
  }
  /** The UART boards: a faster rate for the transfer (the ROM takes the new rate and 0). */
  async changeBaud(rate) {
    if (this.io.native) return;
    await this.#check(CHANGE_BAUD, le(rate, 0)); await this.io.setBaud(rate); await sleep(50); await this.#flush();
  }
  /** Writes parts [{offset, data, name}]; progress(text, done, total). */
  async flash(parts, flashSize, progress) {
    await this.#check(SPI_ATTACH, Buffer.alloc(8));
    await this.#check(SPI_SET_PARAMS, le(0, flashSize, 0x10000, 0x1000, 0x100, 0xffff));
    const total = parts.reduce((s, p) => s + p.data.length, 0); let done = 0;
    for (const { offset, data, name } of parts) {
      const image = Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4, 0xff)]), packed = zlib.deflateSync(image, { level: 9 });
      const blocks = Math.ceil(packed.length / BLOCK), erase = Math.ceil(image.length / BLOCK) * BLOCK;
      progress(t('Стирание: {0}', name), done, total);
      await this.#check(DEFL_BEGIN, le(erase, blocks, BLOCK, offset, ...(this.chip === 'ESP32-S3' ? [0] : [])), 0, perMb(30000, erase));
      for (let seq = 0; seq < blocks; seq++) {
        const block = packed.subarray(seq * BLOCK, (seq + 1) * BLOCK);
        for (let tries = 1; ; tries++) {
          try { await this.#check(DEFL_DATA, Buffer.concat([le(block.length, seq, 0, 0), block]), checksum(block), 10000); break; } catch (e) {
            if (tries >= 3) throw new Error(t('{0}, блок {1}/{2}: {3}', name, seq + 1, blocks, e.message));
          }
        }
        progress(t('Запись: {0}', name), done + image.length * (seq + 1) / blocks, total);
      }
      progress(t('Проверка: {0}', name), done + image.length, total);
      const md5 = (await this.#check(SPI_FLASH_MD5, le(offset, image.length, 0, 0), 0, perMb(8000, image.length), 32)).toString('latin1');
      if (md5.toLowerCase() !== crypto.createHash('md5').update(image).digest('hex')) throw new Error(t('{0}: записанное не совпадает с файлом (MD5)', name));
      done += image.length;
    }
  }
  /** Leaves the loader into the new firmware: a watchdog over USB Serial/JTAG, else the EN pin. */
  async reset() {
    if (this.chip === 'ESP32-S3') await this.#writeReg(FORCE_DOWNLOAD, 0, 1).catch(() => {}); // not forced into the loader again
    if (this.#usbJtag) {
      try {
        await this.#writeReg(WDT_PROTECT, WDT_KEY); await this.#writeReg(WDT_CONFIG1, 2000);
        await this.#writeReg(WDT_CONFIG0, 0x80000000 | (5 << 28) | (1 << 8) | 2); await this.#writeReg(WDT_PROTECT, 0);
      } catch { /* the board has gone already */ }
      await sleep(500);
    } else { await this.io.setDtr(false); await this.io.setRts(true); await sleep(100); await this.io.setRts(false); }
  }
  async #readReg(address) { return (await this.#command(READ_REG, le(address))).value; }
  #writeReg(address, value, mask = 0xffffffff) { return this.#check(WRITE_REG, le(address, value, mask, 0)); }
  /** Sends a command and returns the data before its status bytes; a nonzero status is an error. */
  async #check(op, data, sum = 0, timeout = 3000, payload = 0) {
    const { body } = await this.#command(op, data, sum, timeout);
    if (body.length < payload + 2) throw new Error(t('Короткий ответ загрузчика (команда 0x%02X)').replace('%02X', hex(op, 2)));
    if (body[payload]) throw new Error(t('Загрузчик: ошибка 0x%02X в команде 0x%02X').replace('%02X', hex(body[payload + 1], 2)).replace('%02X', hex(op, 2)));
    return body.subarray(0, payload);
  }
  async #command(op, data, sum = 0, timeout = 3000) {
    await this.#send(op, data, sum);
    const r = await this.#receive(op, timeout); if (!r) throw new Error(t('Загрузчик не ответил (команда 0x%02X)').replace('%02X', hex(op, 2)));
    return r;
  }
  #send(op, data, sum) { return this.io.write(Slip.encode(Buffer.concat([Buffer.from([0, op, data.length & 255, data.length >> 8]), le(sum), data]))); }
  async #receive(op, ms) {
    const end = Date.now() + ms;
    for (;;) {
      const [frame, rest] = Slip.next(this.#pending); this.#pending = rest;
      if (frame) { if (frame.length >= 8 && frame[0] === 1 && frame[1] === op) return { value: frame.readUInt32LE(4), body: frame.subarray(8) }; continue; }
      const left = end - Date.now(); if (left <= 0) return null;
      this.#pending = Buffer.concat([this.#pending, await this.io.read(Math.min(left, 100))]);
    }
  }
}
module.exports = { EspLoader, Slip };
