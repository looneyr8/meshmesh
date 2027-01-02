// "Set up a custom board": the parts and pins of an own ESP32-S3 design, checked on the board and saved in its settings
// (lib/pinsetup.js, src/PinSetup.cpp; docs/en/custom-board.md). In English only for now.
(()=>{'use strict';
const R=globalThis.PinRules,N=window.MeshNative,BOARD='esp32s3_custom';
const LEFT=[4,5,6,7,15,16,17,18,8,19,20],BOTTOM=[3,46,9,10,11,12,13,14,21,47,48,45],RIGHT=[1,2,43,44,42,41,40,39,38,37,36,35,0];
const COLOR={radio:'#1fc2ae',screen:'#6fb0ff',gps:'#b9a2ff',other:'#e9b13b'};
const GROUPS=[['radio','LoRa radio',['sck','miso','mosi','nss','reset','busy','irq','dio1','rxen']],['screen','Screen',['tclk','tdat','tres','tdc','tcs','sda','scl','ores']],['gps','GPS',['grx','gtx']],['other','Button, battery and light',['button','battery','led']]];
// [name, short name on the chip, note]
const NAME={sck:['SCK','SCK','Clock'],miso:['MISO','MISO','Data from the radio'],mosi:['MOSI','MOSI','Data to the radio'],nss:['NSS','NSS','Chip select'],reset:['RESET','RST',''],busy:['BUSY','BUSY',''],
 irq:['DIO1','DIO1','Packet signal'],dio1:['DIO1','DIO1','Not needed by the firmware'],rxen:['RXEN','RXEN','Only if the module has this pin. Its TXEN goes to the module’s own DIO2'],
 tclk:['SCL','SCL','Clock'],tdat:['SDA','SDA','Data'],tres:['RES','RES','Reset'],tdc:['D/C','D/C',''],tcs:['CS','CS','Chip select'],sda:['SDA','SDA','Data'],scl:['SCL','SCL','Clock'],ores:['RES','RES','Only if the screen has this pin'],
 grx:['GPS TX','GPS TX','The GPS talks, the node listens'],gtx:['GPS RX','GPS RX','Optional'],button:['Button','Button','To ground. BOOT is GPIO 0'],battery:['Battery voltage','Battery','Through a divider, GPIO 1 to 10'],led:['Light','Light','Optional']};
const EXAMPLES={xc4392:['Jaycar XC4392 and XC3726',{radio:'sx1276',screen:'ssd1351',gps:'nmea',region:'au',pins:{sck:12,miso:13,mosi:11,nss:10,reset:21,irq:14,dio1:15,tclk:9,tdat:8,tres:7,tdc:6,tcs:5,grx:18,gtx:17,button:0}}],
 xiao:['Seeed XIAO ESP32S3 with Wio-SX1262',{radio:'sx1262',tcxo:1.8,screen:'none',gps:'none',region:'au',pins:{sck:7,miso:8,mosi:9,nss:41,reset:42,busy:40,irq:39,rxen:38,button:21,led:48}}]};
const PARTS={radio:[['none','No radio yet'],['sx1276','SX1276: RFM95W, Jaycar XC4392'],['sx1262','SX1262: Ebyte E22-900M22S, Wio-SX1262']],
 screen:[['none','No screen'],['ssd1306','SSD1306, 128 x 64 (0.96 inch, I2C)'],['sh1106','SH1106, 128 x 64 (1.3 inch, I2C)'],['ssd1351','SSD1351, 128 x 128 colour (Jaycar XC3726)']],
 gps:[['none','No GPS'],['nmea','Serial GPS: NEO-6M, NEO-7M, L76K and similar']],region:[['none','Choose a region'],['au','Australia (915 to 928 MHz)'],['eu','Europe (863 to 870 MHz)']]};
const fresh=()=>({radio:'none',screen:'none',gps:'none',region:'none',tcxo:1.8,divider:2,led_low:false,pins:{}});
const S={step:0,l:fresh(),octal:true,sel:'sck',ports:[],port:'',found:null,busy:'',percent:null,say:null,armed:false,checks:null,touched:false};
let dlg=null,poll=0;

// The program answers by number.
const waiting=new Map();let seq=0;
const ask=(action,arg)=>new Promise((ok,no)=>{const id=++seq;waiting.set(id,{ok,no});N.pins(id,action,arg??null)});
window.MeshPins={
 done(id,r){const w=waiting.get(id);waiting.delete(id);if(w)r.error?w.no(Error(r.error)):w.ok(r.value)},
 progress(text,percent){S.busy=text;S.percent=percent;const b=dlg?.querySelector('[data-busy]');if(b){b.querySelector('span').textContent=text;const p=b.querySelector('progress');p.hidden=percent==null;if(percent!=null)p.value=percent/100}},
 open};

const label=s=>s==='irq'&&S.l.radio==='sx1276'?'DIO0':NAME[s][0],tag=s=>s==='irq'&&S.l.radio==='sx1276'?'DIO0':NAME[s][1];
const faults=()=>R.problems(S.l,S.octal,label);
const option=(v,t,now)=>`<option value="${v}"${String(v)===String(now)?' selected':''}>${esc(t)}</option>`;
const pick=(key,title)=>`<label class="field">${title}<select data-pick="${key}">${PARTS[key].map(([v,t])=>option(v,t,S.l[key])).join('')}</select></label>`;
const off=()=>S.busy?' disabled':'';
const custom=()=>S.found?.kind==='custom';
const trying=()=>custom()&&S.found.setup==='trial';

function boardBox(){
 const f=S.found,name=S.ports.find(p=>p.id===S.port)?.name||'';
 let h=`<label class="field">Board on USB<select data-port${off()}>${option('',S.ports.length?'Choose the board':'No board connected',S.port)}${S.ports.map(p=>option(esc(p.id),p.name,S.port)).join('')}</select></label>`;
 if(!S.port)return h+`<p class="note">You can plan without a board, for example before you order a PCB. To work with a board, use its own USB socket (GPIO 19 and 20), not a USB to serial converter.</p>`;
 if(!f)return h;
 const mem=f.chip?[f.chip.flash&&`${f.chip.flash} MB flash`,f.chip.psram?`${f.chip.psram} MB PSRAM`:''].filter(Boolean).join(', '):f.kind==='custom'?`${Math.round(f.flash/1048576)} MB or more flash, ${f.octal?'octal PSRAM':'no octal PSRAM'}`:'';
 const box=(title,text,more='')=>h+`<div class="box"><div><b>${title}</b><span class="note">${text}</span></div>${more}</div>`;
 const install=(text,quiet)=>`<button class="btn ${S.armed?'danger armed':quiet?'':'primary'}" data-do="install"${off()}>${S.armed?'Click again to install':text}</button>`;
 if(f.kind==='custom')return box(`Manymesh ${esc(f.version)} for custom boards`,`${mem?esc(mem)+'. ':''}${f.setup==='unset'?'Its pins are not set up yet.':f.setup==='safe'?'It started with every part switched off, because it could not start three times in a row. Correct the pins, or try them again.':f.setup==='trial'?'It is trying new pins right now.':f.radio_ready?'Its radio is working.':f.layout&&f.layout.radio!=='none'?'Its radio does not answer. Check the pins.':'It is running without a radio.'}`,
  `<div class="btns">${f.layout?`<button class="btn" data-do="take"${off()}>Show its pins</button>`:''}${f.setup==='safe'?`<button class="btn" data-do="again"${off()}>Use its pins again</button>`:''}${install('Install the firmware again',true)}</div>`);
 if(f.kind==='other')return box(esc(f.name?`This board runs ${f.name}${f.version?' '+f.version:''}`:'This board runs other firmware'),'Installing replaces that firmware with the one for custom boards. A ready-made board works best with its own firmware.',install('Replace it with Manymesh for custom boards'));
 return box(`${esc(name)} does not answer`,f.native?'That is normal for a new board. Installing replaces whatever is on it now.':'This looks like a USB to serial converter. You can install through it, but the pins are set up over the board’s own USB socket (GPIO 19 and 20).',install('Install Manymesh for custom boards'))}

function stepBoard(){return `<div class="cols"><section><h2>Your board</h2>${boardBox()}
 <label class="field">ESP32-S3 module<select data-octal${custom()?' disabled':''}>${option(1,'With octal PSRAM (N8R8, N16R8, XIAO)',S.octal?1:0)}${option(0,'No PSRAM or 2 MB (N8, N16, N8R2, N16R2)',S.octal?1:0)}</select></label>
 ${pick('region','Where will you use it?')}<p class="note">The radio module must be made for the same band. With a board of your own, you are the one responsible for keeping to your country’s radio rules.</p></section>
 <section><h2>Parts on it</h2><label class="field">Start from an example<select data-example>${option('','Choose','')}${Object.entries(EXAMPLES).map(([k,[t]])=>option(k,t,'')).join('')}</select></label>
 ${pick('radio','LoRa radio')}${S.l.radio==='sx1262'?`<label class="field">Radio clock (from the module’s datasheet)<select data-tcxo>${R.TCXO.map(v=>option(v,v?`TCXO at ${v.toFixed(1)} V`:'Plain crystal',S.l.tcxo)).join('')}</select></label>`:''}
 ${pick('screen','Screen')}${pick('gps','GPS')}<p class="note">A part that is not in these lists needs new firmware first.</p>
 <div class="btns"><button class="btn" data-do="load">Open a layout file</button><button class="btn soft" data-step="1">Next: choose pins</button></div></section></div>`}

function stepPins(){
 const bad=faults(),count=Object.keys(bad).length,used={};
 for(const [g,,list] of GROUPS)for(const s of list)if(R.need(S.l,s)&&S.l.pins[s]!=null)(used[S.l.pins[s]]=used[S.l.pins[s]]||[]).push([s,g]);
 if(!R.need(S.l,S.sel))S.sel=R.SIGNALS.find(s=>R.need(S.l,s))||'button';
 const gpio=n=>{const t=R.taken(n,S.octal),u=used[n]||[],c=R.care(n,S.octal),no=R.refuses(n,S.sel,S.octal);
  const words=t?`needed for ${t}`:u.length?u.map(([s])=>label(s)).join(' and '):'free';
  return `<button class="gpio${u.length>1?' clash':u.length?' on':''}${S.l.pins[S.sel]===n?' sel':''}" style="--c:${u.length?COLOR[u[0][1]]:'var(--line)'}" data-gpio="${n}"${t?' disabled':''} aria-label="GPIO ${n}: ${words}${c&&!t?`. Take care: ${c}`:''}" title="GPIO ${n}: ${words}${c&&!t?`. Take care: ${c}`:no&&!t?`. ${no}`:''}"><b>${n}</b><span>${t?'–':u.length>1?'Clash':u.length?tag(u[0][0]):n===0?'BOOT':c?'Care':''}</span></button>`};
 const row=s=>{const n=S.l.pins[s],why=bad[s],c=n!=null&&!why?R.care(n,S.octal):'';
  return `<div class="sig${s===S.sel?' sel':''}"><button data-sig="${s}" aria-pressed="${s===S.sel}"><b>${label(s)}</b><small${why?' class="bad"':''}>${esc(why||(c?`Take care: ${c}`:NAME[s][2]))}</small></button><select data-pin="${s}" aria-label="Pin for ${label(s)}">${option('',R.need(S.l,s)==='needed'?'Choose':'Not used',n??'')}${R.PINS.filter(p=>!R.refuses(p,s,S.octal)||p===n).map(p=>option(p,`GPIO ${p}${used[p]&&!used[p].some(([x])=>x===s)?' (in use)':''}`,n??'')).join('')}</select></div>`};
 const extra=key=>key!=='other'?'':(S.l.pins.battery!=null?`<div class="sig"><button tabindex="-1"><b>Battery divider</b><small>Battery volts for each volt at the pin. Two equal resistors: 2</small></button><input type="number" min="1" max="20" step="0.01" value="${S.l.divider}" data-divider aria-label="Battery divider"></div>`:'')+(S.l.pins.led!=null?`<div class="sig"><button tabindex="-1"><b>The light is on when the pin is</b></button><select data-led aria-label="Light is on when the pin is">${option(0,'High',S.l.led_low?1:0)}${option(1,'Low',S.l.led_low?1:0)}</select></div>`:'');
 return `<div class="btns"><button class="btn" data-do="fill">Fill the gaps for me</button><button class="btn" data-do="clear">Clear all</button><button class="btn" data-do="save">Save the layout as a file</button></div>
 <div role="status" class="say${count?' bad':''}">${count===0?'No clashes. Every part has its pins.':count===1?`1 thing to fix. ${label(Object.keys(bad)[0])}: ${esc(Object.values(bad)[0])}`:`${count} things to fix. They are marked in the list.`}</div>
 <div class="cols"><section class="wide"><h2>Choosing a pin for ${label(S.sel)}</h2><div class="map"><div><div class="sides"><div class="side">${LEFT.map(gpio).join('')}</div>
 <div class="chip"><svg viewBox="0 0 160 46" width="160" height="46" aria-hidden="true"><path d="M8 40V8h20v24h20V8h20v24h20V8h20v24h20V8h20v32" fill="none" stroke="#8d99a6" stroke-width="4"/></svg><div><b style="font-size:18px">ESP32-S3</b><p class="note">WROOM-1, seen from above</p></div><p class="note">Click a free pin to use it</p></div>
 <div class="side">${RIGHT.map(gpio).join('')}</div></div><div class="bottom">${BOTTOM.map(gpio).join('')}</div></div></div>
 <p class="note">Dashes mark pins the chip needs for itself. “Care” marks pins that work but have a second job: point at one to read it. GPIO 33 and 34 exist only on some modules and are in the list.</p></section>
 <section>${GROUPS.map(([key,title,list])=>{const rows=list.filter(s=>R.need(S.l,s));return rows.length?`<div><h3 style="color:${COLOR[key]}">${title}</h3>${rows.map(row).join('')}${extra(key)}</div>`:''}).join('')}<button class="btn soft" data-step="2">Next: check and save</button></section></div>`}

// What the board found (src/PinSetup.cpp results()), in words.
function results(){
 const c=S.checks,out=[],add=(state,name,text)=>out.push([state,name,text]);if(!c)return'';
 if(c.radio){const r=c.radio,chip=S.l.radio==='sx1262'?'SX1262':'SX1276',sig=label('irq');
  if(!r.found)add('Problem','Radio',r.error===-2?`No ${chip} answered. Check its power, SCK, MISO, MOSI, NSS and RESET${S.l.radio==='sx1262'?', and BUSY':''}.`:r.error===-706||r.error===-707?`The ${chip} answered but refused a command (${r.error}). The radio clock setting is the usual cause: try the other choice in step 1.`:`The ${chip} did not start${r.error?` (error ${r.error})`:''}. Check its wires and power.`);
  else if(!r.clock)add('Problem','Radio',`The ${chip} answered but did not listen. Check the radio clock setting in step 1.`);
  else if(!r.signal)add('Problem','Radio',`The ${chip} answered, but its packet signal did not arrive. Check the wire on ${sig}.`);
  else if(r.busy===false)add('Problem','Radio','The SX1262 works, but its BUSY signal did not arrive. Check the wire on BUSY.');
  else add('OK','Radio',`The ${chip} answered and its packet signal arrived. Nothing was transmitted.`)}
 if(c.screen)c.screen.found===false?add('Problem','Screen','No screen answered. Check SDA, SCL and power.'):add(c.screen.found?'OK':'Look','Screen',c.screen.found?'The screen answered. It should show the name Manymesh.':'It should show the Manymesh logo now. This kind of screen cannot answer by itself.');
 if(c.gps)c.gps.sentences?add('OK','GPS','The GPS is sending. A position can take some minutes outdoors.'):add('Waiting','GPS',c.gps.bytes?'Something is arriving, but it is not readable yet. Give it up to 20 seconds.':'Nothing heard yet. Give it up to 20 seconds, then check GPS TX and power.');
 if(c.button)c.button.presses?add('OK','Button',`Pressed ${c.button.presses} ${c.button.presses===1?'time':'times'}.`):add(c.button.down?'Problem':'Press it','Button',c.button.down?'The button looks pressed all the time. Check its wire.':'Press the button once to check it.');
 if(c.battery_mv!=null)add('Look','Battery',`The board reads ${(c.battery_mv/1000).toFixed(2)} V. Compare it with a meter.`);
 if(S.l.pins.led!=null)add('Look','Light','It should be blinking once a second.');
 if(!out.length)add('OK','No parts to check','This layout has no radio, screen, GPS or button.');
 const ink={OK:'#4cc26b',Problem:'#ff9d97'};
 return out.map(([state,name,text])=>`<div class="check"><b style="color:${ink[state]||'#e9b13b'}">${state}</b><div><b>${name}</b><small>${esc(text)}</small></div></div>`).join('')}
const failing=()=>!!S.checks?.radio&&!(S.checks.radio.found&&S.checks.radio.clock&&S.checks.radio.signal&&S.checks.radio.busy!==false);

function stepCheck(){
 const bad=Object.keys(faults()).length,region=S.l.radio!=='none'&&S.l.region==='none',ready=custom()&&!bad&&!region;
 const first=bad?`Go back to step 2: ${bad} to fix.`:region?'Choose where you will use the board in step 1.':!S.port?'Connect the board and choose it in step 1.':!custom()?'Install Manymesh for custom boards in step 1.':'';
 const left=trying()?`<p>The board is trying the new pins. Nothing is saved yet: if you press RESET, it goes back to what it had.</p>${results()||'<p>Reading…</p>'}<div class="btns"><button class="btn" data-do="radio"${off()}>Check the radio again</button><button class="btn" data-do="drop"${off()}>Stop and change something</button></div>`
  :`<p>The board restarts and tries the new pins without transmitting and without saving them.</p>${first?`<div class="say warn">${first}</div>`:''}<button class="btn primary" data-do="try"${ready&&!S.busy?'':' disabled'}>Try these pins</button>`;
 return `<div class="cols"><section class="wide"><h2>Check the wiring</h2>${left}</section><section><h2>Save</h2>
 <p>Connect the antenna before you save. After that the board joins the mesh and may transmit, and a radio without its antenna can be damaged.</p>
 <button class="btn primary" data-do="keep"${trying()&&!S.busy?'':' disabled'}>${failing()?'Save anyway':'Save these pins'}</button>${trying()?'':'<p class="note">Try the pins first.</p>'}
 <button class="btn" data-do="save">Save the layout as a file</button>${custom()&&S.found.earlier?`<button class="btn" data-do="back"${off()}>Go back to the last working pins</button>`:''}
 <p class="note">If the board cannot start three times in a row, it starts with every part switched off. USB still works then, so you can correct the pins here. Pressing RESET three times quickly does the same.</p></section></div>`}

function render(){
 if(!dlg)return;
 const a=document.activeElement,key=a&&dlg.contains(a)?['data-pick','data-port','data-octal','data-example','data-tcxo','data-gpio','data-sig','data-pin','data-divider','data-led','data-do','data-step','data-close'].map(k=>a.hasAttribute(k)&&`[${k}="${CSS.escape(a.getAttribute(k))}"]`).find(Boolean):null,top=dlg.scrollTop;
 dlg.innerHTML=`<header><h1>Set up a custom board</h1><button class="btn" data-close${off()}>Close</button></header><main><nav class="steps" aria-label="Steps">${['1. Board and parts','2. Pins','3. Check and save'].map((t,i)=>`<button class="btn" data-step="${i}"${S.step===i?' aria-current="step"':''}>${t}</button>`).join('')}</nav>
 ${S.busy?`<div class="box" data-busy role="status"><span>${esc(S.busy)}</span><progress max="1"${S.percent==null?' hidden':` value="${S.percent/100}"`}></progress></div>`:''}${S.say?`<div class="say ${S.say[1]}" role="status">${esc(S.say[0])}</div>`:''}
 ${[stepBoard,stepPins,stepCheck][S.step]()}</main>`;
 dlg.scrollTop=top;if(key)dlg.querySelector(key)?.focus({preventScroll:true})}

const say=(text,tone='')=>{S.say=text?[text,tone]:null};
async function work(text,what){
 if(S.busy)return;S.busy=text;S.percent=null;S.armed=false;say('');render();
 try{await what()}catch(e){say(e.message,'bad')}S.busy='';S.percent=null;render()}
function found(f){S.found=f;S.checks=null;if(f.kind==='custom')S.octal=!!f.octal;else if(f.chip)S.octal=f.chip.psram>=8;
 if(f.layout&&!S.touched)take(f.layout)}
function take(o){S.l=R.parse(o)}
async function ports(){const was=S.ports.map(p=>p.id).join();try{S.ports=await ask('ports')}catch{return}
 if(S.port&&!S.busy&&!S.ports.some(p=>p.id===S.port)){S.port='';S.found=null;S.checks=null;render()}else if(was!==S.ports.map(p=>p.id).join()&&S.step===0&&!S.busy)render()}
async function tick(){
 if(!dlg)return;if(!S.busy){
  if(trying()&&S.step===2){try{const c=JSON.parse(await ask('send','pins check'));if(!S.busy&&JSON.stringify(c)!==JSON.stringify(S.checks)){const same=S.checks&&JSON.stringify({...c,left:0})===JSON.stringify({...S.checks,left:0});S.checks=c;if(!same)render()}}catch{/* the next one tells */}}
  else await ports()}
 clearTimeout(poll);poll=setTimeout(tick,1500)}

const text=()=>JSON.stringify(R.layout(S.l));
const DO={
 install(){if(!S.armed){S.armed=true;render();return}return work('Installing',async()=>{const f=await ask('install');found(f);f.kind==='custom'?say(`Manymesh ${f.version} is installed. Now choose the parts and pins.`):say(f.native?'Installed, but the board does not answer yet. Press its RESET button, then choose it again.':'Installed. Now move the cable to the board’s own USB socket and choose it again.','warn')})},
 take(){take(S.found.layout);S.touched=false;say('These are the board’s own pins.');render()},
 fill(){S.l.pins=R.fill(S.l,S.octal);S.touched=true;render()},
 clear(){S.l.pins={};S.touched=true;render()},
 save(){const bytes=new TextEncoder().encode(JSON.stringify(R.layout(S.l),null,1));N.saveFile('manymesh-pins.json','application/json',btoa(String.fromCharCode(...bytes)))},
 load(){const i=document.createElement('input');i.type='file';i.accept='.json,application/json';i.onchange=async()=>{const f=i.files[0];if(!f)return;
  try{if(f.size>10000)throw Error('This file is not a pin layout.');let o;try{o=JSON.parse(await f.text())}catch{throw Error('This file is not a pin layout.')}take(o);S.touched=true;say('The layout is open. Look through the pins before you use them.')}catch(e){say(e.message,'bad')}render()};i.click()},
 try:()=>work('The board restarts with the new pins…',async()=>{found(await ask('apply','pins try '+text()));if(!trying())say('The board came back without trying the pins. Try again.','bad')}),
 radio:()=>work('Checking the radio…',async()=>{S.checks=JSON.parse(await ask('send','pins radio'))}),
 drop:()=>work('The board goes back to its saved pins…',async()=>{const keep=S.l;S.touched=true;found(await ask('apply','pins drop'));S.l=keep;S.step=1}),
 keep:()=>work('Saving, and restarting the board…',async()=>{const f=await ask('apply','pins keep');S.touched=false;found(f);f.setup==='running'?say(f.radio_ready||S.l.radio==='none'?'Saved. The board is running with these pins. Close this page to connect to it.':'Saved, but the radio does not answer. Check its pins and wires.',f.radio_ready||S.l.radio==='none'?'':'warn'):f.kind==='silent'?say('The board has not answered since the pins were saved. Wait a moment, press RESET, and choose it again in step 1.','warn'):say('The board did not start with these pins.','bad')}),
 back:()=>work('Going back to the last working pins…',async()=>{S.touched=false;found(await ask('apply','pins back'));say('The board uses the last working pins again.')}),
 again:()=>work('Restarting the board…',async()=>found(await ask('apply','pins again')))};
const look=()=>work('Asking the board…',async()=>{try{found(await ask('look',S.port))}catch(e){S.port='';throw e}});

function click(e){const t=e.target.closest('button');if(!t||t.disabled)return;const d=t.dataset;
 if('close' in d)return close();
 if(!d.do)S.armed=false;
 if(d.step){S.step=Number(d.step);say('');dlg.scrollTop=0;render()}
 else if(d.sig){S.sel=d.sig;render()}
 else if(d.gpio){const n=Number(d.gpio),no=R.refuses(n,S.sel,S.octal);if(no)say(no,'warn');else{S.l.pins[S.sel]=n;S.touched=true;say('')}render()}
 else if(d.do)DO[d.do]()}
function change(e){const t=e.target,d=t.dataset,v=t.value;S.armed=false;
 if('port' in d){S.port=v;S.found=null;S.checks=null;if(v)look();else render();return}
 S.touched=true;
 if(d.pick)S.l[d.pick]=v;else if('tcxo' in d)S.l.tcxo=Number(v);else if('led' in d)S.l.led_low=v==='1';
 else if('octal' in d)S.octal=v==='1';else if('divider' in d){const n=Number(v);if(n>=1&&n<=20)S.l.divider=n;else say('The battery divider is a number from 1 to 20.','warn')}
 else if(d.pin){S.sel=d.pin;if(v==='')delete S.l.pins[d.pin];else S.l.pins[d.pin]=Number(v)}
 else if('example' in d&&EXAMPLES[v]){take(EXAMPLES[v][1]);say('The example is filled in. Check every pin against your own design.')}
 render()}
function open(){if(dlg)return;Object.assign(S,{step:0,ports:[],port:'',found:null,busy:'',say:null,armed:false,checks:null});
 dlg=document.createElement('dialog');dlg.className='pins';dlg.setAttribute('aria-label','Set up a custom board');dlg.addEventListener('click',click);dlg.addEventListener('change',change);
 dlg.addEventListener('cancel',e=>{e.preventDefault();close()});document.body.append(dlg);render();dlg.showModal();tick()}
function close(){if(!dlg||S.busy)return;clearTimeout(poll);const d=dlg,on=custom();
 if(trying()&&!S.leaving){S.leaving=true;say('The new pins are not saved. Close again to leave without saving them.','warn');render();setTimeout(()=>{S.leaving=false},6000);tick();return}
 const end=trying()?ask('apply','pins drop').catch(()=>{}):Promise.resolve();S.leaving=false;dlg=null;d.close();d.remove();end.then(()=>ask('end',on)).catch(e=>notify(e.message,'bad'))}

// The ways in: under the connection screen, and on "Connections" and in the settings of a custom board.
document.getElementById('hostPanel').insertAdjacentHTML('afterend','<button type="button" class="btn" data-pinsetup style="width:100%;margin-top:10px">Set up a custom ESP32-S3 board</button>');
document.addEventListener('click',e=>{if(e.target.closest('[data-pinsetup]'))open()});
const connectPage=window.renderConnect;
window.renderConnect=function(){connectPage();let b=$('pinRow');if(!b){$('connList').insertAdjacentHTML('beforebegin','<div id="pinRow"></div>');b=$('pinRow')}
 const h=status.board===BOARD?`<div class="card conn"><div class="top"><span class="icbox">${ic('bolt','acc')}</span><div><b>Parts and pins</b><small>${status.setup==='unset'?'Not set up yet':status.setup==='safe'?'Switched off after failed starts':'Set up'}. Change them over the USB cable</small></div></div><div class="extra"><div class="btns"><button class="btn soft" data-pinsetup>Set up the pins</button></div></div></div>`:'';
 if(b.innerHTML!==h)b.innerHTML=h};
})();
