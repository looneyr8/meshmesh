'use strict';
// The board's Wi-Fi access point and the position on a Mac: what lib/wifi.js and lib/location.js are on Windows. The
// system's part is mac/native.mm; macOS shows the names of Wi-Fi networks only to a program that may know the position.
const { execFile } = require('child_process');
const { t } = require('./i18n');
const { sleep, parse } = require('./util');

/** native: mac/native.node, or a stand-in for the tests. */
module.exports = (native, pause = sleep) => {
  /** The person's answer to the question about the position, waited for up to a minute. */
  async function allowed() { let a; for (let i = 0; (a = native.allowed()) === 'ask' && i < 60; i++) await pause(1000); return a; }
  const state = () => parse(native.wifi() || 'null', null);

  async function scan() {
    const failed = () => new Error(t('Компьютер не показал список сетей Wi-Fi: включите Wi-Fi и службы определения местоположения'));
    if (!state()?.power || await allowed() !== 'yes') throw failed();
    let all; try { all = parse(await native.scan(), []); } catch { throw failed(); }
    const best = new Map();
    for (const n of all) if (n.id?.startsWith('MM-')) best.set(n.id, Math.max(best.get(n.id) ?? -200, n.rssi));
    return [...best].map(([id, rssi]) => ({ id, rssi })).sort((a, b) => b.rssi - a.rssi);
  }
  const current = async () => state()?.ssid || null;
  /** Joins the access point; returns {release}: macOS then goes back to a network it knows, as after Wi-Fi is turned on. */
  async function join(ssid, password) {
    if (await current() === ssid) return { release: async () => {} };
    try { await native.join(ssid, password); }
    catch { throw new Error(t('Не удалось подключиться к точке доступа: проверьте пароль и что Wi-Fi включён на устройстве')); }
    const { name } = state() || {};
    const release = async () => {
      if (name) await new Promise(r => execFile('/usr/sbin/networksetup', ['-removepreferredwirelessnetwork', name, ssid], { timeout: 10000 }, () => r())); // or it would come straight back
      await native.power(false).catch(() => {}); await pause(1000); await native.power(true).catch(() => {});
    };
    await pause(3000); // its address by DHCP
    return { release };
  }

  let watching = 0;
  /** Calls onFix({lat,lon,accuracy,age}) or onFix({error}) until the returned function is called. */
  function watch(onFix) {
    let stopped = false, last = 0;
    (async () => {
      const a = await allowed(); if (stopped) return;
      if (a !== 'yes') return onFix({ error: a === 'off' ? 'off' : 'denied' });
      if (!watching++) native.locate(true);
      while (!stopped) {
        const p = parse(native.position() || 'null', null);
        if (p && p.at !== last) { last = p.at; onFix({ lat: p.lat, lon: p.lon, accuracy: p.accuracy, age: Math.max(0, Math.floor((Date.now() - p.at) / 1000)) }); }
        if (!stopped) await pause(1000);
      }
      if (!--watching) native.locate(false);
    })();
    return () => { stopped = true; };
  }
  return { wifi: { scan, current, join }, location: { watch } };
};
