'use strict';
// One command at a time over a byte link (android link/LineTransport.kt). A link has write(bytes) → promise, close(),
// maxCommand, and calls onBytes(bytes) and onClosed(reason).
const { t } = require('./i18n');
const { Mutex, TIMEOUT, within } = require('./util');
const { LineAssembler, answers, anyAnswer, expectsJson } = require('./lines');

class LinkClosed extends Error {}
/** A JSON answer cut by a driver log line (USB: "wifi:timeout when WiFi un-init" when Wi-Fi stops). */
class Garbled extends Error { constructor(c) { super(t('Повреждённый ответ на «{0}»', c.split(' ')[0])); } }
const LATE_MAX_MS = 60000;

class LineTransport {
  #assembler = new LineAssembler(); #lines = []; #wake = null; #mutex = new Mutex(); #closed = null; #late = false; #lastBytes = 0;
  lastActivity = Date.now();
  onClosed = () => {};
  constructor(link) {
    this.link = link;
    link.onBytes = bytes => { this.#lastBytes = Date.now(); this.#lines.push(...this.#assembler.feed(bytes)); if (this.#lines.length) this.#signal(); };
    link.onClosed = reason => this.#markClosed(reason);
  }
  #signal() { const w = this.#wake; this.#wake = null; if (w) w(); }
  #markClosed(reason) { if (this.#closed !== null) return; this.#closed = reason; this.#signal(); this.onClosed(reason); }
  get closed() { return this.#closed !== null; }

  /** The next line, or TIMEOUT. */
  async #receive(ms) {
    const end = Date.now() + ms;
    while (!this.#lines.length) {
      if (this.#closed !== null) throw new LinkClosed(this.#closed);
      const left = end - Date.now(); if (left <= 0) return TIMEOUT;
      await within(left, new Promise(r => { this.#wake = r; }));
    }
    return this.#lines.shift();
  }

  /** Sends a command and returns its answer line (OK…, ERR…, Commands:… or JSON). */
  exchange(command, timeoutMs = 15000, whileWaiting = null) { return this.#mutex.run(() => this.#exchange(command, timeoutMs, whileWaiting)); }
  /** Runs block(exchange) holding the command lock (USB baud switching). */
  exclusive(block) { return this.#mutex.run(() => block((command, timeoutMs = 5000) => this.#exchange(command, timeoutMs, null))); }

  async #exchange(command, timeoutMs, whileWaiting) {
    if (this.#closed !== null) throw new LinkClosed(this.#closed);
    const bytes = Buffer.from(command, 'utf8');
    if (!command.trim()) throw new Error('ERR empty command');
    if (bytes.length > this.link.maxCommand) throw new Error(`ERR command too long for this link (${bytes.length} > ${this.link.maxCommand} bytes)`);
    if (this.#late) {
      // The board answers in order: a timed-out command's answer is awaited and dropped, 2 s and longer while bytes arrive.
      const start = Date.now();
      while (Date.now() - start < LATE_MAX_MS) {
        const line = await this.#receive(500), now = Date.now();
        if (line === TIMEOUT) { if (now - start > 2000 && now - this.#lastBytes > 2000) break; continue; }
        if (anyAnswer(line)) break;
      }
      this.#late = false;
    }
    this.#lines.length = 0; // log lines from before this command
    await this.link.write(Buffer.concat([bytes, Buffer.from('\n')]));
    this.lastActivity = Date.now();
    const end = Date.now() + timeoutMs;
    for (;;) {
      const left = end - Date.now();
      const line = left <= 0 ? TIMEOUT : await this.#receive(whileWaiting ? Math.min(400, left) : left);
      if (line === TIMEOUT) {
        if (left > 0 && whileWaiting) { await whileWaiting(); continue; }
        this.#late = true;
        throw new Error(t('Нет ответа устройства на «{0}»', command.split(' ')[0]));
      }
      this.lastActivity = Date.now();
      if (answers(command, line)) return line;
      if (expectsJson(command) && /^[{[]/.test(line)) throw new Garbled(command);
    }
  }

  /** Raw bytes outside a command (USB keep-alive); skipped while a command is running. */
  poke(data) { return this.#mutex.tryRun(async () => { if (!this.closed) { await this.link.write(data); this.lastActivity = Date.now(); } }); }
  close(reason = t('Отключено')) { this.link.close(); this.#markClosed(reason); }
}
module.exports = { LineTransport, LinkClosed, Garbled };
