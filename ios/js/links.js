'use strict';
// The board over Bluetooth (android link/BleLink.kt), the USB bridge on a computer (TcpLink.kt) and the board's access
// point (WifiJoin.kt). App/Bluetooth.swift, Tcp.swift and Wifi.swift do single steps; the order is here.
const { ask, tell, hear, log } = require('./native');
const { t } = require('../../windows/lib/i18n');
const { LinkClosed } = require('../../windows/lib/transport');
const { sleep, within, TIMEOUT } = require('../../windows/lib/util');

const OFF = new Set(['off', 'denied']);
const bleError = e => (e.code === 'denied' ? t('Нет доступа к Bluetooth: разрешите его в настройках iPhone') : e.code === 'off' ? t('Bluetooth выключен: включите его') : null);
class Bluetooth {
  link = null; onError = () => {}; #found = new Map(); #scan = 0; #open = 0;
  constructor(onDevices, isPaired) {
    this.onDevices = onDevices; this.isPaired = isPaired;
    hear('ble.found', d => { this.#found.set(d.device, d); this.#show(false); });
    hear('ble.data', d => this.link?.onBytes(Buffer.from(d.data, 'base64')));
    hear('ble.closed', d => { log('bluetooth: closed', d.reason || ''); this.link?.lost(t('Bluetooth: связь потеряна')); });
  }
  #show(done) { this.onDevices([...this.#found.values()].map(d => ({ id: d.device, name: d.name, rssi: d.rssi, bonded: this.isPaired(d.device) })).sort((a, b) => b.rssi - a.rssi), done); }
  async scan() {
    const mine = ++this.#scan; this.#found.clear(); this.#show(false);
    try { await ask('ble.scan'); await sleep(12000); } catch (e) { this.onError(bleError(e) || e.message); }
    if (mine === this.#scan) this.stop();
  }
  stop() { this.#scan++; tell('ble.stop'); this.#show(true); }

  /** Gives up a connection that is being made; a finished one is closed by its owner. */
  cancel() { if (this.link && !this.link.ready) { this.#open++; this.link.close(); } }

  /** iOS asks for the PIN by itself at the first protected read. A link may drop before that: it is made again. */
  async open(id, onStage) {
    const mine = ++this.#open, cancelled = () => mine !== this.#open;
    onStage(t('Подключение по Bluetooth…')); this.#scan++; tell('ble.stop');
    this.link?.close(); const link = this.link = new BleLink(this);
    const step = async (name, ms, args) => { const r = await within(ms, ask('ble.' + name, args)); if (r === TIMEOUT) throw Object.assign(new Error(name + ': timeout'), { code: 'timeout', step: name }); return r; };
    try {
      for (let n = 1; ; n++) {
        let at = 'connect';
        try {
          await step('connect', 20000, { device: id }); at = 'services'; await step('services', 15000);
          at = 'pair'; if (!this.isPaired(id)) onStage(t('Сопряжение: введите PIN с экрана устройства')); await step('pair', 120000);
          at = 'listen'; onStage(t('Подписка на ответы…')); await step('listen', 10000);
          if (cancelled() || !link.open) throw Object.assign(new Error('closed'), { code: 'cancelled' });
          link.ready = true; return link;
        } catch (e) {
          log('bluetooth:', at, 'attempt', n, e.code || '', e.message);
          if (cancelled() || !link.open || e.code === 'cancelled') throw new Error(t('Отключено'));
          if (OFF.has(e.code)) throw new Error(bleError(e));
          if (e.code === 'unknown') throw new Error(t('Плата не найдена по Bluetooth: включён ли BLE и рядом ли она?'));
          if (e.code === 'service') throw new Error(t('Это не MeshMesh: нет сервиса MeshMesh BLE'));
          if (e.code === 'forgotten') throw new Error(t('Плата больше не помнит этот iPhone. В настройках Bluetooth забудьте её и подключитесь снова'));
          if (e.code === 'refused' || (at === 'pair' && e.code === 'timeout')) throw new Error(t('Сопряжение не удалось: проверьте PIN. Если плату прошивали заново, забудьте её в настройках Bluetooth'));
          if (n >= 4) throw new Error(at === 'connect' ? t('Плата не найдена по Bluetooth: включён ли BLE и рядом ли она?') : t('Плата разрывает связь Bluetooth. Забудьте её в настройках Bluetooth, отключите от неё другие телефоны и повторите'));
          await ask('ble.disconnect').catch(() => {}); await sleep(700 * n); if (cancelled() || !link.open) throw new Error(t('Отключено'));
        }
      }
    } catch (e) { link.close(); throw e; }
  }
}
class BleLink {
  onBytes = () => {}; onClosed = () => {}; maxCommand = 255; open = true; ready = false; // src/Portal.cpp ignores longer writes
  constructor(owner) { this.owner = owner; }
  #end() { this.open = false; if (this.owner.link === this) this.owner.link = null; }
  lost(reason) { if (!this.open || !this.ready) return; this.#end(); this.onClosed(reason); }
  async write(data) {
    if (!this.open) throw new LinkClosed(t('Bluetooth отключён'));
    const r = await within(15000, ask('ble.write', { data: Buffer.from(data).toString('base64') })).catch(e => e);
    if (!this.open) throw new LinkClosed(t('Bluetooth: связь потеряна'));
    if (r === TIMEOUT || r instanceof Error) throw new Error(t('Bluetooth: команда не записана (код {0})', r === TIMEOUT ? 'timeout' : r.message));
  }
  close() { if (!this.open) return; this.#end(); tell('ble.disconnect'); }
}

const sockets = new Map(); let nextSocket = 1;
class TcpLink {
  onBytes = () => {}; onClosed = () => {}; maxCommand = 1000; #open = true;
  constructor(socket) { this.socket = socket; }
  static async open(host, port) {
    const socket = nextSocket++, link = new TcpLink(socket); sockets.set(socket, link);
    try { await ask('tcp.open', { socket, host, port }); return link; } catch (e) { sockets.delete(socket); throw new Error(`${host}:${port}: ${e.message}`); }
  }
  gone() { if (!this.#open) return; this.#open = false; sockets.delete(this.socket); this.onClosed(t('Мост USB на компьютере закрыл соединение')); }
  async write(data) { try { if (!this.#open) throw 0; await ask('tcp.write', { socket: this.socket, data: Buffer.from(data).toString('base64') }); } catch { throw new LinkClosed(t('Мост USB: ошибка записи')); } }
  close() { if (this.#open) { this.#open = false; sockets.delete(this.socket); tell('tcp.close', { socket: this.socket }); } }
}
hear('tcp.data', d => sockets.get(d.socket)?.onBytes(Buffer.from(d.data, 'base64')));
hear('tcp.closed', d => sockets.get(d.socket)?.gone());

/** iOS does not list networks, and joins one for an app only with Apple's Hotspot entitlement; else the person joins it. */
const BOARD = 'http://192.168.4.1/api/status', ANY = 'MM-…';
const reached = () => ask('http', { url: BOARD, method: 'GET', headers: {}, body: null, timeout: 3000 }).then(() => true, () => false);
const wifi = {
  current: async () => (await reached() ? 'MM-' : null), // it answers, so the phone is on its network
  scan: async () => [{ id: ANY, rssi: null }],
  async join(ssid, password, cancelled = () => false) {
    if (await reached()) return { release: async () => {} };
    try { await ask('wifi.join', { ssid: ssid === ANY ? null : ssid, password }); } catch (e) {
      log('wifi: join', e.code || '', e.message);
      throw new Error(t('Откройте «Настройки» → Wi-Fi на iPhone, подключитесь к MM-… и нажмите «Подключиться» снова'));
    }
    for (let i = 0; i < 6 && !cancelled(); i++) { if (await reached()) break; await sleep(1000); }
    return { release: () => ask('wifi.leave', { ssid: ssid === ANY ? null : ssid }) };
  },
};
module.exports = { Bluetooth, TcpLink, wifi };
