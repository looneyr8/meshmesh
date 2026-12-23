'use strict';
// Offline map areas on this computer (android api/MapStore.kt) and the cache of tiles read from a board (TileStore.kt).
// Folder: <root>/<id>/area.json and <root>/<id>/<z>/<x>_<y>.mmt, the MMT1 tiles of docs/maps-format.md.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { parse } = require('./util');
const { writeAtomic } = require('./archive');
const need = (ok, message) => { if (!ok) throw new Error(message); };

/** uint16 LE run length, uint16 LE RGB565 pairs; nonzero runs totalling exactly 256×256 pixels. */
function validRle(a) {
  if (!a.length || a.length % 4 || a.length > 262144) return false;
  let total = 0;
  for (let i = 0; i < a.length; i += 4) { const n = a.readUInt16LE(i); if (!n || (total += n) > 65536) return false; }
  return total === 65536;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** Web Mercator tile of a point. */
function tileOf(lat, lon, z) {
  const n = 2 ** z, r = clamp(lat, -85.05112878, 85.05112878) * Math.PI / 180;
  return [clamp(Math.trunc((lon + 180) / 360 * n), 0, n - 1), clamp(Math.trunc((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n), 0, n - 1)];
}
const dirs = d => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name) : []);
const tileFiles = dir => dirs(dir).flatMap(z => fs.readdirSync(path.join(dir, z)).filter(f => f.endsWith('.mmt')).map(f => ({ z, f, path: path.join(dir, z, f) })));

class MapStore {
  #cache = null;
  constructor(roots) { this.roots = roots; } // {storage id: folder}
  #all() {
    return this.#cache ||= Object.entries(this.roots).flatMap(([storage, root]) => dirs(root).map(name => {
      const dir = path.join(root, name);
      try { return { dir, info: { ...JSON.parse(fs.readFileSync(path.join(dir, 'area.json'), 'utf8')), storage } }; } catch { return null; }
    }).filter(Boolean)).sort((a, b) => (b.info.saved || 0) - (a.info.saved || 0));
  }
  #area(id) { const a = this.#all().find(x => x.info.id === id); need(a, 'no such area'); return a; }
  storages() {
    return Object.entries(this.roots).map(([id, dir]) => { fs.mkdirSync(dir, { recursive: true }); const s = fs.statfsSync(dir); return { id, free: s.bavail * s.bsize, total: s.blocks * s.bsize }; });
  }
  areas() { return this.#all().map(a => a.info); }
  begin(storage, manifest) {
    const root = Object.hasOwn(this.roots, storage) && this.roots[storage]; need(root, 'storage unavailable');
    const m = JSON.parse(manifest), { name, latitude: lat, longitude: lon } = m;
    need(typeof name === 'string' && name && Buffer.byteLength(name) <= 96, 'invalid area name');
    need(Number.isFinite(lat) && Math.abs(lat) <= 85.05112878 && Number.isFinite(lon) && Math.abs(lon) <= 180, 'invalid area position');
    let id = 'a' + Date.now(); while (fs.existsSync(path.join(root, id))) id += 'x';
    const dir = path.join(root, id); fs.mkdirSync(dir, { recursive: true });
    writeAtomic(path.join(dir, 'area.json'), JSON.stringify({ ...m, id, saved: Date.now(), complete: false, tiles: 0, bytes: 0 }));
    this.#cache = null; return id;
  }
  tile(id, z, x, y, payload) {
    need(Number.isInteger(z) && z >= 0 && z <= 18 && [x, y].every(v => Number.isInteger(v) && v >= 0 && v < 2 ** z), 'invalid tile coordinates');
    need(validRle(payload), 'invalid tile data');
    const a = this.#area(id); need(!a.info.complete, 'area already saved');
    const head = Buffer.alloc(24); head.write('MMT1', 0, 'latin1'); head[4] = z;
    head.writeUInt32LE(x, 8); head.writeUInt32LE(y, 12); head.writeUInt32LE(payload.length, 16); head.writeUInt32LE(zlib.crc32(payload), 20);
    const dir = path.join(a.dir, String(z)); fs.mkdirSync(dir, { recursive: true });
    writeAtomic(path.join(dir, `${x}_${y}.mmt`), Buffer.concat([head, payload]));
  }
  finish(id) {
    const a = this.#area(id), files = tileFiles(a.dir); need(files.length, 'no tiles');
    Object.assign(a.info, { complete: true, tiles: files.length, bytes: files.reduce((s, f) => s + fs.statSync(f.path).size, 0) });
    const { storage, ...out } = a.info; writeAtomic(path.join(a.dir, 'area.json'), JSON.stringify(out));
    this.#cache = null; return a.info;
  }
  delete(id) { const a = this.#all().find(x => x.info.id === id); if (a) fs.rmSync(a.dir, { recursive: true, force: true }); this.#cache = null; }
  /** Tiles of an area as [z,x,y] (to copy it to a board's SD). */
  tiles(id) { return tileFiles(this.#area(id).dir).map(t => [t.z, ...path.parse(t.f).name.split('_')].map(Number)).filter(t => t.length === 3 && t.every(Number.isInteger)).sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]); }
  /** The MMT1 file of a tile from the newest complete area that has it, or from one area. */
  read(z, x, y, area = null) {
    if (![z, x, y].every(Number.isInteger)) return null;
    for (const a of this.#all()) {
      if (!a.info.complete || (area && a.info.id !== area) || (!area && !MapStore.#covers(a.info, z, x, y))) continue;
      try { return fs.readFileSync(path.join(a.dir, String(z), `${x}_${y}.mmt`)); } catch { /* the next area */ }
    }
    return null;
  }
  static #covers({ zooms, bounds: b }, z, x, y) {
    if (Array.isArray(zooms) && !zooms.includes(z)) return false;
    if (!Array.isArray(b) || b.length !== 4) return true;
    const [x0, y1] = tileOf(b[0], b[1], z), [x1, y0] = tileOf(b[2], b[3], z);
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }
}

/** A cached copy is used only when the board's header (size and CRC) still matches; at most 200 MB. */
class TileStore {
  constructor(dir, limit = 200 * 1024 * 1024) { this.dir = dir; this.limit = limit; fs.mkdirSync(dir, { recursive: true }); }
  #file(z, x, y) { return path.join(this.dir, `${z}-${x}-${y}.mmt`); }
  get(z, x, y) { const f = this.#file(z, x, y); try { const d = fs.readFileSync(f); fs.utimesSync(f, new Date(), new Date()); return d; } catch { return null; } }
  put(z, x, y, data) { try { writeAtomic(this.#file(z, x, y), data); this.#trim(); } catch { /* only a cache */ } }
  #trim() {
    const files = fs.readdirSync(this.dir).filter(f => f.endsWith('.mmt')).map(f => { const p = path.join(this.dir, f), s = fs.statSync(p); return { p, size: s.size, at: s.mtimeMs }; });
    let total = files.reduce((s, f) => s + f.size, 0); if (total <= this.limit) return;
    for (const f of files.sort((a, b) => a.at - b.at)) { if (total <= this.limit * 0.8) break; total -= f.size; fs.rmSync(f.p, { force: true }); }
  }
}
module.exports = { MapStore, TileStore, validRle, tileOf };
