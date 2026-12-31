// Included by UiHeltec.cpp for a 128x128 colour screen (MM_FULL_HOME, the XC3726): the logo while the board starts and
// the home page drawn over the whole screen. The other pages stay the 128x64 interface centred on it (Hardware::flush).
#include "Logo.h"
#include "Version.h"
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
void message(const String& value,uint16_t color){
 constexpr unsigned Cols=20,Rows=3;String rows[24];unsigned at=0,count=0;
 while(at<value.length()&&count<24){unsigned n=0,end=at,space=0;
  while(end<value.length()&&value[end]!='\n'){unsigned next=end;uint32_t cp=utf8Next(value,next);if(n+glyphCells(cp)>Cols)break;n+=glyphCells(cp);end=next;if(cp==' ')space=end;}
  if(end<value.length()&&value[end]!='\n'&&value[end]!=' '&&space>at)end=space;
  rows[count++]=value.substring(at,end);at=end;if(at<value.length()&&(value[at]=='\n'||value[at]==' '))at++;}
 unsigned pages=(count+Rows-1)/Rows,first=pages>1?(millis()/4000)%pages*Rows:0;
 for(unsigned i=first;i<count&&i<first+Rows;i++)say(6,93+(i-first)*14,rows[i],body,color);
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
void drawHome(){
 {Target target;auto& c=*hardware.canvas;c.fillScreen(ColBar);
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
 // The menu and a short notice are those of the 128x64 interface, laid over the middle.
 int from=0,to=0;auto& c=*hardware.canvas;
 if(menuOpen){c.fillScreen(0);drawMenu();if(menuOpen){from=12;to=64;}}
 if(action.length()&&millis()-actionAt<3500){if(!to){c.fillScreen(0);from=36;to=56;}c.fillRect(0,36,128,20,0);c.drawRect(0,36,128,20,1);say(3,50,clipped(action,20));}
 if(to)memcpy(hardware.full->getBuffer()+(32+from)*128,c.getBuffer()+from*128,size_t(to-from)*128*2);
 hardware.flushFull();
}
}
