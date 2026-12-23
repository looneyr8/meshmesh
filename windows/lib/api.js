'use strict';
// The page's /api/… answered by a board (android api/CommandApi.kt, HttpApi.kt). A reply is {status, body, base64}.
const http = require('http');
const { t } = require('./i18n');
const { Semaphore, parse, object } = require('./util');
const { LinkClosed, Garbled } = require('./transport');

const reply = (status, body, base64 = false) => ({ status, body, base64 });
/** No answer at all: the page's fetch() rejects, as with a dropped Wi-Fi connection. */
const failed = message => reply(0, message);
function splitPath(path) {
  const at = path.indexOf('?');
  return at < 0 ? [path, {}] : [path.slice(0, at), Object.fromEntries(new URLSearchParams(path.slice(at + 1)))];
}
const int = (s, min = -Infinity) => (/^-?\d+$/.test(s ?? '') ? Math.max(min, Number(s)) : null);

const TILE_STEP = 6144;
const GETS = { '/api/quick': 'quick', '/api/people': 'people', '/api/status': 'status', '/api/messages': 'messages', '/api/nodes': 'nodes',
  '/api/config': 'config', '/api/key': 'key', '/api/navigation': 'navigation', '/api/maps': 'map info', '/api/maps/areas': 'map areas',
  '/api/clock': 'clock', '/api/connections': 'connections', '/api/channels': 'channels', '/api/pet': 'pet', '/api/dice': 'dice',
  '/api/wardrive': 'wardrive', '/api/tour': 'tour', '/api/radar': 'radar web' };
const DOES = { '/api/people': 'people do ', '/api/quick': 'quick do ', '/api/radar': 'radar do ', '/api/wardrive': 'wardrive do ', '/api/config': 'set ' };
/** Commands added for the app (docs/android.md): older firmware lacks them. */
const APP_COMMANDS = ['quick', 'people', 'radar web', 'radar do ', 'map tile ', 'connections', 'sendjson ', 'channels', 'channel do ', 'wardrive'];
const SLOW = new Set(['messages', 'nodes', 'config', 'chess web', 'chess rating', 'tour', 'duel', 'map areas', 'channels']);
const STATUS_PRINT = ['boot', 'tx', 'rx', 'event', 'relayed', 'rejected', 'contacts_replaced', 'wifi', 'ble', 'busy', 'channels'];
class OldFirmware extends Error {
  constructor() { super(t('Прошивка устройства старее приложения: эта функция по USB и Bluetooth появится после обновления MeshMesh')); }
}

/** "OK tile SIZE OFFSET BASE64" */
function tilePart(line) {
  const m = /^OK tile (\d+) (\d+)(?: ([A-Za-z0-9+/=]*))?\s*$/.exec(line);
  return m && { size: +m[1], offset: +m[2], data: Buffer.from(m[3] || '', 'base64') };
}

/** Over the board's command line (USB, BLE, TCP bridge): each request becomes the command the device's HTTP handler runs. */
class CommandApi {
  onLost = () => {};
  #cache = new Map(); #print = '';
  /** recover: before a timed-out command is retried (USB: back to 115200 baud), true to retry. */
  constructor(transport, kind, label, tiles = null, { recover = null, whileWaiting = null } = {}) {
    Object.assign(this, { transport, kind, label, tiles, recover, whileWaiting });
    this.ble = kind === 'ble'; this.timeout = this.ble ? 45000 : 20000;
    transport.onClosed = reason => this.onLost(reason);
  }
  async run(command) {
    const r = await this.#exchange(command);
    // Firmware before the app's commands answers them with its help line.
    if (r.startsWith('Commands:') && APP_COMMANDS.some(c => command.startsWith(c))) throw new OldFirmware();
    return r;
  }
  async #exchange(command) {
    const once = () => this.transport.exchange(command, this.timeout, this.whileWaiting);
    try { return await once(); } catch (e) {
      if (e instanceof Garbled) return once();
      if (e instanceof LinkClosed || !this.recover || !await this.recover()) throw e;
      return once();
    }
  }
  async request(method, path, body) {
    const [route, query] = splitPath(path);
    let data = null;
    if (method !== 'GET' && (DOES[route] || ['/api/command', '/api/send', '/api/channels', '/api/maps/chunk'].includes(route))) {
      try { data = object(body || ''); } catch (e) { return reply(400, 'ERR ' + e.message); }
    }
    try { return method === 'GET' ? await this.#get(route, query) : await this.#post(route, data); } catch (e) {
      if (e instanceof LinkClosed) return failed(e.message || t('Связь потеряна'));
      if (e instanceof OldFirmware) return reply(501, e.message);
      return reply(504, e.message || t('Нет ответа устройства'));
    }
  }
  async #get(route, q) {
    if (route === '/api/maps/tile') return this.#tile(q);
    const command = route === '/api/chess' ? ('rating' in q ? 'chess rating' : 'id' in q ? 'chess show ' + q.id : 'chess web')
      : route === '/api/duel' ? ('id' in q ? 'duel show ' + q.id : 'duel')
      : route === '/api/wardrive/log' ? `wardrive log ${q.kind === 'nets' ? 'nets' : 'mesh'} ${int(q.from, 0) ?? 0}` : GETS[route];
    if (!command) return reply(404, 'Not found');
    if (/[\r\n]/.test(command)) return reply(400, 'ERR line break');
    const r = await this.#cached(command);
    return r.startsWith('ERR') || r.startsWith('Commands:') ? reply(400, route === '/api/chess' ? 'Unknown game' : r) : reply(200, r);
  }
  // BLE is slow (kilobytes per second): lists are reread when the status shows a change or after 20 s.
  async #cached(command) {
    if (!this.ble || !SLOW.has(command)) {
      const r = await this.run(command); if (command === 'status') this.#note(r); return r;
    }
    const kept = this.#cache.get(command); if (kept && Date.now() - kept.at < 20000) return kept.value;
    const value = await this.run(command); if (!value.startsWith('ERR')) this.#cache.set(command, { at: Date.now(), value });
    return value;
  }
  #note(json) {
    const s = parse(json, null), print = s ? STATUS_PRINT.map(k => String(s[k] ?? '')).join('|') : json;
    if (print !== this.#print) { this.#print = print; this.#cache.clear(); }
  }
  async #post(route, j) {
    this.#cache.clear();
    const ok = r => reply(r.startsWith('OK') ? 200 : 400, r), notError = r => reply(r.startsWith('ERR') ? 400 : 200, r);
    if (route === '/api/command') return typeof j.command === 'string' ? notError(await this.run(j.command)) : reply(400, 'ERR command');
    if (route === '/api/send') {
      const to = String(j.to), text = String(j.text);
      // A line break would end the command line; such text goes as JSON.
      return ok(await this.run(/[\r\n]/.test(text) ? 'sendjson ' + JSON.stringify({ to, text }) : `send ${to} ${text}`));
    }
    if (route === '/api/channels') return notError(await this.run('channel do ' + JSON.stringify(j))); // "probe" answers JSON
    if (route === '/api/maps/chunk') return this.#chunk(String(j.data));
    if (DOES[route]) return ok(await this.run(DOES[route] + JSON.stringify(j)));
    return reply(404, 'Not found');
  }
  /** The page sends up to 2048 bytes; the board takes 640 per USB line and 183 per BLE write. */
  async #chunk(data) {
    const bytes = Buffer.from(data, 'base64'), step = this.ble ? 180 : 480; let r = 'OK map chunk';
    for (let at = 0; at < bytes.length; at += step) {
      r = await this.run('map chunk ' + bytes.subarray(at, at + step).toString('base64'));
      if (!r.startsWith('OK')) return reply(400, r);
    }
    return reply(200, r);
  }
  /** A saved map tile, read in parts ("map tile Z X Y OFFSET LENGTH"); unchanged tiles come from this computer. */
  async #tile(q) {
    const z = int(q.z), x = int(q.x), y = int(q.y);
    if (z === null || x === null || y === null) return reply(400, 'ERR tile coordinates');
    const read = offset => this.run(`map tile ${z} ${x} ${y} ${offset} ${TILE_STEP}`);
    const part = async offset => tilePart(await read(offset)) || tilePart(await read(offset)); // one cut by a log line is read again
    const head = await read(0); if (head.startsWith('ERR')) return reply(404, 'Map tile not saved');
    const first = tilePart(head) || await part(0); if (!first) return reply(500, t('Ошибка чтения карты'));
    const saved = this.tiles?.get(z, x, y);
    if (saved && saved.length === first.size && first.data.length >= 24 && saved.subarray(0, 24).equals(first.data.subarray(0, 24))) return reply(200, saved.toString('base64'), true);
    const parts = [first.data]; let size = first.data.length;
    while (size < first.size) {
      const p = await part(size); if (!p) return reply(500, t('Ошибка чтения карты'));
      if (p.offset !== size || p.size !== first.size || !p.data.length) return reply(500, t('Карта изменилась во время чтения'));
      parts.push(p.data); size += p.data.length;
    }
    const data = Buffer.concat(parts); this.tiles?.put(z, x, y, data);
    return reply(200, data.toString('base64'), true);
  }
  close() { this.transport.close(t('Отключено')); }
}

/** The device's own HTTP server (src/Portal.cpp) on its access point or another network. */
class HttpApi {
  kind = 'wifi'; onLost = () => {};
  #gate = new Semaphore(2); #failures = 0; #closed = false; // the ESP32 web server answers one client at a time
  constructor(base, password, label) { this.base = base; this.label = label; this.auth = 'Basic ' + Buffer.from('meshmesh:' + password).toString('base64'); }
  request(method, path, body) {
    return this.#gate.run(async () => {
      if (this.#closed) return failed(t('Отключено'));
      try { const r = await this.#exchange(method, path, body); this.#failures = 0; return r; } catch (e) {
        // Three failed requests in a row: the access point is gone (switched off, out of range).
        if (++this.#failures >= 3 && !this.#closed) this.onLost(t('Wi-Fi: устройство не отвечает'));
        return failed(e.message || t('Нет связи по Wi-Fi'));
      }
    });
  }
  #exchange(method, path, body) {
    return new Promise((resolve, reject) => {
      const headers = { Authorization: this.auth }, data = method === 'POST' ? Buffer.from(body || '', 'utf8') : null;
      if (data) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = data.length; }
      const no = () => new Error(t('Нет связи по Wi-Fi'));
      const r = http.request(this.base + path, { method, headers, agent: false }, res => {
        const parts = []; res.on('data', d => parts.push(d)); res.on('error', reject);
        res.on('end', () => {
          const bytes = Buffer.concat(parts), tile = res.statusCode === 200 && path.startsWith('/api/maps/tile');
          resolve(reply(res.statusCode, bytes.toString(tile ? 'base64' : 'utf8'), tile));
        });
      });
      const connecting = setTimeout(() => r.destroy(no()), 6000);
      r.on('socket', s => s.once('connect', () => clearTimeout(connecting)));
      r.setTimeout(25000, () => r.destroy(no()));
      r.on('error', reject); r.on('close', () => clearTimeout(connecting));
      r.end(data || undefined);
    });
  }
  close() { this.#closed = true; }
}
module.exports = { CommandApi, HttpApi, splitPath, reply, failed, tilePart };
