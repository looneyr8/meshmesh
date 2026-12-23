'use strict';
// Message history kept on this computer (android api/ArchiveApi.kt): every fetch of messages passes through it.
const fs = require('fs'), path = require('path');
const { Mutex, parse } = require('./util');
const { splitPath, reply } = require('./api');
const { conversation } = require('./alerts');
const num = (v, d = 0) => { const n = Number(v); return v === undefined || v === null || !Number.isFinite(n) ? d : n; };

/** Keys omit the timestamp: setting the board's clock updates the original message. */
class MessageHistory {
  #rows = new Map(); #limits = new Map(); #snapshot = new Set();
  constructor(saved = {}) {
    for (const [id, n] of Object.entries(saved.limits || {})) this.#limits.set(id, Math.min(1024, Math.max(8, num(n, 1024))));
    for (const m of saved.messages || []) this.#rows.set(this.#key(m), m);
    this.#snapshot = new Set((saved.snapshot || []).slice(0, 64));
    this.#trim();
  }
  #key(m) { return [num(m.protocol, 2), m.source ?? '', m.destination ?? '', num(m.session), num(m.id), m.text ?? ''].join('\0'); }
  policies(channels) {
    for (const c of channels) {
      const p = c.policy; if (!p) continue;
      const explicit = num(p.app_limit);
      this.#limits.set(String(c.id), [8, 16, 32].includes(explicit) ? explicit : num(p.priority, 1) === 0 ? 32 : 1024);
    }
    this.#trim();
  }
  merge(messages) {
    for (const row of messages) {
      const m = { ...row }, k = this.#key(m), old = this.#rows.get(k);
      if (!old && this.#snapshot.has(k)) continue; // pruned here, still on the board
      if (old) {
        if (num(old.time) > 0 && num(m.time) === 0) m.time = old.time;
        if (num(old.status) === 3) m.status = 3;
        m.heard = Math.max(num(old.heard), num(m.heard));
      }
      this.#rows.set(k, m);
    }
    this.#snapshot = new Set(messages.slice(0, 64).map(m => this.#key(m)));
    this.#trim();
  }
  #trim() {
    const kept = new Map();
    for (const [k, m] of [...this.#rows].reverse()) {
      const id = conversation(m), n = (kept.get(id) || 0) + 1; kept.set(id, n);
      if (n > (this.#limits.get(id) ?? 1024)) this.#rows.delete(k);
    }
    for (const k of this.#rows.keys()) { if (this.#rows.size <= 4096) break; this.#rows.delete(k); }
  }
  messages() { return [...this.#rows.values()]; }
  saved() { return { limits: Object.fromEntries(this.#limits), messages: this.messages(), snapshot: [...this.#snapshot] }; }
}

/** Writes through a temporary file: a crash leaves the old or the new content, never half of it. */
function writeAtomic(file, data) { const part = file + '.part'; fs.writeFileSync(part, data); fs.renameSync(part, file); }

class ArchiveApi {
  #lock = new Mutex(); #last = ''; #clockAt = 0; #policyAt = 0;
  constructor(link, directory, nodeKey) {
    if (!/^[a-fA-F0-9]{64}$/.test(nodeKey)) throw new Error('node key');
    this.link = link; this.kind = link.kind; this.label = link.label;
    fs.mkdirSync(directory, { recursive: true });
    // At most 32 devices; connecting to one keeps that archive current.
    this.file = path.join(directory, nodeKey.toLowerCase() + '.json');
    fs.readdirSync(directory).filter(f => f.endsWith('.json')).map(f => path.join(directory, f)).filter(f => f !== this.file)
      .map(f => [f, fs.statSync(f).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(31).forEach(([f]) => fs.rmSync(f, { force: true }));
    let saved = {};
    if (fs.existsSync(this.file)) {
      saved = parse(fs.readFileSync(this.file, 'utf8'), null);
      if (!saved) { fs.renameSync(this.file, this.file + '.bad'); saved = {}; } else fs.utimesSync(this.file, new Date(), new Date());
    }
    this.history = new MessageHistory(saved);
  }
  set onLost(f) { this.link.onLost = f; }
  #save() { const next = JSON.stringify(this.history.saved()); if (next !== this.#last) { writeAtomic(this.file, next); this.#last = next; } }
  async request(method, route, body) {
    const r = await this.link.request(method, route, body);
    if (r.status !== 200) return r;
    const p = splitPath(route)[0];
    if (method === 'GET' && p === '/api/status' && Date.now() - this.#clockAt >= 1800000) {
      const now = Date.now(), clock = JSON.stringify({ unix: Math.floor(now / 1000), source: 'phone' });
      const update = await this.link.request('POST', '/api/command', JSON.stringify({ command: 'clock ' + clock }));
      if (update.status === 200) this.#clockAt = now;
    }
    if (method === 'GET' && p === '/api/messages') return this.#lock.run(async () => {
      if (Date.now() - this.#policyAt > 30000) {
        const c = await this.link.request('GET', '/api/channels', null);
        if (c.status === 200) { this.history.policies(parse(c.body, {}).channels || []); this.#policyAt = Date.now(); }
      }
      this.history.merge(JSON.parse(r.body)); this.#save();
      return reply(200, JSON.stringify(this.history.messages()));
    });
    if (method === 'GET' && p === '/api/channels') await this.#lock.run(async () => {
      this.history.policies(parse(r.body, {}).channels || []); this.#policyAt = Date.now(); this.#save();
    });
    if (method === 'POST' && p === '/api/channels') this.#policyAt = 0;
    return r;
  }
  close() { this.link.close(); }
}
module.exports = { MessageHistory, ArchiveApi, writeAtomic };
