#include "Board.h"
#if defined(MM_BOARD_CUSTOM)
#include "PinSetup.h"
#include "App.h"
#include "Band.h"
#include "Hardware.h"
#include "MeshRadio.h"
#include "Version.h"
#include <ArduinoJson.h>
#include <Preferences.h>
#include <esp_sleep.h>
using namespace pinrules;
namespace pins {
int spiClock=-1,spiMiso=-1,spiMosi=-1,radioCs=-1,radioIrq=-1,radioReset=-1,radioBusy=-1,radioRxEn=-1;
float radioTcxo=0;
int sda=-1,scl=-1,oledReset=-1,button=-1,tftClock=-1,tftData=-1,tftReset=-1,tftDc=-1,tftCs=-1;
int battery=-1,gpsRx=-1,gpsTx=-1;
float batteryScale=2;
int led=-1,ledOn=HIGH;
}
namespace {
struct Profile {Band band;float frequency,bandwidth;uint8_t sf,cr;};
constexpr Profile australia={{915,928},915.075f,125,9,5},europe={{863,870},868.731f,62.5f,8,6}; // as the other boards start (Board.h)
}
Band bands[2]={europe.band,australia.band};int bandCount=2;
namespace customBoard {float frequency=australia.frequency,bandwidth=australia.bandwidth;unsigned char sf=australia.sf,cr=australia.cr;int maxPower=22;}
namespace pinSetup {
State state=Unset;Layout layout;
namespace {
constexpr const char* Store="mm-pins"; // cur, good, next: layouts; ok: cur's radio has worked; fails, hold: the guard; region: applied to the radio settings
constexpr uint32_t TrialMs=15*60000;   // a forgotten trial goes back to the saved pins
uint32_t restartAt=0;
bool octal() {return ESP.getPsramSize()>0;} // this image drives octal PSRAM only; psramFound() is true without any
template<size_t N> uint8_t indexOf(const char* const (&names)[N],const char* name) {for(size_t i=0;name&&i<N;i++)if(!strcmp(names[i],name))return i;return 255;}
bool parse(const String& text,Layout& l,String& why) {
  StaticJsonDocument<1536> d;if(deserializeJson(d,text)||!d.is<JsonObject>()){why="not a layout";return false;}
  if((d["v"]|1)!=1){why="a layout of a newer version";return false;}
  l=Layout();
  l.radio=indexOf(radioNames,d["radio"]|"none");l.screen=indexOf(screenNames,d["screen"]|"none");l.gps=indexOf(gpsNames,d["gps"]|"none");l.region=indexOf(regionNames,d["region"]|"none");
  l.tcxo=d["tcxo"]|0.f;l.divider=d["divider"]|2.f;l.ledLow=d["led_low"]|false;
  for(JsonPairConst p:d["pins"].as<JsonObjectConst>()) {
    const uint8_t s=indexOf(signalNames,p.key().c_str());if(s==255){why=String("unknown signal ")+p.key().c_str();return false;}
    if(p.value().isNull())continue;
    const int gpio=p.value()|-100;if(gpio<-1||gpio>127){why=String(signalNames[s])+": not a GPIO number";return false;}
    l.pin[s]=gpio;
  }
  char fault[96];if(!check(l,octal(),fault,sizeof fault)){why=fault;return false;}
  tidy(l);return true;
}
void write(const Layout& l,JsonObject d) {
  d["v"]=1;d["radio"]=radioNames[l.radio];d["screen"]=screenNames[l.screen];d["gps"]=gpsNames[l.gps];d["region"]=regionNames[l.region];
  d["tcxo"]=round(l.tcxo*10)/10.;d["divider"]=round(l.divider*1000)/1000.;d["led_low"]=l.ledLow;
  JsonObject p=d.createNestedObject("pins");for(int s=0;s<SignalCount;s++)if(l.pin[s]>=0)p[signalNames[s]]=l.pin[s];
}
String text(const Layout& l) {StaticJsonDocument<1024> d;write(l,d.to<JsonObject>());String s;serializeJson(d,s);return s;}
void use(const Layout& l) {
  layout=l;const int8_t* p=l.pin;
  pins::spiClock=p[Sck];pins::spiMiso=p[Miso];pins::spiMosi=p[Mosi];pins::radioCs=p[Nss];pins::radioReset=p[Reset];pins::radioIrq=p[Irq];
  pins::radioBusy=l.radio==RadioSx1276?p[Dio1]:p[Busy];pins::radioRxEn=p[RxEn];pins::radioTcxo=l.tcxo;
  pins::tftClock=p[TftClock];pins::tftData=p[TftData];pins::tftReset=p[TftReset];pins::tftDc=p[TftDc];pins::tftCs=p[TftCs];
  pins::sda=p[Sda];pins::scl=p[Scl];pins::oledReset=p[OledReset];pins::gpsRx=p[GpsRx];pins::gpsTx=p[GpsTx];
  pins::button=p[Button];pins::battery=p[Battery];pins::batteryScale=l.divider;pins::led=p[Led];pins::ledOn=l.ledLow?LOW:HIGH;
  customBoard::maxPower=l.radio==RadioSx1276?20:22;
  if(l.region==RegionNone)return;
  const Profile& r=l.region==RegionAu?australia:europe;bands[0]=r.band;bandCount=1;
  customBoard::frequency=r.frequency;customBoard::bandwidth=r.bandwidth;customBoard::sf=r.sf;customBoard::cr=r.cr;
}
// Another region than before: its usual radio profile instead of the old frequency; a power the new radio cannot give goes back to the default.
void applyRegion(Preferences& p) {
  const bool moved=p.getUChar("region",RegionNone)!=layout.region;
  Preferences node;if(!node.begin("meshmesh",false))return;
  if(moved)for(const char* key:{"freq","bw","sf","cr","radio_prev"})if(node.isKey(key))node.remove(key);
  if(node.isKey("power")&&node.getChar("power",10)>customBoard::maxPower)node.remove("power");
  node.end();if(moved)p.putUChar("region",layout.region);
}
bool store(const Layout& l) {
  Preferences p;if(!p.begin(Store,false))return false;
  const String was=p.getString("cur",""),now=text(l);
  if(was!=now){if(was.length()&&p.getBool("ok",false))p.putString("good",was);p.putBool("ok",false);}
  const bool saved=p.putString("cur",now)==now.length()&&p.getString("cur","")==now;
  p.putUChar("fails",0);p.putBool("hold",false);p.remove("next");p.end();return saved;
}
String restart(const char* what) {restartAt=(millis()+700)|1;return String("OK ")+what+"; restarting";}
String report() {
  DynamicJsonDocument d(3072);d["board"]=MM_BOARD_ID;d["version"]=MESHMM_VERSION;d["setup"]=stateName();
  d["psram"]=ESP.getPsramSize();d["octal"]=octal();d["flash"]=ESP.getFlashChipSize();d["radio_ready"]=meshRadio.ready;d["radio_error"]=meshRadio.radioError;
  Preferences p;if(p.begin(Store,true)){
    Layout l;String why;
    if(trial())write(layout,d.createNestedObject("layout"));else if(parse(p.getString("cur",""),l,why))write(l,d.createNestedObject("layout"));
    d["earlier"]=p.isKey("good");p.end();}
  String s;serializeJson(d,s);return s;
}
}
const char* stateName() {static const char* const names[]={"unset","running","safe","trial"};return names[state];}
void begin() {
  Preferences p;if(!p.begin(Store,false)){Serial.println("ERR pin settings unavailable; no part is used");return;}
  Layout l;String why;const String next=p.getString("next","");
  if(next.length()) {
    p.remove("next"); // once: whatever happens now, the next start uses the saved pins
    if(parse(next,l,why)){use(l);state=Trial;p.end();return;}
  }
  const String cur=p.getString("cur","");
  if(cur.length()) {
    Guard g;g.fails=p.getUChar("fails",0);g.hold=p.getBool("hold",false);const Guard before=g;
    if(esp_sleep_get_wakeup_cause()==ESP_SLEEP_WAKEUP_UNDEFINED)g=started(g); // a wake from power off is no failed start
    if(g.fails!=before.fails)p.putUChar("fails",g.fails);if(g.hold!=before.hold)p.putBool("hold",g.hold);
    if(g.hold)state=Safe;
    else if(parse(cur,l,why)){use(l);state=Running;applyRegion(p);}
    else state=Safe; // e.g. another module, with octal PSRAM on a chosen pin
  }
  p.end();
}
void tick() {
  static bool settled=false;static const uint32_t from=millis(); // counted from the end of the start, however long that took
  if(!settled&&millis()-from>=SettledMs) {
    settled=true;if(state==Running){Preferences p;if(p.begin(Store,false)){if(p.getUChar("fails",0))p.putUChar("fails",0);if(meshRadio.ready&&!p.getBool("ok",false))p.putBool("ok",true);p.end();}}
  }
  if(restartAt&&int32_t(millis()-restartAt)>=0){if(!trial())meshRadio.flush();Serial.flush();ESP.restart();}
}
String command(const String& line) {
  const String arg=line.length()>5?line.substring(5):String();
  if(!arg.length())return report();
  if(restartAt)return "ERR restarting";
  Layout l;String why;
  if(arg.startsWith("try ")) {
    if(!parse(arg.substring(4),l,why))return "ERR pins: "+why;
    Preferences p;const String t=text(l);if(!p.begin(Store,false)||p.putString("next",t)!=t.length())return "ERR pins not stored";
    p.putUChar("fails",0);p.end();return restart("trying the pins for one start");
  }
  if(arg.startsWith("save ")) {
    if(!parse(arg.substring(5),l,why))return "ERR pins: "+why;
    return store(l)?restart("pins saved"):String("ERR pins not stored");
  }
  if(arg=="keep")return !trial()?String("ERR no pins on trial"):store(layout)?restart("pins saved"):String("ERR pins not stored");
  if(arg=="drop")return !trial()?String("ERR no pins on trial"):restart("back to the saved pins");
  if(arg=="again"){Preferences p;if(!p.begin(Store,false))return "ERR pins not stored";p.putUChar("fails",0);p.putBool("hold",false);p.end();return restart("using the saved pins");}
  if(arg=="back") {
    Preferences p;if(!p.begin(Store,true))return "ERR pins not stored";const String good=p.getString("good","");p.end();
    if(!good.length())return "ERR no earlier pins that worked";if(!parse(good,l,why))return "ERR pins: "+why;
    return store(l)?restart("the earlier pins are back"):String("ERR pins not stored");
  }
  return "ERR pins [try|save LAYOUT, keep, drop, again, back]";
}
// The trial: the parts are started as on a normal start, the radio only listens, and "pins check" tells what answered.
namespace {
struct {int16_t error=0;bool found=false,clock=false,signal=false,busy=false;} radio;
uint32_t presses=0,heardAt=0;
void checkRadio() {
  radio={};if(!layout.radio)return;
  radio.error=meshRadio.radio.begin(customBoard::frequency,customBoard::bandwidth,customBoard::sf,customBoard::cr,2,16);
  radio.found=!radio.error;if(radio.error)return;
  // The packet signal: LOW, then HIGH when the scan ends. A pull-down keeps a loose wire from looking like one.
  pinMode(pins::radioIrq,INPUT_PULLDOWN);meshRadio.radio.standby();delay(5);
  const int before=digitalRead(pins::radioIrq);radio.error=meshRadio.radio.scan();
  uint32_t from=millis();bool high=false;while(millis()-from<500&&!(high=digitalRead(pins::radioIrq)))delay(1);
  radio.clock=meshRadio.radio.getIrqFlags()!=0; // the chip finished the scan, whether or not the wire shows it
  radio.signal=!before&&high;
  if(layout.radio==RadioSx1262){ // BUSY rises while the chip sleeps
    pinMode(pins::radioBusy,INPUT_PULLDOWN);meshRadio.radio.standby();const int awake=digitalRead(pins::radioBusy);
    meshRadio.radio.sleep();delay(5);radio.busy=!awake&&digitalRead(pins::radioBusy);
  }else meshRadio.radio.sleep();
}
String results() {
  StaticJsonDocument<768> d;d["board"]=MM_BOARD_ID;d["setup"]=stateName();d["left"]=(TrialMs-min(TrialMs,uint32_t(millis()-heardAt)))/1000;
  if(layout.radio){JsonObject r=d.createNestedObject("radio");r["found"]=radio.found;r["error"]=radio.error;r["clock"]=radio.clock;r["signal"]=radio.signal;if(layout.radio==RadioSx1262)r["busy"]=radio.busy;}
  if(layout.screen){JsonObject s=d.createNestedObject("screen");if(layout.screen!=ScreenSsd1351)s["found"]=hardware.panel!=nullptr;} // the colour screen cannot answer: the person looks
  if(layout.gps){JsonObject g=d.createNestedObject("gps");g["bytes"]=hardware.gpsBytes;g["sentences"]=hardware.gps.passedChecksum();}
  if(pins::button>=0){JsonObject b=d.createNestedObject("button");b["presses"]=presses;b["down"]=digitalRead(pins::button)==LOW;}
  if(pins::battery>=0)d["battery_mv"]=hardware.batteryMv;
  String s;serializeJson(d,s);return s;
}
}
void trialBegin() {
  Serial.setRxBufferSize(2048);Serial.setTxBufferSize(2048);Serial.begin(115200);delay(300);
  Serial.println("\n" MESHMM_TITLE " / " MM_BOARD_NAME " / pins on trial");
  hardware.begin();if(pins::led>=0)pinMode(pins::led,OUTPUT);
#if !defined(MM_EMULATOR)
  checkRadio();
#endif
  heardAt=millis();Serial.println("TRIAL: pins check, pins keep or pins drop");
}
void trialLoop() {
  hardware.tick();if(hardware.readKey()==13)presses++;
  if(pins::led>=0)digitalWrite(pins::led,(millis()/500)%2?pins::ledOn:!pins::ledOn);
  static String line;
  for(unsigned budget=256;budget--&&Serial.available();) {
    const char c=Serial.read();
    if(c!='\n'){if(c!='\r'&&line.length()<1024)line+=c;continue;}
    heardAt=millis();
    if(line=="pins check")Serial.println(results());
    else if(line=="pins radio"){checkRadio();Serial.println(results());} // once more, after a wire was moved
    else if(line=="pins"||line.startsWith("pins "))Serial.println(command(line));
    else if(line.length())Serial.println("ERR pins on trial");
    line="";
  }
  if(!restartAt&&millis()-heardAt>TrialMs)restart("");
  tick();delay(2);
}
}
#endif
