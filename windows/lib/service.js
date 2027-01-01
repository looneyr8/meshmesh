'use strict';
// Owns the link to one board, also while the window is hidden: polls the status there and turns new messages and
// game news into notifications (android MeshService.kt).
const path = require('path');
const { t } = require('./i18n');
const { sleep, parse } = require('./util');
const { LineTransport } = require('./transport');
const { CommandApi, HttpApi, failed } = require('./api');
const { ArchiveApi } = require('./archive');
const { TileStore } = require('./maps');
const { Alerts, conversation, isChannel } = require('./alerts');
const { chessNews, duelNews } = require('./gamenews');
const firmware = require('./firmware');
const DEVICE_ADDRESS = '192.168.4.1';
class Cancelled extends Error {}

class MeshService {
  api = null; state = { state: 'idle' }; onState = () => {};
  #attempt = 0; #wifi = null; #keepAlive = null; #poll = 0; #visible = true; #busy = null;
  #flashPort = null; #flashEnv = ''; #flashLang = null; #flashing = false;
  #lastRx = -1; #lastSeen = null; #chess = null; #duel = null; #nodes = null; #channelNames = new Map();
  #fixStop = null; #fixTimer = null; #fix = null; #fixSentAt = 0;
  /** env: {dir, prefs, serial, tcp, bluetooth, wifi, watchLocation, notify({id,title,text,route,silent}), keepAwake(on)} */
  constructor(env) { this.env = env; this.prefs = env.prefs; this.tiles = new TileStore(path.join(env.dir, 'tiles')); }

  #publish(state, kind = null, message = null, label = null, more = {}) { this.state = { state, kind, message, label, ...more }; this.onState(this.state); }
  async request(method, route, body) { return this.api ? this.api.request(method, route, body) : failed(t('Устройство не подключено')); }
  get flashing() { return this.#flashing; }
  get idle() { return !this.api && !this.#busy && !this.#flashing; }
  set visible(v) { if (v !== this.#visible) { this.#visible = v; this.#schedule(); } }

  // Connecting: each path ends in connected (the board answered "status") or failed.
  async connectUsb(id) {
    const info = (await this.env.serial.list()).find(p => !id || p.path === id);
    if (!info) return this.#publish('failed', 'usb', t('Плата по USB не найдена: подключите её кабелем (OTG)'));
    return this.#start('usb', info.path, async stage => {
      stage(t('Подключение по USB…'));
      this.#flashPort = new firmware.UsbFlashPort(info);
      const link = await this.env.serial.UsbLink.open(info), transport = new LineTransport(link);
      if (!link.native) await transport.exclusive(async exchange => { // 921600 baud for map tiles, as tools/maps.py
        if ((await exchange('baud 921600').catch(() => '')).startsWith('OK')) { await sleep(150); await link.setBaud(921600); }
      });
      const recover = async () => { if (link.baud === 115200) return false; await transport.exclusive(() => link.setBaud(115200)); return true; };
      const whileWaiting = () => link.write(Buffer.from('\r'));
      return [new CommandApi(transport, 'usb', this.env.serial.describe(info), this.tiles, link.native ? { whileWaiting } : { recover }), transport];
    });
  }
  connectBle(id) {
    return this.#start('ble', id, async stage => {
      const transport = new LineTransport(await this.env.bluetooth.open(id, stage));
      this.prefs.set('ble_paired', [...new Set([...this.prefs.get('ble_paired', []), id])].slice(-50));
      return [new CommandApi(transport, 'ble', 'Manymesh BLE', this.tiles), transport];
    });
  }
  connectTcp(host, port) {
    return this.#start('tcp', `${host}:${port}`, async stage => {
      stage(t('Подключение к мосту {0}:{1}…', host, port));
      this.#flashPort = new firmware.TcpFlashPort(host, port);
      const transport = new LineTransport(await this.env.tcp.open(host, port));
      return [new CommandApi(transport, 'tcp', t('USB через компьютер ({0})', host), this.tiles), transport];
    });
  }
  connectWifi(ssid, password, address) {
    return this.#start('wifi', ssid || address, async (stage, cancelled) => {
      const { wifi } = this.env, api = () => new HttpApi('http://' + address, password, ssid || address);
      let joined = false;
      if (address === DEVICE_ADDRESS) {
        const now = await wifi.current();
        if (!ssid && !now?.startsWith('MM-')) {
          stage(t('Поиск…')); ssid = (await wifi.scan())[0]?.id;
          if (!ssid) throw new Error(t('Точка MM-… не найдена: включите её на устройстве'));
        }
        if (ssid) { stage(t('Подключение к {0}…', ssid)); const link = await wifi.join(ssid, password, cancelled); if (cancelled()) { await link.release(); throw new Cancelled(); } this.#wifi = link; joined = true; }
      }
      if (cancelled()) throw new Cancelled();
      stage(t('Проверка пароля…'));
      const http = api(); let check;
      for (let i = 0; i < (joined ? 5 : 1); i++) { check = await http.request('GET', '/api/config', null); if (check.status || cancelled()) break; await sleep(1000); }
      if (check.status === 401) throw new Error(t('Неверный пароль Wi-Fi'));
      if (check.status !== 200) throw new Error(t('Устройство не отвечает по адресу {0}', address) + (check.body ? ': ' + check.body : ''));
      http.close();
      this.prefs.savePassword(ssid || address, password);
      return [api(), null];
    });
  }

  async #start(kind, id, open) {
    if (this.#flashing) return;
    await this.disconnect(null);
    const mine = ++this.#attempt, cancelled = () => mine !== this.#attempt; this.#busy = mine; this.#flashPort = null;
    const stage = message => { if (!cancelled()) this.#publish('connecting', kind, message); };
    let api = null;
    try {
      const [raw, transport] = await open(stage, cancelled); api = raw; if (cancelled()) throw new Cancelled();
      stage(t('Чтение состояния…'));
      const r = await raw.request('GET', '/api/status', null); if (cancelled()) throw new Cancelled();
      if (r.status !== 200) throw new Error(r.body || t('Устройство не ответило на status'));
      const s = JSON.parse(r.body);
      if (/^[a-fA-F0-9]{64}$/.test(s.public_key || '')) api = new ArchiveApi(raw, path.join(this.env.dir, 'messages'), s.public_key);
      const board = s.board_name || (s.board === 'heltec_v4' ? 'Heltec V4' : 'ThinkNode M9'), label = `${board} · ${s.name || String(s.node || '').slice(-6)}`;
      this.api = api; api.onLost = reason => this.#lost(api, reason);
      if (transport?.closed) throw new Error(t('Связь потеряна'));
      this.prefs.set('last', { kind, id, label });
      this.#busy = null; this.label = label;
      this.#publish('connected', kind, null, `${label} · ${{ wifi: 'Wi-Fi', ble: 'Bluetooth', usb: 'USB', tcp: t('USB через компьютер') }[kind]}`);
      this.#schedule(); this.#applyWardrive();
      if (kind === 'usb') this.#keepAliveUsb(api, transport);
      this.#rememberCredentials(api, s).catch(() => {});
    } catch (e) {
      if (this.api === api) this.api = null;
      api?.close();
      if (e instanceof Cancelled || cancelled()) return;
      this.#busy = null; await this.#leaveWifi(); this.#publish('failed', kind, e.message);
    }
  }
  /** Over USB or BLE the board tells its access point password: Wi-Fi then needs no typing. */
  async #rememberCredentials(api, status) {
    if (api.kind === 'wifi' || !status.wifi) return;
    const c = parse((await api.request('GET', '/api/connections', null)).body, {});
    if (c.ssid && c.password) this.prefs.savePassword(c.ssid, c.password);
  }
  /** The M9 returns to 115200 baud after 10 s without input: a carriage return every 3 s idle. */
  #keepAliveUsb(api, transport) {
    clearInterval(this.#keepAlive);
    this.#keepAlive = setInterval(() => { if (this.api === api && Date.now() - transport.lastActivity > 3000) transport.poke(Buffer.from('\r')).catch(() => {}); }, 1000);
  }
  #lost(which, reason) {
    if (this.api !== which) return;
    this.api = null; which.close(); this.#stopLink(); this.#leaveWifi(); this.#publish('lost', which.kind, reason);
    if (!this.#visible && this.#alerts().lost) this.#notify('lost', t('Связь с устройством потеряна'), reason, '');
  }
  async disconnect(reason) {
    this.#attempt++; this.#busy = null;
    const old = this.api, was = this.state; this.api = null; old?.close(); this.#stopLink();
    if (reason !== null && !this.#flashing) this.#publish('idle', old?.kind ?? was.kind ?? null, reason);
    await this.#leaveWifi();
  }
  async #leaveWifi() { const w = this.#wifi; this.#wifi = null; await w?.release().catch(() => {}); }
  #stopLink() { this.#stopWardrive(); clearInterval(this.#keepAlive); this.#schedule(); }

  // Firmware from the site over the USB link: the loader takes the port, then the app connects again. A failed write
  // can be repeated: the board stays in its loader.
  async flashFirmware(retry) {
    if (this.#flashing) return;
    const port = this.#flashPort; if (!port) return this.#publish('failed', null, t('Прошивка ставится только при подключении по USB'));
    this.#flashing = true; this.env.keepAwake?.(true); let done = false;
    try {
      if (!retry) {
        this.#flashEnv = ''; this.#flashLang = null;
        const read = async route => JSON.parse((await this.request('GET', route, null)).body);
        try { const s = await read('/api/status'); this.#flashEnv = firmware.envFor(s); this.#flashLang = await firmware.langFor(s, () => read('/api/config')); } catch { /* named below */ }
      }
      if (!this.#flashEnv) return this.#publish('failed', port.kind, t('Не удалось определить плату'));
      await this.disconnect(null);
      const version = await (this.env.flash || firmware.update)(port, this.#flashEnv, this.#flashLang, (message, progress = null) => this.#publish('flashing', port.kind, message, null, { progress }));
      this.#flashEnv = '';
      this.#publish('flashing', port.kind, t('MeshMesh {0} записана. Подключение…', version));
      await sleep(5000);
      if (port.kind === 'tcp') done = () => this.connectTcp(port.host, port.port);
      else {
        // Native USB and nRF52 boards come back as a new USB device after their restart.
        let p = null; for (let i = 0; i < 15 && !p; i++) { p = await port.appPort(); if (!p) await sleep(1000); }
        if (p) done = () => this.connectUsb(p.path); else this.#publish('idle', 'usb', t('MeshMesh {0} установлена. Подключите плату снова', version));
      }
    } catch (e) {
      this.#publish('failed', port.kind, e.message + t('. Ключ, настройки и история не затронуты; повторите обновление'), null, { flash: true });
    } finally { this.#flashing = false; this.env.keepAwake?.(false); }
    if (done) await done();
  }

  /** The pin setup page (lib/pinsetup.js) has the USB port to itself: no link is made until release(). */
  async hold() {
    if (this.#flashing) throw new Error('The firmware of a board is being installed');
    this.#flashing = true; await this.disconnect(null); this.#publish('idle', 'usb', 'Pin setup is open');
  }
  async release(path) { this.#flashing = false; if (path) await this.connectUsb(path); else this.#publish('idle', 'usb', null); }

  // This computer's position for the board's wardrive log (docs/wardrive.md): fixes of 50 m or better every 5 s.
  wardriveLocation(on) { this.prefs.set('wardrive_fix', !!on); this.#applyWardrive(); }
  wardriveState() {
    const o = { on: this.prefs.get('wardrive_fix', false), permission: this.#fix?.error !== 'denied' };
    if (this.#fix?.lat !== undefined) { o.accuracy = this.#fix.accuracy; o.fix_age = Math.floor((Date.now() - this.#fix.at) / 1000); }
    if (this.#fixSentAt) o.age = Math.floor((Date.now() - this.#fixSentAt) / 1000);
    return o;
  }
  #applyWardrive() {
    this.#stopWardrive(); if (!this.api || !this.prefs.get('wardrive_fix', false)) return;
    this.#fixStop = this.env.watchLocation(f => { this.#fix = { ...f, at: Date.now() - (f.age || 0) * 1000 }; });
    this.#fixTimer = setInterval(async () => {
      const f = this.#fix, { api } = this; if (!api || f?.lat === undefined || Date.now() - f.at > 10000 || !(f.accuracy <= 50)) return;
      if ((await api.request('POST', '/api/wardrive', JSON.stringify({ action: 'fix', lat: f.lat, lon: f.lon, accuracy: f.accuracy }))).status === 200) this.#fixSentAt = Date.now();
    }, 5000);
  }
  #stopWardrive() { clearInterval(this.#fixTimer); this.#fixStop?.(); this.#fixStop = null; this.#fix = null; }

  // In the background the service reads the status every 8 s. A change of the RX counter rereads the history and the
  // games (else every 32 s); what is new since the last poll becomes a notification as the page's settings say.
  #alerts() { return new Alerts(this.prefs.get('alerts')); }
  async #schedule() {
    const mine = ++this.#poll;
    this.#lastRx = -1; this.#lastSeen = this.#chess = this.#duel = this.#nodes = null;
    if (this.#visible || !this.api) return;
    for (let round = 0; ; round++) {
      const { api } = this;
      const heard = await this.#pollStatus(api, mine).catch(() => false); if (mine !== this.#poll) return;
      if (heard || round % 4 === 0) { await this.#pollGames(api, mine).catch(() => {}); if (mine !== this.#poll) return; }
      await sleep(this.env.pollMs || 8000); if (mine !== this.#poll) return;
    }
  }
  /** True when the board received something since the last poll. */
  async #pollStatus(api, mine) {
    const r = await api.request('GET', '/api/status', null); if (r.status !== 200) return false;
    const status = JSON.parse(r.body), rx = status.rx ?? -1; if (rx === this.#lastRx) return false;
    const first = this.#lastRx < 0, list = await api.request('GET', '/api/messages', null);
    if (list.status !== 200 || mine !== this.#poll) return false;
    this.#lastRx = rx;
    const incoming = JSON.parse(list.body).filter(m => !m.outgoing);
    // Without the time: the board fills it in later for messages received before its clock was set.
    const key = m => [m.session, m.source, m.id, m.text].join('|'), before = this.#lastSeen;
    this.#lastSeen = new Set(incoming.map(key));
    if (first || !before) return !first;
    const alerts = this.#alerts();
    for (const m of incoming.filter(x => !before.has(key(x)) && !alerts.hidden(x)).slice(-5)) {
      const id = conversation(m), how = alerts.forMessage(id, m.text || '', status.name || ''); if (!how) continue;
      const from = m.name?.trim() ? m.name : m.source;
      this.#notify('message' + key(m), (how === 'mention' ? '@ ' : '') + (isChannel(id) ? `${await this.#channelName(api, id)} · ${from}` : from), m.text || '', 'chat/' + id);
    }
    if (alerts.nodes) await this.#pollNodes(api); else this.#nodes = null;
    return true;
  }
  async #channelName(api, id) {
    if (id === 'ALL') return 'Public';
    if (!this.#channelNames.has(id)) for (const c of parse((await api.request('GET', '/api/channels', null)).body, {}).channels || []) this.#channelNames.set(c.id, c.name);
    return this.#channelNames.get(id) || t('Канал');
  }
  async #pollNodes(api) {
    const r = await api.request('GET', '/api/nodes', null); if (r.status !== 200) return;
    const list = JSON.parse(r.body), before = this.#nodes; this.#nodes = new Set(list.map(p => p.id));
    if (before) for (const p of list) if (!before.has(p.id)) this.#notify('node' + p.id, t('Новый узел'), p.name || p.id, 'node/' + p.id);
  }
  async #pollGames(api, mine) {
    const alerts = this.#alerts(), games = async route => { const r = await api.request('GET', route, null); return r.status === 200 && mine === this.#poll ? JSON.parse(r.body).games?.filter(g => !alerts.hiddenId(g.peer)) || null : null; };
    const chess = await games('/api/chess');
    if (chess) { if (this.#chess && alerts.chess) for (const n of chessNews(this.#chess, chess)) this.#notify('chess' + n.game, t('Шахматы · {0}', n.title), n.text, 'board/' + n.game); this.#chess = chess; }
    const duel = await games('/api/duel'); // firmware 0.33.0 and newer
    if (duel) { if (this.#duel && alerts.chess) for (const n of duelNews(this.#duel, duel)) this.#notify('duel' + n.game, n.title, n.text, 'duel/' + n.game); this.#duel = duel; }
  }
  #notify(id, title, text, route) { const a = this.#alerts(); this.env.notify({ id, title: a.clean(title), text: a.clean(text), route, silent: !a.sound || a.quietAt() }); }
}
module.exports = { MeshService, DEVICE_ADDRESS };
