// Included by UiHeltec.cpp for a 128x128 colour screen (MM_FULL_HOME, the XC3726): the logo while the board starts and
// the home page drawn over the whole screen. The other pages stay the 128x64 interface centred on it (Hardware::flush).
#include "Logo.h"
#include "Version.h"
#if MM_HELP
namespace helpUi {bool homeLine();}
static bool helpLine(){return helpUi::homeLine();}
#endif
namespace full {
constexpr uint32_t LogoMs=2000;                      // the logo stays at least this long, also when the board starts faster
const uint8_t* const tiny=u8g2_font_6x12_t_cyrillic;
const uint8_t* const digits=u8g2_font_logisoso24_tn;
// say() and the emoji draw on hardware.canvas: for the length of this object it is the 128x128 one.
struct Target {
 GFXcanvas16* saved=hardware.canvas;
 Target(){hardware.canvas=hardware.full;bind();}
 ~Target(){hardware.canvas=saved;bind();}
 static void bind(){hardware.font.begin(*hardware.canvas);activeFont=nullptr;} // begin() forgets the font
};
void drawLogo(){
 Target target;auto& c=*hardware.canvas;c.fillScreen(ColBar);
 for(int y=0;y<logo::Height;y++)for(int x=0;x<logo::Width;x++){uint16_t v=logo::pixels[y*logo::Width+x];if(v>=ColCount)c.drawPixel((128-logo::Width)/2+x,3+y,v);} // lower values would be palette entries
 const char* name="Manymesh";useFont(u8g2_font_helvB14_tr);hardware.font.setForegroundColor(ColInk);
 hardware.font.setCursor((128-hardware.font.getUTF8Width(name))/2,113);hardware.font.print(name);
 say((128-width(MESHMM_VERSION,tiny))/2,126,MESHMM_VERSION,tiny,ColFaint);
 hardware.flushFull();
}
// Up to three rows of 20 columns; a longer text turns a page every four seconds.
void message(const String& value,uint16_t color,int top=93){
 constexpr unsigned Cols=20,Rows=3;String rows[24];unsigned at=0,count=0;
 while(at<value.length()&&count<24){unsigned n=0,end=at,space=0;
  while(end<value.length()&&value[end]!='\n'){unsigned next=end;uint32_t cp=utf8Next(value,next);if(n+glyphCells(cp)>Cols)break;n+=glyphCells(cp);end=next;if(cp==' ')space=end;}
  if(end<value.length()&&value[end]!='\n'&&value[end]!=' '&&space>at)end=space;
  rows[count++]=value.substring(at,end);at=end;if(at<value.length()&&(value[at]=='\n'||value[at]==' '))at++;}
 unsigned pages=(count+Rows-1)/Rows,first=pages>1?(millis()/4000)%pages*Rows:0;
 for(unsigned i=first;i<count&&i<first+Rows;i++)say(6,top+(i-first)*14,rows[i],body,color);
}
void tile(int x,const String& label,unsigned value,uint16_t back,uint16_t ink,uint16_t number){
 String n=value>99?String("99+"):String(value);hardware.canvas->fillRoundRect(x,45,62,17,3,back);
 int w=width(n,bold);say(x+4,57,fitted(label,62-10-w,tiny),tiny,ink);sayRight(x+59,58,n,bold,number);
}
const ChatMessage* lastReceived(){for(int i=int(meshRadio.historyCount)-1;i>=0;i--)if(!meshRadio.history[i].outgoing)return &meshRadio.history[i];return nullptr;}
// A phone waits for the PIN.
void drawPin(){
 Target target;auto& c=*hardware.canvas;c.fillScreen(ColBar);
 auto centre=[](int y,const String& value,const uint8_t* f,uint16_t color){String s=fitted(value,124,f);say((128-width(s,f))/2,y,s,f,color);};
 centre(16,"Bluetooth",bold,ColInfo);centre(33,bleName(),tiny,ColDim);
 c.fillRoundRect(0,44,128,46,4,ColCard);String pin(blePin());useFont(digits);hardware.font.setForegroundColor(ColInk);
 hardware.font.setCursor((128-hardware.font.getUTF8Width(pin.c_str()))/2,79);hardware.font.print(pin);
 centre(110,"PIN",bold,ColAccent);
 hardware.flushFull();
}
// The menu and a short notice are those of the 128x64 interface, laid over the middle.
void overlay(){
 int from=0,to=0;auto& c=*hardware.canvas;
 if(menuOpen){c.fillScreen(0);drawMenu();if(menuOpen){from=12;to=64;}}
 if(action.length()&&millis()-actionAt<3500){if(!to){c.fillScreen(0);from=36;to=56;}c.fillRect(0,36,128,20,0);c.drawRect(0,36,128,20,1);say(3,50,clipped(action,20));}
 if(to)memcpy(hardware.full->getBuffer()+(32+from)*128,c.getBuffer()+from*128,size_t(to-from)*128*2);
 hardware.flushFull();
}
void drawHome(){
 {Target target;auto& c=*hardware.canvas;c.fillScreen(ColBar);
#if MM_HELP
  if(!helpLine())
#endif
  say(2,9,fitted(config.name,124,tiny),tiny,ColAccent);
  useFont(digits);hardware.font.setForegroundColor(ColInk);hardware.font.setCursor(2,39);hardware.font.print(clockText(time(nullptr)));
  uint16_t state=meshRadio.ready?ColGood:ColBad;c.fillCircle(84,20,3,state);
  say(91,24,fitted(meshRadio.ready?t("Radio","Радио"):t("Fault","Сбой"),37,tiny),tiny,state);
  if(meshRadio.ready)say(84,37,String(config.frequency,3),tiny,ColInk);else say(84,37,fitted("E "+String(meshRadio.radioError),44,tiny),tiny,ColBad);
  unsigned near=0;for(unsigned i=0;i<meshRadio.peerCount;i++)if(meshRadio.peers[i].heard&&millis()-meshRadio.peers[i].seen<1800000)near++;
  tile(0,t("Nearby","Рядом"),near,ColCard,ColDim,ColViolet);
  if(unreadCount)tile(66,t("Unread","Новых"),unreadCount,ColWarn,ColBack,ColBack);else tile(66,t("Unread","Новых"),0,ColCard,ColDim,ColFaint);
  c.fillRoundRect(0,66,128,62,3,ColCard);
  if(const ChatMessage* m=lastReceived()){uint16_t mark=unreadCount?ColWarn:ColAccent;c.fillRect(0,69,2,56,mark);
   String who=String(m->name)+(channels::isChannel(m->destination)?channelTag(m->destination):String());
   say(6,79,fitted(who,84,bold),bold,mark);sayRight(126,78,clockText(m->timestamp),tiny,ColDim);message(messageText(*m),ColInk);}
  else{String a=t("No messages yet","Сообщений ещё нет"),b=t("They appear here","Здесь появятся входящие");a=fitted(a,122,body);b=fitted(b,122,small);
   say((128-width(a,body))/2,94,a,body,ColDim);say((128-width(b,small))/2,110,b,small,ColFaint);}
 }
 overlay();
}
// Nodes around this one by direction and distance, north up (the board has no compass). The range fits the selected
// node; a farther one is a dot on the edge.
void drawNearby(){
 {Target target;auto& c=*hardware.canvas;c.fillScreen(ColBar);constexpr int X=64,Y=57,R=43;constexpr uint16_t Ring=0x2287,Edge=0x2B6B;
  static NearbyNode list[MAX_CONTACTS];bool fix=hardware.gpsFix();unsigned n=nearbyNodes(list);int sel=nearbyShown(list,n);
  float range=100;if(sel>=0){const float step[]={2,2.5f,2};for(unsigned i=0;range<list[sel].metres&&i<16;i++)range*=step[i%3];}
  say(2,10,fitted(t("Nearby","Рядом"),60,bold),bold,ColAccent);
  if(sel<0)sayRight(126,9,fitted(fix?t("GPS OK","GPS есть"):t("No GPS lock","Нет GPS"),68,tiny),tiny,fix?ColGood:ColWarn);
  else sayRight(126,9,range<1000?String(int(range))+t(" m"," м"):String(int(range/1000))+t(" km"," км"),tiny,ColDim);
  for(int r:{14,28,R})c.drawCircle(X,Y,r,r==R?Edge:Ring);c.drawFastHLine(X-R,Y,2*R+1,Ring);c.drawFastVLine(X,Y-R,2*R+1,Ring);
  c.fillRect(X-4,Y-R-1,9,9,ColBar);{String north=t("N","С");say(X-width(north,tiny)/2,Y-R+7,north,tiny,ColDim);}
  auto dot=[&](unsigned i){const NearbyNode& e=list[i];const Peer& p=*e.peer;bool in=e.metres<=range,chosen=int(i)==sel;float a=e.bearing*float(M_PI)/180,q=in?R*e.metres/range:R;
   int x=X+lroundf(q*sinf(a)),y=Y-lroundf(q*cosf(a));uint16_t k=!p.positionAt||millis()-p.positionAt>1800000?ColFaint:p.type==1?ColGood:ColViolet;
   if(!in){c.fillRect(x-1,y-1,3,3,k);return;}
   bool call=p.id>>56==0xFE;if(call)k=ColBad; // a call for help (Help.h)
   if(chosen){uint16_t mark=call?ColBad:ColWarn;c.drawLine(X,Y,x,y,mark);c.fillCircle(x,y,call?7:5,ColBar);c.drawCircle(x,y,call?7:5,mark);}
   if(p.type==1)c.fillCircle(x,y,call?4:3,k);else c.fillRect(x-2,y-2,5,5,k);};
  for(unsigned i=0;i<n;i++)if(int(i)!=sel)dot(i);
  c.fillTriangle(X,Y-5,X-4,Y+4,X+4,Y+4,ColInk);if(sel>=0)dot(sel); // the selected one over the rest, also right beside this node
  c.fillRoundRect(0,102,128,26,3,ColCard);
  if(sel>=0){const NearbyNode& e=list[sel];bool call=e.peer->id>>56==0xFE;c.fillRect(0,105,2,20,call?ColBad:ColWarn);say(6,113,fitted((call?"HELP ":"")+String(e.peer->name),120,tiny),tiny,call?ColBad:ColInk);
   say(6,125,e.metres<10?"< 10"+t(" m"," м"):distanceText(e.metres,e.bearing),bold,ColWarn); // GPS cannot tell a direction so close
   sayRight(125,125,e.peer->positionAt?ago(millis()-e.peer->positionAt):t("old","давно"),tiny,ColDim);}
  else{String a=fix?t("No positions yet","Позиций ещё нет"):!config.gps?t("GPS off","GPS выключен"):hardware.gps.passedChecksum()?t("Waiting for GPS","Ожидание GPS"):t("No data from GPS","Нет данных GPS"),
    b=fix?t("hold: share yours","держ: передать свою"):config.gps&&hardware.gps.passedChecksum()?t("Satellites ","Спутники ")+String(hardware.gps.satellites.value()):t("hold: menu","держ: меню");
   a=fitted(a,122,tiny);b=fitted(b,122,tiny);say((128-width(a,tiny))/2,113,a,tiny,ColInk);say((128-width(b,tiny))/2,125,b,tiny,ColDim);}
 }
 overlay();
}
}
