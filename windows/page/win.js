// MeshMesh for Windows, after host.js: Bluetooth through the browser engine, and the dialogs Android has of its own.
(()=>{'use strict';
const SERVICE='7a9e0001-98bd-4d56-89a8-c4eab4179010',RX='7a9e0002-98bd-4d56-89a8-c4eab4179010',TX='7a9e0003-98bd-4d56-89a8-c4eab4179010';
let device=null,rx=null,tx=null,closePin=null,refused=false;
const b64=v=>{let s='';for(const b of new Uint8Array(v.buffer,v.byteOffset,v.byteLength))s+=String.fromCharCode(b);return btoa(s)};
const data=e=>MeshDesktop.ble('data',b64(e.target.value));
const gone=()=>{rx=tx=null;MeshDesktop.ble('closed')};
function drop(){const d=device;device=rx=null;if(tx)tx.removeEventListener('characteristicvaluechanged',data);tx=null;if(d){d.removeEventListener('gattserverdisconnected',gone);try{d.gatt.disconnect()}catch{}}}
/** Connects, pairs and subscribes; an error's name, or nothing once commands can be sent. */
async function link(d,step){
 const server=await d.gatt.connect();step('services');let s;
 try{s=await server.getPrimaryService(SERVICE)}catch(e){if(e.name==='NotFoundError')return'service';throw e}
 const r=await s.getCharacteristic(RX),t=await s.getCharacteristic(TX);
 // A protected read starts pairing; Windows asks for the PIN (main.js setBluetoothPairingHandler).
 step('pair');MeshDesktop.ble('stage','pair');
 for(let i=0;;i++)try{await t.readValue();break}catch(e){if(i>=2||refused||!d.gatt.connected)return'pair';await new Promise(f=>setTimeout(f,1000))}
 step('listen');MeshDesktop.ble('stage','listen');
 t.addEventListener('characteristicvaluechanged',data);await t.startNotifications();
 if(device!==d||!d.gatt.connected){t.removeEventListener('characteristicvaluechanged',data);return'NetworkError'}
 rx=r;tx=t}
// lib/ble.js calls these; an error comes back as {error}.
window.MeshBle={
 // Boards since firmware 0.9.0 advertise the "MM" mark (company 0xFFFF), older ones the service. The names are
 // for Windows adapters that report an advert without its manufacturer data: a stock MeshCore node may show too.
 async request(){
  if(!navigator.bluetooth||!await navigator.bluetooth.getAvailability())return{error:'off'};
  try{const d=await navigator.bluetooth.requestDevice({filters:[{manufacturerData:[{companyIdentifier:0xFFFF,dataPrefix:new Uint8Array([0x4D,0x4D])}]},{services:[SERVICE]},{namePrefix:'MeshCore-'},{namePrefix:'MeshMesh '}],optionalServices:[SERVICE]});
   drop();device=d;return{id:d.id}}catch(e){return{error:e.name}}},
 // Windows may drop a new link while it reads the services or pairs: the whole connection is made again then.
 async open(){
  const d=device;if(!d)return{error:'NotFoundError'};refused=false;
  const from=Date.now(),note=text=>MeshDesktop.ble('note',`${text} after ${Date.now()-from} ms`);
  try{for(let n=1;;n++){
   let step='connect';
   try{const e=await link(d,s=>{step=s;note(s)});if(!e){d.addEventListener('gattserverdisconnected',gone);return{}}
    if(d.gatt.connected||refused)return{error:e};note(`link lost at ${step} (${n})`)}
   catch(e){note(`link lost at ${step} (${n}): ${e.name} ${e.message}`);if(d.gatt.connected&&e.name!=='NetworkError')return{error:e.message||e.name}}
   if(device!==d)return{error:'closed'};
   if(n>=4)return{error:'dropped'};
   try{d.gatt.disconnect()}catch{}
   await new Promise(f=>setTimeout(f,1000*n));if(device!==d)return{error:'closed'}}}
  finally{closePin?.()}},
 async write(text){if(!rx)return{error:'closed'};
  const v=Uint8Array.from(atob(text),c=>c.charCodeAt(0));
  for(let i=0;;i++)try{await rx.writeValueWithResponse(v);return{}}catch(e){if(i>=2||e.name!=='NetworkError'||!rx)return{error:e.message||e.name};await new Promise(f=>setTimeout(f,100))}},
 close:drop};

function ask(html,setup){return new Promise(done=>{const d=document.createElement('dialog');d.className='windlg';d.innerHTML=html;document.body.append(d);
 let stop=()=>{},over=false;const end=v=>{if(over)return;over=true;stop();d.close();d.remove();done(v)};
 d.addEventListener('cancel',e=>{e.preventDefault();end(null)});d.querySelector('[data-no]').onclick=()=>end(null);stop=setup(d,end)||stop;if(!d.open)d.showModal()})}
const buttons=ok=>`<div class="btns"><button class="btn" data-no>${L('Отмена')}</button>${ok}</div>`;
window.MeshWin={
 // One at a time: a repeated pairing brings its own.
 askPin:()=>{closePin?.();let shut;const p=ask(`<form><h2>${L('PIN платы')}</h2><p>${L('Введите 6 цифр со страницы Bluetooth на экране платы.')}</p><input type="text" inputmode="numeric" maxlength="6" autocomplete="off">${buttons(`<button class="btn primary">${L('Подключиться')}</button>`)}</form>`,(d,end)=>{
  shut=closePin=()=>end(undefined);d.querySelector('[data-no]').type='button';d.querySelector('form').onsubmit=e=>{e.preventDefault();const v=d.querySelector('input').value.trim();if(/^\d{6}$/.test(v))end(v);else d.querySelector('input').select()}});return p.then(v=>{if(closePin===shut)closePin=null;if(v===null)refused=true;return v})},
 confirmPin:pin=>ask(`<h2>${L('PIN платы')}</h2><p>${L('На экране платы тот же PIN?')}</p><h2>${esc(pin)}</h2>${buttons(`<button class="btn primary" data-ok>${L('Подключиться')}</button>`)}`,(d,end)=>{d.querySelector('[data-ok]').onclick=()=>end(true)}),
 // A QR code from the camera or from a picture; the text or null.
 scanQr:()=>ask(`<h2>${L('Сканировать QR')}</h2><video playsinline muted></video><p></p>${buttons(`<button class="btn primary" data-file>${L('Открыть картинку')}</button>`)}<input type="file" accept="image/*" hidden>`,(d,end)=>{
  const video=d.querySelector('video'),file=d.querySelector('input'),note=d.querySelector('p'),c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});let stream=null,timer=0,over=false;
  const read=(src,w,h)=>{const k=Math.min(1,1600/Math.max(w,h));c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));g.drawImage(src,0,0,c.width,c.height);const p=g.getImageData(0,0,c.width,c.height);return jsQR(p.data,p.width,p.height)?.data};
  d.querySelector('[data-file]').onclick=()=>file.click();
  file.onchange=async()=>{const f=file.files[0];file.value='';if(!f)return;let t=null;try{const b=await createImageBitmap(f);t=read(b,b.width,b.height)}catch{}if(t)end(t);else note.textContent=L('QR-код на картинке не найден')};
  navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(s=>{if(over){s.getTracks().forEach(t=>t.stop());return}stream=s;video.srcObject=s;video.play();
   timer=setInterval(()=>{if(!video.videoWidth)return;const t=read(video,video.videoWidth,video.videoHeight);if(t)end(t)},250)}).catch(()=>{video.hidden=true;note.textContent=L('Камера недоступна: откройте картинку с QR-кодом')});
  return()=>{over=true;clearInterval(timer);stream?.getTracks().forEach(t=>t.stop())}})};
})();
