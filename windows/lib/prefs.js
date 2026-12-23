'use strict';
// The app's settings (android Prefs.kt): the last device, access point passwords, addresses, language, alerts.
// A device draws a new Wi-Fi password at each boot; an old one is only a guess.
const fs = require('fs');
const { parse } = require('./util');
const { writeAtomic } = require('./archive');
class Prefs {
  #file; #d;
  constructor(file) { this.#file = file; let text = '{}'; try { text = fs.readFileSync(file, 'utf8'); } catch { /* first start */ } this.#d = parse(text, {}) || {}; }
  get(key, fallback = null) { return this.#d[key] ?? fallback; }
  set(key, value) { this.#d[key] = value; writeAtomic(this.#file, JSON.stringify(this.#d)); }
  password(ssid) { return this.get('passwords', {})[ssid] ?? null; }
  savePassword(ssid, password) { this.set('passwords', { ...this.get('passwords', {}), [ssid]: password }); }
  /** What the connection screen shows. */
  snapshot() { return { last: this.get('last'), passwords: this.get('passwords', {}), address: this.get('address', '192.168.4.1'), bridge: this.get('bridge', '127.0.0.1:8771') }; }
}
module.exports = { Prefs };
