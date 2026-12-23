#pragma once
// The LoRa frequencies a board may be set to. Boards take the 863-870 MHz band and the Australian 915-928 MHz one;
// a board whose radio module is matched to one of them only (MM_BAND_915 in Board.h) takes just that.
// The device page and the app read the list from the status ("bands"); tools/networks.py fits() repeats it.
#include "Board.h"
#include <Arduino.h>
struct Band {uint16_t low,high;}; // MHz, both ends included
#if defined(MM_BAND_915)
constexpr Band bands[]={{915,928}};
#define MM_BAND_TEXT "915-928"
#else
constexpr Band bands[]={{863,870},{915,928}};
#define MM_BAND_TEXT "863-870 or 915-928"
#endif
constexpr int bandCount=sizeof bands/sizeof bands[0];
// The band of a frequency in MHz, -1: outside every band of this board.
inline int bandOf(float mhz){if(isfinite(mhz))for(int i=0;i<bandCount;i++)if(mhz>=bands[i].low&&mhz<=bands[i].high)return i;return -1;}
// Frequency editors: `from` (kHz, inside a band) moved by `step`. A step off the end of a band goes on in the next
// one, and round from the last to the first when wrap is set; a whole-megahertz step keeps the kilohertz.
inline long bandStep(long from,long step,bool wrap){
  const long khz=from+step;if(bandOf(khz/1000.f)>=0)return khz;
  int n=max(bandOf(from/1000.f),0)+(step>0?1:-1);
  if(n<0||n>=bandCount){if(!wrap)return from;n=(n+bandCount)%bandCount;}
  const long low=bands[n].low*1000L,high=bands[n].high*1000L,part=step%1000?0:khz%1000;
  return step>0?low+part:part?high-1000+part:high;
}
