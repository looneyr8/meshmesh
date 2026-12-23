'use strict';
// The demo board behind tools/usb_tcp_bridge.py, for the check in the simulator: node test/bridge.js PORT DEMO_PORT
// (tools/web_demo.py on DEMO_PORT). The board's USB lines are answered with the demo's /api answers.
const net = require('net');
const [port = 8771, demo = 8790] = process.argv.slice(2).map(Number);
const PATHS = { 'map info': 'maps', 'map areas': 'maps/areas', 'chess web': 'chess', 'chess rating': 'chess?rating', 'radar web': 'radar' };
const READS = ['status', 'messages', 'nodes', 'config', 'navigation', 'channels', 'duel', 'pet', 'dice', 'quick', 'people', 'connections', 'tour', 'clock'];
const log = (...a) => console.log(new Date().toISOString(), 'bridge', ...a);
async function answer(line) {
  const start = Date.now();
  try { return await ask(line); } finally { log(line, `${Date.now() - start} ms`); }
}
async function ask(line) {
  const path = PATHS[line] ?? (READS.includes(line) ? line : null);
  if (!path) return 'OK';
  const r = await fetch(`http://127.0.0.1:${demo}/api/${path}`), text = await r.text();
  return r.ok ? text : 'ERR ' + text;
}
// The first fetch loads Node's HTTP client: done here, not while the app waits for its first answer.
answer('status').catch(e => log('demo board', e.message));
net.createServer(s => {
  log('connected');
  let rest = '', queue = Promise.resolve();
  s.on('error', () => {});
  s.on('data', d => {
    const lines = (rest + d).split('\n'); rest = lines.pop();
    for (const line of lines.map(l => l.trim()).filter(Boolean)) queue = queue.then(() => answer(line)).catch(e => 'ERR ' + e.message).then(a => { s.write(a + '\n'); });
  });
}).listen(port, '127.0.0.1');
