// The rules for the custom board's pins (include/PinRules.h):
//   g++ -std=c++17 -Wall -Wextra -Iinclude tests/pin_rules_test.cpp -o /tmp/pin_rules && /tmp/pin_rules
#include "PinRules.h"
#include <cstring>
#include <initializer_list>
using namespace pinrules;
static int failed=0;
static void expect(const char* what,bool ok){printf("%s %s\n",ok?"ok  ":"FAIL",what);if(!ok)failed++;}
// The first fault has to name `text`.
static void refused(const char* what,const Layout& l,const char* text,bool octal=true){char why[96]="";const bool ok=check(l,octal,why,sizeof why);expect(what,!ok&&strstr(why,text));if(ok||!strstr(why,text))printf("     got: %s\n",ok?"accepted":why);}
static void accepted(const char* what,const Layout& l,bool octal=true){char why[96]="";const bool ok=check(l,octal,why,sizeof why);expect(what,ok);if(!ok)printf("     got: %s\n",why);}
static Layout sx1276(){Layout l;l.radio=RadioSx1276;l.region=RegionAu;l.screen=ScreenSsd1351;l.gps=GpsNmea;
 const int pins[][2]={{Sck,12},{Miso,13},{Mosi,11},{Nss,10},{Reset,21},{Irq,14},{Dio1,15},{TftClock,9},{TftData,8},{TftReset,7},{TftDc,6},{TftCs,5},{GpsRx,18},{GpsTx,17},{Button,0}};
 for(auto& p:pins)l.pin[p[0]]=p[1];
 return l;}
static Layout sx1262(){Layout l;l.radio=RadioSx1262;l.region=RegionAu;l.tcxo=1.8f;
 const int pins[][2]={{Sck,7},{Miso,8},{Mosi,9},{Nss,41},{Reset,42},{Busy,40},{Irq,39},{RxEn,38},{Button,21},{Led,48}};
 for(auto& p:pins)l.pin[p[0]]=p[1];
 return l;}
int main(){
 accepted("an empty layout",Layout());accepted("the XC4392 board's wiring",sx1276());accepted("the XIAO + Wio-SX1262 wiring",sx1262());
 Layout l=sx1262();l.pin[Busy]=-1;refused("an SX1262 without BUSY",l,"busy");
 l=sx1276();l.pin[Busy]=-1;accepted("an SX1276 has no BUSY",l);
 l=sx1276();l.pin[GpsRx]=14;refused("one pin for two signals",l,"GPIO14 is used by irq and grx");
 l=sx1276();l.pin[Busy]=14;accepted("the pin of a signal the part lacks does not count",l);tidy(l);expect("tidy drops it",l.pin[Busy]==-1&&l.pin[Irq]==14);
 for(int gpio:{19,20,22,25,26,32,45,46,49,-2,127}){l=sx1276();l.pin[Led]=gpio;if(gpio<0){accepted("a negative pin is no pin",l);continue;}char name[40];snprintf(name,sizeof name,"GPIO%d for a light",gpio);refused(name,l,"led");}
 l=sx1276();l.pin[Led]=35;refused("GPIO35 with octal PSRAM",l,"octal");accepted("GPIO35 without it",l,false);
 l=sx1276();l.pin[Button]=-1;l.pin[Led]=0;refused("GPIO0 for a light",l,"BOOT");
 l=sx1276();l.pin[Battery]=16;refused("the battery on GPIO16",l,"GPIO1 to GPIO10");l.pin[Battery]=4;accepted("the battery on GPIO4",l);
 l.divider=0;refused("a divider of 0",l,"divider");l.divider=0.f/0.f;refused("a divider that is no number",l,"divider");
 l=sx1276();l.region=RegionNone;refused("a radio without a region",l,"region");
 l=sx1262();l.tcxo=2.f;refused("a TCXO voltage the chip lacks",l,"TCXO");l.tcxo=3.3f;accepted("a TCXO at 3.3 V",l);
 l=sx1262();l.radio=9;refused("an unknown radio",l,"unknown");
 Guard g;g=started(g);g=started(g);expect("two short starts keep the pins",!g.hold&&g.fails==2);g=started(g);expect("the third holds them",g.hold&&!g.fails);g=started(g);expect("and they stay held",g.hold);
 if(failed)printf("%d failed\n",failed);else printf("all passed\n");return failed?1:0;
}
