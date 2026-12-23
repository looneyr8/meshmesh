'use strict';
// The Swift side (App/Engine.swift). sync(op, json) answers at once with JSON; send(op, json) answers later through
// Engine.on('reply'). First of all modules: JavaScriptCore has no timers, console or Buffer.
const N = globalThis.Native;
const sync = (op, args = {}) => { const r = JSON.parse(N.sync(op, JSON.stringify(args))); if (r?.error !== undefined) throw Object.assign(new Error(r.error), { code: r.code }); return r?.value; };

if (!globalThis.setTimeout) {
  const timers = new Map(); let next = 1;
  const set = (repeat, f, ms = 0, args) => { const id = next++; timers.set(id, { f, args, repeat }); N.timer(id, Math.max(0, Number(ms) || 0), repeat); return id; };
  globalThis.setTimeout = (f, ms, ...args) => set(false, f, ms, args);
  globalThis.setInterval = (f, ms, ...args) => set(true, f, ms, args);
  globalThis.clearTimeout = globalThis.clearInterval = id => { if (timers.delete(id)) N.stopTimer(id); };
  globalThis.__timer = id => { const t = timers.get(id); if (!t) return; if (!t.repeat) timers.delete(id); t.f(...t.args); };
}
const log = (...words) => N.log(words.map(w => (w instanceof Error ? w.stack || w.message : String(w))).join(' '));
globalThis.console ||= { log, error: log, warn: log, info: log };
globalThis.Buffer ||= require('buffer').Buffer;
/** The queries of the page: names and values without repeats. */
globalThis.URLSearchParams ||= class {
  #list; constructor(text) { const d = s => decodeURIComponent(s.replace(/\+/g, ' ')); this.#list = String(text).replace(/^\?/, '').split('&').filter(Boolean).map(p => { const at = p.indexOf('='); return at < 0 ? [d(p), ''] : [d(p.slice(0, at)), d(p.slice(at + 1))]; }); }
  get(name) { return this.#list.find(p => p[0] === name)?.[1] ?? null; }
  [Symbol.iterator]() { return this.#list[Symbol.iterator](); }
};

const waiting = new Map(), hears = new Map(); let seq = 0;
/** An operation of the phone: the promise is its value; an error has a code. */
function ask(op, args = {}) { return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); N.send(op, JSON.stringify({ ...args, id })); }); }
const tell = (op, args = {}) => N.send(op, JSON.stringify({ ...args, id: 0 }));
function on(kind, value) {
  if (kind !== 'reply') return hears.get(kind)?.(value);
  const w = waiting.get(value.id); if (!w) return; waiting.delete(value.id);
  if (value.error !== undefined) w.reject(Object.assign(new Error(value.error), { code: value.code })); else w.resolve(value.value);
}
module.exports = { sync, ask, tell, on, hear: (kind, f) => hears.set(kind, f), log };
