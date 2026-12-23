'use strict';
// An iPhone for the engine on a computer: App/Engine.swift's operations over Node, in a context as bare as
// JavaScriptCore's (no timers, Buffer, console or URLSearchParams).
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path'), vm = require('vm');
const RES = path.join(__dirname, '../Resources');
/** A Bluetooth board: drops lists the steps that lose the link, in order; answer(command) gives its lines. */
function phone({ answer = () => 'OK', drops = [], errors = {}, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-ios-')), wifi = {}, pollMs = 40 } = {}) {
  const p = { dir, pages: [], notes: [], sent: [], logs: [], location: false, attempts: 0 }, timers = new Map(), sockets = new Map(); let inbox = '';
  const fire = (kind, value) => ctx.Engine.on(kind, JSON.stringify(value));
  const fail = (code, message = code) => Object.assign(new Error(message), { code });
  const files = {
    stat: a => { const s = fs.statSync(a.path, { throwIfNoEntry: false }); return s ? { size: s.size, mtime: s.mtimeMs, dir: s.isDirectory() } : null; },
    list: a => fs.readdirSync(a.path, { withFileTypes: true }).map(e => ({ name: e.name, dir: e.isDirectory() })),
    readText: a => fs.readFileSync(a.path, 'utf8'), read: a => fs.readFileSync(a.path).toString('base64'),
    writeText: a => fs.writeFileSync(a.path, a.text), write: a => fs.writeFileSync(a.path, Buffer.from(a.data, 'base64')),
    rename: a => fs.renameSync(a.path, a.to), mkdir: a => void fs.mkdirSync(a.path, { recursive: true }), remove: a => fs.rmSync(a.path, { recursive: true, force: true }),
    touch: a => fs.utimesSync(a.path, new Date(), new Date()), space: () => ({ bavail: 1e9, blocks: 2e9 }), clipboard: () => p.clipboard || '',
  };
  const step = name => { if (errors[name]) throw fail(errors[name]); if (drops[0] === name) { drops.shift(); fire('ble.closed', { reason: 'test' }); throw fail('dropped'); } };
  const ops = {
    page: a => { p.pages.push(a.code); p.onPage?.(a.code); },
    notify: a => p.notes.push(a), 'location.start': () => { p.location = true; }, 'location.stop': () => { p.location = false; },
    'ble.scan': () => { step('scan'); fire('ble.found', { device: 'AA', name: 'MeshCore-Sam', rssi: -50 }); },
    'ble.connect': () => { p.attempts++; step('connect'); }, 'ble.services': () => step('services'), 'ble.pair': () => step('pair'), 'ble.listen': () => step('listen'),
    'ble.write': a => { inbox += Buffer.from(a.data, 'base64'); for (let at; (at = inbox.indexOf('\n')) >= 0;) { const c = inbox.slice(0, at); inbox = inbox.slice(at + 1); if (!c.trim()) continue; p.sent.push(c); const out = Buffer.from(answer(c) + '\n'); for (let i = 0; i < out.length; i += 180) fire('ble.data', { data: out.subarray(i, i + 180).toString('base64') }); } },
    'tcp.open': a => new Promise((ok, no) => { const s = net.connect(a.port, a.host, () => { s.on('data', d => fire('tcp.data', { socket: a.socket, data: d.toString('base64') })); s.on('close', () => fire('tcp.closed', { socket: a.socket })); ok(); }); s.on('error', no); sockets.set(a.socket, s); }),
    'tcp.write': a => void sockets.get(a.socket).write(Buffer.from(a.data, 'base64')), 'tcp.close': a => void sockets.get(a.socket)?.destroy(),
    http: async a => { const url = a.url.replace('http://192.168.4.1', wifi.board || 'http://127.0.0.1:1'); const r = await fetch(url, { method: a.method, headers: a.headers, body: a.body ? Buffer.from(a.body, 'base64') : undefined, signal: AbortSignal.timeout(a.timeout) }); return { status: r.status, body: Buffer.from(await r.arrayBuffer()).toString('base64') }; },
    'wifi.join': a => { p.joined = a; if (!wifi.entitled) throw fail('entitlement'); wifi.board = wifi.after; }, 'wifi.leave': () => { p.left = true; },
    'file.save': a => { p.saved = a; return true; }, qr: () => p.qr || null, share: a => { p.shared = a.text; },
  };
  const Native = {
    sync(op, json) { try { return JSON.stringify({ value: files[op](JSON.parse(json)) ?? null }); } catch (e) { return JSON.stringify({ error: e.message, code: e.code }); } },
    send(op, json) { const a = JSON.parse(json); Promise.resolve().then(() => ops[op]?.(a)).then(value => { if (a.id) fire('reply', { id: a.id, value: value ?? null }); }, e => { if (a.id) fire('reply', { id: a.id, error: e.message, code: e.code || '' }); }); },
    timer(id, ms, repeat) { timers.set(id, repeat ? setInterval(() => ctx.__timer(id), ms) : setTimeout(() => ctx.__timer(id), ms)); }, stopTimer(id) { clearTimeout(timers.get(id)); clearInterval(timers.get(id)); },
    log: text => p.logs.push(text),
  };
  const ctx = vm.createContext({ Native });
  vm.runInContext(fs.readFileSync(path.join(RES, 'engine.js'), 'utf8'), ctx);
  ctx.Engine.start(JSON.stringify({ dir, web: path.join(RES, 'web'), own: path.join(RES, 'own'), version: '9.9', languages: ['en-AU'], pollMs }));
  return Object.assign(p, { fire, ask: (n, ...a) => ctx.Engine.ask(n, JSON.stringify(a)), call: (n, ...a) => ctx.Engine.call(n, JSON.stringify(a)), serve: r => JSON.parse(ctx.Engine.serve(r)), state: () => JSON.parse(ctx.Engine.ask('state', '[]')) });
}
module.exports = { phone, RES };
