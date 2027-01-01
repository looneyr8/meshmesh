'use strict';
// Firmware of the site over the USB link (android flash/FirmwareUpdate.kt): the files the browser installer writes.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { t } = require('./i18n');
const { sleep } = require('./util');
const serial = require('./serial');
const { TcpSerialIo } = require('./tcp');
const { EspLoader } = require('./esploader');
const nrfdfu = require('./nrfdfu');
// This fork's builds first (branch "firmware", .github/workflows/firmware.yml), then the original project's site.
const FEEDS = ['https://raw.githubusercontent.com/looneyr8/meshmesh/firmware/', 'https://ikrasnodymov.github.io/meshmesh/'];

/** Where the board is: this computer's USB port or another one's (tools/usb_tcp_bridge.py). */
class UsbFlashPort {
  kind = 'usb';
  constructor(info) { this.info = info; }
  /** The board's own port: the same COM port, or the one with its USB IDs after a restart. */
  async appPort() {
    const same = (await serial.list()).filter(p => p.vid === this.info.vid && p.pid === this.info.pid);
    return same.find(p => p.path === this.info.path) || same[0] || null;
  }
  async #need() { const p = await this.appPort(); if (!p) throw new Error(t('Плата по USB не найдена')); return p; }
  async open() { return serial.UsbSerialIo.open(await this.#need()); }
  /** nRF52: the serial DFU bootloader, entered with a 1200-baud touch. */
  async nrfBootloader() {
    const find = async () => (await serial.list()).find(serial.isNrfBootloader);
    let boot = await find(); // already there after a failed update
    if (!boot) {
      const io = await serial.UsbSerialIo.open(await this.#need(), 1200);
      try { await io.setDtr(true); await sleep(100); await io.setDtr(false); await sleep(100); } catch { /* it restarts at once */ } finally { await io.close(); }
      for (let i = 0; i < 40 && !boot; i++) { await sleep(500); boot = await find(); }
      if (!boot) throw new Error(t('Плата не вошла в загрузчик: дважды быстро нажмите на ней RESET и повторите'));
      await sleep(500); // Windows is still setting the new port up
    }
    const io = await serial.UsbSerialIo.open(boot); await io.setDtr(true); return io;
  }
}
class TcpFlashPort {
  kind = 'tcp';
  constructor(host, port) { this.host = host; this.port = port; }
  open() { return TcpSerialIo.open(this.host, this.port); }
  async nrfBootloader() { const io = await this.open(); try { await io.nrfBootloader(); return io; } catch (e) { io.close(); throw e; } }
}

async function get(url) {
  let r; try { r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(60000) }); } catch { throw new Error(t('Нет интернета: прошивка скачивается с сайта')); }
  if (!r.ok) throw Object.assign(new Error(t('Сайт ответил {0} на {1}', r.status, url.split('/').pop())), { status: r.status });
  return Buffer.from(await r.arrayBuffer());
}
const json = async url => JSON.parse((await get(url)).toString('utf8'));

/** The site's build for this board: Heltec V4 R8 reports heltec_v4 too. */
const envFor = s => (s.board === 'heltec_v4' && s.psram > 3000000 ? 'heltec_v4_r8' : s.board || '');
/** The screen language whose nRF52 image to install: the one the running image carries besides English and Russian. */
async function langFor(status, config) {
  if (status.langs !== undefined) return String(status.langs).split(' ').find(l => l && l !== 'en' && l !== 'ru') || null;
  try { return (await config()).lang || null; } catch { return null; }
}
async function target(env, lang) {
  let root, boards, b;
  for (root of FEEDS) {
    try { boards = await json(root + 'firmware/boards.json'); } catch (e) { if (e.status === 404) continue; throw e; } // nothing published there yet
    if ((b = boards.boards.find(x => x.env === env))) break;
  }
  if (!b) throw new Error(t('На сайте нет прошивки для этой платы ({0})', env));
  if (b.dfu) return { root, version: boards.version, dfu: b.lang_images?.[lang] || b.dfu };
  const build = (await json(`${root}firmware/${env}/manifest.json`)).builds[0];
  if (build.parts.map(p => p.path).join() !== 'bootloader.bin,partitions.bin,boot_app0.bin,firmware.bin') throw new Error(t('Неожиданный состав прошивки на сайте'));
  const mb = /(\d+)MB/.exec(b.flash || ''); if (!mb) throw new Error(t('Неизвестный объём flash'));
  return { root, version: boards.version, chip: build.chipFamily, flashSize: mb[1] * 1048576, parts: build.parts };
}
async function download(goal, env, state) {
  const parts = [];
  for (const [i, p] of goal.parts.entries()) {
    state(t('Загрузка {0} ({1}/{2})…', p.path, i + 1, goal.parts.length));
    const data = await get(`${goal.root}firmware/${env}/${p.path}`);
    if (p.sha256 && crypto.createHash('sha256').update(data).digest('hex') !== p.sha256) throw new Error(t('Файлы прошивки с сайта не сходятся: обновление отменено'));
    parts.push({ name: p.path, offset: p.offset, data });
  }
  check(parts); return parts;
}
/** The files must be what the site's installer writes: DIO bootloader, partition table, application. */
function check(parts) {
  const good = { 'bootloader.bin': d => d.length > 1024 && d[0] === 0xe9 && d[2] === 2, // DIO: QIO boot-looped these boards
    'partitions.bin': d => d.length <= 0x1000 && d[0] === 0xaa && d[1] === 0x50, 'boot_app0.bin': d => d.length === 8192,
    'firmware.bin': d => d.length > 100000 && d[0] === 0xe9 };
  for (const p of parts) if (!good[p.name]?.(p.data)) throw new Error(t('Файл {0} с сайта не похож на прошивку: обновление отменено', p.name));
}
const CUSTOM = 'esp32s3_custom', CUSTOM_FLASH_MB = 8;
/** The custom board's firmware: the published one, or the files that came with this copy of the app (firmware/, a test build). */
async function customFiles(state, dir = path.join(__dirname, '..', 'firmware', CUSTOM)) {
  const own = () => {
    const build = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')), { parts } = build.builds[0];
    return { version: build.version, flashSize: CUSTOM_FLASH_MB << 20, parts: parts.map(p => ({ name: p.path, offset: p.offset, data: fs.readFileSync(path.join(dir, path.basename(p.path))) })) };
  };
  if (fs.existsSync(path.join(dir, 'manifest.json'))) { const found = own(); check(found.parts); return found; }
  const goal = await target(CUSTOM); return { version: goal.version, flashSize: goal.flashSize, parts: await download(goal, CUSTOM, state) };
}
/** Installs the custom board's firmware on any ESP32-S3, also an empty one. Returns {version, flash, psram} (MB). */
async function installCustom(port, state, files = customFiles) {
  const { version, flashSize, parts } = await files(state);
  state('Starting the board\'s loader…');
  const io = await port.open();
  try {
    const loader = new EspLoader(io); await loader.connect();
    if (loader.chip !== 'ESP32-S3') { await loader.reset().catch(() => {}); throw new Error(`This board has an ${loader.chip}. Only the ESP32-S3 is supported.`); }
    const found = await loader.details();
    if (found.flash && found.flash < CUSTOM_FLASH_MB) { await loader.reset(); throw new Error(`This board has ${found.flash} MB of flash memory. ${CUSTOM_FLASH_MB} MB or more is needed. Nothing was changed.`); }
    await loader.changeBaud(460800);
    await loader.flash(parts, flashSize, (what, done, total) => state('Installing', Math.floor(done * 100 / total)));
    state('Restarting the board…', 100); await loader.reset();
    return { version, ...found };
  } finally { await io.close(); }
}
/** Downloads, writes and restarts the board; throws with a message for the person. Returns the version. */
async function update(port, env, lang, state) {
  state(t('Загрузка прошивки с сайта…'));
  const goal = await target(env, lang);
  if (goal.dfu) {
    const image = await get(goal.root + goal.dfu.bin), init = await get(goal.root + goal.dfu.dat);
    if (!nrfdfu.initMatches(image, init) || image.length < 100000 || image.length > 0xc0000) throw new Error(t('Файлы прошивки с сайта не сходятся: обновление отменено'));
    state(t('Перевод платы в загрузчик…'));
    const io = await port.nrfBootloader(); try { await nrfdfu.flash(io, image, init, state); } finally { await io.close(); }
    state(t('Запуск новой прошивки…'), 100); return goal.version;
  }
  const parts = await download(goal, env, state);
  state(t('Перевод платы в загрузчик…'));
  const io = await port.open();
  try {
    const loader = new EspLoader(io, s => state(s)); await loader.connect();
    if (loader.chip !== goal.chip) throw new Error(t('На плате {0}, а прошивка для {1}: обновление отменено', loader.chip, goal.chip));
    await loader.changeBaud(460800);
    await loader.flash(parts, goal.flashSize, (what, done, total) => state(what, Math.floor(done * 100 / total)));
    state(t('Перезапуск платы…'), 100); await loader.reset();
  } finally { await io.close(); }
  return goal.version;
}
module.exports = { UsbFlashPort, TcpFlashPort, envFor, langFor, target, update, check, installCustom, customFiles };
