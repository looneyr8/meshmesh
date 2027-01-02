// Included by UiFull.inc, inside namespace full: the everyday pages over the whole 128x128 colour screen. Pages, menus, keys
// and texts are those of the 128x64 interface (UiHeltec.cpp); only the drawing differs. A page is the title bar (y 0-13), cards
// and rows (16-113) and the key chips (116-127). The games, radar, counter, wardrive and folders are still 128x64.
const uint8_t* const strongFont=u8g2_font_helvB08_tf;
const uint8_t* const titleFont=u8g2_font_helvB10_tf;
GFXcanvas16& g(){return *hardware.canvas;}
// Names and titles in Helvetica, whose M and W stay clear at this size. It has Latin letters only: a text with anything else
// is drawn by say() in the interface's bold, with its fallback fonts.
const uint8_t* strongFor(const String& s,const uint8_t* f){for(unsigned i=0;i<s.length();){uint32_t cp=utf8Next(s,i);if(cp>0xff||!fontHasGlyph(f,cp))return bold;}return f;}
void strong(int x,int y,const String& s,int px,uint16_t color,const uint8_t* f=strongFont){f=strongFor(s,f);say(x,y,fitted(s,px,f),f,color);}
int strongWidth(const String& s,const uint8_t* f=strongFont){return width(s,strongFor(s,f));}
void middle(int y,const String& s,const uint8_t* f,uint16_t color){String v=fitted(s,122,f);say((128-width(v,f))/2,y,v,f,color);}
void icon(Icon id,int x,int y,int s,uint16_t c,uint16_t hole=ColCard){drawIcon(g(),id,x,y,s,c,hole,ColFaint);}
void card(int y,int h,uint16_t c=ColCard){g().fillRoundRect(0,y,128,h,3,c);}
void row(int y,int h,bool focus){if(focus){card(y,h,ColCardHi);g().fillRect(0,y+2,2,h-4,ColAccent);}}
// The title, a short state at the right, and unread messages before it.
void titleBar(const String& title,const String& info=String(),uint16_t color=ColDim){
 g().fillScreen(ColBar);int x=126;if(info.length()){String v=fitted(info,70,tiny);sayRight(x,10,v,tiny,color);x-=width(v,tiny)+4;}
 if(unreadCount&&page!=Messages){String n=unreadCount>99?String("99+"):String(unreadCount);int w=width(n,tiny);if(x-w-15-strongWidth(title,titleFont)>2){sayRight(x,10,n,tiny,ColWarn);icon(IcMail,x-w-8,6,5,ColWarn,ColBar);x-=w+17;}}
 strong(1,11,title,x-2,ColAccent,titleFont);
}
void pair(int y,const String& label,const String& value,uint16_t color=ColInk){
 String v=fitted(value,92,tiny);int w=width(v,tiny);say(6,y,fitted(label,112-w,tiny),tiny,ColDim);sayRight(122,y,v,tiny,color);}
// A hint of the 128x64 interface, "hold: menu" or "click-next hold-run", as key chips with their actions.
void keys(const String& hint){
 String key[2],act[2];unsigned n=0;int colon=hint.indexOf(':'),space=hint.indexOf(' ');
 if(colon>0){key[0]=hint.substring(0,colon);act[0]=hint.substring(colon+1);n=1;}
 else{String part[2]={space>0?hint.substring(0,space):hint,space>0?hint.substring(space+1):String()};
  for(auto& p:part){int dash=p.indexOf('-');if(dash<=0)break;key[n]=p.substring(0,dash);act[n++]=p.substring(dash+1);}
  if(n==1&&part[1].length())n=0;}
 if(!n){say(1,125,fitted(hint,126,tiny),tiny,ColDim);return;}
 int total=(n-1)*4;for(unsigned i=0;i<n;i++){key[i].trim();act[i].trim();if(act[i].length()&&act[i][0]>='a'&&act[i][0]<='z')act[i]=String(char(act[i][0]-32))+act[i].substring(1);total+=width(key[i],tiny)+10+width(act[i],tiny);}
 const uint8_t* f=total>128?small:tiny;int x=0;
 for(unsigned i=0;i<n;i++){int w=width(key[i],f)+6;g().fillRoundRect(x,116,w,12,3,ColLine);say(x+3,125,key[i],f,ColInk);x+=w+4;
  String a=fitted(act[i],128-x,f);say(x,125,a,f,ColDim);x+=width(a,f)+4;}
}
void toast(){
 if(!action.length()||millis()-actionAt>=3500)return;
 String s=fitted(action,114,body);int w=max(60,width(s,body)+14),x=(128-w)/2;
 g().fillRoundRect(x,88,w,22,4,ColCardHi);g().drawRoundRect(x,88,w,22,4,ColAccent);say(x+7+(w-14-width(s,body))/2,103,s,body,ColInk);
}
void emptyPage(Icon id,const String& a,const String& b){card(16,97);icon(id,64,44,14,ColFaint);middle(78,a,body,ColInk);middle(95,b,tiny,ColDim);}
uint16_t signalInk(float snr){return snr>=0?ColGood:snr>=-10?ColWarn:ColBad;}
unsigned signalLevelOf(float snr){return snr>=5?4:snr>=0?3:snr>=-5?2:1;}
// As on the M9: the initial on a colour from the ID; channels, repeaters, rooms and sensors by icon.
void avatar(int x,int y,int r,uint64_t id,const String& name,int type=1){
 auto& c=g();
 if(channels::isChannel(id)){const channels::Channel* ch=meshRadio.channel(id);bool priv=ch&&!channels::isPublic(ch->secret)&&!channels::isHashtag(*ch);uint16_t back=priv?ColLockBack:ColHashBack;
  c.fillCircle(x,y,r,back);icon(priv?IcLock:IcHash,x,y,r/2+1,priv?ColViolet:ColAccent,back);return;}
 if(type>1){uint16_t k=type==2?ColViolet:type==3?ColWarn:ColInfo;c.drawCircle(x,y,r,k);icon(type==2?IcTower:type==3?IcRoom:IcSensor,x,y,r/2+1,k);return;}
 c.fillCircle(x,y,r,ColHue0+(id^id>>17^id>>41)%8);unsigned next=0;String first="?";
 if(name.length()){uint32_t cp=utf8Next(name,next);first=name.substring(0,next);if(cp>='a'&&cp<='z')first=String(char(cp-32));}
 const uint8_t* f=strongFor(first,strongFont);int w=width(first,f);say(x-w/2+(w<8),y+4,w>2*r?String("?"):first,f,ColInk);
}
void messagesPage(){
 const ChatMessage* m=shownMessage();titleBar(t("Messages","Сообщения"),m?String(meshRadio.historyCount-messageOffset)+"/"+String(meshRadio.historyCount):String());
 if(!m){emptyPage(IcChat,t("No messages yet","Сообщений ещё нет"),t("They appear here","Здесь появятся входящие"));return;}
 bool channel=channels::isChannel(m->destination);String who=m->outgoing?t("You","Вы"):String(m->name);if(channel)who+=channelTag(m->destination);
 const char* states[]={"",tr("queued","очередь"),tr("sent","отправл."),tr("delivered","доставл."),tr("no ACK","нет ACK")};String route=meshRadio.routeText(*m,true),clock=clockText(m->timestamp);
 String state=m->outgoing?String(states[m->status])+(route.length()?" "+route:String()):route;
 uint16_t ink=!m->outgoing?ColFaint:m->status==ChatMessage::Delivered?ColGood:m->status==ChatMessage::Failed?ColBad:ColWarn;
 card(16,97,m->outgoing?ColOutBubble:ColCard);avatar(12,28,9,channel?m->destination:m->outgoing?meshRadio.nodeId:m->source,m->outgoing?String(config.name):String(m->name));
 sayRight(123,26,clock,tiny,ColDim);strong(26,26,who,92-width(clock,tiny),ColInk);say(26,37,fitted(state,97,tiny),tiny,ink);
 message(messageText(*m),ColInk,52,5);
}
void popupPage(const ChatMessage& m){
 g().fillScreen(ColBar);card(0,114);g().fillRect(0,3,2,108,ColWarn);icon(IcMail,14,11,7,ColWarn);strong(27,15,t("New message","Новое сообщение"),98,ColWarn);
 String clock=clockText(m.timestamp);sayRight(123,34,clock,tiny,ColDim);
 strong(6,34,String(m.name)+(channels::isChannel(m.destination)?channelTag(m.destination):String()),112-width(clock,tiny),ColInk);message(messageText(m),ColInk,51,5);
 keys(t("click: close","клик: закрыть"));
}
void quickPage(){
 titleBar(t("Quick send","Быстрая отправка"));
 if(quickTargets){say(6,25,fitted(t("Choose recipient","Выберите получателя"),120,tiny),tiny,ColDim);unsigned n=quickTargetCount();int first=max(0,min(int(quickTargetIndex)-2,int(n)-6));
  for(unsigned i=first;i<n&&i<unsigned(first+6);i++){int y=29+(i-first)*14;bool focus=i==quickTargetIndex;row(y,14,focus);say(6,y+11,fitted(quickName(quickTarget(i)),118,body),body,focus?ColInk:ColDim);}return;}
 bool to=!quickIndex&&appOpen;card(16,25,to?ColCardHi:ColCard);if(to)g().drawRoundRect(0,16,128,25,3,ColAccent);
 say(6,25,fitted(t("Choose recipient","Выберите получателя"),106,tiny),tiny,ColFaint);strong(6,37,quickName(quickReply?quickReplyTo:quickSend::state.to),106,ColAccent);g().fillTriangle(117,25,117,33,122,29,ColAccent);
 int last=quickSend::Count+1,first=max(1,min(int(quickIndex)-2,last-4));
 for(int i=first;i<=last&&i<first+5;i++){int y=43+(i-first)*14;bool focus=i==int(quickIndex)&&appOpen;row(y,14,focus);say(6,y+11,fitted(quickLabel(i),118,body),body,focus?ColInk:ColDim);}
}
void nodesPage(){
 unsigned order[MAX_CONTACTS];unsigned n=sortedNodes(order);Peer* p=shownNode();titleBar(t("Nodes","Узлы"),n?String(nodeIndex%n+1)+"/"+String(n):String());
 if(!p){emptyPage(IcMesh,t("No nodes heard","Узлы пока не найдены"),t("hold: announce","держите: объявить"));return;}
 card(16,26);avatar(13,29,10,p->id,p->name,p->type);say(28,27,fitted(p->name,97,tiny),tiny,ColInk);
 say(28,38,fitted(typeText(p->type)+", "+pathText(*p),97,tiny),tiny,p->type==2?ColViolet:p->type==3?ColWarn:p->type==4?ColInfo:ColAccent);
 card(45,68);
 if(p->heard){String v=String(int(p->rssi))+" dBm";pair(57,t("Signal","Сигнал"),v,signalInk(p->snr));int x=116-width(v,tiny)-15;unsigned level=signalLevelOf(p->snr);
  if(x>6+width(t("Signal","Сигнал"),tiny)+3)for(unsigned k=0;k<4;k++){int h=3+k*2;g().fillRect(x+k*4,57-h,3,h,k<level?signalInk(p->snr):ColLine);}
  pair(70,"SNR",String(p->snr,1)+" dB");pair(83,t("Heard","Слышен"),ago(millis()-p->seen));}
 else{say(6,57,fitted(t("saved, not heard","сохранён, не слышен"),116,tiny),tiny,ColDim);}
 float metres,bearing;bool near=distanceTo(*p,metres,bearing);
 String where=near?metres<10?"< 10"+t(" m"," м"):distanceText(metres,bearing):p->position?t("No GPS lock","Нет GPS"):String("-");
 pair(96,t("Distance","Дальность"),where,near?ColWarn:ColFaint);
 String login=remoteLogin(*p),result=remoteResult(*p),last=login.length()?login:result; // a repeater's or a trace's answer
 if(login.length()&&result.length()&&(millis()/4000)%2)last=result;
 if(last.length())say(6,109,fitted(last,116,tiny),tiny,ColAccent);else pair(109,t("Route","Путь"),pathText(*p));
}
void gpsPage(){
 auto& s=hardware.gps;bool fix=hardware.gpsFix(),data=s.passedChecksum();uint16_t c=!config.gps?ColFaint:fix?ColGood:hardware.clockConflict||!data?ColBad:ColWarn;
 titleBar("GPS",!config.gps?t("off","выкл"):fix?t("GPS OK","GPS есть"):t("No GPS lock","Нет GPS"),c);
 card(16,34);icon(IcPin,16,33,9,c);
 strong(32,30,!config.gps?t("GPS off","GPS выключен"):fix?t("Position fix","Позиция есть"):hardware.clockConflict?t("Old GPS date","Старая дата GPS"):data?t("Searching sky","Поиск спутников"):t("No data from GPS","Нет данных GPS"),92,c==ColFaint?uint16_t(ColDim):c);
 say(32,43,fitted(t("Satellites ","Спутники ")+String(s.satellites.value()),92,tiny),tiny,ColInk);
 card(53,60);
 if(fix){pair(65,t("Latitude","Широта"),String(s.location.lat(),5));pair(78,t("Longitude","Долгота"),String(s.location.lng(),5));}
 else{pair(65,"NMEA",String(s.passedChecksum()),data?ColInk:ColFaint);pair(78,t("Position","Позиция"),"-",ColFaint);}
 pair(91,t("Clock","Часы"),clockText(time(nullptr))+" "+(hardware.clockSource=="unset"?t("not set","не задано"):hardware.clockSource));
 pair(104,t("Sharing","Передача"),config.sharePosition?t("on","вкл"):t("off","выкл"),config.sharePosition?ColAccent:ColFaint);
}
void blePage(){
 bool on=bleActive();titleBar("Bluetooth",on?t("on","вкл"):t("off","выкл"),on?ColGood:ColFaint);
 if(!on){emptyPage(IcBle,t("Bluetooth off","Bluetooth выкл."),t("Secure pairing","Защищённое сопряжение"));return;}
 card(16,30);icon(IcBle,13,31,9,ColInfo);String name=bleName();
 say(25,29,fitted(name,101,width(name,tiny)>101?small:tiny),width(name,tiny)>101?small:tiny,ColInk);say(25,41,fitted(t("Secure pairing","Защищённое сопряжение"),101,tiny),tiny,ColDim);
 card(49,64);say((128-strongWidth("PIN"))/2,64,"PIN",strongFont,ColAccent);middle(98,String(blePin()),digits,ColInk);
}
void wifiPage(){
 bool on=portalActive();titleBar("Wi-Fi",on?t("on","вкл"):t("off","выкл"),on?ColGood:ColFaint);
 if(!on){emptyPage(IcWifi,t("Access point off","Точка доступа выкл."),t("Web chat and settings","Веб-чат и настройки"));return;}
 card(16,97);icon(IcWifi,14,29,9,ColAccent);strong(28,32,t("Access point","Точка доступа"),96,ColInk);
 say(6,52,fitted(t("Network","Сеть"),118,tiny),tiny,ColFaint);say(6,64,fitted("MM-"+meshRadio.idText(meshRadio.nodeId).substring(6),118,body),body,ColInk);
 say(6,78,fitted(t("Password","Пароль"),118,tiny),tiny,ColFaint);say(6,90,fitted(portalPassword(),118,body),body,ColWarn);say(6,107,"http://192.168.4.1",tiny,ColAccent);
}
void settingsPage(){
 titleBar(t("Settings","Настройки"));
 const struct {Icon id;uint16_t ink;String label,value;} rows[6]={
  {IcChat,ColAccent,t("Language","Язык"),langNames[config.lang<LangCount?config.lang:0]},
  {IcScreen,ColInfo,t("Screen off","Гасить"),config.dimAfter?String(config.dimAfter)+t(" s"," с"):t("never","никогда")},
  {IcScreen,ColWarn,t("Brightness","Яркость"),String(config.brightness)},
  {IcRadio,ColViolet,t("Frequency","Частота"),String(config.frequency,3)},
  {IcRadio,ColViolet,"SF / CR",String(config.sf)+" / "+String(config.cr)},
  {IcPulse,ColGood,t("Power","Мощность"),String(config.power)+" dBm"}};
 for(int i=0;i<6;i++){int y=16+i*16;card(y,15);icon(rows[i].id,9,y+7,5,rows[i].ink);String v=fitted(rows[i].value,60,tiny);sayRight(124,y+11,v,tiny,ColInk);say(19,y+11,fitted(rows[i].label,101-width(v,tiny),tiny),tiny,ColDim);}
}
void radioPage(){
 bool changed=radioChanged();titleBar(t("Radio","Радио"),changed?t("changed","изменено"):String(),ColWarn);
 int first=max(0,min(radioRow-2,RadioRows-6));
 for(int r=first;r<first+6&&r<RadioRows;r++){int y=16+(r-first)*16;bool focus=r==radioRow;row(y,16,focus);
  if(r>=RowSave){say(6,y+12,fitted(radioName(r),118,body),body,focus?ColInk:ColDim);continue;}
  String v=radioValue(radioDraft,r);const uint8_t* f=width(radioName(r),body)+width(v,body)>110?tiny:body;v=fitted(v,82,f);int w=width(v,f),x=122-w;bool editing=focus&&radioEditing;
  say(6,y+12,fitted(radioName(r),110-w,f),f,focus?ColInk:ColDim);say(x,y+12,v,f,editing?ColAccent:radioValue(config,r)!=radioValue(radioDraft,r)?ColWarn:ColInk);
  if(editing&&r==RowFreq){unsigned a,b;radioDigitSpan(v,a,b);g().fillRect(x+width(v.substring(0,a),f),y+14,width(v.substring(a,b),f),2,ColAccent);}
  else if(editing)g().drawRoundRect(x-4,y+1,w+9,14,3,ColAccent);}
 keys(radioHint());
}
void modulesPage(){
 titleBar(t("Modules","Модули"));const struct {const char* name;uint16_t ink;} chips[3]={{"LoRa",meshRadio.ready?ColGood:ColBad},{"FS",hardware.fsOk?ColGood:ColBad},{"GPS",!config.gps?ColFaint:hardware.gps.passedChecksum()?ColGood:ColWarn}};
 for(int i=0;i<3;i++){g().fillRoundRect(i*43,16,i==2?42:41,18,3,ColCard);g().fillCircle(i*43+7,25,2,chips[i].ink);say(i*43+13,29,chips[i].name,tiny,ColInk);}
 card(37,76);pair(49,"RAM",String(ESP.getFreeHeap()/1024)+" KB");pair(62,"PSRAM",ESP.getPsramSize()?String(ESP.getFreePsram()/1024)+" KB":String("-"));
 pair(75,t("Relayed","Переслано"),String(meshRadio.relayed));pair(88,t("Rejected","Отклонено"),String(meshRadio.rejected),meshRadio.rejected?ColWarn:ColInk);
 pair(101,t("Running","Работает"),ago(millis())+", "+t("boot","загр.")+" "+String(config.bootCounter));
}
// The menu of any page, seven rows.
bool menuPage(){
 Act acts[MenuMax];unsigned n=actions(acts);if(!n){menuOpen=false;return false;}menuIndex%=n;int first=max(0,min(menuIndex-3,int(n)-7));
 // What it is about: the node or the message that the next and previous actions step through, else the page.
 String about=page==Home?String():appName(page);if(page==Nodes){if(Peer* p=shownNode())about=p->name;}
 else if(page==Messages&&meshRadio.historyCount)about=String(meshRadio.historyCount-messageOffset)+"/"+String(meshRadio.historyCount);
#if MM_HELP
 if(helpShown)about=helpShown->name;
#endif
 titleBar(t("Menu","Меню"),about);
 for(unsigned i=first;i<n&&i<unsigned(first+7);i++){int y=15+(i-first)*14;bool focus=int(i)==menuIndex;row(y,14,focus);say(6,y+11,fitted(actName(acts[i]),118,body),body,focus?ColInk:ColDim);}
 if(n>7){int h=98*7/int(n);g().fillRect(126,15,2,98,ColCard);g().fillRect(126,15+(98-h)*first/(int(n)-7),2,h,ColFaint);}
 keys(t("click-next hold-run","клик-далее держ-ОК"));return true;
}
bool drawn(int p){return p==Messages||p==QuickPage||p==Nodes||p==Gps||p==Ble||p==Wifi||p==Settings||p==Modules;}
// The pages above and every page's menu; false: the 128x64 interface draws it.
bool drawPage(){
 if(!menuOpen&&!drawn(page))return false;
 Target target;if(menuOpen&&menuPage()){toast();hardware.flushFull();return true;}
 switch(page){case Messages:messagesPage();break;case QuickPage:quickPage();break;case Nodes:nodesPage();break;case Gps:gpsPage();break;case Ble:blePage();break;
 case Wifi:wifiPage();break;case Settings:settingsPage();break;case Modules:modulesPage();break;default:return false;}
 keys(page!=QuickPage?hint():appClosed()?t("hold: open","держ: открыть"):quickTargets||!quickIndex||quickIndex>quickSend::Count?t("click-next hold-run","клик-далее держ-ОК"):t("click-next hold-send","клик-выбор держ-слать"));
 toast();hardware.flushFull();return true;
}
void drawPopupPage(const ChatMessage& m){Target target;popupPage(m);hardware.flushFull();}
void drawRadio(){Target target;radioPage();toast();hardware.flushFull();}
