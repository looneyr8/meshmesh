// window.MeshNative for host.js and web/index.html, as the Android app's Bridge (MainActivity.kt). A call that answers at
// once goes through prompt(): WebKit has no other way to wait for the app (App/WebScreen.swift).
(()=>{'use strict';
const api={noUsb:true};
for(const n of ['state','prefs','location','wardriveLocationState','version','updateInfo','mapStorages','mapAreas','mapBegin','mapTile','mapFinish','mapDelete','mapTiles'])api[n]=(...a)=>prompt('meshmesh:'+JSON.stringify([n,a]));
for(const n of ['request','setAlerts','scan','stopScan','connect','disconnect','language','saveFile','wardriveLocation','locate','pasteContact','shareContact','scanQr','checkUpdate','installUpdate','flashFirmware'])api[n]=(...a)=>webkit.messageHandlers.mesh.postMessage(JSON.stringify([n,a]));
window.MeshNative=api;
})();
