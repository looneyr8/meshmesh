'use strict';
// The link of the pin setup page (page/pins.js) to a board: installing the custom-board firmware and the "pins"
// commands (src/PinSetup.cpp). It has the USB port to itself while the page works with a board, over restarts too.
const { sleep, parse } = require('./util');
const { LineTransport } = require('./transport');
const firmware = require('./firmware');
const BOARD = 'esp32s3_custom';

class PinSetup {
  #link = null; #port = null; #busy = false; held = false;
  /** env: {serial, service, progress(text, percent), install?} */
  constructor(env) { this.env = env; }

  async run(action, arg) {
    const does = { ports: () => this.#ports(), look: () => this.#look(String(arg)), install: () => this.#install(), send: () => this.#send(String(arg)), apply: () => this.#apply(String(arg)), end: () => this.#end(!!arg) };
    if (!Object.hasOwn(does, action)) throw new Error('Unknown request');
    if (action === 'ports') return does.ports();
    if (this.#busy) throw new Error('The board is busy. Wait a moment and try again.');
    this.#busy = true; try { return await does[action](); } finally { this.#busy = false; }
  }
  async #ports() { return (await this.env.serial.list()).filter(p => !this.env.serial.isNrf(p)).map(p => ({ id: p.path, name: this.env.serial.describe(p), native: this.env.serial.isNative(p) })); }
  #close() { const l = this.#link; this.#link = null; l?.close(); }

  /** Opens the port and asks who answers: {kind: 'custom', …the answer of "pins"}, {kind: 'other', name, version} or {kind: 'silent', native}. */
  async #look(id) {
    const info = (await this.env.serial.list()).find(p => p.path === id); if (!info) throw new Error('That USB port is gone. Plug the board in again.');
    if (!this.held) { await this.env.service.hold(); this.held = true; }
    this.#close(); this.#port = new firmware.UsbFlashPort(info); this.#port.appPort = async () => { // as UsbFlashPort's, from this list
      const same = (await this.env.serial.list()).filter(p => p.vid === info.vid && p.pid === info.pid); return same.find(p => p.path === info.path) || same[0] || null; };
    return this.#ask(2);
  }
  async #open() {
    if (this.#link && !this.#link.closed) return this.#link;
    const info = await this.#port?.appPort(); if (!info) throw new Error('The board is not connected.');
    return this.#link = new LineTransport(await this.env.serial.UsbLink.open(info));
  }
  async #ask(tries) {
    for (let i = 0; i < tries; i++) {
      let line; try { line = await (await this.#open()).exchange('pins', this.env.answerMs || 3000); } catch { this.#close(); await sleep(300); continue; }
      const found = parse(line, null); if (found?.board === BOARD) return { kind: 'custom', ...found };
      const s = parse(await this.#link.exchange('status', 5000).catch(() => ''), null);
      return { kind: 'other', name: s?.board_name || '', version: String(s?.firmware || '').replace(/^\D*/, '') };
    }
    return { kind: 'silent', native: this.env.serial.isNative(await this.#port.appPort() || {}) };
  }
  /** After a restart: native USB goes and comes back. The first start with new pins is slow: it makes the node's key and files. */
  async #back(seconds) {
    this.#close(); await sleep(this.env.restartMs ?? 2000);
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(500)) { const r = await this.#ask(1); if (r.kind === 'custom') return r; }
    return this.#ask(1);
  }
  async #install() {
    if (!this.#port) throw new Error('Choose the board first.');
    this.#close();
    const { version, flash, psram } = await (this.env.install || firmware.installCustom)(this.#port, (text, percent) => this.env.progress(text, percent));
    this.env.progress('Waiting for the board…', 100);
    return { ...await this.#back(45), installed: version, chip: { flash, psram } };
  }
  async #send(command) {
    if (!/^pins( |$)/.test(command)) throw new Error('Unknown request');
    const line = await (await this.#open()).exchange(command, 15000);
    if (/^ERR|^Commands:/.test(line)) throw new Error(line.replace(/^ERR (pins: )?/, '')); return line;
  }
  /** A command that restarts the board; what it says after the restart. */
  async #apply(command) { await this.#send(command); return this.#back(45); }
  async #end(connect) {
    const info = connect ? await this.#port?.appPort() : null; this.#close(); this.#port = null;
    if (this.held) { this.held = false; await this.env.service.release(info?.path); }
  }
}
module.exports = { PinSetup, BOARD };
