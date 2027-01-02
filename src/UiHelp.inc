// Included by UiHeltec.cpp after UiFull.inc (MM_HELP): the screens of the call for help (Help.h). In English in every
// language, as the messages on the air are: a safety text needs a checked translation (docs/en/need-help.md).
namespace helpUi {
constexpr uint32_t AskMs=20000,LitMs=30000;
constexpr uint16_t Red=0xC165; // white on it reads better than on ColBad
void bar(const char* title,uint16_t back,uint16_t ink){
 auto& c=*hardware.canvas;c.fillScreen(ColBar);c.fillRect(0,0,128,22,back);useFont(u8g2_font_helvB14_tr);hardware.font.setForegroundColor(ink);
 hardware.font.setCursor((128-hardware.font.getUTF8Width(title))/2,17);hardware.font.print(title);}
void mid(int y,const String& value,const uint8_t* f,uint16_t color){String s=fitted(value,126,f);say((128-width(s,f))/2,y,s,f,color);}
void foot(const char* value){hardware.canvas->fillRoundRect(0,113,128,15,3,ColCard);mid(124,value,full::tiny,ColInk);}
String since(uint32_t seconds){return seconds<60?String(seconds)+" s":seconds<5400?String(seconds/60)+" min":String(seconds/3600)+" h";}
String place(const help::Position& p){char b[32];snprintf(b,sizeof b,"%.5f,%.5f",p.lat,p.lon);return b;}
void drawAsk(){
 if(helpPractice){bar("Practice",ColAccent,ColBack);mid(37,"Sends a test to",body,ColInk);mid(51,"nodes in direct",body,ColInk);mid(65,"range only",body,ColInk);mid(82,"It says: no help",full::tiny,ColDim);mid(93,"needed. Ends in 5 min",full::tiny,ColDim);}
 else{bar("Need help?",ColWarn,ColBack);mid(37,"Tells everyone on",body,ColInk);mid(51,"the mesh where you",body,ColInk);mid(65,"are. Not private.",body,ColInk);mid(82,"In an emergency use",full::tiny,ColDim);mid(93,"000 or a PLB first",full::tiny,ColDim);}
 mid(107,"click: go back",full::tiny,ColDim);foot("hold 3 s: send");}
void drawStop(){
 bar("Are you safe?",ColGood,ColBack);mid(42,"This stops the help",body,ColInk);mid(56,"call and tells",body,ColInk);mid(70,"everyone you are OK",body,ColInk);
 mid(98,"click: keep calling",full::tiny,ColDim);foot("hold 3 s: I'm safe");}
void drawActive(){
 auto& c=*hardware.canvas;help::View v=help::view();const help::Reply* r=help::reply();bar(help::practising()?"Practice":"Help call on",help::practising()?ColAccent:Red,help::practising()?ColBack:ColInk);
 if(r&&helpReading){c.fillRect(0,28,2,80,ColGood);say(6,37,fitted(r->name,84,bold),bold,ColGood);sayRight(127,36,ago(millis()-r->at),full::tiny,ColDim);
  String text=r->text;int end=text.indexOf("] ");if(text.startsWith("@[")&&end>0)text=text.substring(end+2); // the name of this node
  full::message(text,ColInk,56);foot("click: back to call");return;}
 mid(37,v.waiting?String("Restarted"):!v.sent?String("Sending..."):v.sent==1?String("Sent once"):"Sent "+String(v.sent)+" times",bold,ColInk);
 mid(51,v.waiting?"sends in "+since(v.nextIn):v.sent?"last "+since(v.lastAgo)+" ago":String(),full::tiny,ColDim);
 int y=69;auto row=[&](const String& s,uint16_t k){say(4,y,fitted(s,122,full::tiny),full::tiny,k);y+=13;};
 if(r){c.fillRoundRect(0,57,128,31,3,ColCard);c.fillRect(0,60,2,25,ColGood);say(6,69,fitted(String(r->name)+(r->canHelp?" can help":" wrote"),120,bold),bold,ColGood);say(6,83,ago(millis()-r->at)+" ago, click: read",full::tiny,ColDim);y=101;}
 else if(!help::practising())row(v.reached?"Repeater heard it":"No repeater yet",v.reached?ColGood:ColWarn);
 if(v.fix)row("GPS lock, now",ColGood);
 else if(!v.position.known){row("No GPS lock",ColWarn);if(!r)row("Position unknown",ColWarn);}
 else if(r)row("Position "+(v.position.age==help::NoAge?String("is old"):since(v.position.age)+" old"),ColWarn);
 else{row("No GPS lock",ColWarn);row("Sending last known",ColInk);row(v.position.age==help::NoAge?String("position, age unknown"):"position, "+since(v.position.age)+" old",ColInk);}
 if(!r&&v.fix){row("No answer yet",ColWarn);row(v.nextIn?"Next in "+since(v.nextIn):String("Sending..."),ColDim);}
 foot("hold 3 s: stop");}
void drawAlert(const help::Alert& a){
 if(a.over){bar(a.practice?"Test over":"All clear",ColGood,ColBack);mid(45,a.name,bold,ColInk);mid(62,a.practice?"ended the practice":"no longer needs help",full::tiny,ColInk);mid(80,ago(millis()-a.at)+" ago",full::tiny,ColDim);foot("click: close");return;}
 bar(a.practice?"Practice":"NEEDS HELP",a.practice?ColAccent:Red,a.practice?ColBack:ColInk);mid(37,a.name,bold,ColInk);
 float metres,bearing;if(a.position.known){
  if(distanceTo(a.peer,metres,bearing)){useFont(u8g2_font_helvB14_tr);String d=metres<10?String("< 10 m"):distanceText(metres,bearing);
   bool ascii=true;for(unsigned i=0;i<d.length();i++)if(uint8_t(d[i])>127)ascii=false;
   if(ascii){hardware.font.setForegroundColor(ColWarn);hardware.font.setCursor((128-hardware.font.getUTF8Width(d.c_str()))/2,62);hardware.font.print(d.c_str());}else mid(60,d,bold,ColWarn);}
  else mid(58,"No GPS lock here",full::tiny,ColWarn);
  mid(77,place(a.position),full::tiny,ColInk);uint32_t age=help::positionAge(a);mid(90,age==help::NoAge?String("position age unknown"):"position "+since(age)+" old",full::tiny,ColDim);}
 else{mid(62,"Position unknown",body,ColWarn);mid(80,"heard "+ago(millis()-a.at)+" ago",full::tiny,ColDim);}
 mid(105,"click: close",full::tiny,ColDim);foot(a.practice?"only a test":"hold: answer, map");}
bool draw(){
 if(pairAt)return false; // the PIN first
 if(!helpAsk&&!help::active()&&!helpShown)return false;
 {full::Target target;if(help::active()){if(helpStop)drawStop();else drawActive();}else if(helpAsk)drawAsk();else drawAlert(*helpShown);}
 full::overlay();return true;}
// The red line in place of the name on the home page.
bool homeLine(){
 const help::Alert* a=help::newest();if(!a)return false;float metres,bearing;String where=a->position.known&&distanceTo(a->peer,metres,bearing)?" "+distanceText(metres,bearing):String();
 hardware.canvas->fillRect(0,0,128,12,a->practice?uint16_t(ColAccent):Red);uint16_t ink=a->practice?ColBack:ColInk;int w=width(where,full::tiny);
 say(2,9,fitted((a->practice?"TEST ":"HELP ")+String(a->name),124-w,full::tiny),full::tiny,ink);if(w)sayRight(127,9,where,full::tiny,ink);return true;}
// True: the key is used up. 0xa5: held for 3 s, 0xa4: for 5 s; both follow the 0xa3 of the same press.
bool key(int k){
 if(pairAt)return false;
 if(help::active()||helpAsk||helpShown)popupAt=chessPopupAt=0; // these screens cover the popup of the same message
 if(help::active()){
  if(k==0xa5){if(helpStop){helpStop=0;helpReading=false;help::stop();notice("Everyone is told");showPage(Home);}else helpStop=millis()|1;}
  else if(k==13||k==0x82){if(helpStop)helpStop=0;else helpReading=help::reply()&&!helpReading;}
  return true;}
 if(helpAsk){
  if(k==0xa3)helpArmed=true; // a new press: the one that opened this page never sends
  else if(k==0xa5){if(!helpArmed)return true;helpAsk=0;helpStop=0;helpReading=false;if(!help::start(helpPractice))notice(meshRadio.ready?"No free channel":"Radio not ready");}
  else if(k==13||k==0x82||k==0x86)helpAsk=0;
  return true;}
 if(k==0xa4&&config.role==RoleNormal
#if MM_DICE
  &&!diceTapOn()
#endif
 ){menuOpen=rolePick=radioEdit=radioEditing=false;popupAt=chessPopupAt=0;helpShown=nullptr;helpPractice=helpArmed=false;helpAsk=millis()|1;return true;}
 if(helpShown&&!menuOpen){
  if(k==13||k==0x82||k==0x86||(k==0xa3&&(helpShown->over||helpShown->practice)))helpShown=nullptr;
  else if(k==0xa3){menuOpen=true;menuIndex=0;menuAt=millis();}
  return true;}
 return k==0xa5; // nothing else knows it
}
void tick(uint32_t now){
 if(help::take()){if(screenOff){screenOff=false;hardware.brightness(config.brightness);}lastInput=now;dirty=true;hardware.beep();}
 if(helpShown&&!helpShown->name[0]){helpShown=nullptr;menuOpen=false;} // two hours old: gone
 if(!helpAsk&&!help::active()&&(!helpShown||helpShown->shown))if(help::Alert* a=help::pendingAlert()){a->shown=true;helpShown=a;menuOpen=false;lastInput=now;dirty=true;}
 if(helpAsk&&now-helpAsk>=AskMs&&int32_t(now-helpAsk)>0){helpAsk=0;dirty=true;}
 if(helpStop&&now-helpStop>=AskMs&&int32_t(now-helpStop)>0){helpStop=0;dirty=true;}
 if(help::active()&&!screenOff&&now-lastInput>=LitMs){screenOff=true;hardware.brightness(0);} // the call saves power
}
}
