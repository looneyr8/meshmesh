'use strict';
// Gathers Resources/ (not in git): engine.js, one file with js/ and the shared windows/lib for JavaScriptCore, and web/
// with the firmware's page, the Android app's connection screen, page/ and the texts.
const fs = require('fs'), path = require('path');
const repo = path.join(__dirname, '..'), out = path.join(__dirname, 'Resources'), web = path.join(out, 'web');
const lib = path.join(repo, 'windows/lib'), js = path.join(__dirname, 'js');
// What the iPhone has in another form, and Node's modules that windows/lib uses.
const OWN = { [path.join(lib, 'firmware.js')]: path.join(js, 'firmware.js') };
const NODE = { fs: 'node.js', path: 'node.js', zlib: 'node.js', http: 'node.js' };

const modules = new Map();
function add(file) {
  file = OWN[file] || file; if (modules.has(file)) return modules.get(file).id;
  const m = { id: modules.size, code: '' }; modules.set(file, m);
  m.code = fs.readFileSync(file, 'utf8').replace(/\brequire\('([^']+)'\)/g, (all, name) => {
    if (NODE[name]) return `require(${add(path.join(js, NODE[name]))})[${JSON.stringify(name)}]`;
    if (name.startsWith('.')) return `require(${add(require.resolve(path.resolve(path.dirname(file), name)))})`;
    return `require(${add(require.resolve(name + (name === 'buffer' ? '/' : ''), { paths: [path.dirname(file)] }))})`;
  });
  return m.id;
}
const start = add(path.join(js, 'engine.js'));
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(web, 'i18n'), { recursive: true });
fs.writeFileSync(path.join(out, 'engine.js'), `(()=>{const defs=[${[...modules].map(([f, m]) => `\n// ${path.relative(repo, f)}\n(module,exports,require)=>{${m.code}\n}`)}];
const made=[];const require=i=>{if(!made[i]){made[i]={exports:{}};defs[i](made[i],made[i].exports,require)}return made[i].exports};globalThis.Engine=require(${start});})();\n`);

const brand = require('../windows/lib/brand');
const copy = (from, to = path.basename(from)) => fs.copyFileSync(from, path.join(web, to));
for (const f of ['web/index.html', 'android/app/src/main/host/host.js']) fs.writeFileSync(path.join(web, path.basename(f)), brand.text(fs.readFileSync(path.join(repo, f), 'utf8')));
for (const f of ['site/networks.json', 'android/app/src/main/assets/host.css']) copy(path.join(repo, f));
for (const f of ['native.js', 'ios.css']) copy(path.join(__dirname, 'page', f));
for (const f of fs.readdirSync(path.join(repo, 'i18n/web')).filter(f => f.endsWith('.json'))) copy(path.join(repo, 'i18n/web', f), 'i18n/' + f);
// own/: the texts of the iPhone app itself. The shared ones speak of Android's prompts: elsewhere than in English, which
// has its own wording for them, iOS takes its place.
fs.mkdirSync(path.join(out, 'own'));
const read = f => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}), EMULATOR = '; 10.0.2.2 — компьютер для эмулятора Android.';
for (const f of fs.readdirSync(path.join(__dirname, 'i18n'))) {
  const own = read(path.join(__dirname, 'i18n', f)), shared = f === 'en.json' ? {} : read(path.join(repo, 'i18n/web', f));
  const phone = Object.fromEntries(Object.entries(shared).filter(([, v]) => typeof v === 'string' && v.includes('Android')).map(([k, v]) => [k, k === EMULATOR ? '.' : v.replaceAll('Android', 'iOS')]));
  fs.writeFileSync(path.join(out, 'own', f), JSON.stringify({ ...phone, ...own }));
}
