'use strict';
// Texts of the app (android I18n.kt): the page's dictionaries i18n/web/<lang>.json with the Russian text as the
// key, and windows/i18n/<lang>.json over them, where the Android text would be wrong on a computer.
const fs = require('fs'), path = require('path');
const { parse } = require('./util');
const brand = require('./brand');
const LANGS = ['en', 'ru', 'uk', 'es', 'pt', 'fr', 'de', 'it', 'pl', 'tr', 'zh', 'ja', 'ko', 'ar', 'id'];
const read = file => { try { return parse(brand.text(fs.readFileSync(file, 'utf8')), {}); } catch { return {}; } };

let dirs = { web: '', own: '' }, lang = 'ru', dict = null;
/** The dictionary of a language as the page and the app use it; texts only this app has fall back to English. */
function dictionary(code) {
  if (code === 'ru') return null;
  const own = read(path.join(dirs.own, 'en.json')), web = read(path.join(dirs.web, code + '.json'));
  const base = code === 'en' ? { ...web, ...own } : { ...own, ...web, ...read(path.join(dirs.own, code + '.json')) };
  return base;
}
function init(web, own, code) { dirs = { web, own }; use(code); }
function use(code) { lang = LANGS.includes(code) ? code : 'en'; dict = dictionary(lang); return lang; }
function t(key, ...values) {
  key = brand.text(key);
  const found = dict && dict[key], text = typeof found === 'string' && found ? found : key;
  return values.length ? text.replace(/\{(\d+)\}/g, (m, i) => (values[i] === undefined ? m : String(values[i]))) : text;
}
/** Piece letters K Q R B N of the move notation. */
const pieces = () => (dict && dict._pieces ? dict._pieces.split(' ') : ['Кр', 'Ф', 'Л', 'С', 'К']);
module.exports = { LANGS, init, use, t, pieces, dictionary, get lang() { return lang; } };
