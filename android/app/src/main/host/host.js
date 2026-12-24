// MeshMesh for Android: the device's own page (web/index.html) with a connection screen and its
// fetch('/api/…') answered by the app over Wi-Fi, Bluetooth or USB (MainActivity / MeshService).
// Uses the page's globals: auth, timer, route, config, status, conn, request, command, refresh, show…
(()=>{'use strict';
const N=window.MeshNative;if(!N)return;
if(N.language)N.language(LANG); // the app's own texts and notifications in the page's language
const H={tab:null,devices:{wifi:[],ble:[],usb:[]},scanning:{},done:{},state:{state:'idle'},prefs:{},sel:'',inApp:false,armed:0,upd:{state:'idle'},manual:false,updNoted:false};
const KIND={wifi:['wifi','Wi-Fi'],ble:['ble','Bluetooth'],usb:['bolt','USB'],tcp:['bolt',L('USB через компьютер')]};
const CABLE=!N.noUsb;if(!CABLE)KIND.usb=['bolt',L('Мост')]; // an iPhone has no serial port: only the bridge on a computer

// fetch('/api/…') → the app; everything else (OpenStreetMap for map preparation) → the network.
const pending=new Map();let seq=0;const netFetch=window.fetch.bind(window);
function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768));return btoa(s)}
window.fetch=function(input,init){
 const url=typeof input==='string'?input:input.url,path=url.replace(/^https:\/\/appassets\.androidplatform\.net/,'');
 if(!path.startsWith('/api/'))return netFetch(input,init);
 const method=(init&&init.method)||'GET',body=init&&init.body;
 return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});
  N.request(id,method,path,body==null?null:body instanceof Uint8Array?toBase64(body):String(body))})};

window.MeshHost={
 done(id,status,body,b64){const p=pending.get(id);if(!p)return;pending.delete(id);
  if(!status){p.reject(new TypeError(body||L('нет связи')));return}
  const data=b64?Uint8Array.from(atob(body),c=>c.charCodeAt(0)):body;
  p.resolve(new Response(data,{status,headers:{'Content-Type':b64?'application/octet-stream':'text/plain; charset=utf-8'}}))},
 devices(kind,list,done){H.devices[kind]=list||[];H.scanning[kind]=!done;if(done)H.done[kind]=true;if(H.tab===kind)renderPanel()},
 state(s){const before=H.state;H.state=s||{state:'idle'};
  if(s.state==='connected')enterApp();
  else if(s.state==='flashing'){if(H.inApp)leaveApp(null);else renderPanel()}
  else if(s.state==='lost'||s.state==='idle'){if(H.inApp)leaveApp(s.message||L('Связь с устройством потеряна'),s.state==='lost'?'bad':'muted');else renderPanel()}
  else if(s.state==='failed'){renderPanel();notify(s.message||L('Не удалось подключиться'),'bad')}
  else renderPanel();
  void before},
 toast(text,tone){notify(text,tone||'accent')},
 // A scanned QR code or a meshcore:// link: the page asks to join the channel once a board is connected.
 channelLink(text){text=String(text||'').trim();
  if(!/^meshcore:\/\/(?:channel|contact)\/add\?/i.test(text)){notify(L('Неверная ссылка MeshCore'),'warn');return}
  H.link=text;if(H.inApp)openLink();else notify(L('Подключитесь к устройству'),'accent')},
 go(target){if(H.inApp)go(target)},
 // Updates of the app (MainActivity → Updater): a card on the connection screen and on «Подключения».
 update(u){const was=H.upd.state;H.upd=u||{state:'idle'};const st=H.upd.state;
  if(st==='available'&&was!=='available'&&H.inApp&&!H.manual&&!H.updNoted){H.updNoted=true;notify(UPD_NOTE,'accent')}
  if(H.manual&&['none','error','off'].includes(st)){H.manual=false;notify(st==='none'?L('Установлена последняя версия приложения'):H.upd.message,st==='none'?'ok':st==='off'?'warn':'bad')}
  else if(st==='error')notify(H.upd.message,'bad');
  if(st!=='checking'&&st!=='downloading')H.manual=false;
  if(!H.inApp)renderPanel();else if(route==='connect')renderConnect();else if(route==='home')renderHome();else if(route==='settings')renderSettings()},
 back(){
  if(typeof standaloneMode!=='undefined'&&standaloneMode&&route==='library'){go('map');return true}
  if(typeof standaloneMode!=='undefined'&&standaloneMode){standaloneMode=false;$('app').hidden=true;$('login').hidden=false;loginHud();return true}
  if(H.inApp&&!$('back').hidden){$('back').click();return true}
  return false}};

// The connection screen replaces the password form of the login page.
const login=$('login');$('loginForm').hidden=true;
login.querySelector('.brand small').textContent=L('Ваши люди. Ваша сеть.');
login.querySelector('.brand').insertAdjacentHTML('afterend','<div id="hostPanel"></div>');
const panel=$('hostPanel');
function rssiBars(r){return r==null?'':bars(r>-60?4:r>-70?3:r>-80?2:1,'var(--accent)')}
function row(attrs,icon,cls,name,detail,side,sel){return `<button class="hrow${sel?' sel':''}" ${attrs}><span class="icbox">${ic(icon,cls)}</span><span class="main"><b>${esc(name)}</b><small>${esc(detail)}</small></span><span class="side">${side||''}</span></button>`}
const ORIGIN='Mesh'+'Mesh',ORIGINAL='https://github.com/IKrasnodymov/meshmesh'; // the apps' build puts their own name in place of the original one
const LICENSE=ORIGIN+': Copyright (c) 2026 IKrasnodymov and '+ORIGIN+' contributors<br>MeshCore: Copyright (c) 2025 Scott Powell / rippleradios.com<br><br>Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
// The apps' own mark on the start screen: nodes joined into an M (tools/app_icon.py draws the icons from the same shape).
document.querySelector('.brand .ic').outerHTML='<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V4L12 13L20 4V20" stroke-width="2.2"/><g fill="var(--bg)" stroke-width="1.4"><circle cx="4" cy="4" r="2.4"/><circle cx="20" cy="4" r="2.4"/><circle cx="4" cy="20" r="2.4"/><circle cx="20" cy="20" r="2.4"/></g><circle cx="12" cy="13" r="2.8" fill="#F2B84B" stroke="none"/></svg>';
function scanButton(kind,text){const busy=H.scanning[kind];return `<button class="btn save" data-hscan="${kind}"${busy?' disabled':''}>${busy?L('Поиск…'):text}</button>`}
function renderPanel(){
 const tab=H.tab,s=H.state,flashing=s.state==='flashing',busy=s.state==='connecting'||flashing;
 let h=`<div class="tabs">${(CABLE?['wifi','ble','usb']:['ble','wifi','usb']).map(k=>`<button data-htab="${k}" class="${k===tab?'on':''}">${ic(KIND[k][0])}${KIND[k][1]}</button>`).join('')}</div><div class="card hbody">`;
 if(tab==='wifi'){const list=H.devices.wifi,pass=H.prefs.passwords||{};
  h+=`<div class="hlink">${ic('wifi','info')}<span>${L`Включите точку доступа на устройстве: M9 — «Связь», Heltec — страница Wi-Fi.`}</span></div>`;
  h+=list.length?list.map(d=>row(`data-hwifi="${esc(d.id)}"`,'wifi','info',d.name,pass[d.id]?L('пароль сохранён'):L('нужен пароль'),rssiBars(d.rssi),d.id===H.sel)).join(''):`<div class="hempty">${H.done.wifi?L('Точки MM-… не найдены. Можно подключиться и без списка — Android покажет найденные сети.'):L('Найдите точку MM-… или подключитесь через запрос Android.')}</div>`;
  if(CABLE)h+=scanButton('wifi',L('Искать точки MM-…')); // iOS does not list networks
  h+=`<label class="field">${L`Пароль Wi-Fi${H.sel?L` для ${esc(H.sel)}`:''}`}<input id="hPass" type="password" autocomplete="off" value="${esc(pass[H.sel]||'')}"></label><p class="small muted">${L`Пароль показан на устройстве. Если раньше подключались по USB или Bluetooth, приложение уже знает пароль текущей загрузки.`}</p>`;
  h+=`<button class="btn primary save" data-hgo="wifi"${busy?' disabled':''}>${L`Подключиться`}</button>`;
  h+=`<details class="more" style="background:var(--bg)"><summary>${L`Другой адрес`}</summary><label class="field">${L`Адрес устройства`}<input id="hAddr" value="${esc(H.prefs.address||'192.168.4.1')}" autocomplete="off"></label><p class="small muted">${L`192.168.4.1 — точка доступа MeshMesh. Другой адрес — устройство в сети, к которой телефон уже подключён.`}</p></details>`}
 else if(tab==='ble'){const list=H.devices.ble;
  h+=`<div class="hlink">${ic('ble','info')}<span>${L`Включите BLE на устройстве. При первом подключении Android спросит PIN — он на экране устройства.`}</span></div>`;
  h+=list.length?list.map(d=>row(`data-hble="${esc(d.id)}"`,'ble','info',d.name,d.bonded?L('сопряжено'):L('новое устройство'),rssiBars(d.rssi))).join(''):`<div class="hempty">${H.scanning.ble?L('Ищу устройства MeshMesh…'):H.done.ble?L('Устройства MeshMesh не найдены: включён ли BLE на плате?'):L('Нажмите «Искать», чтобы найти устройства рядом.')}</div>`;
  h+=scanButton('ble',L('Искать устройства'))}
 else{const list=H.devices.usb;
  if(CABLE){h+=`<div class="hlink">${ic('bolt','acc')}<span>${L`Подключите плату кабелем USB-C через OTG-переходник.`}</span></div>`;
  h+=list.length?list.map(d=>row(`data-husb="${esc(d.id)}"`,'bolt','acc',d.name,L('Нажмите, чтобы подключиться'),ic('next','faint'))).join(''):`<div class="hempty">${L`Плата по USB не найдена.`}</div>`;
  h+=`<button class="btn save" data-hscan="usb">${L`Обновить список`}</button>`}
  const [host,port]=(H.prefs.bridge||'10.0.2.2:8771').split(':');
  h+=`<details class="more" style="background:var(--bg)"${CABLE?'':' open'}><summary>${L`USB через компьютер`}</summary><p class="small muted">${L`Плата подключена к компьютеру, на нём запущен`} <span class="mono">tools/usb_tcp_bridge.py</span>${L`; 10.0.2.2 — компьютер для эмулятора Android.`}</p><div class="two"><label class="field">${L`Адрес`}<input id="hHost" value="${esc(host)}"></label><label class="field">${L`Порт`}<input id="hPort" type="number" value="${esc(port||8771)}"></label></div><button class="btn save" data-hgo="tcp"${busy?' disabled':''}>${L`Подключиться к мосту`}</button></details>`}
 h+='</div>';
 if(flashing)h=`<div class="card conn"><div class="top"><span class="icbox"><span class="spin"></span></span><div><b>${L`Обновление прошивки`}</b><small>${esc(s.message||'')}</small></div></div>${s.progress!=null?`<progress value="${s.progress/100}" style="width:100%;margin-top:10px"></progress>`:''}<p class="small muted" style="margin:8px 0 0">${L`Не отключайте кабель и не закрывайте приложение. Ключ, настройки, контакты и история сохранятся.`}</p></div>`+h;
 else if(busy)h+=`<div class="card hstate"><span class="spin"></span><div style="flex:1">${esc(s.message||L('Подключение…'))}</div><button class="btn" data-hstop>${L`Отмена`}</button></div>`;
 else if(s.state==='failed')h+=`<div class="card hstate">${ic('failed','bad')}<div class="bad" style="flex:1">${esc(s.message||L('Не удалось подключиться'))}</div>${s.flash?`<button class="btn primary" data-hflash="retry">${L`Повторить`}</button>`:''}</div>`;
 const last=H.prefs.last;
 if(last&&last.kind&&!busy)h+=`<h3>${L`Последнее устройство`}</h3><div class="card">${row('data-hlast','radio','acc',last.label||'MeshMesh',L`${KIND[last.kind]?.[1]} · подключиться снова`,'',false)}</div>`;
 panel.innerHTML=updateCard(false)+h+`<p class="foot"><a href="${ORIGINAL}" target="_blank" rel="noopener">${L`Основано на ${ORIGIN}, автор IKrasnodymov`}</a></p><p class="foot"><button type="button" class="hlinkb" data-safe="rules">${L`Правила общения`}</button> · ${legal()}</p>`}

// The apps are built from the original project MeshMesh: its author is credited on the start screen and in the settings,
// and the licences of both projects ask for their notices to go with every copy.
function aboutCard(){return `<div class="card conn" style="margin-top:12px"><div class="top"><span class="icbox">${ic('radio','acc')}</span><div><b>${L`Автор исходного проекта`}</b><small>${L`Приложение основано на ${ORIGIN}. Его создал IKrasnodymov вместе с участниками проекта.`}</small></div></div><div class="extra"><div class="btns"><a class="btn soft" style="text-decoration:none" href="${ORIGINAL}" target="_blank" rel="noopener">${L`Исходный проект на GitHub`}</a></div><small class="muted">${L`Радиосеть — MeshCore, автор Scott Powell.`}</small><details class="more"><summary>${L`Лицензия (MIT)`}</summary><p class="small muted" dir="ltr">${LICENSE}</p></details></div></div>`}

function connect(spec){N.connect(JSON.stringify(spec))}
// A found app update, once connected: a dot on «Связь» (home) and «Подключения» (settings), where its card is,
// and one notice per run of the app, on entering the device or when the check finishes later.
const UPD_NOTE=L('Вышла новая версия приложения: «Связь» → «Обновить»');
function updatePending(){return ['available','downloading','ready'].includes(H.upd.state)}
function markConnect(list){if(!updatePending()&&!fwNewer())return;const t=$(list).querySelector('[data-go="connect"]');if(t)t.insertAdjacentHTML('beforeend','<span class="hdot"></span>')}
const pageRenderHome=window.renderHome,pageRenderSettings=window.renderSettings;
window.renderHome=function(){pageRenderHome();markConnect('tiles');renderHomeLink()};
window.renderSettings=function(){pageRenderSettings();markConnect('settingsList');setHtml(hostBox('safetyRow','settingsList','afterend'),safetyRow());setHtml(hostBox('aboutApp','p-settings','beforeend'),aboutCard())};
function updateCard(always){const u=H.upd,st=u.state,mb=u.size?L` · ${(u.size/1048576).toFixed(1)} МБ`:'';
 if(!always&&!['available','downloading','ready'].includes(st))return'';
 const text=st==='available'?L`Доступна версия ${esc(u.name)}${mb}`:st==='downloading'?L`Загрузка ${esc(u.name)}: ${u.progress|0}%`:st==='ready'?L('Загружено: подтвердите установку в окне Android'):st==='checking'?L('Проверка…'):L`Версия ${esc(N.version())}`;
 const btn=st==='available'?`<button class="btn primary" data-hupd="install">${L`Обновить`}</button>`:st==='ready'?`<button class="btn primary" data-hupd="install">${L`Установить`}</button>`:st==='downloading'||st==='checking'?'':`<button class="btn soft" data-hupd="check">${L`Проверить обновления`}</button>`;
 return `<div class="card conn"><div class="top"><span class="icbox">${ic('down',st==='available'||st==='ready'?'acc':'info')}</span><div><b>${L`Приложение MeshMesh`}</b><small>${text}</small></div></div>${st==='downloading'?`<progress value="${(u.progress|0)/100}" style="width:100%"></progress>`:''}${btn?`<div class="extra"><div class="btns">${btn}</div></div>`:''}</div>`}
// Firmware of the site over the USB link (MeshService.flashFirmware → flash/FirmwareUpdate): ESP32 boards
// by their ROM loader, nRF52 (GAT562, T114) by its serial DFU bootloader. This fork's builds come first
// (branch "firmware", .github/workflows/firmware.yml); a board it does not build gets the original project's.
// Checked at every connection and twice a day while connected, over any link. On the board's own access point
// there may be no internet: the last answer is kept.
const FW_FEEDS=['https://raw.githubusercontent.com/looneyr8/meshmesh/firmware/','https://ikrasnodymov.github.io/meshmesh/'];
const FW_EVERY=12*3600e3,FW_RETRY=10*60e3;
let fw=null,fwBusy=false; // {env,at,version,board} | {env,at,none} ; error: the last check failed
function newerVersion(a,b){const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)}return false}
function fwEnv(){return status.board==='heltec_v4'&&status.psram>3e6?'heltec_v4_r8':status.board}
function fwInstalled(){return String(status.firmware||'').replace(/^MeshMesh\s*/,'')}
function fwNewer(){return !!(H.inApp&&fw&&fw.version&&fw.env===fwEnv()&&fwInstalled()&&newerVersion(fw.version,fwInstalled()))}
function fwSaved(env){try{const v=JSON.parse(localStorage.getItem('mm-fw-'+env));return v&&v.version&&v.board?v:null}catch{return null}}
async function findFirmware(env){
 for(const feed of FW_FEEDS){const r=await netFetch(feed+'firmware/boards.json',{cache:'no-store'});if(r.status===404)continue; // nothing published yet
  if(!r.ok)throw Error(r.status);const j=await r.json(),board=j.boards.find(x=>x.env===env);if(board)return{version:j.version,board}}
 return{none:true}}
async function checkFirmware(now){
 const env=H.inApp&&fwEnv();if(!env||fwBusy||!now&&fw&&fw.env===env&&Date.now()-fw.at<(fw.error?FW_RETRY:FW_EVERY))return;
 fwBusy=true;const known=fw&&fw.env===env&&fw.version?fw:fwSaved(env);if(!fw||fw.env!==env)fw=known&&{...known,env,at:0};
 try{const found=await findFirmware(env);fw={env,at:Date.now(),...found};if(found.version)try{localStorage.setItem('mm-fw-'+env,JSON.stringify(found))}catch{}}
 catch{fw={...known,env,at:Date.now(),error:true}}
 fwBusy=false;if(!H.inApp)return;
 if(fwNewer()&&H.fwNoted!==fw.version){H.fwNoted=fw.version;notify(L`Вышла прошивка ${esc(fw.version)}: откройте «Связь»`,'accent')}
 if(route==='connect')renderConnect();else if(route==='home')renderHome();else if(route==='settings')renderSettings()}
setInterval(()=>checkFirmware(false),60000);
function firmwareCard(){if(!H.inApp)return'';
 const cable=CABLE&&['usb','tcp'].includes(H.state.kind),f=fw&&fw.env===fwEnv()?fw:null,b=f&&f.board,cur=fwInstalled(),usb=b&&(b.install!=='uf2'||!!b.dfu),newer=usb&&fwNewer();
 const text=!f?L('Проверка версии на сайте…'):b?usb?L`Установлена ${esc(cur)} · на сайте ${esc(f.version)}`:L`На сайте ${esc(f.version)}: эта плата обновляется с сайта или компьютера`:f.error?L('Сайт недоступен: для обновления нужен интернет'):L('На сайте нет прошивки для этой платы');
 const extra=usb&&cable?`<div class="btns"><button class="btn ${newer?'primary':'soft'}" data-hflash="go">${newer?L('Обновить прошивку'):L('Переустановить')}</button></div><small class="muted">${L`По USB с сайта, ${esc(b.name)}; данные платы сохраняются`}</small>`
  :newer?`<small class="muted">${L`Для обновления подключите плату кабелем USB к компьютеру или телефону с Android`}</small>`:f?`<div class="btns"><button class="btn soft" data-hflash="check">${L`Проверить обновления`}</button></div>`:'';
 return `<div class="card conn"><div class="top"><span class="icbox">${ic('bolt',newer?'acc':'info')}</span><div><b>${L`Прошивка платы`}</b><small>${text}</small></div></div>${extra?`<div class="extra">${extra}</div>`:''}</div>`}
document.addEventListener('click',e=>{const t=e.target.closest('[data-hflash]');if(!t)return;
 if(t.dataset.hflash==='retry'){N.flashFirmware(true);return}
 if(t.dataset.hflash==='check'){t.disabled=true;checkFirmware(true).then(()=>{if(fw&&fw.error)notify(L('Сайт недоступен: для обновления нужен интернет'),'warn');else if(fw&&fw.none)notify(L('На сайте нет прошивки для этой платы'),'muted');else if(!fwNewer())notify(L`Установлена ${esc(fwInstalled())} · на сайте ${esc(fw.version)}`,'ok')});return}
 if(Date.now()-H.armed>6000){H.armed=Date.now();notify(L`Нажмите ещё раз: плата перезапустится в загрузчик, запись займёт 1–3 минуты${status.wifi_radio===false?L(' (Android может спросить доступ к USB загрузчика — разрешите)'):''}. Ключ, настройки, контакты и история сохранятся`,'warn');return}
 H.armed=0;N.flashFirmware(false)});
document.addEventListener('click',e=>{const t=e.target.closest('[data-hupd]');if(!t)return;
 if(t.dataset.hupd==='check'){H.manual=true;N.checkUpdate()}else N.installUpdate()});
// The connection screen's header: the page's hud() would keep the last page's title and BACK.
function loginHud(){hud();$('title').textContent='MeshMesh';$('title').className='home';$('back').hidden=true;$('icons').innerHTML=''}
panel.addEventListener('click',e=>{const t=e.target.closest('[data-htab],[data-hscan],[data-hwifi],[data-hble],[data-husb],[data-hgo],[data-hstop],[data-hlast]');if(!t)return;const d=t.dataset;
 if(d.htab){H.tab=d.htab;renderPanel();if(!H.done[d.htab]&&!H.scanning[d.htab])N.scan(d.htab);return}
 if(d.hscan){H.scanning[d.hscan]=d.hscan!=='usb';renderPanel();N.scan(d.hscan);return}
 if(d.hwifi!==undefined){H.sel=H.sel===d.hwifi?'':d.hwifi;renderPanel();return}
 if(d.hble){N.stopScan();H.scanning.ble=false;connect({kind:'ble',id:d.hble});return}
 if(d.husb){connect({kind:'usb',id:d.husb});return}
 if(d.hstop!==undefined){N.disconnect();return}
 if(d.hlast!==undefined){const l=H.prefs.last;if(l.kind==='wifi'){H.tab='wifi';H.sel=l.id&&l.id.startsWith('MM-')?l.id:'';renderPanel();return}
  if(l.kind==='tcp'){const [host,port]=String(l.id).split(':');connect({kind:'tcp',host,port:+port});return}connect({kind:l.kind,id:l.id});return}
 if(d.hgo==='wifi'){const password=$('hPass').value,address=($('hAddr')?.value||'192.168.4.1').trim();if(!password){notify(L('Введите пароль Wi-Fi с экрана устройства'),'warn');return}
  connect({kind:'wifi',ssid:address==='192.168.4.1'?H.sel:'',password,address});return}
 if(d.hgo==='tcp'){connect({kind:'tcp',host:$('hHost').value.trim(),port:+$('hPort').value||8771});return}});

function openLink(){const l=H.link;H.link='';if(l&&window.openChannelLink)openChannelLink(l)}

// Connected: the same steps as the page's own login.
async function enterApp(){
 if(H.inApp)return;H.inApp=true;auth='MeshMesh app';
 try{config=await request('/api/config')}catch(e){H.inApp=false;auth='';N.disconnect();notify(L`Устройство не ответило: ${e.message}`,'bad');return}
 $('login').hidden=true;$('app').hidden=false;await refresh();clearInterval(timer);timer=setInterval(refresh,H.state.kind==='ble'?4000:3000);route='';show();
 const note=updatePending()&&!H.updNoted;if(note)H.updNoted=true;
 notify(L`Подключено: ${H.state.label||''}${note?'. '+UPD_NOTE:''}`,note?'accent':'ok');openLink();checkFirmware(true)}
function leaveApp(message,tone){
 H.inApp=false;auth='';clearInterval(timer);if(radarTimer){clearInterval(radarTimer);radarTimer=null;radarData=null}
 for(const [,p] of pending)p.reject(new TypeError(L('нет связи')));pending.clear();
 H.prefs=JSON.parse(N.prefs());$('app').hidden=true;$('login').hidden=false;loginHud();renderPanel();if(message)notify(message,tone)}

// Connections page: the app's link first, with disconnect and, from Bluetooth, the faster Wi-Fi. Its own
// box above the page's list: the page skips an unchanged list (setHtml), so cards added to it would pile up.
function hostBox(id,anchor,where){let b=$(id);if(!b){$(anchor).insertAdjacentHTML(where,`<div id="${id}"></div>`);b=$(id)}return b}
const pageRenderConnect=window.renderConnect;
window.renderConnect=function(){pageRenderConnect();const s=H.state,box=hostBox('connApp','connList','beforebegin');if(!H.inApp||!KIND[s.kind]){setHtml(box,'');return}const c=conn||{};
 const toWifi=s.kind==='ble'&&status.wifi&&c.ssid&&c.password?`<button class="btn soft" data-hconn="wifi">${L`Перейти на Wi-Fi`}</button>`:'';
 setHtml(box,`<div class="list" style="gap:8px;margin-bottom:8px"><div class="card conn"><div class="top"><span class="icbox">${ic(KIND[s.kind][0],'acc')}</span><div><b>${L`Приложение · ${KIND[s.kind][1]}`}</b><small>${esc(s.label||'')}</small></div></div><div class="extra"><div class="btns">${toWifi}<button class="btn danger" data-hconn="off">${L`Отключиться`}</button></div><small class="muted">${L`${toWifi?L('Wi-Fi быстрее Bluetooth для карт и радара. '):''}«Назад» на главном экране сворачивает приложение, связь остаётся`}</small></div></div>`+firmwareCard()+updateCard(true)+'</div>')};
// Home: the link and a way out under the tiles (BACK on home only puts the app in the background).
function renderHomeLink(){const s=H.state,box=hostBox('homeLink','tiles','afterend');
 setHtml(box,H.inApp&&KIND[s.kind]?`<div class="card conn" style="margin-top:12px"><div class="top"><span class="icbox">${ic(KIND[s.kind][0],'acc')}</span><div><b>${L`Подключено · ${KIND[s.kind][1]}`}</b><small>${esc(s.label||'')}</small></div><button class="btn danger" data-hconn="off">${L`Отключиться`}</button></div></div>`:'')}
document.addEventListener('click',e=>{const t=e.target.closest('[data-hconn]');if(!t)return;
 if(t.dataset.hconn==='off'){N.disconnect();return}
 const c=conn||{};N.disconnect();setTimeout(()=>connect({kind:'wifi',ssid:c.ssid,password:c.password,address:'192.168.4.1'}),300)});

// Switches: over USB or BLE the access point is not this page's link; BLE off ends a BLE link.
const pageToggle=window.toggle;
window.toggle=async function(which){const k=H.state.kind;
 if(which==='wifi'&&k!=='wifi'){try{const r=await command('wifi');notify(r.includes('on')?L('Точка доступа включена'):L('Точка доступа выключена'));await refresh();await loadConnections()}catch(e){notify(e.message,'bad')}return}
 if(which==='wifi'){if(Date.now()-wifiArmed>5000){wifiArmed=Date.now();notify(L('Нажмите ещё раз: приложение потеряет связь по Wi-Fi. Включить точку снова можно на устройстве или по USB/Bluetooth'),'warn');return}
  try{await command('wifi');N.disconnect();notify(L('Точка доступа выключается'),'warn')}catch(e){notify(e.message,'bad')}return}
 if(which==='ble'&&k==='ble'&&status.ble){if(Date.now()-H.armed>5000){H.armed=Date.now();notify(L('Нажмите ещё раз: Bluetooth устройства выключится, приложение потеряет связь'),'warn');return}
  try{await command('ble')}catch{}N.disconnect();return}
 return pageToggle(which)};

// Files: the page's downloads (map packages, settings) go to an Android save dialog.
window.download=function(data,name,type){const bytes=typeof data==='string'?new TextEncoder().encode(data):data instanceof Uint8Array?data:new Uint8Array(data);N.saveFile(name,type||'application/octet-stream',toBase64(bytes))};

// Map areas in the phone (MainActivity → MapStore): the page's «Карты» save, list and show them, with or without a board.
function mapReply(t){t=String(t);if(t.startsWith('ERR '))throw Error(L`Карта в телефоне: ${t.slice(4)}`);return t}
window.phoneMaps={
 storages(){return JSON.parse(mapReply(N.mapStorages()))},
 areas(){return JSON.parse(mapReply(N.mapAreas()))},
 // The MMT1 file of a tile (of one area, or of the newest area that has it) or null.
 async tile(z,x,y,area){const r=await netFetch(`/phone-maps/tile?z=${z}&x=${x}&y=${y}${area?'&area='+encodeURIComponent(area):''}`);return r.ok?new Uint8Array(await r.arrayBuffer()):null},
 async save(storage,manifest,count,get,progress){const id=mapReply(N.mapBegin(storage,JSON.stringify(manifest)));
  try{for(let i=0;i<count;i++){const r=await get(i);mapReply(N.mapTile(id,r.z,r.x,r.y,toBase64(r.data)));progress(i+1,count)}return JSON.parse(mapReply(N.mapFinish(id)))}
  catch(e){N.mapDelete(id);throw e}},
 remove(id){mapReply(N.mapDelete(id))},
 tiles(id){return JSON.parse(mapReply(N.mapTiles(id)))}};

// Map upload over Bluetooth: about 2 KB/s, so a large package or phone area asks once more.
function bleSlow(bytes){if(H.state.kind!=='ble'||bytes<=300000||Date.now()-H.armed<=8000)return false;H.armed=Date.now();notify(L`По Bluetooth ${(bytes/1048576).toFixed(1)} МБ займут около ${Math.ceil(bytes/2048/60)} мин; по USB или Wi-Fi намного быстрее. Нажмите ещё раз, чтобы начать`,'warn');return true}
const pageUpload=window.uploadMap,pageToSd=window.phoneToSd;
window.uploadMap=function(){const f=$('mapFile').files[0];if(f&&$('uploadDest').value==='sd'&&bleSlow(f.size))return;return pageUpload()};
window.phoneToSd=function(id){const a=phoneAreas.find(x=>x.id===id);if(a&&bleSlow(a.bytes||0))return;return pageToSd(id)};
$('uploadMap').onclick=window.uploadMap;
$('saveBuilder').hidden=true; // the app itself prepares maps: no need to save the page
$('uploader').querySelector('p').textContent=L('Выберите файл .mmmap: карта сохранится в телефоне или передастся на SD устройства по текущему подключению. Интернет для этого не нужен.');
$('builder').querySelector('p').textContent=L('Нужен интернет на телефоне. Карта сохранится в телефоне и будет работать без интернета с любой платой; на SD устройства — и на экране M9.');
// Without a board: the phone's maps (and preparing new ones) from the connection screen.
$('standalone').closest('details').querySelector('summary').textContent=L('Карты без устройства');
$('standalone').closest('details').querySelector('p').textContent=L('Карты, сохранённые в телефоне, и подготовка новых. Для подготовки нужен интернет.');
$('standalone').textContent=L('Открыть карты');

// Safety: blocking people, hiding offensive words and reporting. The mesh has no server, so all of it works on this
// device: request() drops what a blocked person sent and masks the words before the page sees them. The settings travel
// with the notification settings (setAlerts), and the app applies the same rules in the background (Alerts.kt, alerts.js).
const CONTACT='manymesh@cooney-email.com',PRIVACY='https://github.com/looneyr8/meshmesh/blob/main/docs/en/privacy.md',RULES=1;
// Slurs and the strongest abuse only; "*" stands for any ending. More words are the person's own choice (alerts.badWords).
const BAD=['fuck*','motherfuck*','cunt*','nigger*','nigga*','faggot*','retarded','kikes','whore*','slut','sluts','bitch*','asshole*','cocksucker*','dickhead*','twat','twats','wanker*',
 'puta','putas','maricon*','maricón*','cabron*','cabrón*','gilipollas','caralho','viado*','buceta*','encule*','enculé*','salope*','connard*','pute','putes','fotze*','hurensohn*','wichser*','arschloch*','schlampe*',
 'puttana','puttane','frocio','vaffanculo','stronzo','stronzi','kurwa','kurwy','chuj*','jebać','jebany','orospu*','siktir*','kontol*','memek','ngentot*',
 'хуй*','хуё*','хуе*','пизд*','ебат*','ебан*','ёбан*','бляд*','пидор*','пидар*','підор*','操你妈','傻逼','くたばれ','씨발','병신','개새끼','شرموطة','قحبة'];
const LOOKS={a:'[a@4]',e:'[e3]',i:'[i1!]',o:'[o0]',s:'[s$5]'},UNSPACED=/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
/** The pattern of the hidden words as text, for the page and the app alike (no look-behind: iOS 16.0 lacks it). */
function maskSource(){if(alerts.filter===false)return'';
 const part=w=>{const any=w.endsWith('*');return [...(any?w.slice(0,-1):w)].map(c=>LOOKS[c]?LOOKS[c]+'+':/\s/.test(c)?'\\s+':/\p{L}/u.test(c)?c+'+':/[\\^$.*+?()[\]{}|]/.test(c)?'\\'+c:c).join('')+(any?'\\p{L}*':'')};
 const words=[...new Set([...BAD,...(alerts.badWords||[])].map(w=>String(w).trim().toLowerCase()).filter(w=>w&&w!=='*'))],glued=words.filter(w=>UNSPACED.test(w)).map(part);
 return `(^|[^\\p{L}\\p{N}])(?:${words.filter(w=>!UNSPACED.test(w)).map(part).join('|')})(?![\\p{L}\\p{N}])`+(glued.length?'|'+glued.join('|'):'')}
let maskRx=null;
function saveSafety(){alerts.mask=maskSource();maskRx=alerts.mask?new RegExp(alerts.mask,'giu'):null;saveAlerts()}
function mask(t){return maskRx&&t?String(t).replace(maskRx,(m,sep)=>(sep||'')+'*'.repeat([...m].length-[...(sep||'')].length)):t}
const sameName=(a,b)=>!!a&&!!b&&a.trim().toLowerCase()===b.trim().toLowerCase();
// A blocked person: {ids,name}, or {room,name} for an author in a room, whose posts carry the room's ID. In channels
// only the name tells people apart.
function isHidden(m){return !m.outgoing&&(alerts.blocked||[]).some(b=>b.room?m.source===b.room&&sameName(m.name,b.name):b.ids.includes(m.source)||isChan(dest(m))&&sameName(m.name,b.name))}
const blockedId=id=>(alerts.blocked||[]).find(b=>!b.room&&b.ids.includes(id));
const pageRequest=window.request;
window.request=async function(path,data){const r=await pageRequest(path,data);if(data!==undefined||!r||typeof r!=='object')return r;
 const clean=m=>{const name=mask(m.name),text=mask(m.text);return name===m.name&&text===m.text?m:{...m,name,...m.text===undefined?{}:{text},raw:{name:m.name,text:m.text}}};
 if(path==='/api/messages')return r.filter(m=>!isHidden(m)).map(m=>m.outgoing?m:clean(m));
 if(path==='/api/nodes')return r.map(clean);
 if((path==='/api/chess'||path==='/api/duel')&&r.games)r.games=r.games.filter(g=>!blockedId(g.peer)).map(clean);
 return r};
const realName=x=>x.raw?.name||x.name||x.id||x.source;
function block(who){const {name,room,id}=who;let b;
 if(room)b={room,name};
 else{const twins=peers.filter(p=>sameName(realName(p),name));b={ids:[...new Set([id,...(twins.length===1?[twins[0].id]:[])])],name}}
 alerts.blocked=[...(alerts.blocked||[]),b];saveSafety();history=history.filter(m=>!isHidden(m));$('messages').dataset.fingerprint='';render();refreshSoon();
 notify(L`Заблокировано: ${mask(name)}. Отменить можно в настройках, «Безопасность»`,'ok')}
function unblock(b){alerts.blocked=(alerts.blocked||[]).filter(x=>x!==b);saveSafety();refreshSoon();render()}

let sheetEl=null,sheetMust=false,sheetFor=null;
function closeSheet(){sheetEl?.remove();sheetEl=null;sheetMust=false}
function openSheet(html,must){closeSheet();sheetMust=!!must;sheetEl=document.createElement('div');sheetEl.className='hsheet';
 sheetEl.innerHTML=`<div class="card" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;document.body.append(sheetEl);sheetEl.firstChild.focus()}
const legal=()=>`<a href="${PRIVACY}" target="_blank" rel="noopener">${L`Политика конфиденциальности`}</a>`;
function rulesSheet(must){openSheet(`<h2>${L`Правила общения`}</h2><p>${L`MeshMesh показывает сообщения других людей, переданные по радио. Пользуясь приложением, вы соглашаетесь:`}</p><ul><li>${L`не отправлять угрозы, травлю, разжигание ненависти, сексуальные и незаконные материалы: мы не терпим ни их, ни тех, кто их рассылает;`}</li><li>${L`соблюдать правила радиосвязи своей страны.`}</li></ul>
 <p>${L`Кнопка ⋯ у сообщения блокирует его автора или отправляет нам жалобу. Мы читаем каждую.`}</p><p class="small muted">${L`Сервера нет: сообщения идут от платы к плате, и удалить их у других нельзя. Блокировка и фильтр слов скрывают их в этом приложении.`}</p><p class="small">${legal()}</p><div class="btns">${must?`<button class="btn primary" data-safe="agree">${L`Согласен`}</button>`:`<button class="btn" data-safe="close">${L`Закрыть`}</button>`}</div>`,must)}
/** What the sheet is about: a message, or a node by its ID. */
function menuFor(m,p){sheetFor=m?{m,name:realName(m),id:m.source,room:!isChan(dest(m))&&peer(m.source)?.type===3?m.source:''}:{p,name:realName(p),id:p.id,room:''};
 const already=!m&&blockedId(p.id);
 openSheet(`<h2>${esc(mask(sheetFor.name))}</h2>${m?`<p class="hquote">${esc(cutBytes(m.text,160))}</p>`:''}<div class="hacts"><button class="btn" data-safe="report">${L`Пожаловаться`}</button>${already?`<button class="btn" data-safe="unblock">${L`Разблокировать`}</button>`:`<button class="btn danger" data-safe="block">${L`Заблокировать`}</button>`}<button class="btn" data-safe="close">${L`Отмена`}</button></div>`)}
function reportText(){const {m,p,name,id}=sheetFor,at=m?new Date(m.time*1000):null;
 return [`Report from MeshMesh ${N.version()}`,`From: ${name} (${id})`,...(m?[`Where: ${isChan(dest(m))?'channel '+nodeName(dest(m)):'direct message'}`,`When: ${m.time>1600000000?at.toISOString():'unknown'}`,'','Message:',m.raw?.text||m.text]:[`Node type: ${p.type}`]),'','What is wrong with it:',''].join('\n')}
function reportSheet(){const text=reportText();
 openSheet(`<h2>${L`Пожаловаться`}</h2><p>${L`Жалоба уйдёт письмом разработчику приложения: ${CONTACT}. В ней имя отправителя, его ID и текст сообщения.`}</p><pre class="hquote" dir="auto">${esc(text)}</pre><div class="hacts"><a class="btn primary" target="_blank" href="mailto:${CONTACT}?subject=${encodeURIComponent('Report: MeshMesh')}&body=${encodeURIComponent(text)}">${L`Отправить письмом`}</a><button class="btn" data-safe="copy">${L`Скопировать текст`}</button>${sheetFor.p&&blockedId(sheetFor.id)?'':`<button class="btn danger" data-safe="block">${L`Заблокировать`}</button>`}<button class="btn" data-safe="close">${L`Закрыть`}</button></div>`)}
document.addEventListener('click',e=>{if(sheetEl&&e.target===sheetEl&&!sheetMust){closeSheet();return}
 const t=e.target.closest('[data-safe]');if(!t)return;e.preventDefault();e.stopPropagation();const a=t.dataset.safe;
 if(a==='agree'){try{localStorage.setItem('mm-rules',RULES)}catch{}closeSheet()}
 else if(a==='close')closeSheet();
 else if(a==='rules')rulesSheet(false);
 else if(a==='menu'){const m=chatRows[t.dataset.i];if(m)menuFor(m)}
 else if(a==='msg'){const m=history.find(x=>msgKey(x)===param);if(m)menuFor(m)}
 else if(a==='node'){const p=peer(param);if(p)menuFor(null,p)}
 else if(a==='report')reportSheet();
 else if(a==='copy')copyText(reportText(),L('Текст скопирован'));
 else if(a==='block'){const who=sheetFor;closeSheet();block(who)}
 else if(a==='unblock'){const b=t.dataset.b!==undefined?alerts.blocked[t.dataset.b]:blockedId(sheetFor.id);closeSheet();if(b)unblock(b)}
 else if(a==='filter'){alerts.filter=alerts.filter===false;saveSafety();refreshSoon();renderSafety()}},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheetEl&&!sheetMust)closeSheet()});
document.addEventListener('change',e=>{if(e.target.id!=='badWords')return;alerts.badWords=e.target.value.split(',').map(w=>w.trim()).filter(Boolean).slice(0,50);saveSafety();refreshSoon()});
const hostBack=MeshHost.back;
MeshHost.back=function(){if(sheetEl){if(sheetMust)return false;closeSheet();return true}return hostBack()};
// Offensive words are not sent either while the filter is on.
const pageSend=window.send;
window.send=function(){if(maskRx&&mask($('text').value)!==$('text').value){notify(L('В сообщении есть оскорбительные слова: измените текст. Фильтр выключается в настройках, «Безопасность»'),'warn');return}return pageSend()};
const pageRenderChat=window.renderChat,pageRenderMsg=window.renderMsg,pageRenderNode=window.renderNode,pageRender=window.render;
window.renderChat=function(){pageRenderChat();
 for(const b of $('messages').querySelectorAll('.bubble[data-i]:not(.out)')){const meta=b.querySelector('.meta');if(meta&&!meta.querySelector('[data-safe]'))meta.insertAdjacentHTML('beforeend',`<button type="button" class="hmore" data-safe="menu" data-i="${b.dataset.i}" aria-label="${L('Пожаловаться или заблокировать')}" title="${L('Пожаловаться или заблокировать')}">⋯</button>`)}};
const safeButton=what=>`<button class="btn" data-safe="${what}" style="width:100%;margin-top:12px">${L`Пожаловаться или заблокировать`}</button>`;
window.renderMsg=function(){pageRenderMsg();const m=history.find(x=>msgKey(x)===param);setHtml(hostBox('msgSafe','msgCard','afterend'),m&&!m.outgoing?safeButton('msg'):'')};
window.renderNode=function(){pageRenderNode();const p=peer(param),b=p&&blockedId(p.id);setHtml(hostBox('nodeSafe','nodeCard','afterend'),!p?'':b?`<button class="btn" data-safe="unblock" data-b="${alerts.blocked.indexOf(b)}" style="width:100%;margin-top:12px">${L`Разблокировать`}</button>`:safeButton('node'))};
// Its own page under «Настройки».
PAGES.safety=[L('Безопасность'),'settings'];
$('p-settings').insertAdjacentHTML('afterend','<section class="page" id="p-safety" hidden></section>');
window.render=function(){pageRender();if(route==='safety'&&auth)renderSafety()};
function safetyRow(){return `<div class="list"><button class="row" data-go="safety"><span class="icbox" style="width:34px;height:34px;border-radius:8px;background:var(--card);display:grid;place-items:center;font-size:18px;flex:none">${ic('lock','info')}</span><span class="main"><b>${L`Безопасность`}</b><small>${L`Блокировка, фильтр слов, правила, конфиденциальность`}</small></span><span class="go">${ic('next')}</span></button></div>`}
function renderSafety(){const v=$('p-safety');if(document.activeElement?.id==='badWords')return;const on=alerts.filter!==false,list=alerts.blocked||[];
 setHtml(v,`<div class="card" style="padding:4px 0"><div class="set"><span class="name">${L`Скрывать оскорбительные слова`}<small>${L`Звёздочки вместо них в сообщениях, именах и уведомлениях; отправить их тоже нельзя`}</small></span><button type="button" class="sw${on?' on':''}" data-safe="filter" role="switch" aria-checked="${on}" aria-label="${L`Скрывать оскорбительные слова`}"></button></div></div>
 ${on?`<div class="card pad" style="margin-top:10px"><label class="field" style="margin-top:0">${L`Скрывать также эти слова`}<input id="badWords" placeholder="${L('Слова через запятую')}" value="${esc((alerts.badWords||[]).join(', '))}" autocomplete="off" autocapitalize="none"></label></div>`:''}
 <h3>${L`Заблокированные`}</h3><div class="card" style="padding:4px 0">${list.length?list.map((b,i)=>`<div class="set"><span class="name">${esc(mask(b.name||b.ids?.[0]||''))}<small class="mono">${esc(b.room||b.ids[0])}</small></span><button class="btn" data-safe="unblock" data-b="${i}">${L`Разблокировать`}</button></div>`).join(''):`<div class="hempty">${L`Никто не заблокирован. Кнопка ⋯ у сообщения блокирует его автора.`}</div>`}</div>
 <p class="small faint" style="margin:10px 4px">${L`Блокировка действует в этом приложении. На экране платы сообщения остаются.`}</p>
 <div class="hacts"><button class="btn" data-safe="rules">${L`Правила общения`}</button><a class="btn" href="${PRIVACY}" target="_blank" rel="noopener">${L`Политика конфиденциальности`}</a><a class="btn" href="mailto:${CONTACT}" target="_blank">${L`Написать нам`}: ${CONTACT}</a></div>`)}
saveSafety();
let agreed=0;try{agreed=+localStorage.getItem('mm-rules')||0}catch{}
if(agreed<RULES)rulesSheet(true);

H.upd=JSON.parse(N.updateInfo());
H.prefs=JSON.parse(N.prefs());const last=H.prefs.last;
H.tab=last&&KIND[last.kind]&&last.kind!=='tcp'?last.kind:CABLE?'usb':'ble';
loginHud();renderPanel();N.scan('usb');if(H.tab!=='usb'&&H.tab==='ble'&&last)H.done.ble=false;
const s=JSON.parse(N.state());if(s.state!=='idle')MeshHost.state(s);
for(const v of document.querySelectorAll('.version'))v.textContent=N.version();
})();
