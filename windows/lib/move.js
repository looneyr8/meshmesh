'use strict';
// Until 1.0.0 this program was called MeshMesh: on the first start its settings, message history and maps are copied.
const fs = require('fs'), path = require('path');
const FILES = ['settings.json', 'messages', 'maps', 'tiles'];
/** Copies what the earlier program left in `from`, unless `to` already has settings. The old folder stays. */
function bring(from, to) {
  if (fs.existsSync(path.join(to, 'settings.json')) || !fs.existsSync(path.join(from, 'settings.json'))) return false;
  fs.mkdirSync(to, { recursive: true });
  // The settings go last: a copy that was cut short is made again at the next start.
  for (const f of [...FILES.slice(1), FILES[0]]) if (fs.existsSync(path.join(from, f))) fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true });
  return true;
}
module.exports = { bring };
