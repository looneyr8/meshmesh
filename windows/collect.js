'use strict';
// Gathers the page's files into web/ (not in git): the firmware's page, the Android app's connection screen, texts.
const fs = require('fs'), path = require('path');
const repo = path.join(__dirname, '..'), web = path.join(__dirname, 'web');
fs.rmSync(web, { recursive: true, force: true }); fs.mkdirSync(path.join(web, 'i18n'), { recursive: true });
const copy = (from, to) => fs.copyFileSync(from, path.join(web, to || path.basename(from)));
for (const f of ['web/index.html', 'site/networks.json', 'android/app/src/main/assets/host.js', 'android/app/src/main/assets/host.css']) copy(path.join(repo, f));
for (const f of ['win.js', 'win.css']) copy(path.join(__dirname, 'page', f));
copy(require.resolve('jsqr'), 'jsqr.js');
for (const f of fs.readdirSync(path.join(repo, 'i18n/web')).filter(f => f.endsWith('.json'))) copy(path.join(repo, 'i18n/web', f), 'i18n/' + f);
