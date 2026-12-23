'use strict';
// Small helpers shared by the ports of the Android app's classes.
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** One holder at a time, in order of asking (kotlinx Mutex). */
class Mutex {
  #tail = Promise.resolve(); #held = 0;
  get locked() { return this.#held > 0; }
  async run(block) {
    const before = this.#tail; let release;
    this.#tail = new Promise(r => { release = r; }); this.#held++;
    await before;
    try { return await block(); } finally { this.#held--; release(); }
  }
  /** Runs the block only when nobody holds or waits for the lock. */
  async tryRun(block) { if (this.locked) return false; await this.run(block); return true; }
}

/** At most n at a time (kotlinx Semaphore). */
class Semaphore {
  #free; #queue = [];
  constructor(n) { this.#free = n; }
  async run(block) {
    if (this.#free > 0) this.#free--; else await new Promise(r => this.#queue.push(r));
    try { return await block(); } finally { const next = this.#queue.shift(); if (next) next(); else this.#free++; }
  }
}

const TIMEOUT = Symbol('timeout');
/** The promise's result, or TIMEOUT after ms. */
function within(ms, promise) {
  let timer;
  return Promise.race([promise, new Promise(r => { timer = setTimeout(r, ms, TIMEOUT); })]).finally(() => clearTimeout(timer));
}

const parse = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };
/** A JSON object of the page's request, on one line. */
function object(text) {
  const o = JSON.parse(text);
  if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new Error('not a JSON object');
  return o;
}
module.exports = { sleep, Mutex, Semaphore, TIMEOUT, within, parse, object };
