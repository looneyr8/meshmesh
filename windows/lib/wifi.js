'use strict';
// The board's Wi-Fi access point through netsh (android WifiJoin.kt). A computer has one Wi-Fi link: while it is on
// the board's network its own network is left, and joined again when the app disconnects.
const { execFile } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { t } = require('./i18n');
const { sleep } = require('./util');

const netsh = (...args) => new Promise((resolve, reject) => execFile('netsh', ['wlan', ...args], { windowsHide: true, timeout: 20000, encoding: 'utf8' },
  (e, out, err) => (e ? reject(Object.assign(new Error((out || err || e.message).trim()), { missing: e.code === 'ENOENT' })) : resolve(out))));

/** "SSID 1 : name" and the signal "87%" of `netsh wlan show networks mode=bssid`, in any language of Windows. */
function parseNetworks(text) {
  const list = new Map(); let ssid = null;
  for (const line of text.split(/\r?\n/)) {
    const s = /^SSID \d+\s*:\s?(.*)$/.exec(line.trim()); if (s) { ssid = s[1].trim(); continue; }
    const q = /:\s*(\d{1,3})\s?%/.exec(line);
    if (ssid && q) list.set(ssid, Math.max(list.get(ssid) ?? -200, Math.round(q[1] / 2 - 100))); // quality → dBm, as Windows defines it
  }
  return [...list].map(([id, rssi]) => ({ id, rssi })).sort((a, b) => b.rssi - a.rssi);
}
/** The network this computer is on, from `netsh wlan show interfaces`. */
const parseCurrent = text => /^\s*SSID\s*:\s?(.+?)\s*$/m.exec(text)?.[1] || null;

async function scan() {
  try { return parseNetworks(await netsh('show', 'networks', 'mode=bssid')).filter(n => n.id.startsWith('MM-')); }
  catch { throw new Error(t('Компьютер не показал список сетей Wi-Fi: включите Wi-Fi и службы определения местоположения')); }
}
const current = async () => { try { return parseCurrent(await netsh('show', 'interfaces')); } catch { return null; } };
const xml = s => s.replace(/[<>&'"]/g, c => `&#${c.charCodeAt(0)};`);
const profile = (ssid, password) => `<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1"><name>${xml(ssid)}</name><SSIDConfig><SSID><hex>${Buffer.from(ssid).toString('hex').toUpperCase()}</hex><name>${xml(ssid)}</name></SSID></SSIDConfig><connectionType>ESS</connectionType><connectionMode>manual</connectionMode><MSM><security><authEncryption><authentication>WPA2PSK</authentication><encryption>AES</encryption><useOneX>false</useOneX></authEncryption><sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>${xml(password)}</keyMaterial></sharedKey></security></MSM></WLANProfile>
`;

/** Joins the access point; returns {release} which goes back to the network from before. */
async function join(ssid, password, cancelled = () => false) {
  const before = await current(), already = before === ssid;
  const release = async () => {
    if (already) return;
    if (before) await netsh('connect', `name=${before}`).catch(() => {});
    await netsh('delete', 'profile', `name=${ssid}`).catch(() => {});
  };
  if (already) return { release };
  const wrong = () => new Error(t('Не удалось подключиться к точке доступа: проверьте пароль и что Wi-Fi включён на устройстве'));
  if (Buffer.byteLength(password) < 8 || Buffer.byteLength(password) > 63) throw wrong();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meshmesh-')), file = path.join(dir, 'ap.xml');
  try { fs.writeFileSync(file, profile(ssid, password), { mode: 0o600 }); await netsh('add', 'profile', `filename=${file}`, 'user=current'); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); } // it holds the password
  try {
    await netsh('connect', `name=${ssid}`, `ssid=${ssid}`);
    for (let i = 0; i < 30; i++) { if (cancelled()) break; if (await current() === ssid) { await sleep(1500); return { release }; } await sleep(1000); } // then its address by DHCP
    throw wrong();
  } catch (e) { await release(); throw e; }
}
module.exports = { scan, current, join, parseNetworks, parseCurrent, profile };
