#pragma once
// The custom board's parts and pins (src/PinSetup.cpp): what an ESP32-S3 pin can be used for. Plain C++ without Arduino,
// checked by tests/pin_rules_test.cpp; windows/page/pins-rules.js repeats the rules for the apps' page.
#include <cstdint>
#include <cstdio>
namespace pinrules {
enum Radio:uint8_t {RadioNone,RadioSx1262,RadioSx1276,RadioCount};
enum Screen:uint8_t {ScreenNone,ScreenSsd1306,ScreenSh1106,ScreenSsd1351,ScreenCount};
enum Gps:uint8_t {GpsNone,GpsNmea,GpsCount};
enum Region:uint8_t {RegionNone,RegionAu,RegionEu,RegionCount};
constexpr const char* radioNames[]={"none","sx1262","sx1276"};
constexpr const char* screenNames[]={"none","ssd1306","sh1106","ssd1351"};
constexpr const char* gpsNames[]={"none","nmea"};
constexpr const char* regionNames[]={"none","au","eu"};
// Irq is the packet signal: DIO1 of an SX1262, DIO0 of an SX1276. Dio1 is that of an SX1276, wired but unused.
enum Signal:uint8_t {Sck,Miso,Mosi,Nss,Reset,Busy,Irq,Dio1,RxEn,TftClock,TftData,TftReset,TftDc,TftCs,Sda,Scl,OledReset,GpsRx,GpsTx,Button,Battery,Led,SignalCount};
constexpr const char* signalNames[SignalCount]={"sck","miso","mosi","nss","reset","busy","irq","dio1","rxen","tclk","tdat","tres","tdc","tcs","sda","scl","ores","grx","gtx","button","battery","led"};
struct Layout {
  uint8_t radio=RadioNone,screen=ScreenNone,gps=GpsNone,region=RegionNone;
  bool ledLow=false;              // the light is on at LOW
  float tcxo=0,divider=2;         // volts of an SX1262 module's TCXO, 0: a crystal; battery volts per volt at the pin
  int8_t pin[SignalCount];
  constexpr Layout():pin{-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1,-1} {}
};
enum Need:uint8_t {Absent,Optional,Needed};
// Whether the chosen parts have this signal.
inline Need need(const Layout& l,int signal){
  const bool colour=l.screen==ScreenSsd1351,i2c=l.screen==ScreenSsd1306||l.screen==ScreenSh1106;
  switch(signal){
    case Sck:case Miso:case Mosi:case Nss:case Reset:case Irq:return l.radio?Needed:Absent;
    case Busy:return l.radio==RadioSx1262?Needed:Absent;
    case RxEn:return l.radio==RadioSx1262?Optional:Absent;
    case Dio1:return l.radio==RadioSx1276?Optional:Absent;
    case TftClock:case TftData:case TftReset:case TftDc:case TftCs:return colour?Needed:Absent;
    case Sda:case Scl:return i2c?Needed:Absent;
    case OledReset:return i2c?Optional:Absent;
    case GpsRx:return l.gps?Needed:Absent;
    case GpsTx:return l.gps?Optional:Absent;
    default:return Optional;
  }
}
// Why no part may use this GPIO, nullptr: it is free. octal: the module has octal PSRAM on GPIO33-37.
inline const char* taken(int gpio,bool octal){
  if(gpio<0||gpio>48||(gpio>=22&&gpio<=25))return "is not on the ESP32-S3";
  if(gpio==19||gpio==20)return "is the USB port";
  if(gpio>=26&&gpio<=32)return "is the flash memory";
  if(octal&&gpio>=33&&gpio<=37)return "is the octal PSRAM";
  if(gpio==45)return "sets the flash voltage at start";
  if(gpio==46)return "sets the start mode";
  return nullptr;
}
// Signals of parts that are not chosen lose their pins.
inline void tidy(Layout& l){for(int s=0;s<SignalCount;s++)if(need(l,s)==Absent)l.pin[s]=-1;if(l.radio!=RadioSx1262)l.tcxo=0;}
// True when the layout can be used; otherwise `why` says what is wrong with the first fault.
inline bool check(const Layout& l,bool octal,char* why,size_t size){
  if(l.radio>=RadioCount||l.screen>=ScreenCount||l.gps>=GpsCount||l.region>=RegionCount){snprintf(why,size,"unknown part");return false;}
  if(l.radio&&!l.region){snprintf(why,size,"choose the region before the radio");return false;}
  const float volts[]={0,1.6f,1.7f,1.8f,2.2f,2.4f,2.7f,3.0f,3.3f};bool known=false;for(float v:volts)known|=l.tcxo>v-.01f&&l.tcxo<v+.01f;
  if(!known){snprintf(why,size,"TCXO voltage");return false;}
  if(!(l.divider>=1&&l.divider<=20)){snprintf(why,size,"battery divider 1 to 20");return false;}
  for(int s=0;s<SignalCount;s++){
    const Need n=need(l,s);const int gpio=l.pin[s];if(n==Absent)continue;
    if(gpio<0){if(n==Needed){snprintf(why,size,"%s has no pin",signalNames[s]);return false;}continue;}
    if(const char* t=taken(gpio,octal)){snprintf(why,size,"%s: GPIO%d %s",signalNames[s],gpio,t);return false;}
    if(gpio==0&&s!=Button){snprintf(why,size,"%s: GPIO0 is the BOOT button",signalNames[s]);return false;}
    if(s==Battery&&gpio>10){snprintf(why,size,"battery: only GPIO1 to GPIO10 measure a voltage");return false;} // ADC1: ADC2 stops under Wi-Fi
    for(int o=0;o<s;o++)if(need(l,o)!=Absent&&l.pin[o]==gpio){snprintf(why,size,"GPIO%d is used by %s and %s",gpio,signalNames[o],signalNames[s]);return false;}
  }
  return true;
}
// Starts that end before the node has run for a while: after the third in a row the pins are not used until they are
// saved again, so a wrong layout cannot lock its owner out. Three quick presses of RESET do the same on purpose.
constexpr uint8_t MaxFails=3;
constexpr uint32_t SettledMs=10000;
struct Guard {uint8_t fails=0;bool hold=false;};
inline Guard started(Guard g){if(!g.hold&&++g.fails>=MaxFails){g.hold=true;g.fails=0;}return g;}
}
