'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const brand = require('../lib/brand'), { bring } = require('../lib/move'), i18n = require('../lib/i18n');
const repo = path.join(__dirname, '../..'), read = f => fs.readFileSync(path.join(repo, f), 'utf8');

test('the apps say Manymesh everywhere but in the credit to the original project', () => {
  for (const f of ['web/index.html', 'android/app/src/main/host/host.js']) {
    const left = brand.text(read(f)).match(/.{0,40}(MeshMesh|MESHMESH).{0,12}/g).filter(s => !/MeshMesh(WebDict|Lang)|\/\^MeshMesh\\s/.test(s));
    assert.deepEqual(left, [], f);
  }
  assert.match(brand.text(read('web/index.html')), /file=`manymesh-backup-\$/); assert.match(brand.text(read('web/index.html')), /format:'meshmesh-backup'/);
  const names = i18n.LANGS.filter(l => l !== 'ru'); i18n.init(path.join(repo, 'i18n/web'), path.join(__dirname, '../i18n'), 'en');
  for (const l of names) for (const [k, v] of Object.entries(i18n.dictionary(l))) assert.ok(!/MeshMesh/.test(k + v), `${l}: ${k}`);
  assert.equal(i18n.t('Это не MeshMesh: нет сервиса MeshMesh BLE'), 'Not Manymesh: no Manymesh BLE service');
  assert.equal(i18n.t('Основано на {0}, автор IKrasnodymov', 'MeshMesh'), 'Based on MeshMesh by IKrasnodymov');
  i18n.use('ru'); assert.equal(i18n.t('MeshMesh подключён'), 'Manymesh подключён');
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
