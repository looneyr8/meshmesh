'use strict';
// The parts of Node's fs, path, zlib and http that windows/lib uses, over the phone's files and network.
const { sync, ask } = require('./native');

const norm = s => s.replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
const path = {
  join: (...p) => norm(p.join('/')), basename: p => norm(p).split('/').pop(), dirname: p => norm(p).split('/').slice(0, -1).join('/') || '/',
  parse(p) { const base = path.basename(p), at = base.lastIndexOf('.'); return { base, name: at > 0 ? base.slice(0, at) : base, ext: at > 0 ? base.slice(at) : '' }; },
};
const encoding = o => (typeof o === 'string' ? o : o?.encoding);
const fs = {
  existsSync: p => sync('stat', { path: p }) !== null,
  statSync(p) { const s = sync('stat', { path: p }); if (!s) throw new Error('no such file: ' + path.basename(p)); return { size: s.size, mtimeMs: s.mtime, isDirectory: () => s.dir }; },
  readFileSync(p, o) { return encoding(o) ? sync('readText', { path: p }) : Buffer.from(sync('read', { path: p }), 'base64'); },
  writeFileSync(p, data) { if (typeof data === 'string') sync('writeText', { path: p, text: data }); else sync('write', { path: p, data: Buffer.from(data).toString('base64') }); },
  renameSync: (from, to) => sync('rename', { path: from, to }),
  mkdirSync: p => sync('mkdir', { path: p }),
  readdirSync(p, o) { const l = sync('list', { path: p }); return o?.withFileTypes ? l.map(e => ({ name: e.name, isDirectory: () => e.dir })) : l.map(e => e.name); },
  rmSync: p => sync('remove', { path: p }),
  utimesSync: p => sync('touch', { path: p }),
  statfsSync: p => ({ bsize: 1, ...sync('space', { path: p }) }),
};

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const zlib = { crc32(data) { let c = 0xFFFFFFFF; for (const b of data) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; } };

/** One request, its whole answer in one 'data'. The phone does not tell when it is connected: its own time limit counts. */
const http = {
  request(url, { method, headers }, answered) {
    const on = {}, r = { on(k, f) { on[k] = f; if (k === 'socket') f({ once: (_, done) => done() }); return r; } }; let over = false, limit = 25000;
    const end = f => { if (!over) { over = true; f(); on.close?.(); } };
    r.setTimeout = ms => { limit = ms; };
    r.destroy = e => end(() => on.error?.(e));
    r.end = body => {
      const h = { ...headers }; delete h['Content-Length'];
      ask('http', { url, method, headers: h, body: body ? body.toString('base64') : null, timeout: limit }).then(a => end(() => {
        const hears = {}; answered({ statusCode: a.status, on: (k, f) => { hears[k] = f; } });
        hears.data?.(Buffer.from(a.body, 'base64')); hears.end?.();
      }), e => end(() => on.error?.(e)));
    };
    return r;
  },
};
module.exports = { fs, path, zlib, http };
