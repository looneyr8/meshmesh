'use strict';
// window.MeshNative for host.js and web/index.html: the same calls as the Android app's Bridge (MainActivity.kt).
const { contextBridge, ipcRenderer } = require('electron');
const ANSWERS = ['state', 'prefs', 'location', 'wardriveLocationState', 'version', 'updateInfo', 'mapStorages', 'mapAreas', 'mapBegin', 'mapTile', 'mapFinish', 'mapDelete', 'mapTiles'];
const CALLS = ['request', 'setAlerts', 'scan', 'stopScan', 'connect', 'disconnect', 'language', 'saveFile', 'wardriveLocation', 'locate', 'pasteContact', 'shareContact',
  'scanQr', 'checkUpdate', 'installUpdate', 'flashFirmware', 'pins'];
const api = {};
for (const name of ANSWERS) api[name] = (...args) => ipcRenderer.sendSync('ask', name, args);
for (const name of CALLS) api[name] = (...args) => ipcRenderer.send('call', name, args);
contextBridge.exposeInMainWorld('MeshNative', api);
contextBridge.exposeInMainWorld('MeshDesktop', { ble: (kind, value) => ipcRenderer.send('ble', kind, value) });
