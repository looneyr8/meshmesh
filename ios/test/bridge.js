'use strict';
// A board behind tools/usb_tcp_bridge.py for the check in the simulator: node test/bridge.js PORT
const net = require('net');
const answer = c => (c === 'status' ? JSON.stringify({ board_name: 'Bridge board', name: 'Sam', node: '0123456789ABCDEF', public_key: '5A'.repeat(32), rx: 1, wifi: false }) : c === 'config' ? '{"name":"Sam"}' : c === 'channels' ? '{"channels":[]}' : ['messages', 'nodes'].includes(c) ? '[]' : c.startsWith('chess') || c === 'duel' ? '{"games":[]}' : 'OK');
net.createServer(s => { s.on('error', () => {}); s.on('data', d => { for (const l of d.toString().split('\n').filter(x => x.trim())) s.write(answer(l) + '\n'); }); }).listen(Number(process.argv[2] || 8771), '127.0.0.1');
