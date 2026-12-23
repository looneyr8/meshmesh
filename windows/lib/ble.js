'use strict';
// The MeshMesh GATT service (src/Portal.cpp, android link/BleLink.kt). Chromium's Web Bluetooth does the radio part in
// the page (page/win.js MeshBle); this side chooses the device, moves the bytes and closes the link.
const { t } = require('./i18n');
const { LinkClosed } = require('./transport');
const { within, TIMEOUT } = require('./util');

class Bluetooth {
  found = new Map(); link = null; #choose = null; #wanted = null; #timer = null; #request = null;
  /** page(code, gesture) runs code in the page; onDevices(list, done) shows the scan. */
  constructor(page, onDevices, isPaired) { this.page = page; this.onDevices = onDevices; this.isPaired = isPaired; }
  #list() { return [...this.found].map(([id, name]) => ({ id, name, rssi: null, bonded: this.isPaired(id) })); }

  /** Electron's select-bluetooth-device: called again with each device found; choose(id) ends the search. */
  select(devices, choose) {
    this.#choose = choose;
    // Chromium shows "Unknown or Unsupported Device (…)" until the name arrives.
    for (const d of devices) if (!/^Unknown or Unsupported/i.test(d.deviceName) || !this.found.has(d.deviceId)) this.found.set(d.deviceId, /^Unknown or Unsupported/i.test(d.deviceName) ? 'MeshMesh' : d.deviceName);
    if (this.#wanted && this.found.has(this.#wanted)) this.#pick(this.#wanted); else if (!this.#wanted) this.onDevices(this.#list(), false);
  }
  #pick(id) { const c = this.#choose; this.#choose = null; clearTimeout(this.#timer); if (c) c(id); }
  #search(ms) {
    if (!this.#request) this.#request = this.page('MeshBle.request()', true).catch(e => ({ error: e.message })).then(r => { this.#request = null; this.#choose = null; clearTimeout(this.#timer); return r; });
    clearTimeout(this.#timer); this.#timer = setTimeout(() => { this.#pick(''); }, ms);
    return this.#request;
  }
  async scan() {
    if (this.#request) { if (!this.#wanted) return; this.stop(); await this.#request; }
    this.found.clear(); this.onDevices([], false);
    const r = await this.#search(15000);
    if (r?.error === 'off') this.onError?.(t('Bluetooth выключен или его нет в этом компьютере'));
    if (!this.#wanted) this.onDevices(this.#list(), true);
  }
  stop() { if (!this.#wanted) this.#pick(''); }

  async open(id, onStage) {
    onStage(t('Подключение по Bluetooth…'));
    this.link?.close(); this.#wanted = id;
    try {
      const search = this.#search(30000);
      if (this.#choose && this.found.has(id)) this.#pick(id);
      const r = await search;
      if (r?.error === 'off') throw new Error(t('Bluetooth выключен или его нет в этом компьютере'));
      if (r?.error) throw new Error(t('Плата не найдена по Bluetooth: включён ли BLE и рядом ли она?'));
    } finally { this.#wanted = null; }
    const link = this.link = new BleLink(this);
    try {
      this.stage = onStage;
      const r = await within(150000, this.page('MeshBle.open()'));
      if (r === TIMEOUT) throw new Error(t('Сопряжение не завершено: введите PIN с экрана устройства'));
      if (r?.error === 'service') throw new Error(t('Это не MeshMesh: нет сервиса MeshMesh BLE'));
      if (r?.error === 'pair') throw new Error(t('Сопряжение не удалось. Если плату прошивали заново, удалите её в параметрах Bluetooth Windows и повторите'));
      if (r?.error) throw new Error(`Bluetooth: ${r.error}`);
      return link;
    } catch (e) { link.close(); throw e; }
  }
  /** From the page: 'stage', 'data' (base64) or 'closed'. */
  event(kind, value) {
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
