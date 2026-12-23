'use strict';
// Firmware of nRF52 boards by the serial DFU of the Adafruit bootloader (android flash/NrfDfu.kt, site/nrf52dfu.js).
const { t } = require('./i18n');
const { sleep } = require('./util');
const { Slip } = require('./esploader');
const CHUNK = 512, PAGE = 4096, PAGE_ERASE_MS = 89.7, PAGE_WRITE_MS = PAGE / 4 * 0.1; // as nrfutil
function crc16(bytes) {
  let crc = 0xffff;
  for (const b of bytes) {
    crc = ((crc >> 8) & 0xff) | ((crc << 8) & 0xff00); crc ^= b; crc ^= (crc & 0xff) >> 4; crc ^= (crc << 12) & 0xffff; crc ^= ((crc & 0xff) << 5) & 0xffff;
  }
  return crc & 0xffff;
}
const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
/** One HCI packet for sequence number seq (1..7, then 0): header, payload, CRC16, SLIP escapes. */
function hciPacket(seq, payload) {
  const n = payload.length, h0 = seq | (((seq + 1) % 8) << 3) | 0xc0, h1 = 14 | ((n & 15) << 4), h2 = (n & 0xff0) >> 4;
  const body = Buffer.concat([Buffer.from([h0, h1, h2, -(h0 + h1 + h2) & 0xff]), payload]), crc = crc16(body);
  return Slip.encode(Buffer.concat([body, Buffer.from([crc & 0xff, crc >> 8])]));
}
/** The init packet (firmware.dat) ends with the CRC16 of the image it describes. */
const initMatches = (image, init) => init.length > 2 && crc16(image) === init.readUInt16LE(init.length - 2);
/** All packets of an application update, in order, numbered as nrfutil numbers them. */
function packets(image, init) {
  let seq = 0; const next = (kind, ...parts) => { seq = (seq + 1) % 8; return { kind, data: hciPacket(seq, Buffer.concat(parts)) }; };
  const list = [next('start', u32(3), u32(4), u32(0), u32(0), u32(image.length)), next('init', u32(1), init, Buffer.alloc(2))];
  for (let at = 0; at < image.length; at += CHUNK) list.push(next('data', u32(4), image.subarray(at, at + CHUNK)));
  list.push(next('stop', u32(5))); return list;
}
/** Writes one packet and waits for the bootloader's acknowledgement (a SLIP frame back). */
async function send(io, packet) {
  await io.write(packet); let marks = 0; const end = Date.now() + 2000;
  while (Date.now() < end) { for (const b of await io.read(100)) if (b === 0xc0) marks++; if (marks >= 2) return; }
  throw new Error(t('Загрузчик платы не подтвердил пакет'));
}
/** Writes the image; progress(text, 0..100). The bootloader starts the new application. */
async function flash(io, image, init, progress) {
  const all = packets(image, init), chunks = all.length - 3; let sent = 0;
  await io.flushInput();
  for (const { kind, data } of all) {
    await send(io, data);
    if (kind === 'start') { progress(t('Стирание памяти платы…'), 0); await sleep(Math.max(500, (Math.floor(image.length / PAGE) + 1) * PAGE_ERASE_MS)); }
    else if (kind === 'data') { if (++sent % 8 === 1) await sleep(PAGE_WRITE_MS); progress(t('Запись прошивки…'), Math.floor(sent * 100 / chunks)); }
    else if (kind === 'stop') await sleep(PAGE_ERASE_MS + PAGE_WRITE_MS); // the bootloader settings page
  }
}
module.exports = { crc16, initMatches, packets, flash };
