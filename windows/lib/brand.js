'use strict';
// This program is called Manymesh; the firmware of the boards and the original project are called MeshMesh. The page and
// host.js are shared with the other apps, so the program's own name is put in where they show it.
const NAME = 'Manymesh';
const APP = 'Приложение MeshMesh', OWN = `Приложение ${NAME}`; // the card with the app's version: a key of the dictionaries
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`brand: "${from}" not found`); return text.replaceAll(from, () => to); };
const PLACES = [['<p class="foot">', ' · <span'], ['<title>', '</title>'], ['class="home">', '</b>'], ["home:['", "'"], ["'')+'", "'}"], ["(${w}) ", '`'], ["`:'", "'}"]];
/** web/index.html: the window's title and the name on the start and home screens. */
const page = html => swap(PLACES.reduce((text, [before, after]) => swap(text, before + 'MeshMesh' + after, before + NAME + after), html), '<b>MESHMESH</b>', `<b>${NAME.toUpperCase()}</b>`);
const host = js => swap(swap(js, "$('title').textContent='MeshMesh'", `$('title').textContent='${NAME}'`), APP, OWN);
/** A dictionary of the page with the app's name in the texts about the app itself. */
const dictionary = d => d && { ...d, [OWN]: (d[APP] || OWN).replace('MeshMesh', NAME) };
module.exports = { NAME, page, host, dictionary };
