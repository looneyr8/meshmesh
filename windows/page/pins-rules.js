// The custom board's pins: include/PinRules.h in JavaScript, for page/pins.js. The firmware checks every layout again.
(()=>{'use strict';
const SIGNALS=['sck','miso','mosi','nss','reset','busy','irq','dio1','rxen','tclk','tdat','tres','tdc','tcs','sda','scl','ores','grx','gtx','button','battery','led'];
const TCXO=[0,1.6,1.7,1.8,2.2,2.4,2.7,3,3.3];
const PINS=[...Array(49).keys()].filter(n=>n<22||n>25);
// 'needed', 'optional' or '' when the chosen parts do not have the signal.
function need(l,s){
 const i2c=l.screen==='ssd1306'||l.screen==='sh1106';
 if(['sck','miso','mosi','nss','reset','irq'].includes(s))return l.radio!=='none'?'needed':'';
 if(s==='busy')return l.radio==='sx1262'?'needed':'';
 if(s==='rxen')return l.radio==='sx1262'?'optional':'';
 if(s==='dio1')return l.radio==='sx1276'?'optional':'';
 if(['tclk','tdat','tres','tdc','tcs'].includes(s))return l.screen==='ssd1351'?'needed':'';
 if(s==='sda'||s==='scl')return i2c?'needed':'';
 if(s==='ores')return i2c?'optional':'';
 if(s==='grx')return l.gps==='nmea'?'needed':'';
 if(s==='gtx')return l.gps==='nmea'?'optional':'';
 return'optional'}
// Why no part may use this GPIO, or ''.
function taken(n,octal){
 if(!Number.isInteger(n)||!PINS.includes(n))return'not on the ESP32-S3';
 if(n===19||n===20)return'the USB port';
 if(n>=26&&n<=32)return'the flash memory';
 if(octal&&n>=33&&n<=37)return'the octal PSRAM';
 if(n===45)return'the flash voltage at start';
 if(n===46)return'the start mode';
 return''}
// Why this signal may not use this GPIO, or ''.
function refuses(n,s,octal){
 const t=taken(n,octal);if(t)return`GPIO ${n} is needed for ${t}`;
 if(n===0&&s!=='button')return'GPIO 0 is the BOOT button';
 if(s==='battery'&&n>10)return'Battery voltage needs GPIO 1 to 10';
 return''}
// Pins that work but have a second job.
function care(n,octal){return{3:'read by the chip at start',43:'serial port output: some boards have a USB converter on it',44:'serial port input: some boards have a USB converter on it',48:'colour light on some DevKitC-1 boards',38:'colour light on some DevKitC-1 boards'}[n]||(!octal&&n>=33&&n<=37?'moves for a moment at every start':'')}
// {signal: what is wrong}; an empty object means the layout can be used. label(signal) names it.
function problems(l,octal,label=s=>s){
 const out={},by={};
 for(const s of SIGNALS){const n=l.pins[s];if(need(l,s)&&n!=null)(by[n]=by[n]||[]).push(s)}
 for(const s of SIGNALS){const w=need(l,s),n=l.pins[s];if(!w)continue;
  if(n==null){if(w==='needed')out[s]='Choose a pin';continue}
  const why=refuses(n,s,octal);if(why)out[s]=why;else if(by[n].length>1)out[s]=`GPIO ${n} is also used by ${by[n].filter(x=>x!==s).map(label).join(', ')}`}
 return out}
// What is sent to the board and saved in a file: only the chosen parts' pins.
function layout(l){
 const pins={};for(const s of SIGNALS)if(need(l,s)&&l.pins[s]!=null)pins[s]=l.pins[s];
 return{v:1,radio:l.radio,screen:l.screen,gps:l.gps,region:l.region,tcxo:l.radio==='sx1262'?l.tcxo:0,divider:l.divider,led_low:!!l.led_low,pins}}
// A layout from a board or a file; throws with a reason for the person.
function parse(o){
 if(!o||typeof o!=='object'||!o.pins||typeof o.pins!=='object')throw Error('This file is not a pin layout.');
 if((o.v??1)!==1)throw Error('This layout was made by a newer version of the app.');
 const one=(v,list,d)=>{if(v==null)return d;if(!list.includes(v))throw Error(`Unknown part: ${String(v).slice(0,20)}`);return v};
 const l={radio:one(o.radio,['none','sx1262','sx1276'],'none'),screen:one(o.screen,['none','ssd1306','sh1106','ssd1351'],'none'),gps:one(o.gps,['none','nmea'],'none'),region:one(o.region,['none','au','eu'],'none'),
  tcxo:TCXO.find(v=>Math.abs(v-Number(o.tcxo??0))<.05)??0,divider:Number(o.divider)>=1&&Number(o.divider)<=20?Number(o.divider):2,led_low:!!o.led_low,pins:{}};
 for(const s of SIGNALS){const n=o.pins[s];if(n!=null&&n!==-1){if(!Number.isInteger(n)||n<0||n>127)throw Error(`The pin of ${s} is not a GPIO number.`);l.pins[s]=n}}
 return l}
// Empty and faulty signals get free pins; what is right stays. Pins with a second job are left alone.
function fill(l,octal){
 const pins={...l.pins},bad=problems(l,octal),used=new Set();
 for(const s of SIGNALS)if(need(l,s)&&pins[s]!=null&&!(s in bad))used.add(pins[s]);
 // Of several signals on one pin the first keeps it.
 for(const s of SIGNALS)if(s in bad&&pins[s]!=null&&!refuses(pins[s],s,octal)&&!used.has(pins[s])){used.add(pins[s]);delete bad[s]}
 const order=[12,13,11,10,21,14,4,5,6,7,15,16,17,18,8,9,1,2,39,40,41,42,47];
 for(const s of SIGNALS)if(s in bad){const n=order.find(x=>!used.has(x)&&!refuses(x,s,octal));if(n==null||need(l,s)!=='needed'){delete pins[s];continue}pins[s]=n;used.add(n)}
 return pins}
globalThis.PinRules={SIGNALS,TCXO,PINS,need,taken,refuses,care,problems,layout,parse,fill};
})();
