'use strict';
// The demo board behind tools/usb_tcp_bridge.py, for the check in the simulator: node test/bridge.js PORT DEMO_PORT
// (tools/web_demo.py on DEMO_PORT). The board's USB lines are answered with the demo's /api answers.
const net = require('net');
const [port = 8771, demo = 8790] = process.argv.slice(2).map(Number);
const PATHS = { 'map info': 'maps', 'map areas': 'maps/areas', 'chess web': 'chess', 'chess rating': 'chess?rating', 'radar web': 'radar' };
const READS = ['status', 'messages', 'nodes', 'config', 'navigation', 'channels', 'duel', 'pet', 'dice', 'quick', 'people', 'connections', 'tour', 'clock'];
async function answer(line) {
  const path = PATHS[line] ?? (READS.includes(line) ? line : null);
  if (!path) return 'OK';
  const r = await fetch(`http://127.0.0.1:${demo}/api/${path}`), text = await r.text();
  return r.ok ? text : 'ERR ' + text;
}
net.createServer(s => {
  let rest = '', queue = Promise.resolve();
  s.on('error', () => {});
  s.on('data', d => {
    const lines = (rest + d).split('\n'); rest = lines.pop();
    for (const line of lines.map(l => l.trim()).filter(Boolean)) queue = queue.then(() => answer(line)).catch(e => 'ERR ' + e.message).then(a => { s.write(a + '\n'); });
  });
}).listen(port, '127.0.0.1');
