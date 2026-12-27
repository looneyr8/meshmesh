'use strict';
// The MeshMesh GATT service (src/Portal.cpp, android link/BleLink.kt). Chromium's Web Bluetooth does the radio part in
// the page (page/win.js MeshBle); this side chooses the device, moves the bytes and closes the link.
const { execFile } = require('child_process');
const { t } = require('./i18n');
const { LinkClosed } = require('./transport');
const { within, TIMEOUT } = require('./util');

class Bluetooth {
  found = new Map(); link = null; log = () => {};
  #choose = null; #listed = new Set(); #ending = false; #wanted = null; #timer = null; #request = null;
  /** page(code, gesture) runs code in the page; onDevices(list, done) shows the scan. */
  constructor(page, onDevices, isPaired) { this.page = page; this.onDevices = onDevices; this.isPaired = isPaired; }
  #list() { return [...this.found].map(([id, name]) => ({ id, name, rssi: null, bonded: this.isPaired(id) })); }

  /** Electron's select-bluetooth-device: called as the search opens (with no devices) and again with each device found;
   *  choose(id) ends the search. */
  select(devices, choose) {
    this.#choose = choose; this.#listed = new Set(devices.map(d => d.deviceId));
    if (this.#ending) return this.#answer('');
    // Chromium shows "Unknown or Unsupported Device (…)" until the name arrives.
    for (const d of devices) if (!/^Unknown or Unsupported/i.test(d.deviceName) || !this.found.has(d.deviceId)) this.found.set(d.deviceId, /^Unknown or Unsupported/i.test(d.deviceName) ? 'MeshMesh' : d.deviceName);
    if (!this.#wanted) this.onDevices(this.#list(), false); else this.#pickWanted();
  }
  /** Only a board that this search has listed: a board known from an earlier one, chosen as the search opens, crashes
   *  Chromium (StartDeviceDiscovery reads the options that the choice took away), and the program with it. */
  #pickWanted() { if (!this.#ending && this.#choose && this.#listed.has(this.#wanted)) this.#end(this.#wanted); }
  #end(id) { if (!this.#request) return; this.#ending = true; clearTimeout(this.#timer); this.#answer(id); }
  /** After the event, never inside it: the answer destroys the chooser that sent it. */
  #answer(id) { const c = this.#choose; this.#choose = null; if (c) { this.log(id ? 'board chosen' : 'search stopped'); setImmediate(c, id); } }
  #search(ms) {
    if (!this.#request) {
      this.#ending = false; this.#choose = null; this.#listed.clear(); this.log('search');
      this.#request = this.page('MeshBle.request()', true).catch(e => ({ error: e.message })).then(r => { this.#request = null; this.#choose = null; clearTimeout(this.#timer); this.log('search over', r?.error || 'ok'); return r; });
    }
    clearTimeout(this.#timer); this.#timer = setTimeout(() => this.#end(''), ms);
    return this.#request;
  }
  async scan() {
    if (this.#request) { if (this.#wanted) return; this.stop(); await this.#request; }
    this.found.clear(); this.onDevices([], false);
    const r = await this.#search(15000);
    if (r?.error === 'off') this.onError?.(t('Bluetooth выключен или его нет в этом компьютере'));
    if (!this.#wanted) this.onDevices(this.#list(), true);
  }
  stop() { if (!this.#wanted) this.#end(''); }

  async open(id, onStage) {
    onStage(t('Подключение по Bluetooth…'));
    this.link?.close();
    while (this.#ending && this.#request) await this.#request; // a search that is stopping cannot be used again
    this.#wanted = id;
    try {
      const search = this.#search(30000); this.#pickWanted();
      const r = await search;
      if (r?.error === 'off') throw new Error(t('Bluetooth выключен или его нет в этом компьютере'));
      if (r?.error) throw new Error(t('Плата не найдена по Bluetooth: включён ли BLE и рядом ли она?'));
    } finally { this.#wanted = null; }
    const link = this.link = new BleLink(this);
    try {
      this.stage = onStage;
      const r = await within(150000, this.page('MeshBle.open()')); this.log('connect', r === TIMEOUT ? 'timeout' : r?.error || 'ok');
      if (r === TIMEOUT) throw new Error(t('Сопряжение не завершено: введите PIN с экрана устройства'));
      if (r?.error === 'service') throw new Error(t('Это не MeshMesh: нет сервиса MeshMesh BLE'));
      if (r?.error === 'pair') throw new Error(t('Сопряжение не удалось. Если плату прошивали заново, удалите её в параметрах Bluetooth компьютера и повторите'));
      if (r?.error === 'dropped') { this.#logPairing(id); throw new Error(t('Плата разрывает связь Bluetooth сразу после подключения. Удалите её в параметрах Bluetooth компьютера, отключите от неё телефон и повторите')); }
      if (r?.error) throw new Error(`Bluetooth: ${r.error}`);
      return link;
    } catch (e) { link.close(); throw e; }
  }
  /** For the log: does Windows keep a pairing with this board? One the board has forgotten makes the link drop. */
  #logPairing(id) {
    const address = id.replace(/:/g, '').toUpperCase(); if (process.platform !== 'win32' || !/^[0-9A-F]{12}$/.test(address)) return;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `@(Get-PnpDevice -ErrorAction SilentlyContinue | Where-Object InstanceId -like 'BTHLE\\DEV_${address}*').Count`], { windowsHide: true, timeout: 20000 },
      (e, out) => this.log('Windows keeps a pairing:', e ? 'unknown' : Number(out) ? 'yes' : 'no'));
  }
  /** From the page: 'stage', 'data' (base64), 'closed' or 'note' (for the log). */
  event(kind, value) {
    if (kind !== 'data') this.log(kind, value || '');
    if (kind === 'data') this.link?.onBytes(Buffer.from(value, 'base64'));
    else if (kind === 'closed') this.link?.lost(t('Bluetooth: связь потеряна'));
    else if (kind === 'stage') this.stage?.(value === 'pair' ? t('Сопряжение: введите PIN с экрана устройства') : t('Подписка на ответы…'));
  }
}
class BleLink {
  onBytes = () => {}; onClosed = () => {}; maxCommand = 255; #open = true; // src/Portal.cpp ignores longer writes
  constructor(owner) { this.owner = owner; }
  lost(reason) { if (!this.#open) return; this.#open = false; if (this.owner.link === this) this.owner.link = null; this.onClosed(reason); }
  async write(data) {
    if (!this.#open) throw new LinkClosed(t('Bluetooth отключён'));
    const r = await within(15000, this.owner.page(`MeshBle.write("${data.toString('base64')}")`).catch(e => ({ error: e.message })));
    if (!this.#open) throw new LinkClosed(t('Bluetooth: связь потеряна'));
    if (r === TIMEOUT || r?.error) throw new Error(t('Bluetooth: команда не записана (код {0})', r?.error || 'timeout'));
  }
  close() { if (!this.#open) return; this.#open = false; if (this.owner.link === this) this.owner.link = null; this.owner.page('MeshBle.close()').catch(() => {}); }
}
module.exports = { Bluetooth };
