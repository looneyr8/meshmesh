'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const brand = require('../lib/brand'), { bring } = require('../lib/move');
const repo = path.join(__dirname, '../..'), read = f => fs.readFileSync(path.join(repo, f), 'utf8');

test("the shared page and host.js show this program's name, the firmware keeps its own", () => {
  const page = brand.page(read('web/index.html')), host = brand.host(read('android/app/src/main/assets/host.js'));
  assert.match(page, /<title>Manymesh<\/title>/); assert.match(page, /<b>MANYMESH<\/b>/); assert.match(page, /home:\['Manymesh'/); assert.match(page, /replace\(\/\^MeshMesh/);
  assert.match(host, /L`Приложение Manymesh`/); assert.match(host, /replace\(\/\^MeshMesh/);
  assert.equal(brand.dictionary(JSON.parse(read('i18n/web/en.json')))['Приложение Manymesh'], 'Manymesh app');
  assert.equal(brand.dictionary(null), null);
});
test('the settings, history and maps of the earlier MeshMesh are taken over once', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-')), from = path.join(root, 'MeshMesh'), to = path.join(root, 'Manymesh');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.equal(bring(from, to), false);
  fs.mkdirSync(path.join(from, 'messages'), { recursive: true }); fs.writeFileSync(path.join(from, 'settings.json'), '{"lang":"en"}'); fs.writeFileSync(path.join(from, 'messages', 'a.json'), '[]');
  assert.equal(bring(from, to), true); assert.equal(fs.readFileSync(path.join(to, 'messages', 'a.json'), 'utf8'), '[]');
  fs.writeFileSync(path.join(to, 'settings.json'), '{"lang":"de"}');
  assert.equal(bring(from, to), false); assert.equal(fs.readFileSync(path.join(to, 'settings.json'), 'utf8'), '{"lang":"de"}');
  assert.ok(fs.existsSync(path.join(from, 'settings.json')));
});
